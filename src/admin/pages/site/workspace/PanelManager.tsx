/**
 * Panel Manager — one switch per workspace panel. A panel switched off is
 * gone everywhere (its rail button too) until switched back on; switching
 * Properties off means selecting an element never opens it. Below, each zone
 * can be set to open on hover (see `useHoverZone`), and a quiet last item
 * puts the current mode's panels back where that mode starts.
 */
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckIcon } from 'pixel-art-icons/icons/check'
import { LayoutSolidIcon } from 'pixel-art-icons/icons/layout-solid'
import { Button } from '@ui/components/Button'
import { ContextMenu, ContextMenuItem, ContextMenuSeparator } from '@ui/components/ContextMenu'
import { useEditorStore } from '@site/store/store'
import { usePluginPanels, useWorkspacePanels } from './workspaceContext'
import { knownPanelIds, PANEL_ZONES, type PanelZone } from './workspaceModel'
import styles from './PanelManager.module.css'

const ZONE_LABELS: Record<PanelZone, string> = {
  left: 'Left sidebar',
  right: 'Right sidebar',
  bottom: 'Bottom drawer',
}

export function PanelManagerButton() {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  // A stable list (built-ins, then plugin panels), whatever the layout order.
  const known: string[] = knownPanelIds(usePluginPanels())
  const entries = useWorkspacePanels()
    .filter((entry) => entry.available)
    .sort((a, b) => known.indexOf(a.id) - known.indexOf(b.id))
  const setPanelEnabled = useEditorStore((s) => s.setPanelEnabled)
  const hoverZones = useEditorStore((s) => s.hoverZones)
  const setZoneOpensOnHover = useEditorStore((s) => s.setZoneOpensOnHover)
  const codeMode = useEditorStore((s) => s.editorMode === 'code')
  const resetModeLayout = useEditorStore((s) => s.resetModeLayout)
  return (
    <>
      <Button
        ref={triggerRef}
        variant="ghost"
        size="md"
        iconOnly
        active={open}
        aria-label="Show or hide panels"
        aria-haspopup="menu"
        aria-expanded={open}
        tooltip="Show or hide panels"
        data-testid="panel-manager-button"
        onClick={() => setOpen((current) => !current)}
      >
        <LayoutSolidIcon size={16} aria-hidden="true" />
      </Button>
      {open && createPortal(
        <ContextMenu
          ariaLabel="Panels"
          onClose={() => setOpen(false)}
          anchorRef={triggerRef}
          side="right"
          align="end"
          width={220}
          zIndex={10000}
        >
          <div className={styles.heading}>Panels</div>
          {entries.map((entry) => (
            <ContextMenuItem
              key={entry.id}
              role="menuitemcheckbox"
              aria-checked={entry.enabled}
              onClick={() => setPanelEnabled(entry.id, !entry.enabled)}
            >
              <span className={styles.check} aria-hidden="true">
                {entry.enabled && <CheckIcon size={12} />}
              </span>
              <span>{entry.label}</span>
            </ContextMenuItem>
          ))}
          <ContextMenuSeparator />
          <div className={styles.heading}>Open on hover</div>
          {PANEL_ZONES.map((zone) => {
            const on = hoverZones.includes(zone)
            return (
              <ContextMenuItem
                key={zone}
                role="menuitemcheckbox"
                aria-checked={on}
                onClick={() => setZoneOpensOnHover(zone, !on)}
              >
                <span className={styles.check} aria-hidden="true">
                  {on && <CheckIcon size={12} />}
                </span>
                <span>{ZONE_LABELS[zone]}</span>
              </ContextMenuItem>
            )
          })}
          <ContextMenuSeparator />
          <ContextMenuItem
            className={styles.reset}
            onClick={() => {
              resetModeLayout()
              setOpen(false)
            }}
          >
            {codeMode ? 'Reset Code layout' : 'Reset layout'}
          </ContextMenuItem>
        </ContextMenu>,
        document.body,
      )}
    </>
  )
}
