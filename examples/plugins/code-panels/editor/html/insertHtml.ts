/**
 * Insert markup next to (or inside) the selected element — the ⌘I insert
 * bar. It reuses the HTML view's machinery: print the element, add the new
 * markup to that source, and reconcile it back, so new elements are built,
 * classes linked by name and the whole insert goes through the editor's
 * normal actions. The first new element is selected.
 */
import { activeTree } from '../activeTree'
import { activeCanvasDocument, findCanvasElement } from '../canvas'
import { editorState } from '../editorApi'
import { applyHtmlEditPlan, markupProblem, onlyAdds, planHtmlEdit } from './editHtml'
import { editsChildren } from './htmlModel'
import { nodeSource } from './treeSource'

export type InsertPlace = 'after' | 'inside'

export interface InsertOutcome {
  ok: boolean
  /** Why nothing was inserted, or what was refused. */
  message?: string
}

/** Markup with `html` added inside the printed element, before its closing tag. */
function withChild(source: string, html: string): string | null {
  const close = source.lastIndexOf('</')
  if (close < 0) return null
  return `${source.slice(0, close)}${html}${source.slice(close)}`
}

export function insertHtmlAtSelection(html: string, place: InsertPlace): InsertOutcome {
  const problem = markupProblem(html)
  if (problem) return { ok: false, message: problem }
  const state = editorState()
  const tree = activeTree(state)
  if (!tree || !state.site) return { ok: false, message: 'Open a page first.' }
  const selected = state.selectedNodeId && tree.nodes[state.selectedNodeId] ? tree.nodes[state.selectedNodeId] : null
  const target = selected ?? tree.nodes[tree.rootNodeId]
  const doc = activeCanvasDocument(state.activeBreakpointId)
  const renderedElement = (id: string) => (doc ? findCanvasElement(doc, id) : null)
  const source = nodeSource(target.id, { tree, styleRules: state.site.styleRules, renderedElement })

  // The page root prints its children, so appending after its source puts the
  // markup inside it; elsewhere "inside" needs an element that holds children.
  const atRoot = target.id === tree.rootNodeId
  const inside = place === 'inside' && !atRoot && editsChildren(target)
  const next = atRoot || !inside ? `${source}\n${html}` : withChild(source, html)
  if (next === null) return { ok: false, message: 'This element can’t hold other elements.' }

  const plan = planHtmlEdit(tree, state.site.styleRules, target.id, next, {
    mode: 'commit',
    sessionCreated: new Set(),
    renderedElement,
  })
  if (plan.created.length === 0) return { ok: false, message: plan.warnings[0] ?? 'Nothing to insert.' }
  if (!onlyAdds(plan, tree)) {
    return { ok: false, message: 'Inserting here would also change this element. Select a simpler element, or use the HTML view.' }
  }
  const before = new Set(Object.keys(tree.nodes))
  applyHtmlEditPlan(plan, editorState, activeTree)

  // Select the first new top-level element.
  const after = activeTree(editorState())
  const parentId = atRoot || inside ? target.id : target.parentId
  const firstNew = parentId ? after?.nodes[parentId]?.children.find((id) => !before.has(id)) : undefined
  if (firstNew) editorState().selectNode(firstNew)
  return { ok: true, message: plan.warnings.length > 0 ? plan.warnings.join(' · ') : undefined }
}
