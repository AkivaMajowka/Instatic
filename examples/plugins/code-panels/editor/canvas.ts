/**
 * Read live geometry from the canvas iframes.
 *
 * Every canvas frame (one per viewport in design view, one resizable frame in
 * live view) is a same-origin iframe whose `<body>` carries
 * `data-breakpoint-id`. Measurements are taken inside the frame, in the
 * frame's own CSS pixels, so canvas zoom never leaks into a media query.
 */
import { useEffect, useState } from 'react'

export function canvasDocuments(root: Document = document): Document[] {
  const docs: Document[] = []
  for (const frame of root.querySelectorAll('iframe')) {
    try {
      const doc = frame.contentDocument
      if (doc?.body?.hasAttribute('data-breakpoint-id')) docs.push(doc)
    } catch (_err) {
      // Cross-origin frames (plugin module sandboxes) are never canvas frames.
    }
  }
  return docs
}

/** The frame for the active viewport, falling back to the first visible frame. */
export function activeCanvasDocument(activeBreakpointId: string, root: Document = document): Document | null {
  const docs = canvasDocuments(root)
  return (
    docs.find((doc) => doc.body.getAttribute('data-breakpoint-id') === activeBreakpointId)
    ?? docs.find((doc) => (doc.defaultView?.innerWidth ?? 0) > 0)
    ?? null
  )
}

const PREVIEW_STYLE_ID = 'instatic-code-panels-preview'

/**
 * Show `css` on every canvas frame until the returned cleanup runs — a hover
 * preview. The style goes last in the frame so it wins over the rule it
 * previews, exactly as the saved rule would replace it.
 */
export function showCanvasPreview(css: string, root: Document = document): () => void {
  const styles: HTMLStyleElement[] = []
  for (const doc of canvasDocuments(root)) {
    doc.getElementById(PREVIEW_STYLE_ID)?.remove()
    const style = doc.createElement('style')
    style.id = PREVIEW_STYLE_ID
    style.textContent = css
    ;(doc.body ?? doc.head).appendChild(style)
    styles.push(style)
  }
  return () => {
    for (const style of styles) style.remove()
  }
}

export function findCanvasElement(doc: Document, nodeId: string): Element | null {
  return doc.querySelector(`[data-node-id="${CSS.escape(nodeId)}"]`)
}

/**
 * The canvas viewport width — what `@media (width …)` evaluates against, and
 * the number the canvas's own width badge shows. That is the window's
 * `innerWidth`, scrollbar included; `documentElement.clientWidth` leaves the
 * scrollbar out and read 16px short on a scrolling page.
 */
export function canvasViewportWidth(doc: Document): number {
  return Math.round(doc.defaultView?.innerWidth || doc.documentElement.clientWidth || 0)
}

export interface ContainerMeasure {
  width: number
  /** `container`: an ancestor already declares `container-type`; `parent`: the direct parent. */
  source: 'container' | 'parent'
}

/**
 * The inline size a `@container` query on `element` would see: the nearest
 * ancestor that is a query container, or the parent (which `:has(> &)` turns
 * into one).
 */
export function measureContainer(element: Element): ContainerMeasure | null {
  const view = element.ownerDocument.defaultView
  for (let node = element.parentElement; node; node = node.parentElement) {
    const type = view?.getComputedStyle(node).containerType
    if (type && type !== 'normal') return { width: contentInlineSize(node), source: 'container' }
  }
  const parent = element.parentElement
  return parent ? { width: contentInlineSize(parent), source: 'parent' } : null
}

/**
 * The inline size a container query compares against: the content box, i.e.
 * inside padding, border and scrollbar (`clientWidth` minus padding) — not
 * the element's outer box.
 */
export function contentInlineSize(element: Element): number {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element)
  const padding = style ? (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0) : 0
  return Math.max(0, Math.round(element.clientWidth - padding))
}

export interface CanvasMeasures {
  viewportWidth: number | null
  container: ContainerMeasure | null
}

/**
 * Live canvas measurements, re-read every animation frame while mounted
 * (state only changes when a number changes). Polling covers every resize
 * source uniformly: live-view drag handles, viewport switches, frame
 * remounts and layout changes inside the page.
 */
export function useCanvasMeasures(activeBreakpointId: string, nodeId: string | null): CanvasMeasures {
  const [measures, setMeasures] = useState<CanvasMeasures>({ viewportWidth: null, container: null })

  useEffect(() => {
    let frame = 0
    const tick = () => {
      const doc = activeCanvasDocument(activeBreakpointId)
      const element = doc && nodeId ? findCanvasElement(doc, nodeId) : null
      const next: CanvasMeasures = {
        viewportWidth: doc ? canvasViewportWidth(doc) : null,
        container: element ? measureContainer(element) : null,
      }
      setMeasures((prev) =>
        prev.viewportWidth === next.viewportWidth
        && prev.container?.width === next.container?.width
        && prev.container?.source === next.container?.source
          ? prev
          : next,
      )
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [activeBreakpointId, nodeId])

  return measures
}
