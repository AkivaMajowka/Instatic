/**
 * Editable HTML: turn the edited source back into page-tree changes that keep
 * the existing nodes.
 *
 * The edited text is parsed (inert, in a `<template>`), and each list of child
 * nodes is aligned with the list of parsed items: an element that can still be
 * the same node (same module, compatible tag) is matched and patched in place
 * — its id, props the view doesn't show, bindings and classes survive — while
 * unmatched items become new nodes and unmatched nodes are removed. An item
 * identical to a node elsewhere in the same list is treated as a move.
 *
 * Planning reads the tree and changes nothing (`planHtmlEdit`); applying runs
 * the plan through the editor store's public actions (`applyHtmlEditPlan`) —
 * the same write path, undo history and real-time co-editing every built-in
 * panel uses. Consecutive text edits to one element coalesce into one undo step.
 *
 * Like the CSS view, deletion is two-speed: a live edit only removes nodes the
 * current editing session created; nodes that existed before are removed on
 * commit (blur, ⌘S, ⌘↵), so a half-finished edit never destroys real content.
 */
import {
  classNamesForClassIds,
  createNode,
  validateCssClassName,
  type NodeTree,
  type PageNode,
  type StyleRule,
} from '@core/page-tree'
import type { EditorStore } from '@site/store/types'
import { formatElement, stripEditorAttributes } from './htmlSource'
import {
  canBecome,
  containerTagProps,
  editableTag,
  editsChildren,
  elementText,
  harvestAttributes,
  isEditableModule,
  isTextOnly,
  isTextRun,
  isVoidTag,
  newNodeProps,
  parseInlineStyle,
  planElement,
  propsFromAttributes,
  storedHtmlAttributes,
  svgMarkup,
  type EditableModule,
} from './htmlModel'
import { placeholderText } from './treeSource'

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

export type Item =
  | { kind: 'el'; el: Element }
  | { kind: 'text'; text: string }
  | { kind: 'comment'; text: string }

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])
const RAW_TEXT_TAGS = new Set(['script', 'style', 'textarea', 'title'])
const TAG_RE = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g

/**
 * Null when every tag is complete and closed in order, else why not. Live
 * edits wait for balanced markup: the browser's forgiving parser would turn
 * `<sectio` or a missing `</div>` into structure nobody meant.
 */
export function markupProblem(text: string): string | null {
  const re = new RegExp(TAG_RE.source, 'g')
  const stack: string[] = []
  let last = 0
  for (let match = re.exec(text); match; match = re.exec(text)) {
    if (text.slice(last, match.index).includes('<')) return 'Finish the tag you are typing.'
    last = match.index + match[0].length
    if (match[0].startsWith('<!--')) {
      if (!match[0].endsWith('-->')) return 'Close the comment.'
      continue
    }
    const [, closing, rawName, , selfClosing] = match
    const name = rawName.toLowerCase()
    if (closing) {
      const open = stack.pop()
      if (open !== name) return open ? `Close <${open}> before </${name}>.` : `</${name}> has no opening tag.`
      continue
    }
    if (VOID_TAGS.has(name) || selfClosing) continue
    stack.push(name)
    if (RAW_TEXT_TAGS.has(name)) {
      // Raw text (script, style, …) can hold `<`; skip straight to its end tag.
      const end = text.toLowerCase().indexOf(`</${name}`, last)
      if (end < 0) return `Close <${name}>.`
      re.lastIndex = end
      last = end
    }
  }
  if (text.slice(last).includes('<')) return 'Finish the tag you are typing.'
  if (stack.length > 0) return `Close <${stack[stack.length - 1]}>.`
  return null
}

/**
 * Child items of a parsed element, read the way the printer writes them:
 * whitespace-only text containing a newline is indentation; other runs of
 * whitespace collapse to one space; the list's outer edges are trimmed.
 * Inside `<pre>` text is kept verbatim.
 */
