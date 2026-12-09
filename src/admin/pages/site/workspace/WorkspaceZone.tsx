/**
 * One workspace zone: the panels placed there, stacked top to bottom in a
 * sidebar or side by side in the bottom drawer, sharing its space equally.
 *
 * Built-in panels stay mounted (hidden) while closed so they keep their state;
 * plugin panels mount only while showing. During a panel drag the zone is a
 * drop target: a marker shows where the panel will land, and an empty zone
 * shows a placeholder.
 */
import { Fragment } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@ui/cn'
import { useEditorStore } from '@site/store/store'
import { PaneHandle } from './PaneHandle'
import { usePanelDragStore } from './panelDrag'
import { useWorkspacePanels } from './workspaceContext'
import { WorkspacePanelView } from './WorkspacePanelView'
import type { PanelZone } from './workspaceModel'
import styles from './WorkspaceZone.module.css'

const ZONE_LABELS: Record<PanelZone, string> = {
  left: 'Left sidebar panels',
  right: 'Right sidebar panels',
  bottom: 'Bottom drawer panels',
}

export function WorkspaceZone({ zone }: { zone: PanelZone }) {
  const entries = useWorkspacePanels()
  const sizes = useEditorStore((s) => s.panelSizes)
  const drag = usePanelDragStore((s) => s.drag)
  const members = entries.filter((entry) =>
    entry.placement === zone && entry.available && entry.enabled && (entry.plugin === null || entry.visible))
  const visibleCount = members.filter((entry) => entry.visible && entry.id !== drag?.panelId).length
  const droppable = drag?.placements.includes(zone) ?? false
  const target = drag?.target?.zone === zone ? drag.target : null

  return (
    <div
      className={cn(styles.zone, zone === 'bottom' ? styles.row : styles.column)}
      data-workspace-zone={zone}
      data-drop-target={target ? 'true' : undefined}
      data-visible-panels={members.filter((entry) => entry.visible).map((entry) => entry.id).join(' ')}
      aria-label={ZONE_LABELS[zone]}
      role="group"
    >
      {members.map((entry, index) => {
        // A pane handle sits between each visible panel and the visible one before it.
        const previous = entry.visible ? members.slice(0, index).findLast((member) => member.visible) : undefined
        return (
          <Fragment key={entry.id}>
            {previous && (
              <PaneHandle
                beforeId={previous.id}
                afterId={entry.id}
                horizontal={zone === 'bottom'}
                label={`Resize ${previous.label} and ${entry.label}`}
              />
            )}
            <div
              className={styles.slot}
              data-workspace-panel={entry.id}
              data-drop-before={target?.beforeId === entry.id ? 'true' : undefined}
              data-dragging={drag?.panelId === entry.id ? 'true' : undefined}
              hidden={!entry.visible}
              inert={entry.visible ? undefined : true}
              style={{ '--pane-grow': sizes[entry.id] ?? 1 } as React.CSSProperties}
            >
              <WorkspacePanelView entry={entry} />
            </div>
          </Fragment>
        )
      })}
      {droppable && (
        <div
          className={styles.dropEnd}
          data-active={target && target.beforeId === null ? 'true' : undefined}
          data-empty={visibleCount === 0 ? 'true' : undefined}
          aria-hidden="true"
        >
          {visibleCount === 0 && 'Drop panel here'}
        </div>
      )}
    </div>
  )
}

/** Follows the pointer during a panel drag. */
export function PanelDragLayer() {
  const drag = usePanelDragStore((s) => s.drag)
  if (!drag) return null
  return createPortal(
    <div
      className={styles.ghost}
      style={{ '--drag-x': `${drag.x}px`, '--drag-y': `${drag.y}px` } as React.CSSProperties}
      aria-hidden="true"
    >
      {drag.label}
    </div>,
    document.body,
  )
}
