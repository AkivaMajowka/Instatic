/**
 * Which class the CSS view edits, shared by every view of the plugin — so
 * ⌘-clicking a class in the HTML panel opens it in the CSS panel even when
 * they are separate panels in different zones.
 */
import { useSyncExternalStore } from 'react'
import type { PageNode } from '@core/page-tree'
import { activeTree, selectedNode } from './activeTree'
import { CSS_PANEL_ID, editorState, revealPanel } from './editorApi'

let pickedRuleId: string | null = null
const listeners = new Set<() => void>()

export function setPickedRuleId(next: string | null): void {
  if (next === pickedRuleId) return
  pickedRuleId = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const read = () => pickedRuleId

export function usePickedRuleId(): string | null {
  return useSyncExternalStore(subscribe, read, read)
}

/**
 * Open the class named `className` in the CSS view. The HTML view shows the
 * selected element's whole subtree, so the class may sit on a descendant:
 * that element is selected first (the CSS view edits the selection's
 * classes). Returns whether any element in the subtree has the class.
 */
export function pickClassByName(className: string): boolean {
  const state = editorState()
  const tree = activeTree(state)
  const root = selectedNode(state)
  if (!tree || !root) return false
  const ruleIdOf = (node: PageNode) => node.classIds.find((id) => {
    const rule = state.site?.styleRules[id]
    return rule?.kind === 'class' && rule.name === className
  })
  // Breadth-first from the selection: the selection itself, then the nearest descendant.
  const queue: PageNode[] = [root]
  while (queue.length > 0) {
    const node = queue.shift()!
    const ruleId = ruleIdOf(node)
    if (ruleId) {
      if (node.id !== root.id) state.selectNode(node.id)
      setPickedRuleId(ruleId)
      revealPanel(CSS_PANEL_ID)
      return true
    }
    for (const childId of node.children) {
      const child = tree.nodes[childId]
      if (child) queue.push(child)
    }
  }
  return false
}
