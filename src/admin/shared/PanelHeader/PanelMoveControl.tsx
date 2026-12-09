/**
 * PanelMoveControl — the grip at the start of a workspace panel's header.
 *
 * Drag it to move the panel to another zone (or another spot in its zone);
 * click it (or press Enter) for a menu of placements: left sidebar, right
 * sidebar, bottom drawer, floating. The drag itself is the host's job
 * (`onGripPointerDown`); this control only starts it.
 */
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckIcon } from 'pixel-art-icons/icons/check'
import { MoveIcon } from 'pixel-art-icons/icons/move'
import { Button } from '@ui/components/Button'
import { ContextMenu, ContextMenuItem, ContextMenuSeparator } from '@ui/components/ContextMenu'
import type { PanelPlacement } from '@admin/state/workspaceLayoutStorage'
import styles from './PanelMoveControl.module.css'

const PANEL_PLACEMENT_LABELS: Record<PanelPlacement, string> = {
  left: 'Left sidebar',
  right: 'Right sidebar',
  bottom: 'Bottom drawer',
  floating: 'Floating',
}

export interface PanelDock {
  /** Where the panel sits now. */
  placement: PanelPlacement
  /** Placements this panel supports, in menu order. */
  placements: readonly PanelPlacement[]
  onMove: (placement: PanelPlacement) => void
  /** Pointer-down on the grip: the host starts a drag between zones. */
  onGripPointerDown?: (event: React.PointerEvent<HTMLElement>) => void
  /**
   * Whether the panel's zone opens on hover (absent for floating panels):
   * the menu offers to switch it.
   */
  opensOnHover?: boolean
  onToggleOpensOnHover?: () => void
}

interface PanelMoveControlProps {
  panelLabel: string
  dock: PanelDock
}

export function PanelMoveControl({ panelLabel, dock }: PanelMoveControlProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  return (
    <>
      <Button
        ref={triggerRef}
        variant="ghost"
        size="xs"
        iconOnly
        className={styles.grip}
        aria-label={`Move ${panelLabel} panel`}
        aria-haspopup="menu"
        aria-expanded={open}
        tooltip="Drag to move, or click for placements"
        data-testid="panel-move-control"
        onPointerDown={(event) => {
          // Keep the floating window's header drag from claiming this press.
          event.stopPropagation()
          dock.onGripPointerDown?.(event)
        }}
        onClick={() => setOpen((current) => !current)}
      >
        <MoveIcon size={12} aria-hidden="true" />
      </Button>
      {open && createPortal(
        <ContextMenu
          ariaLabel={`Move ${panelLabel} panel`}
          onClose={() => setOpen(false)}
          anchorRef={triggerRef}
          side="bottom"
          align="start"
          width={180}
          zIndex={10000}
        >
          {dock.placements.map((placement) => (
            <ContextMenuItem
              key={placement}
              aria-checked={placement === dock.placement}
              role="menuitemradio"
              onClick={() => {
                setOpen(false)
                if (placement !== dock.placement) dock.onMove(placement)
              }}
            >
              <span className={styles.check} aria-hidden="true">
                {placement === dock.placement && <CheckIcon size={12} />}
              </span>
              <span>{PANEL_PLACEMENT_LABELS[placement]}</span>
            </ContextMenuItem>
          ))}
          {dock.opensOnHover !== undefined && dock.onToggleOpensOnHover && (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem
                role="menuitemcheckbox"
                aria-checked={dock.opensOnHover}
                onClick={() => {
                  setOpen(false)
                  dock.onToggleOpensOnHover?.()
                }}
              >
                <span className={styles.check} aria-hidden="true">
                  {dock.opensOnHover && <CheckIcon size={12} />}
                </span>
                <span>Open on hover</span>
              </ContextMenuItem>
            </>
          )}
        </ContextMenu>,
        document.body,
      )}
    </>
  )
}
