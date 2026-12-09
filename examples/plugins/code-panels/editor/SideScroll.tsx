/**
 * A one-row toolbar that never wraps: when its buttons don't fit it scrolls
 * sideways, and a plain vertical mouse wheel over it scrolls it sideways too
 * (trackpads already scroll horizontally).
 */
import { useEffect, useRef, type ReactNode } from 'react'

interface SideScrollProps {
  className: string
  label: string
  children: ReactNode
}

export function SideScroll({ className, label, children }: SideScrollProps) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      if (event.deltaX !== 0 || event.deltaY === 0) return
      if (element.scrollWidth <= element.clientWidth) return
      element.scrollLeft += event.deltaY
      event.preventDefault()
    }
    // Non-passive so the page behind doesn't scroll as well.
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])
  return (
    <div ref={ref} className={className} role="toolbar" aria-label={label}>
      {children}
    </div>
  )
}
