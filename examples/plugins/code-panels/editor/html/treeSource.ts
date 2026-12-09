/**
 * The HTML view's source text, printed from the page tree.
 *
 * Editable nodes are printed from their props, so the text is exactly what the
 * reconciler reads back. Opaque nodes (modules the view can't write back) are
 * printed as the canvas rendered them, with the node's own classes; a node the
 * canvas isn't showing prints as a comment placeholder so it keeps its place.
 */
import { classNamesForClassIds, type NodeTree, type PageNode, type StyleRule } from '@core/page-tree'
import { formatNodes, stripEditorAttributes } from './htmlSource'
import {
  editableTag,
  editsChildren,
  inlineStyleText,
  isEditableModule,
  isTextRun,
  isVoidTag,
  propAttributes,
  storedHtmlAttributes,
} from './htmlModel'

export interface SourceInputs {
  tree: NodeTree<PageNode>
  styleRules: Record<string, StyleRule>
  /** The canvas element rendered for a node, if any. */
  renderedElement: (nodeId: string) => Element | null
}

/** Placeholder comment text for an opaque node the canvas isn't rendering. */
export function placeholderText(node: PageNode): string {
  return ` ${node.label ?? node.moduleId} (not rendered) `
}

function appendText(doc: Document, parent: Node, text: string): void {
  text.split('\n').forEach((line, index) => {
    if (index > 0) parent.appendChild(doc.createElement('br'))
    if (line) parent.appendChild(doc.createTextNode(line))
  })
}

function applyCommonAttributes(el: Element, node: PageNode, inputs: SourceInputs): void {
  const classes = classNamesForClassIds(inputs.styleRules, node.classIds)
  if (classes.length > 0) el.setAttribute('class', classes.join(' '))
  else el.removeAttribute('class')
  const style = inlineStyleText(node.inlineStyles)
  if (style) el.setAttribute('style', style)
  else el.removeAttribute('style')
}

function buildOpaque(doc: Document, node: PageNode, inputs: SourceInputs): Node {
  const rendered = inputs.renderedElement(node.id)
  if (!rendered) return doc.createComment(placeholderText(node))
  const clone = doc.importNode(stripEditorAttributes(rendered), true)
  applyCommonAttributes(clone, node, inputs)
  return clone
}

function buildSvg(doc: Document, node: PageNode): Element {
  const template = doc.createElement('template')
  template.innerHTML = typeof node.props.svg === 'string' ? node.props.svg : ''
  const svg = template.content.querySelector('svg')
  return svg ? (doc.importNode(svg, true)) : doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
}

function buildNode(doc: Document, id: string, inputs: SourceInputs): Node | null {
  const node = inputs.tree.nodes[id]
  if (!node) return null
  if (isTextRun(node)) return doc.createTextNode(typeof node.props.text === 'string' ? node.props.text : '')
  if (!isEditableModule(node.moduleId)) return buildOpaque(doc, node, inputs)

  const tag = editableTag(node) ?? 'div'
  const el = node.moduleId === 'base.svg' ? buildSvg(doc, node) : doc.createElement(tag)
  // Class first, module-owned attributes next, authored attributes, style last.
  const classes = classNamesForClassIds(inputs.styleRules, node.classIds)
  if (classes.length > 0) el.setAttribute('class', classes.join(' '))
  for (const [name, value] of propAttributes(node)) el.setAttribute(name, value)
  for (const [name, value] of Object.entries(storedHtmlAttributes(node))) {
    if (!el.hasAttribute(name)) el.setAttribute(name, value)
  }
  const style = inlineStyleText(node.inlineStyles)
  if (style) el.setAttribute('style', style)

  switch (node.moduleId) {
    case 'base.text':
      appendText(doc, el, typeof node.props.text === 'string' ? node.props.text : '')
      break
    case 'base.button':
      appendText(doc, el, typeof node.props.label === 'string' ? node.props.label : '')
      break
    case 'base.link':
      if (node.children.length === 0) {
        appendText(doc, el, typeof node.props.text === 'string' ? node.props.text : '')
        break
      }
      for (const child of node.children) {
        const built = buildNode(doc, child, inputs)
        if (built) el.appendChild(built)
      }
      break
    case 'base.container':
      if (isVoidTag(tag)) break
      for (const child of node.children) {
        const built = buildNode(doc, child, inputs)
        if (built) el.appendChild(built)
      }
      break
    default:
      break
  }
  return el
}

/**
 * Source text for `nodeId`. The page root (`<body>`) prints its children,
 * since the body element itself isn't authored.
 */
export function nodeSource(nodeId: string, inputs: SourceInputs): string {
  const doc = document.implementation.createHTMLDocument('')
  const node = inputs.tree.nodes[nodeId]
  if (!node) return ''
  const ids = nodeId === inputs.tree.rootNodeId && editsChildren(node) ? node.children : [nodeId]
  const built = ids.map((id) => buildNode(doc, id, inputs)).filter((n): n is Node => n !== null)
  return formatNodes(built)
}
