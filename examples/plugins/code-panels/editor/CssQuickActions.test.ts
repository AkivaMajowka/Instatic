import { describe, expect, it } from 'bun:test'
import { menuPlacement } from './CssQuickActions'

const viewport = { width: 1440, height: 900 }

describe('menuPlacement', () => {
  it('opens below when every option fits there', () => {
    const place = menuPlacement({ left: 300, top: 200, bottom: 220 }, 10, viewport)
    expect(place.side).toBe('below')
    expect(place.style).toMatchObject({ '--menu-y': '222px', '--menu-max-h': '670px' })
  })

  it('opens above, as tall as the room there, when the button sits near the bottom', () => {
    // A strip in the bottom drawer: 60px below, 800px above.
    const place = menuPlacement({ left: 300, top: 820, bottom: 840 }, 12, viewport)
    expect(place.side).toBe('above')
    expect(place.style).toMatchObject({ '--menu-bottom': '82px', '--menu-max-h': '810px' })
  })

  it('stays inside the window horizontally', () => {
    const place = menuPlacement({ left: 1400, top: 200, bottom: 220 }, 4, viewport)
    expect(place.style).toMatchObject({ '--menu-x': `${1440 - 180 - 8}px` })
  })
})