export function childItems(parent: ParentNode, preserveWhitespace = false): Item[] {
  const items: Item[] = []
  for (const child of parent.childNodes) {
    if (child.nodeType === 1) items.push({ kind: 'el', el: child as Element })
    else if (child.nodeType === 8) items.push({ kind: 'comment', text: child.textContent ?? '' })
    else if (child.nodeType === 3) {
      const raw = child.textContent ?? ''
      if (preserveWhitespace) {
        if (raw) items.push({ kind: 'text', text: raw })
      } else if (/^\s*$/.test(raw)) {
        if (!/[\n\r]/.test(raw)) items.push({ kind: 'text', text: ' ' })
      } else {
        items.push({ kind: 'text', text: raw.replace(/\s+/g, ' ') })
      }
    }
  }
  if (!preserveWhitespace) {
    const first = items[0]
    if (first?.kind === 'text') first.text = first.text.replace(/^\s+/, '')
    const lastItem = items[items.length - 1]
    if (lastItem?.kind === 'text') lastItem.text = lastItem.text.replace(/\s+$/, '')
  }
  return items.filter((item) => item.kind !== 'text' || item.text.length > 0)
}

export function parseItems(text: string): Item[] {
  const template = document.createElement('template')
  template.innerHTML = text
  return childItems(template.content)
}

// ---------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------

export interface PlanOptions {
  mode: 'live' | 'commit'
  /** Nodes the editing session created; a live edit may remove these. */
  sessionCreated: ReadonlySet<string>
  /** The canvas element rendered for a node (for opaque nodes). */
  renderedElement: (nodeId: string) => Element | null
  /**
   * For a non-root node: the ids in its parent that the text stands for —
   * the node plus the siblings an earlier live apply of this session placed
   * next to it. Defaults to the node alone. Without it those siblings would
   * never be matched again, and every pause would add another copy.
   */
  span?: readonly string[]
}

/** New nodes inserted as one fragment; `classIds` hold class *names*. */
interface NewRun {
  rootIds: string[]
  nodes: Record<string, PageNode>
}

type Slot = string | NewRun

export interface NodeUpdate {
  nodeId: string
  props?: Record<string, unknown>
  /** Next inline styles; `null` clears them. */
  inlineStyles?: Record<string, string> | null
  classNames?: string[]
}

export interface HtmlEditPlan {
  deletes: string[]
  updates: NodeUpdate[]
  /** Desired child order per parent (existing ids and new runs). */
  lists: Array<{ parentId: string; slots: Slot[] }>
  warnings: string[]
  /** Every node the plan creates. */
  created: string[]
  /** What stands where the edited node was (its own id when kept). */
  replacement: string[]
}

export function isEmptyPlan(plan: HtmlEditPlan): boolean {
  return plan.deletes.length === 0 && plan.updates.length === 0 && plan.lists.length === 0
}

const sameStrings = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i])

/**
 * True when the plan only adds nodes: nothing that exists is removed, changed
 * or reordered. An insert reconciles the whole printed element, so a subtree
 * that doesn't print back exactly would otherwise be rewritten along with it.
 */
export function onlyAdds(plan: HtmlEditPlan, tree: NodeTree<PageNode>): boolean {
  if (plan.deletes.length > 0 || plan.updates.length > 0) return false
  return plan.lists.every(({ parentId, slots }) => sameStrings(
    slots.filter((slot): slot is string => typeof slot === 'string'),
    tree.nodes[parentId]?.children ?? [],
  ))
}

class Planner {
  deletes: string[] = []
  updates: NodeUpdate[] = []
  lists: Array<{ parentId: string; slots: Slot[] }> = []
  warnings = new Set<string>()
  created: string[] = []

  private tree: NodeTree<PageNode>
  private styleRules: Record<string, StyleRule>
  private options: PlanOptions

  constructor(tree: NodeTree<PageNode>, styleRules: Record<string, StyleRule>, options: PlanOptions) {
    this.tree = tree
    this.styleRules = styleRules
    this.options = options
  }

  private classNames(node: PageNode): string[] {
    return classNamesForClassIds(this.styleRules, node.classIds)
  }

