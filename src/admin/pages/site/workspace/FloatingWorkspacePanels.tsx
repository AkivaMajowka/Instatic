/**
 * Panels placed `'floating'`: each in its own draggable, resizable window
 * over the canvas (position and size persist per panel). Properties floats
 * through its own window and is not hosted here.
 */
import { useEditorStore } from '@site/store/store'
import { PanelResizeHandle, useDraggablePanel, useResizablePanel } from '@admin/shared/FloatingWindow'
import type { FloatingPanelId } from '@admin/state/workspaceLayoutStorage'
import { useWorkspacePanels } from './workspaceContext'
import { WorkspacePanelView } from './WorkspacePanelView'
import type { WorkspacePanelEntry } from './workspacePanels'
import styles from './FloatingWorkspacePanels.module.css'

export function FloatingWorkspacePanels() {
  const entries = useWorkspacePanels()
  const floating = entries.filter((entry) =>
    entry.placement === 'floating' && entry.id !== 'properties' && entry.available && entry.enabled
    && (entry.plugin === null || entry.visible))
  return floating.map((entry) => <FloatingPanelWindow key={entry.id} entry={entry} />)
}

function FloatingPanelWindow({ entry }: { entry: WorkspacePanelEntry }) {
  const leftSidebarWidth = useEditorStore((s) => s.leftSidebarWidth)
  const windowId = entry.id as FloatingPanelId
  const { panelRef, setPanelRef, headerDragProps, panelPositionStyle } = useDraggablePanel(
    windowId,
    () => ({ x: 58, y: 64 }),
  )
  const { panelSizeStyle, resizeHandleProps } = useResizablePanel(
    windowId,
    panelRef,
    () => ({ width: leftSidebarWidth, height: 520 }),
  )
  return (
    <div
      ref={setPanelRef}
      className={styles.window}
      data-testid={`floating-panel-${entry.id}`}
      hidden={!entry.visible}
      inert={entry.visible ? undefined : true}
      style={{ ...panelPositionStyle, ...panelSizeStyle }}
    >
      <div className={styles.mount}>
        <WorkspacePanelView entry={entry} dragHandleProps={headerDragProps} />
      </div>
      {entry.visible && <PanelResizeHandle panelLabel={entry.label} resizeHandleProps={resizeHandleProps} />}
    </div>
  )
}
