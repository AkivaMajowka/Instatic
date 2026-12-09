/**
 * CanvasLiveSurface — loading state parity with the design canvas.
 *
 * While the page (or the site's breakpoints) are still hydrating, the live
 * surface must show the same shared `CanvasFrameSkeleton` the design canvas's
 * `CanvasTransformLayer` renders for a null page — not an empty state that
 * reads like "nothing to show".
 */

import { afterEach, describe, expect, it } from 'bun:test'
import React from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { CanvasLiveSurface } from '@site/canvas/CanvasLiveSurface'

afterEach(cleanup)

describe('CanvasLiveSurface — loading skeleton', () => {
  it('renders the shared frame skeleton while the page is hydrating', () => {
    const { container, getByTestId } = render(
      <CanvasLiveSurface page={null} activeBreakpoint={null} />,
    )

    expect(getByTestId('canvas-live-loading-frame')).toBeDefined()
    // The shared skeleton announces itself as a busy status region.
    expect(getByTestId('canvas-frame-skeleton-live').getAttribute('aria-busy')).toBe('true')
    expect(container.textContent).not.toContain('No page selected')
  })

  it('keys the skeleton to the active breakpoint when only the page is pending', () => {
    const { getByTestId } = render(
      <CanvasLiveSurface
        page={null}
        activeBreakpoint={{ id: 'desktop', label: 'Desktop', width: 1440, icon: 'monitor' }}
      />,
    )

    expect(getByTestId('canvas-frame-skeleton-desktop')).toBeDefined()
  })
})

describe('CanvasLiveSurface — width model', () => {
  it('keeps the resize handles outside the page viewport, so the shown width is what @media sees', () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1086 })
    try {
      const { getByTestId } = render(
        <CanvasLiveSurface
          page={null}
          activeBreakpoint={{ id: 'desktop', label: 'Desktop', width: 1440, icon: 'monitor' }}
        />,
      )
      const frame = getByTestId('canvas-live-loading-frame')
      // 1086px of room: two 8px handles + a 1070px viewport.
      expect(frame.style.getPropertyValue('--live-layout-width')).toBe('1070px')
      expect(frame.style.getPropertyValue('--live-width')).toBe('1086px')
    } finally {
      // clientWidth normally lives on Element.prototype: drop the stub again.
      if (original) Object.defineProperty(HTMLElement.prototype, 'clientWidth', original)
      else Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
    }
  })
})

describe('CanvasLiveSurface — fill the space', () => {
  it('double-clicking a resize handle widens the frame to all the room there is', async () => {
    const { useEditorStore } = await import('@site/store/store')
    const { makeNode, makePage, makeSite } = await import('../fixtures')
    const root = makeNode({ id: 'root', moduleId: 'base.body', children: [] })
    const page = makePage({ id: 'page-1', rootNodeId: 'root', nodes: { root } })
    useEditorStore.setState({ site: makeSite({ pages: [page] }), activePageId: 'page-1' } as Parameters<typeof useEditorStore.setState>[0])
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1216 })
    try {
      const { getByTestId } = render(
        <CanvasLiveSurface
          page={page}
          activeBreakpoint={{ id: 'tablet', label: 'Tablet', width: 768, icon: 'tablet' }}
        />,
      )
      const badge = () => getByTestId('canvas-live-surface').textContent ?? ''
      expect(badge()).toContain('768px')
      fireEvent.doubleClick(getByTestId('canvas-live-resize-right'))
      // 1216px of room minus the two 8px handles.
      expect(badge()).toContain('1200px')
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, 'clientWidth', original)
      else Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
    }
  })
})
