/**
 * The selected element's classes as chips, plus "+" (⌘↵) to add one; a
 * chip shows a small × on hover (or focus) to take the class off. On an
 * editor with workspace zones they sit in the CSS panel header, right after
 * the title; elsewhere at the top of the CSS view.
 */
import { useEditorStore } from '@instatic/host-hooks'
import { styleRuleSelector } from '@core/page-tree'
import { selectedNode } from './activeTree'
import { openCommandBar } from './CommandBar'
import { editorState } from './editorApi'
import { setPickedRuleId, usePickedRuleId } from './pickedRule'
import { SideScroll } from './SideScroll'

/** The class the CSS view edits: the picked one if the element has it, else its first. */
export function editedRuleId(classIds: string[], picked: string | null): string | null {
  return picked && classIds.includes(picked) ? picked : classIds[0] ?? null
}

export function SelectorChips({ inHeader = false }: { inHeader?: boolean }) {
  const node = useEditorStore(selectedNode)
  const site = useEditorStore((s) => s.site)
  const picked = usePickedRuleId()
  if (!node || !site) return null
  const classIds = node.classIds.filter((id) => site.styleRules[id])
  const ruleId = editedRuleId(classIds, picked)
  return (
    <SideScroll className={inHeader ? 'icp-bar icp-header-bar' : 'icp-bar'} label="Selectors">
      {classIds.map((id) => {
        const selector = styleRuleSelector(site.styleRules[id])
        return (
          <span key={id} className="icp-chip-wrap" data-active={id === ruleId ? 'true' : undefined}>
            <button
              type="button"
              className="icp-chip"
              aria-pressed={id === ruleId}
              onClick={() => setPickedRuleId(id)}
            >
              {selector}
            </button>
            <button
              type="button"
              className="icp-chip-remove"
              aria-label={`Remove ${selector} from the element`}
              onClick={() => editorState().removeNodeClass(node.id, id)}
            >
              ×
            </button>
          </span>
        )
      })}
      <button
        type="button"
        className="icp-icon-button"
        aria-label="Add selector (⌘↵)"
        title="Add selector (⌘↵)"
        onClick={() => openCommandBar('selector')}
      >
        +
      </button>
    </SideScroll>
  )
}

/** Header controls of the CSS panel on editors with workspace zones. */
export function CssPanelHeader() {
  return <SelectorChips inHeader />
}
