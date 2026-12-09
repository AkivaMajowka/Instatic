/**
 * LeftSidebar — the panel rail and the workspace's left zone.
 *
 * The zone shows every panel placed on the left that is open, stacked. It
 * takes space only while it has something to show (or while a panel drag
 * may land in it). Floating panels and the other zones are hosted by the
 * editor body.
 */
import { useRef, type CSSProperties } from 'react'
import { useEditorStore } from '@site/store/store'
import { PanelRail } from '@site/sidebars/PanelRail'
import { SidebarResizeHandle } from '@admin/shared/SidebarResizeHandle'
import { WorkspaceZone, useHoverZone, useZoneOpen } from '@site/workspace'
import styles from './LeftSidebar.module.css'

interface LeftSidebarProps {
  workspace?: 'site' | 'content' | 'media'
  railOnly?: boolean
  editable?: boolean
  canUseAiChat?: boolean
}

export function LeftSidebar({
  workspace = 'site',
  railOnly = false,
  editable = true,
  canUseAiChat = true,
}: LeftSidebarProps) {
  const sidebarRef = useRef<HTMLElement | null>(null)
  const leftSidebarWidth = useEditorStore((s) => s.leftSidebarWidth)
  const setLeftSidebarWidth = useEditorStore((s) => s.setLeftSidebarWidth)
  const slotRef = useRef<HTMLDivElement | null>(null)
  const zoneOpen = useZoneOpen('left')
  const hover = useHoverZone('left', slotRef)
  // Open on hover: the zone takes no space and slides in over the canvas.
  const hoverMode = !railOnly && zoneOpen && hover.onHover
  const panelExpanded = !railOnly && zoneOpen && !hover.onHover
  const slotShown = panelExpanded || (hoverMode && hover.revealed)
  const style = {
    '--left-sidebar-panel-width': `${panelExpanded ? leftSidebarWidth : 0}px`,
    '--left-sidebar-panel-layout-width': `${panelExpanded || hoverMode ? leftSidebarWidth : 0}px`,
  } as CSSProperties

  return (
    <aside
      ref={sidebarRef}
      className={styles.sidebar}
      data-testid="left-sidebar"
      data-expanded={panelExpanded ? 'true' : 'false'}
      data-rail-only={railOnly ? 'true' : undefined}
      style={style}
    >
      <PanelRail
        workspace={workspace}
        editable={editable}
        canUseAiChat={canUseAiChat}
        railOnly={railOnly}
      />

      {hoverMode && !hover.revealed && (
        <div className={styles.hoverEdge} data-testid="left-zone-hover-edge" aria-hidden="true" {...hover.edgeProps} />
      )}

      <div
        ref={slotRef}
        className={styles.panelSlot}
        data-testid="left-sidebar-zone"
        data-hover={hoverMode ? 'true' : undefined}
        data-revealed={hoverMode ? String(hover.revealed) : undefined}
        inert={slotShown ? undefined : true}
        {...hover.zoneProps}
      >
        <WorkspaceZone zone="left" />
      </div>

      {panelExpanded && (
        <SidebarResizeHandle
          side="left"
          width={leftSidebarWidth}
          targetRef={sidebarRef}
          cssVariable="--left-sidebar-panel-width"
          layoutCssVariable="--left-sidebar-panel-layout-width"
          ariaLabel="Resize left sidebar"
          onResize={setLeftSidebarWidth}
        />
      )}
    </aside>
  )
}
