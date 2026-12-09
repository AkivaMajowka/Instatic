/**
 * Pretty-printing for the HTML view, plus the clean-up that turns a rendered
 * canvas element (used for modules the view can't edit) into authored-looking
 * markup by dropping the attributes the editor canvas adds.
 *
 * The printer's layout is what the parser in `editHtml.ts` reads back: block
 * children on their own indented lines (whitespace-only text with a newline is
 * indentation, never content), inline runs kept on one line.
 */
const EDITOR_ATTRIBUTE = /^(data-node-id|data-module-id|data-hovered|data-canvas-.*|data-instatic-.*|contenteditable|spellcheck)$/

const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
])

const INLINE_ELEMENTS = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q',
  's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr',
])

/** Elements whose content is whitespace-sensitive or foreign; printed verbatim. */
const VERBATIM_ELEMENTS = new Set(['pre', 'textarea', 'svg', 'script', 'style'])

const ELEMENT_NODE = 1
const TEXT_NODE = 3
const COMMENT_NODE = 8

function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;')
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}

/** Clone `element` without the attributes the editor canvas adds. */
export function stripEditorAttributes(element: Element): Element {
  const clone = element.cloneNode(true) as Element
  const visit = (el: Element) => {
    const isCanvasNode = el.hasAttribute('data-node-id')
    for (const attr of [...el.attributes]) {
      if (EDITOR_ATTRIBUTE.test(attr.name)) el.removeAttribute(attr.name)
      // The canvas makes every node focusable with tabindex="0".
      else if (isCanvasNode && attr.name === 'tabindex' && attr.value === '0') el.removeAttribute(attr.name)
      else if (attr.name === 'class' && attr.value.trim() === '') el.removeAttribute(attr.name)
    }
    for (const child of el.children) visit(child)
  }
  visit(clone)
  return clone
}

function openTag(el: Element): string {
  const attrs = [...el.attributes]
    .map((attr) => (attr.value === '' ? ` ${attr.name}` : ` ${attr.name}="${escapeAttribute(attr.value)}"`))
    .join('')
  return `<${el.tagName.toLowerCase()}${attrs}>`
}

function isInlineContent(el: Element): boolean {
  for (const child of el.childNodes) {
    if (child.nodeType === TEXT_NODE) continue
    if (child.nodeType === COMMENT_NODE) return false
    if (child.nodeType !== ELEMENT_NODE) continue
    const childEl = child as Element
    if (!INLINE_ELEMENTS.has(childEl.tagName.toLowerCase()) || !isInlineContent(childEl)) return false
  }
  return true
}

function inlineInner(el: Element): string {
  let out = ''
  for (const child of el.childNodes) {
    if (child.nodeType === TEXT_NODE) out += escapeText(child.textContent ?? '')
    else if (child.nodeType === ELEMENT_NODE) out += inlineHtml(child as Element)
  }
  return out
}

function inlineHtml(el: Element): string {
  const tag = el.tagName.toLowerCase()
  if (VOID_ELEMENTS.has(tag)) return openTag(el)
  return `${openTag(el)}${inlineInner(el)}</${tag}>`
}

/** Pretty-print an element: block children on their own lines, inline runs kept together. */
export function formatElement(el: Element, depth = 0): string {
  const pad = '  '.repeat(depth)
  const tag = el.tagName.toLowerCase()
  if (VOID_ELEMENTS.has(tag)) return pad + openTag(el)
  if (VERBATIM_ELEMENTS.has(tag)) return pad + el.outerHTML
  if (isInlineContent(el)) {
    // Collapse source whitespace like the browser does; trim only at the
    // element's own edges (spaces between inline children are meaningful).
    const inner = inlineInner(el).replace(/\s+/g, ' ').trim()
    return `${pad}${openTag(el)}${inner}</${tag}>`
  }
  const lines = [pad + openTag(el)]
  for (const child of el.childNodes) {
    if (child.nodeType === TEXT_NODE) {
      const text = (child.textContent ?? '').replace(/\s+/g, ' ').trim()
      if (text) lines.push(`${pad}  ${escapeText(text)}`)
    } else if (child.nodeType === ELEMENT_NODE) {
      lines.push(formatElement(child as Element, depth + 1))
    } else if (child.nodeType === COMMENT_NODE) {
      lines.push(`${pad}  <!--${child.textContent ?? ''}-->`)
    }
  }
  lines.push(`${pad}</${tag}>`)
  return lines.join('\n')
}

/** Pretty-print a top-level run of nodes, one per line. */
export function formatNodes(nodes: readonly Node[]): string {
  const lines: string[] = []
  for (const node of nodes) {
    if (node.nodeType === ELEMENT_NODE) lines.push(formatElement(node as Element))
    else if (node.nodeType === COMMENT_NODE) lines.push(`<!--${node.textContent ?? ''}-->`)
    else if (node.nodeType === TEXT_NODE) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim()
      if (text) lines.push(escapeText(text))
    }
  }
  return lines.join('\n')
}
