import { afterEach, describe, expect, it } from 'bun:test'
import type { EditorPluginApi, PluginCanvasOverlay, PluginEditorPanel } from '@core/plugin-sdk'
import * as plugin from './index'
import { CommandBar } from './CommandBar'
import { inDesignMode, supportsWorkspaceZones } from './workspaceSupport'

function fakeApi(placements?: readonly string[]) {
  const panels: PluginEditorPanel[] = []
  const overlays: PluginCanvasOverlay[] = []
  const commands: string[] = []
  const api = {
    editor: {
      panels: { register: (panel: PluginEditorPanel) => panels.push(panel), ...(placements ? { placements } : {}) },
      canvas: { registerOverlay: (overlay: PluginCanvasOverlay) => overlays.push(overlay) },
      commands: { register: (command: { id: string }) => commands.push(command.id) },
    },
  } as unknown as EditorPluginApi
  return { api, panels, overlays, commands }
}

afterEach(() => plugin.deactivate())

describe('editor mode', () => {
  it('is Design only on an editor that has modes and is in Design mode', () => {
    expect(inDesignMode({ editorMode: 'design' })).toBe(true)
    expect(inDesignMode({ editorMode: 'code' })).toBe(false)
    expect(inDesignMode({})).toBe(false)
  })
})

describe('workspace zones support', () => {
  it('detects an editor with a bottom zone', () => {
    expect(supportsWorkspaceZones(fakeApi(['left', 'right', 'bottom', 'floating']).api)).toBe(true)
    expect(supportsWorkspaceZones(fakeApi(['left', 'floating']).api)).toBe(false)
    expect(supportsWorkspaceZones(fakeApi().api)).toBe(false)
  })

  it('registers HTML, CSS and JS as bottom-drawer selection panels on an editor with zones', () => {
    const { api, panels, overlays, commands } = fakeApi(['left', 'right', 'bottom', 'floating'])
    plugin.activate(api)
    expect(panels.map((panel) => panel.id)).toEqual([
      'instatic.code-panels.html', 'instatic.code-panels.css', 'instatic.code-panels.js',
    ])
    expect(panels.every((panel) => {
      const fields = panel as PluginEditorPanel & { placement?: string; showWhen?: string; defaultOpen?: boolean; modes?: string[] }
      return fields.placement === 'bottom' && fields.showWhen === 'selection' && fields.defaultOpen === true
        && fields.modes?.join() === 'code'
    })).toBe(true)
    // The editor's Panel Manager replaces the plugin's own switches; only
    // selection and command-bar commands are added.
    expect(overlays[0].component).toBe(CommandBar)
    expect(commands.some((id) => id.startsWith('instatic.code-panels.toggle-'))).toBe(false)
    expect(commands).toContain('instatic.code-panels.wrap-section')
    expect(commands).toContain('instatic.code-panels.insert')
  })

  it('registers the combined Code panel on an older editor', () => {
    const { api, panels, commands } = fakeApi()
    plugin.activate(api)
    expect(panels.map((panel) => panel.id)).toEqual(['instatic.code-panels.code'])
    expect(commands).toContain('instatic.code-panels.toggle-visual-panel')
  })
})