  private validClassNames(el: Element): string[] {
    const names: string[] = []
    for (const name of new Set(el.classList)) {
      const problem = validateCssClassName(name)
      if (problem) this.warnings.add(`${problem}: “${name}”.`)
      else names.push(name)
    }
    return names
  }

  private dropWarnings(dropped: string[]): void {
    for (const name of dropped) {
      this.warnings.add(`${name} isn't allowed${name.startsWith('on') ? ' — write behaviour in the JS view' : ''}.`)
    }
  }

  // -- matching --------------------------------------------------------------

  private opaqueMarkup(node: PageNode): string | null {
    const rendered = this.options.renderedElement(node.id)
    if (!rendered) return null
    const clone = stripEditorAttributes(rendered)
    clone.removeAttribute('class')
    clone.removeAttribute('style')
    return formatElement(clone)
  }

  private itemMarkup(el: Element): string {
    const clone = el.cloneNode(true) as Element
    clone.removeAttribute('class')
    clone.removeAttribute('style')
    return formatElement(clone)
  }

  /** 0 = can't be this node; 4 = identical. */
  private score(id: string, item: Item): number {
    const node = this.tree.nodes[id]
    if (!node) return 0
    if (item.kind === 'text') {
      if (!isTextRun(node)) return 0
      return node.props.text === item.text ? 4 : 2
    }
    if (item.kind === 'comment') {
      return !isEditableModule(node.moduleId) && !this.options.renderedElement(id) && item.text === placeholderText(node) ? 4 : 0
    }
    const el = item.el
    const sameClasses = sameStrings([...el.classList], this.classNames(node))
    if (!isEditableModule(node.moduleId)) {
      const rendered = this.options.renderedElement(id)
      if (!rendered || rendered.tagName.toLowerCase() !== el.tagName.toLowerCase()) return 0
      return 2 + (sameClasses ? 1 : 0) + (this.opaqueMarkup(node) === this.itemMarkup(el) ? 1 : 0)
    }
    if (isTextRun(node) || !canBecome(node, el)) return 0
    const sameTag = editableTag(node) === el.tagName.toLowerCase()
    const sameContent = isTextOnly(el) && node.children.length === 0
      ? elementText(el) === String(node.props.text ?? node.props.label ?? '')
      : el.childNodes.length > 0 && el.children.length === node.children.length
    return 1 + (sameTag ? 1 : 0) + (sameClasses && sameContent ? 1 : 0) + (sameClasses && sameContent && sameTag ? 1 : 0)
  }

