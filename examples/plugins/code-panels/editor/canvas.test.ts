import { describe, expect, it } from 'bun:test'
import { canvasViewportWidth, contentInlineSize, showCanvasPreview } from './canvas'

describe('canvasViewportWidth', () => {
  it('measures the viewport the way media queries do, scrollbar included', () => {
    // A scrolling page: the layout viewport is 1086px, the content box 1070px.
    const doc = {
      defaultView: { innerWidth: 1086 },
      documentElement: { clientWidth: 1070 },
    } as unknown as Document
    expect(canvasViewportWidth(doc)).toBe(1086)
  })
})

describe('contentInlineSize', () => {
  it('measures a container the way container queries do: inside its padding', () => {
    // A 600px-wide client box with 20px + 30px padding has a 550px content box.
    const el = {
      clientWidth: 600,
      ownerDocument: {
        defaultView: { getComputedStyle: () => ({ paddingLeft: '20px', paddingRight: '30px' }) },
      },
    } as unknown as Element
    expect(contentInlineSize(el)).toBe(550)
  })
})

describe('showCanvasPreview', () => {
  it('adds the preview CSS last in every canvas frame and removes it again', () => {
    // A canvas frame's document, reached through a stand-in admin document.
    const frame = document.implementation.createHTMLDocument('frame')
    frame.body.setAttribute('data-breakpoint-id', 'desktop')
    const root = { querySelectorAll: () => [{ contentDocument: frame }] } as unknown as Document

    const stop = showCanvasPreview('.card { display: flex; }', root)
    const style = frame.getElementById('instatic-code-panels-preview')
    expect(style?.textContent).toBe('.card { display: flex; }')
    expect(frame.body.lastElementChild).toBe(style)
    stop()
    expect(frame.getElementById('instatic-code-panels-preview')).toBeNull()
  })
})
