import { describe, expect, it } from 'bun:test'
import {
  orderAfterMove,
  orderedPanelIds,
  placementOf,
  type PluginPanelDefaults,
  type WorkspaceLayout,
} from '@site/workspace'

const plugins: PluginPanelDefaults[] = [
  { id: 'acme.code.html', label: 'HTML', placement: 'bottom', showWhen: 'selection', defaultOpen: true },
  { id: 'acme.code.css', label: 'CSS', placement: 'bottom', showWhen: 'selection', defaultOpen: true },
  { id: 'acme.notes', label: 'Notes' },
]

function layout(patch: Partial<WorkspaceLayout> = {}): WorkspaceLayout {
  return { panelPlacements: {}, panelOrder: [], disabledPanels: [], propertiesPanelMode: 'docked', ...patch }
}

describe('workspace model', () => {
  it('places panels at their defaults until the user moves them', () => {
    expect(placementOf(layout(), 'explorer', plugins)).toBe('left')
    expect(placementOf(layout(), 'properties', plugins)).toBe('right')
    expect(placementOf(layout(), 'plugin:acme.code.html', plugins)).toBe('bottom')
    expect(placementOf(layout(), 'plugin:acme.notes', plugins)).toBe('left')
    expect(placementOf(layout({ panelPlacements: { explorer: 'right' } }), 'explorer', plugins)).toBe('right')
    expect(placementOf(layout({ propertiesPanelMode: 'floating' }), 'properties', plugins)).toBe('floating')
  })

  it('ignores placements a panel does not support', () => {
    expect(placementOf(layout({ panelPlacements: { properties: 'bottom' } }), 'properties', plugins)).toBe('right')
  })

  it('orders built-ins first, then plugins, then follows the user order', () => {
    expect(orderedPanelIds(layout(), plugins)).toEqual([
      'explorer', 'framework', 'selectors', 'dependencies', 'agent', 'properties',
      'plugin:acme.code.html', 'plugin:acme.code.css', 'plugin:acme.notes',
    ])
    expect(orderedPanelIds(layout({ panelOrder: ['plugin:acme.notes', 'gone', 'explorer'] }), plugins).slice(0, 3))
      .toEqual(['plugin:acme.notes', 'explorer', 'framework'])
  })

  it('moves a panel before another panel or to the end of a zone', () => {
    const before = orderAfterMove(layout(), plugins, 'plugin:acme.code.css', 'bottom', 'plugin:acme.code.html')
    expect(before.indexOf('plugin:acme.code.css')).toBe(before.indexOf('plugin:acme.code.html') - 1)

    // The end of the bottom zone is right after its last panel.
    const end = orderAfterMove(layout(), plugins, 'explorer', 'bottom', null)
    expect(end.indexOf('explorer')).toBe(end.indexOf('plugin:acme.code.css') + 1)

    // An empty zone appends at the end.
    const empty = orderAfterMove(layout(), plugins, 'explorer', 'floating', null)
    expect(empty.at(-1)).toBe('explorer')
  })
})