  /**
   * Align `oldIds` (children of `parentId`, or the edited node) with `items`.
   * Returns the desired slots in their place, in order.
   */
  planList(parentId: string, oldIds: readonly string[], items: readonly Item[]): Slot[] {
    const n = oldIds.length
    const m = items.length
    const scores = oldIds.map((id) => items.map((item) => this.score(id, item)))
    // Order-preserving alignment that maximises the total match score.
    const best: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        const pair = scores[i][j] > 0 ? scores[i][j] + best[i + 1][j + 1] : -1
        best[i][j] = Math.max(pair, best[i + 1][j], best[i][j + 1])
      }
    }
    const matchOf = new Map<number, number>() // item index → old index
    const matchedOld = new Set<number>()
    for (let i = 0, j = 0; i < n && j < m;) {
      if (scores[i][j] > 0 && best[i][j] === scores[i][j] + best[i + 1][j + 1]) {
        matchOf.set(j, i)
        matchedOld.add(i)
        i++
        j++
      } else if (best[i][j] === best[i + 1][j]) i++
      else j++
    }
    // Moves: an unmatched item identical to an unmatched node of this list.
    for (let j = 0; j < m; j++) {
      if (matchOf.has(j)) continue
      for (let i = 0; i < n; i++) {
        if (!matchedOld.has(i) && scores[i][j] === 4) {
          matchOf.set(j, i)
          matchedOld.add(i)
          break
        }
      }
    }

    const slots: Slot[] = []
    let nextOld = 0
    const flushUnmatched = (upTo: number) => {
      for (; nextOld < upTo; nextOld++) {
        if (matchedOld.has(nextOld)) continue
        const id = oldIds[nextOld]
        if (this.options.mode === 'commit' || this.options.sessionCreated.has(id)) this.deletes.push(id)
        else slots.push(id) // existed before this session: kept until commit
      }
    }
    const pushNew = (id: string, nodes: Record<string, PageNode>) => {
      const last = slots[slots.length - 1]
      if (last && typeof last !== 'string') {
        last.rootIds.push(id)
        Object.assign(last.nodes, nodes)
      } else {
        slots.push({ rootIds: [id], nodes })
      }
    }
    for (let j = 0; j < m; j++) {
      const i = matchOf.get(j)
      if (i !== undefined) {
        if (i >= nextOld) {
          flushUnmatched(i)
          nextOld = i + 1
        }
        this.planUpdate(oldIds[i], items[j])
        slots.push(oldIds[i])
      } else {
        const nodes: Record<string, PageNode> = {}
        const id = this.build(items[j], parentId, nodes)
        if (id) pushNew(id, nodes)
      }
    }
    flushUnmatched(n)
    return slots
  }

  private planChildren(node: PageNode, el: Element): void {
    const items = childItems(el, el.tagName.toLowerCase() === 'pre')
    const slots = this.planList(node.id, node.children, items)
    this.addList(node.id, node.children, slots)
  }

  addList(parentId: string, current: readonly string[], slots: Slot[]): void {
    const unchanged = slots.every((slot) => typeof slot === 'string')
      && sameStrings(slots as string[], current.filter((id) => !this.deletes.includes(id)))
    if (!unchanged) this.lists.push({ parentId, slots })
  }

  // -- updating --------------------------------------------------------------

  private planUpdate(id: string, item: Item): void {
    const node = this.tree.nodes[id]
    if (!node || item.kind === 'comment') return
    const update: NodeUpdate = { nodeId: id }
    const props: Record<string, unknown> = {}
    const setProp = (key: string, value: unknown) => {
      const current = node.props[key]
      const same = typeof value === 'object' && value !== null
        ? JSON.stringify(current ?? {}) === JSON.stringify(value)
        : current === value
      if (!same) props[key] = value
    }
    const setText = (key: string, text: string) => {
      const current = typeof node.props[key] === 'string' ? (node.props[key] as string) : ''
      // The printer collapses whitespace; an untouched value reads back collapsed.
      const collapsed = current.replace(/[^\S\n]+/g, ' ').replace(/^ +| +$/g, '').replace(/ *\n */g, '\n')
      if (collapsed !== text) setProp(key, text)
    }

    if (item.kind === 'text') {
      setText('text', item.text)
    } else {
      const el = item.el
      const names = this.validClassNames(el)
      if (!sameStrings(names, this.classNames(node))) update.classNames = names
      const nextStyles = parseInlineStyle(el.getAttribute('style'))
      const currentStyles = node.inlineStyles ?? {}
      const sameStyles = Object.keys(nextStyles).length === Object.keys(currentStyles).length
        && Object.entries(nextStyles).every(([key, value]) => String(currentStyles[key] ?? '') === value)
      if (!sameStyles) update.inlineStyles = Object.keys(nextStyles).length > 0 ? nextStyles : null

      if (!isEditableModule(node.moduleId)) {
        if (this.opaqueMarkup(node) !== this.itemMarkup(el)) {
          this.warnings.add(`${node.label ?? node.moduleId}: only classes and style apply here — edit its content in Properties.`)
        }
      } else {
        const moduleId: EditableModule = node.moduleId
        const tag = el.tagName.toLowerCase()
        if (moduleId !== 'base.svg') {
          const { attributes, dropped } = harvestAttributes(moduleId, el)
          this.dropWarnings(dropped)
          if (JSON.stringify(storedHtmlAttributes(node)) !== JSON.stringify(attributes)) setProp('htmlAttributes', attributes)
        }
        for (const [key, value] of Object.entries(propsFromAttributes(moduleId, el))) setProp(key, value)
        switch (moduleId) {
          case 'base.text':
            setProp('tag', tag)
            setText('text', elementText(el))
            break
          case 'base.button':
            setText('label', elementText(el))
            break
          case 'base.container':
            if (editableTag(node) !== tag) {
              const next = containerTagProps(tag)
              setProp('tag', next.tag)
              setProp('customTag', next.customTag)
            }
            this.planChildren(node, el)
            break
          case 'base.link':
            if (node.children.length === 0 && isTextOnly(el)) setText('text', elementText(el))
            else this.planChildren(node, el)
            break
          case 'base.image':
            if (el.hasAttribute('alt')) this.warnings.add('Image alt text comes from the Media Library — set it there.')
            break
          case 'base.svg':
            setProp('svg', svgMarkup(el))
            break
        }
      }
    }
    if (Object.keys(props).length > 0) update.props = props
    if (update.props || update.classNames || update.inlineStyles !== undefined) this.updates.push(update)
  }

  // -- creating --------------------------------------------------------------

  private build(item: Item, parentId: string, nodes: Record<string, PageNode>): string | null {
    if (item.kind === 'comment') return null
    let node: PageNode
    if (item.kind === 'text') {
      node = createNode('base.text', { text: item.text, tag: 'none', htmlAttributes: {} })
    } else {
      const el = item.el
      const plan = planElement(el)
      if (plan.kind === 'refused') {
        this.warnings.add(plan.reason)
        return null
      }
      const { attributes, dropped } = plan.moduleId === 'base.svg'
        ? { attributes: {}, dropped: [] }
        : harvestAttributes(plan.moduleId, el)
      this.dropWarnings(dropped)
      node = createNode(plan.moduleId, newNodeProps(plan.moduleId, el, attributes))
      // Class *names*: `insertImportedNodes` links them to registry ids.
      node.classIds = this.validClassNames(el)
      const inline = parseInlineStyle(el.getAttribute('style'))
      if (Object.keys(inline).length > 0) node.inlineStyles = inline
      if (plan.moduleId === 'base.image' && el.hasAttribute('alt')) {
        this.warnings.add('Image alt text comes from the Media Library — set it there.')
      }
      const recurse = (plan.moduleId === 'base.container' && !isVoidTag(plan.tag))
        || (plan.moduleId === 'base.link' && !isTextOnly(el))
      if (recurse) {
        node.children = childItems(el, plan.tag === 'pre')
          .map((child) => this.build(child, node.id, nodes))
          .filter((id): id is string => id !== null)
      }
    }
    node.parentId = parentId
    nodes[node.id] = node
    this.created.push(node.id)
    return node.id
  }
}

