/**
 * The editor's Design and Code modes: each keeps its own panel layout, Code
 * starts from its own preset, style edits ignore breakpoints and custom
 * contexts in Code mode, and plugin panels can belong to one mode.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { pluginRuntime } from '@core/plugins/runtime'
import { invalidPluginPanelOptions, type PluginManifest } from '@core/plugin-sdk'
import { useEditorStore } from '@site/store/store'
import {
  selectEditingBreakpointId,
  selectStyleConditionId,
  selectStyleContextId,
} from '@site/store/useActiveStyleTarget'
import {
  restoreStoredSiteEditorLayout,
  selectSiteLayoutState,
  writeSiteEditorLayout,
} from '@site/layout/siteEditorLayoutPersistence'
import { readWorkspaceLayout } from '@admin/state/workspaceLayoutStorage'
import { workspacePanelEntries } from '@site/workspace'

const manifest: PluginManifest = {
  id: 'acme.code',
  name: 'Code',
  version: '1.0.0',
  apiVersion: 1,
  description: 'Editor mode test plugin',
  permissions: ['editor.panels'],
  grantedPermissions: ['editor.panels'],
  entrypoints: { editor: 'editor/index.js' },
  resources: [],
  adminPages: [],
}

const access = { editable: true, canUseAiChat: true, canSaveSite: true }

function store() {
  return useEditorStore.getState()
}

beforeEach(() => {
  pluginRuntime.reset()
  localStorage.clear()
  useEditorStore.setState({
    site: null,
    editorMode: 'design',
    modeLayouts: {},
    panelPlacements: {},
    panelOrder: [],
    disabledPanels: [],
    pluginPanelOpen: {},
    panelSizes: {},
    hoverZones: [],
    revealedZone: null,
    propertiesPanelMode: 'docked',
    explorerPanelOpen: true,
    selectorsPanelOpen: false,
    frameworkPanelOpen: false,
    dependenciesPanelOpen: false,
    isAgentOpen: false,
    activeBreakpointId: 'desktop',
    activeConditionId: null,
  })
  store().createSite('Test')
})

afterEach(() => {
  pluginRuntime.reset()
  localStorage.clear()
})

describe('editor modes', () => {
  it('starts Code mode from its preset and gives each mode back its own layout', () => {
    store().setZoneOpensOnHover('left', true)
    store().setPanelEnabled('framework', false)

    store().setEditorMode('code')
    expect(store().editorMode).toBe('code')
    expect(store().panelPlacements).toEqual({ explorer: 'right' })
    expect(store().panelOrder).toEqual(['explorer', 'properties'])
    expect(store().hoverZones).toEqual([])
    expect(store().disabledPanels).toEqual([])
    expect(store().modeLayouts.design?.hoverZones).toEqual(['left'])

    store().movePanel('selectors', 'bottom')
    store().setEditorMode('design')
    expect(store().hoverZones).toEqual(['left'])
    expect(store().disabledPanels).toEqual(['framework'])
    expect(store().panelPlacements).toEqual({})
    expect(store().modeLayouts.design).toBeUndefined()

    // Code mode comes back as the user left it, not as the preset.
    store().setEditorMode('code')
    expect(store().panelPlacements).toEqual({ explorer: 'right', selectors: 'bottom' })
  })

  it('resets only the current mode to where it starts', () => {
    store().setZoneOpensOnHover('left', true)
    store().setEditorMode('code')
    store().movePanel('selectors', 'bottom')
    store().setPanelEnabled('properties', false)

    store().resetModeLayout()
    expect(store().editorMode).toBe('code')
    expect(store().panelPlacements).toEqual({ explorer: 'right' })
    expect(store().disabledPanels).toEqual([])
    // Design keeps its own arrangement.
    expect(store().modeLayouts.design?.hoverZones).toEqual(['left'])
  })

  it('persists the mode and the layout the other mode left behind', () => {
    store().setZoneOpensOnHover('bottom', true)
    store().setEditorMode('code')
    writeSiteEditorLayout(selectSiteLayoutState(store()))

    const stored = readWorkspaceLayout('site')
    expect(stored.editorMode).toBe('code')
    expect(stored.panelPlacements).toEqual({ explorer: 'right' })
    expect(stored.modeLayouts?.design?.hoverZones).toEqual(['bottom'])

    useEditorStore.setState({ editorMode: 'design', modeLayouts: {}, panelPlacements: {} })
    restoreStoredSiteEditorLayout(useEditorStore, stored)
    expect(store().editorMode).toBe('code')
    expect(store().panelPlacements).toEqual({ explorer: 'right' })
    store().setEditorMode('design')
    expect(store().hoverZones).toEqual(['bottom'])
  })

  it('edits base styles and props in Code mode, whatever the breakpoint or context', () => {
    const conditionId = 'cond-print'
    useEditorStore.setState((draft) => {
      draft.site!.conditions = [{ id: conditionId, label: 'Print', condition: { kind: 'media', query: 'print' } }]
      draft.activeBreakpointId = 'tablet'
    })
    expect(selectStyleContextId(store())).toBe('tablet')
    expect(selectEditingBreakpointId(store())).toBe('tablet')
    store().setActiveConditionId(conditionId)
    expect(selectStyleConditionId(store())).toBe(conditionId)

    store().setEditorMode('code')
    expect(store().activeConditionId).toBeNull()
    store().setActiveConditionId(conditionId)
    expect(selectStyleConditionId(store())).toBeNull()
    expect(selectStyleContextId(store())).toBeNull()
    expect(selectEditingBreakpointId(store())).toBe('desktop')
    // The canvas still previews the picked width.
    expect(store().activeBreakpointId).toBe('tablet')
  })

  it('shows a plugin panel only in the modes it belongs to', () => {
    pluginRuntime.registerPanel(manifest, {
      id: 'acme.code.css',
      label: 'CSS',
      iconName: 'code',
      placement: 'bottom',
      defaultOpen: true,
      modes: ['code'],
      component: () => null,
    })
    pluginRuntime.registerPanel(manifest, {
      id: 'acme.code.notes',
      label: 'Notes',
      iconName: 'code',
      defaultOpen: true,
      component: () => null,
    })
    const entry = (id: string) =>
      workspacePanelEntries(store(), pluginRuntime.getPanels(), access).find((panel) => panel.id === id)!

    expect(entry('plugin:acme.code.css')).toMatchObject({ available: false, visible: false })
    expect(entry('plugin:acme.code.notes')).toMatchObject({ available: true, visible: true })
    store().setEditorMode('code')
    expect(entry('plugin:acme.code.css')).toMatchObject({ available: true, visible: true })
    expect(entry('plugin:acme.code.notes')).toMatchObject({ available: true, visible: true })
  })

  it('refuses panel modes the editor does not know', () => {
    expect(invalidPluginPanelOptions({ id: 'acme.a', modes: ['code'] })).toBeNull()
    expect(invalidPluginPanelOptions({ id: 'acme.a', modes: [] })).toContain('invalid modes')
    expect(invalidPluginPanelOptions({ id: 'acme.a', modes: ['dev' as never] })).toContain('invalid modes')
    expect(() => pluginRuntime.registerPanel(manifest, {
      id: 'acme.code.bad',
      label: 'Bad',
      iconName: 'code',
      modes: ['dev' as never],
      component: () => null,
    })).toThrow('invalid modes')
  })
})
