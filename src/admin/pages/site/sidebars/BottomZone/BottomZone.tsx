/**
 * BottomZone — the workspace's bottom drawer, below the canvas. Panels placed
 * here sit side by side (a code-first builder puts HTML, CSS and JS here).
 * The drawer takes space only while one of its panels is showing, so panels
 * that need a selection open it on select and close it on deselect.
 *
 * Height is dragged (or set with the keyboard) on the top edge. During a drag
 * only `--bottom-zone-height` changes; the store — and the persisted layout —
 * get the final height on release.
 */
import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { useEditorStore } from '@site/store/store'
import {
  BOTTOM_ZONE_MAX_HEIGHT,
  BOTTOM_ZONE_MIN_HEIGHT,
  clampBottomZoneHeight,
} from '@admin/state/workspaceLayout'
import { WorkspaceZone, useHoverZone, useZoneOpen } from '@site/workspace'
import styles from './BottomZone.module.css'

const KEYBOARD_STEP = 16

export function BottomZone() {
  const open = useZoneOpen('bottom')
  const height = useEditorStore((s) => s.bottomZoneHeight)
  const setHeight = useEditorStore((s) => s.setBottomZoneHeight)
  const zoneRef = useRef<HTMLElement | null>(null)
  const handleRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null)
  const liveHeightRef = useRef(height)
  const hover = useHoverZone('bottom', zoneRef)
  // Open on hover: the drawer overlays the canvas bottom, slid out until revealed.
  const hoverMode = open && hover.onHover

  useEffect(() => {
    liveHeightRef.current = height
  }, [height])

  const applyLiveHeight = (next: number) => {
    const clamped = clampBottomZoneHeight(next)
    liveHeightRef.current = clamped
    zoneRef.current?.style.setProperty('--bottom-zone-height', `${clamped}px`)
    handleRef.current?.setAttribute('aria-valuenow', String(clamped))
    return clamped
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragRef.current = { startY: event.clientY, startHeight: liveHeightRef.current }
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    // No button pressed: the release went missing — end the drag here rather
    // than letting a hover resize the drawer.
    if (event.buttons === 0) {
      dropDrag()
      return
    }
    applyLiveHeight(drag.startHeight + drag.startY - event.clientY)
  }

  /** End a drag at the last dragged height (the release never arrived). */
  const dropDrag = () => {
    if (!dragRef.current) return
    dragRef.current = null
    setHeight(liveHeightRef.current)
  }

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    setHeight(applyLiveHeight(drag.startHeight + drag.startY - event.clientY))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = event.key === 'ArrowUp' ? liveHeightRef.current + KEYBOARD_STEP
      : event.key === 'ArrowDown' ? liveHeightRef.current - KEYBOARD_STEP
        : event.key === 'Home' ? BOTTOM_ZONE_MIN_HEIGHT
          : event.key === 'End' ? BOTTOM_ZONE_MAX_HEIGHT
            : null
    if (next === null) return
    event.preventDefault()
    setHeight(applyLiveHeight(next))
  }

  return (
    <>
    {hoverMode && !hover.revealed && (
      <div className={styles.hoverEdge} data-testid="bottom-zone-hover-edge" aria-hidden="true" {...hover.edgeProps} />
    )}
    <section
      ref={zoneRef}
      className={styles.drawer}
      data-testid="bottom-zone"
      data-open={open ? 'true' : 'false'}
      data-hover={hoverMode ? 'true' : undefined}
      data-revealed={hoverMode ? String(hover.revealed) : undefined}
      aria-label="Bottom drawer"
      hidden={!open}
      inert={hoverMode && !hover.revealed ? true : undefined}
      style={{ '--bottom-zone-height': `${height}px` } as CSSProperties}
      {...hover.zoneProps}
    >
      <div
        ref={handleRef}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize bottom drawer"
        aria-valuenow={height}
        aria-valuemin={BOTTOM_ZONE_MIN_HEIGHT}
        aria-valuemax={BOTTOM_ZONE_MAX_HEIGHT}
        tabIndex={0}
        className={styles.handle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={dropDrag}
        onKeyDown={onKeyDown}
      />
      <WorkspaceZone zone="bottom" />
    </section>
    </>
  )
}