/**
 * Plan applying edited source for `nodeId`. For the page root the source is
 * its children; otherwise it stands in for the node in its parent, so extra
 * top-level elements land as siblings.
 */
export function planHtmlEdit(
  tree: NodeTree<PageNode>,
  styleRules: Record<string, StyleRule>,
  nodeId: string,
  text: string,
  options: PlanOptions,
): HtmlEditPlan {
  const planner = new Planner(tree, styleRules, options)
  const items = parseItems(text)
  const node = tree.nodes[nodeId]
  let replacement: string[] = []
  if (node && nodeId === tree.rootNodeId && editsChildren(node)) {
    planner.addList(nodeId, node.children, planner.planList(nodeId, node.children, items))
    replacement = [nodeId]
  } else if (node?.parentId && tree.nodes[node.parentId]) {
    const parent = tree.nodes[node.parentId]
    const spanned = (options.span ?? []).filter((id) => parent.children.includes(id))
    const span = spanned.includes(nodeId) ? spanned : [nodeId]
    const index = Math.min(...span.map((id) => parent.children.indexOf(id)))
    const slots = planner.planList(parent.id, span, items)
    replacement = slots.flatMap((slot) => (typeof slot === 'string' ? [slot] : slot.rootIds))
    const others = parent.children.filter((id) => !span.includes(id))
    const before = parent.children.slice(0, index).filter((id) => !span.includes(id)).length
    planner.addList(parent.id, parent.children, [
      ...others.slice(0, before),
      ...slots,
      ...others.slice(before),
    ])
  }
  return {
    deletes: planner.deletes,
    updates: planner.updates,
    lists: planner.lists,
    warnings: [...planner.warnings],
    created: planner.created,
    replacement,
  }
}

