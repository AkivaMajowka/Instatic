/**
 * Open-on-hover for a workspace zone.
 *
 * A zone set to open on hover takes no space. While it has panels to show, a
 * thin strip along its edge (`edgeProps`) slides the zone in over the canvas,
 * and it slides away the moment the pointer leaves it (`zoneProps`). The one
 * exception is while one of its menus is open (menus render outside the zone)
 * or a panel drag is on: then it goes as soon as that ends, unless the
 * pointer came back. Clicking into the canvas (the window loses focus to the
 * canvas iframe) also puts it away, and so does the zone emptying.
 */
import { useEffect, useRef, type RefObject } from 'react'
import { useEditorStore } from '@site/store/store'
import { usePanelDragStore } from './panelDrag'
import { useZoneOpen } from './workspaceContext'
import type { PanelPlacement, PanelZone } from './workspaceModel'

export interface HoverZone {
  /** The zone is set to open on hover. */
  onHover: boolean
  /** The zone is slid in. */
  revealed: boolean
  /** For the edge strip. */
  edgeProps: { onPointerEnter: () => void }
  /** For the zone element itself. */
  zoneProps: {
    onPointerEnter: () => void
    onPointerLeave: () => void
  }
}

export function useHoverZone(zone: PanelZone, zoneRef: RefObject<HTMLElement | null>): HoverZone {
  const onHover = useEditorStore((s) => s.hoverZones.includes(zone))
  const shown = useEditorStore((s) => s.revealedZone === zone)
  const setRevealedZone = useEditorStore((s) => s.setRevealedZone)
  const dragging = usePanelDragStore((s) => Boolean(s.drag?.placements.includes(zone)))
  const open = useZoneOpen(zone)
  const pointerInsideRef = useRef(false)
  const waitRef = useRef<(() => void) | null>(null)

  const hide = () => {
    if (useEditorStore.getState().revealedZone === zone) setRevealedZone(null)
  }

  const held = () => {
    const element = zoneRef.current
    // An open popup's trigger — not any `aria-expanded` (tree rows use it too).
    const menuOpen = Boolean(element?.querySelector('[aria-haspopup]:not([aria-haspopup="false"])[aria-expanded="true"]'))
    return menuOpen || usePanelDragStore.getState().drag !== null
  }

  const stopWaiting = () => {
    waitRef.current?.()
    waitRef.current = null
  }

  /** A menu or drag holds the zone open: hide once it lets go, if the pointer is still away. */
  const hideWhenReleased = () => {
    stopWaiting()
    const check = () => {
      if (pointerInsideRef.current) {
        stopWaiting()
        return
      }
      if (held()) return
      stopWaiting()
      hide()
    }
    // A menu closes on a click or a key; a drag ends on release.
    const events = ['pointermove', 'pointerup', 'keyup'] as const
    for (const type of events) document.addEventListener(type, check, true)
    const unsubscribe = usePanelDragStore.subscribe(check)
    waitRef.current = () => {
      for (const type of events) document.removeEventListener(type, check, true)
      unsubscribe()
    }
  }

  // A zone with nothing left to show is not revealed: otherwise it would
  // slide in on its own the next time a panel appears (a selection panel on
  // the next selection), and a reveal of a panel that can't show yet (a
  // selection panel with nothing selected) would linger the same way.
  useEffect(() => {
    if (shown && !open) setRevealedZone(null)
  }, [shown, open, setRevealedZone])

  // Clicking into the canvas moves focus into its iframe: the window blurs.
  useEffect(() => {
    if (!onHover || !shown) return
    const onWindowBlur = () => {
      pointerInsideRef.current = false
      if (useEditorStore.getState().revealedZone === zone) setRevealedZone(null)
    }
    window.addEventListener('blur', onWindowBlur)
    return () => window.removeEventListener('blur', onWindowBlur)
  }, [onHover, shown, zone, setRevealedZone])

  useEffect(() => () => {
    waitRef.current?.()
    waitRef.current = null
  }, [])

  return {
    onHover,
    revealed: onHover && (shown || dragging),
    edgeProps: {
      onPointerEnter: () => setRevealedZone(zone),
    },
    zoneProps: {
      onPointerEnter: () => {
        pointerInsideRef.current = true
        stopWaiting()
      },
      onPointerLeave: () => {
        pointerInsideRef.current = false
        if (!onHover) return
        if (held()) hideWhenReleased()
        else hide()
      },
    },
  }
}

/** The "Open on hover" option of a panel's placement menu, for the zone it sits in. */
export function useDockHoverOption(placement: PanelPlacement): { opensOnHover?: boolean; onToggleOpensOnHover?: () => void } {
  const zone = placement === 'floating' ? null : placement
  const opensOnHover = useEditorStore((s) => (zone ? s.hoverZones.includes(zone) : false))
  const setZoneOpensOnHover = useEditorStore((s) => s.setZoneOpensOnHover)
  if (!zone) return {}
  return { opensOnHover, onToggleOpensOnHover: () => setZoneOpensOnHover(zone, !opensOnHover) }
}
