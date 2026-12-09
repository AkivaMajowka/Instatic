/**
 * Resolve the tree open in the canvas (a page or a Visual Component) from
 * editor state. Plugins must not import the host's store modules — bundling
 * them would create a second, disconnected store — so this mirrors the
 * host's `getActiveTree` over the public state shape.
 */
import type { NodeTree, PageNode } from '@core/page-tree'
import type { EditorStore } from '@site/store/types'

type TreeState = Pick<EditorStore, 'site' | 'activeDocument' | 'activePageId'>

export function activeTree(state: TreeState): NodeTree<PageNode> | null {
  if (!state.site) return null
  const doc = state.activeDocument
  if (doc?.kind === 'visualComponent') {
    const vc = state.site.visualComponents?.find((candidate) => candidate.id === doc.vcId)
    return vc ? (vc.tree as NodeTree<PageNode>) : null
  }
  return state.site.pages.find((page) => page.id === state.activePageId) ?? null
}

export function selectedNode(
  state: TreeState & Pick<EditorStore, 'selectedNodeId'>,
): PageNode | null {
  const id = state.selectedNodeId
  if (!id) return null
  return activeTree(state)?.nodes[id] ?? null
}
