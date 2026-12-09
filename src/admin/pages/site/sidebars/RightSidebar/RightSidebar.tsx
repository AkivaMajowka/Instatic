/**
 * RightSidebar — the workspace's right zone. Properties sits here by default
 * (and on phones always), and any other panel can be stacked with it. The
 * sidebar takes space only while one of its panels is showing — for
 * Properties, while something is selected.
 */
import { useRef, type CSSProperties } from 'react'
import { useEditorStore } from '@site/store/store'
import { SidebarResizeHandle } from '@admin/shared/SidebarResizeHandle'
import { WorkspaceZone, useHoverZone, useZoneOpen } from '@site/workspace'
import styles from './RightSidebar.module.css'

export function RightSidebar() {
  const sidebarRef = useRef<HTMLElement | null>(null)
  const width = useEditorStore((s) => s.propertiesPanel.width)
  const setPropertiesPanel = useEditorStore((s) => s.setPropertiesPanel)
  const slotRef = useRef<HTMLDivElement | null>(null)
  const zoneOpen = useZoneOpen('right')
  const hover = useHoverZone('right', slotRef)
  // Open on hover: the zone takes no space and slides in over the canvas.
  const hoverMode = zoneOpen && hover.onHover
  const expanded = zoneOpen && !hover.onHover
  const slotShown = expanded || (hoverMode && hover.revealed)

  const style = {
    '--right-sidebar-panel-width': `${expanded ? width : 0}px`,
    '--right-sidebar-panel-layout-width': `${width}px`,
  } as CSSProperties

  return (
    <aside
      ref={sidebarRef}
      className={styles.sidebar}
      data-testid="right-sidebar"
      data-expanded={expanded ? 'true' : 'false'}
      data-hover={hoverMode ? 'true' : undefined}
      style={style}
    >
      {expanded && (
        <SidebarResizeHandle
          side="right"
          width={width}
          targetRef={sidebarRef}
          cssVariable="--right-sidebar-panel-width"
          layoutCssVariable="--right-sidebar-panel-layout-width"
          ariaLabel="Resize right sidebar"
          onResize={(next) => setPropertiesPanel({ width: next })}
        />
      )}

      {hoverMode && !hover.revealed && (
        <div className={styles.hoverEdge} data-testid="right-zone-hover-edge" aria-hidden="true" {...hover.edgeProps} />
      )}

      <div
        ref={slotRef}
        className={styles.panelSlot}
        data-testid="right-sidebar-panel-slot"
        data-revealed={hoverMode ? String(hover.revealed) : undefined}
        inert={slotShown ? undefined : true}
        {...hover.zoneProps}
      >
        <WorkspaceZone zone="right" />
      </div>
    </aside>
  )
}
