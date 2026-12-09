/**
 * The handle between two panels sharing a zone: drag it (or use the arrow
 * keys) to give one panel more room than its neighbour; double-click to share
 * the space equally again. During a drag only the two panels' flex weights on
 * the page change; the store — and the saved layout — get them on release.
 */
import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useEditorStore } from '@site/store/store'
import styles from './WorkspaceZone.module.css'

/** Narrowest a panel may be squeezed by a pane handle, in pixels. */
const MIN_PANE_PX = 120
const KEYBOARD_STEP_PX = 24

interface PaneHandleProps {
  /** Panel before the handle (left, or above). */
  beforeId: string
  /** Panel after the handle (right, or below). */
  afterId: string
  /** Side-by-side panels (bottom drawer) resize horizontally. */
  horizontal: boolean
  label: string
}

interface PaneDrag {
  start: number
  beforePx: number
  afterPx: number
  totalWeight: number
}

function slotFor(handle: HTMLElement, id: string): HTMLElement | null {
  const siblings = handle.parentElement ? [...handle.parentElement.children] : []
  const slot = siblings.find((el) => el instanceof HTMLElement && el.dataset.workspacePanel === id)
  return slot instanceof HTMLElement ? slot : null
}

export function PaneHandle({ beforeId, afterId, horizontal, label }: PaneHandleProps) {
  const sizes = useEditorStore((s) => s.panelSizes)
  const setPanelSizes = useEditorStore((s) => s.setPanelSizes)
  const dragRef = useRef<PaneDrag | null>(null)
  // The weights last applied during a drag, kept if the release never arrives.
  const liveWeightsRef = useRef<Record<string, number> | null>(null)
  const beforeWeight = sizes[beforeId] ?? 1
  const afterWeight = sizes[afterId] ?? 1

  const measure = (handle: HTMLElement) => {
    const before = slotFor(handle, beforeId)
    const after = slotFor(handle, afterId)
    if (!before || !after) return null
    const size = (el: HTMLElement) => (horizontal ? el.getBoundingClientRect().width : el.getBoundingClientRect().height)
    return { before, after, beforePx: size(before), afterPx: size(after) }
  }

  /** Weights for a split of the two panels' combined pixels at `beforePx`. */
  const weightsAt = (beforePx: number, totalPx: number, totalWeight: number) => {
    // Two short panels can't both keep the full minimum: split what's there.
    const min = Math.min(MIN_PANE_PX, totalPx / 2)
    const clamped = Math.min(Math.max(beforePx, min), totalPx - min)
    const beforeShare = totalPx > 0 ? clamped / totalPx : 0.5
    return { [beforeId]: beforeShare * totalWeight, [afterId]: (1 - beforeShare) * totalWeight }
  }

  const applyLive = (handle: HTMLElement, weights: Record<string, number>) => {
    liveWeightsRef.current = weights
    slotFor(handle, beforeId)?.style.setProperty('--pane-grow', String(weights[beforeId]))
    slotFor(handle, afterId)?.style.setProperty('--pane-grow', String(weights[afterId]))
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const m = measure(event.currentTarget)
    if (!m) return
    dragRef.current = {
      start: horizontal ? event.clientX : event.clientY,
      beforePx: m.beforePx,
      afterPx: m.afterPx,
      totalWeight: beforeWeight + afterWeight,
    }
    liveWeightsRef.current = null
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  const weightsForPointer = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current!
    const delta = (horizontal ? event.clientX : event.clientY) - drag.start
    return weightsAt(drag.beforePx + delta, drag.beforePx + drag.afterPx, drag.totalWeight)
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    // No button pressed: the release went missing — end the drag here rather
    // than letting a hover resize the panes.
    if (event.buttons === 0) {
      dropDrag()
      return
    }
    applyLive(event.currentTarget, weightsForPointer(event))
  }

  /** End a drag where it was last dragged to (the release never arrived). */
  const dropDrag = () => {
    if (!dragRef.current) return
    dragRef.current = null
    if (liveWeightsRef.current) setPanelSizes(liveWeightsRef.current)
    liveWeightsRef.current = null
  }

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    const weights = weightsForPointer(event)
    dragRef.current = null
    setPanelSizes(weights)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const back = horizontal ? 'ArrowLeft' : 'ArrowUp'
    const forward = horizontal ? 'ArrowRight' : 'ArrowDown'
    if (event.key !== back && event.key !== forward) return
    const m = measure(event.currentTarget)
    if (!m) return
    event.preventDefault()
    const step = event.key === forward ? KEYBOARD_STEP_PX : -KEYBOARD_STEP_PX
    setPanelSizes(weightsAt(m.beforePx + step, m.beforePx + m.afterPx, beforeWeight + afterWeight))
  }

  const total = beforeWeight + afterWeight
  return (
    <div
      role="separator"
      aria-orientation={horizontal ? 'vertical' : 'horizontal'}
      aria-label={label}
      aria-valuenow={Math.round((beforeWeight / total) * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      tabIndex={0}
      className={styles.paneHandle}
      data-pane-handle=""
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={dropDrag}
      onKeyDown={onKeyDown}
      onDoubleClick={() => setPanelSizes({ [beforeId]: 1, [afterId]: 1 })}
    />
  )
}