// ---------------------------------------------------------------------------
// Applying
// ---------------------------------------------------------------------------

type ActionState = Pick<
  EditorStore,
  | 'site'
  | 'activeDocument'
  | 'activePageId'
  | 'deleteNodes'
  | 'updateNodeProps'
  | 'setNodeInlineStyles'
  | 'clearNodeInlineStyles'
  | 'createClass'
  | 'addNodeClass'
  | 'removeNodeClass'
  | 'reorderNodeClasses'
  | 'insertImportedNodes'
  | 'moveNode'
>

function liveTree(read: () => ActionState, resolveTree: (state: ActionState) => NodeTree<PageNode> | null) {
  const tree = resolveTree(read())
  if (!tree) throw new Error('[plugin:instatic.code-panels] the open document went away mid-edit')
  return tree
}

/** Make the node's classes exactly `names`, in order, creating unknown classes. */
function applyClasses(
  read: () => ActionState,
  resolveTree: (state: ActionState) => NodeTree<PageNode> | null,
  nodeId: string,
  names: string[],
): void {
  const classIds = () => liveTree(read, resolveTree).nodes[nodeId]?.classIds ?? []
  const wanted = names.map((name) => {
    const existing = Object.values(read().site?.styleRules ?? {}).find((rule) => rule.kind === 'class' && rule.name === name)
    return existing ? existing.id : read().createClass(name).id
  })
  for (const id of classIds()) if (!wanted.includes(id)) read().removeNodeClass(nodeId, id)
  for (const id of wanted) if (!classIds().includes(id)) read().addNodeClass(nodeId, id)
  wanted.forEach((id, index) => {
    const from = classIds().indexOf(id)
    if (from >= 0 && from !== index) read().reorderNodeClasses(nodeId, from, index)
  })
}

/**
 * Run a plan through the store's actions. `resolveTree` finds the open tree in
 * fresh state (actions replace state immutably, so it is re-read after each).
 */
export function applyHtmlEditPlan(
  plan: HtmlEditPlan,
  read: () => ActionState,
  resolveTree: (state: ActionState) => NodeTree<PageNode> | null,
): void {
  if (plan.deletes.length > 0) read().deleteNodes(plan.deletes)

  for (const update of plan.updates) {
    if (update.props) read().updateNodeProps(update.nodeId, update.props)
    if (update.inlineStyles === null) read().clearNodeInlineStyles(update.nodeId)
    else if (update.inlineStyles) {
      const current = liveTree(read, resolveTree).nodes[update.nodeId]?.inlineStyles ?? {}
      const patch: Record<string, string | null> = { ...update.inlineStyles }
      for (const key of Object.keys(current)) if (!(key in patch)) patch[key] = null
      read().setNodeInlineStyles(update.nodeId, patch)
    }
    if (update.classNames) applyClasses(read, resolveTree, update.nodeId, update.classNames)
  }

  for (const { parentId, slots } of plan.lists) {
    let index = 0
    for (const slot of slots) {
      if (typeof slot === 'string') {
        const children = liveTree(read, resolveTree).nodes[parentId]?.children ?? []
        if (children[index] !== slot) read().moveNode(slot, parentId, index)
        index += 1
      } else {
        read().insertImportedNodes(parentId, { nodes: slot.nodes, rootIds: slot.rootIds }, { index })
        index += slot.rootIds.length
      }
    }
  }
}
