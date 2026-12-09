/**
 * Drag a panel by its header grip into another zone, or to another spot in
 * its own zone. While a drag is live every zone shows as a drop target (an
 * empty zone opens as a placeholder), the target zone highlights, and a marker
 * shows where the panel will land; releasing moves it.
 *
 * Plain pointer events rather than the editor body's dnd-kit context, so a
 * panel drag can never be mistaken for a Site Explorer row drag.
 */
import { create } from 'zustand'
import { useEditorStore } from '@site/store/store'
import type { PanelPlacement, PanelZone } from './workspaceModel'

export interface PanelDropTarget {
  zone: PanelZone
  /** Land before this panel, or at the end of the zone when null. */
  beforeId: string | null
}

export interface PanelDrag {
  panelId: string
  label: string
  placements: readonly PanelPlacement[]
  x: number
  y: number
  target: PanelDropTarget | null
}

export const usePanelDragStore = create<{ drag: PanelDrag | null }>(() => ({ drag: null }))

/** Pointer travel before a press on the grip becomes a drag (a shorter press is a click). */
const DRAG_THRESHOLD_PX = 4

/** The zone and insertion point under the pointer. */
export function panelDropTargetAt(
  x: number,
  y: number,
  panelId: string,
  placements: readonly PanelPlacement[],
  root: Document = document,
): PanelDropTarget | null {
  const zoneElement = root.elementFromPoint(x, y)?.closest<HTMLElement>('[data-workspace-zone]')
  const zone = zoneElement?.dataset.workspaceZone as PanelZone | undefined
  if (!zoneElement || !zone || !placements.includes(zone)) return null
  const horizontal = zone === 'bottom'
  const slots = [...zoneElement.querySelectorAll<HTMLElement>('[data-workspace-panel]')]
    .filter((slot) => slot.dataset.workspacePanel !== panelId && !slot.hidden)
  for (const slot of slots) {
    const rect = slot.getBoundingClientRect()
    const middle = horizontal ? rect.left + rect.width / 2 : rect.top + rect.height / 2
    if ((horizontal ? x : y) < middle) return { zone, beforeId: slot.dataset.workspacePanel ?? null }
  }
  return { zone, beforeId: null }
}

/**
 * Pointer-down handler for a panel's header grip. A press that travels past
 * the threshold starts a drag; one that doesn't stays a click (the grip's
 * placement menu). Escape cancels a drag.
 */
export function startPanelGripPress(
  event: React.PointerEvent<HTMLElement>,
  panel: { id: string; label: string; placements: readonly PanelPlacement[] },
): void {
  if (event.button !== 0) return
  // No text selection under the drag. Capture keeps the release with us even
  // over the canvas iframe, whose events never reach this window.
  event.preventDefault()
  const grip = event.currentTarget
  const pointerId = event.pointerId
  grip.setPointerCapture?.(pointerId)
  const startX = event.clientX
  const startY = event.clientY
  let dragging = false

  const onMove = (move: PointerEvent) => {
    // The release happened where we couldn't see it: drop the drag.
    if (move.buttons === 0) {
      finish(false)
      return
    }
    if (!dragging) {
      if (Math.hypot(move.clientX - startX, move.clientY - startY) < DRAG_THRESHOLD_PX) return
      dragging = true
    }
    move.preventDefault()
    usePanelDragStore.setState({
      drag: {
        panelId: panel.id,
        label: panel.label,
        placements: panel.placements,
        x: move.clientX,
        y: move.clientY,
        target: panelDropTargetAt(move.clientX, move.clientY, panel.id, panel.placements),
      },
    })
  }
  const finish = (commit: boolean) => {
    if (grip.hasPointerCapture?.(pointerId)) grip.releasePointerCapture(pointerId)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    window.removeEventListener('keydown', onKey)
    const target = usePanelDragStore.getState().drag?.target ?? null
    usePanelDragStore.setState({ drag: null })
    if (commit && dragging && target) useEditorStore.getState().movePanel(panel.id, target.zone, target.beforeId)
  }
  const onUp = () => finish(true)
  const onCancel = () => finish(false)
  const onKey = (key: KeyboardEvent) => {
    if (key.key === 'Escape') finish(false)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
  window.addEventListener('keydown', onKey)
}
