/**
 * The editor workspace zones mounted together: panels placed in a zone show
 * there, panels that need a selection open their zone on select and close it
 * on deselect, and the Panel Manager switches panels off everywhere.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { DndContext } from '@dnd-kit/core'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from '@admin/lib/routing'
import { pluginRuntime } from '@core/plugins/runtime'
import type { PluginManifest } from '@core/plugin-sdk'
import { BottomZone } from '@site/sidebars/BottomZone'
import { LeftSidebar } from '@site/sidebars/LeftSidebar'
import { RightSidebar } from '@site/sidebars/RightSidebar'
import { useEditorStore } from '@site/store/store'
import { panelDropTargetAt, usePanelDragStore, usePanelRevealRequests } from '@site/workspace'
import { revealPanel, toggleToolPanelInView } from '@site/workspace/revealPanel'
import { requestPanelReveal } from '@core/plugins/panelReveal'
import '@modules/base'

const manifest: PluginManifest = {
  id: 'acme.code',
  name: 'Code',
  version: '1.0.0',
  apiVersion: 1,
  description: 'Workspace zone test plugin',
  permissions: ['editor.panels'],
  grantedPermissions: ['editor.panels'],
  entrypoints: { editor: 'editor/index.js' },
  resources: [],
  adminPages: [],
}

function store() {
  return useEditorStore.getState()
}

function RevealRequests() {
  usePanelRevealRequests()
  return null
}

function renderWorkspace() {
  // The editor body wraps the zones in a DndContext (Site Explorer reordering).
  return render(
    <MemoryRouter>
      <DndContext>
        <RevealRequests />
        <LeftSidebar workspace="site" />
        <BottomZone />
        <RightSidebar />
      </DndContext>
    </MemoryRouter>,
  )
}

const zonePanels = (zone: string) =>
  document.querySelector(`[data-workspace-zone="${zone}"]`)?.getAttribute('data-visible-panels')

beforeEach(() => {
  pluginRuntime.reset()
  useEditorStore.setState({
    site: null,
    selectedNodeId: null,
    selectedNodeIds: [],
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
    propertiesPanel: { ...store().propertiesPanel, collapsed: false },
    explorerPanelOpen: true,
    selectorsPanelOpen: false,
    frameworkPanelOpen: false,
    dependenciesPanelOpen: false,
    isAgentOpen: false,
  })
  store().createSite('Test')
  for (const [id, label] of [['html', 'HTML'], ['css', 'CSS']] as const) {
    pluginRuntime.registerPanel(manifest, {
      id: `acme.code.${id}`,
      label,
      iconName: 'code',
      placement: 'bottom',
      showWhen: 'selection',
      defaultOpen: true,
      component: () => <p>{label} body</p>,
    })
  }
})

afterEach(() => {
  cleanup()
  pluginRuntime.reset()
})

function selectNewBox(): string {
  const rootId = store().site!.pages[0].rootNodeId
  const id = store().insertNode('base.container', {}, rootId)
  act(() => store().selectNode(id))
  return id
}

describe('workspace zones', () => {
  it('opens the bottom drawer with selection panels on select and closes it on deselect', () => {
    renderWorkspace()
    expect(screen.getByTestId('bottom-zone').hidden).toBe(true)

    selectNewBox()
    expect(screen.getByTestId('bottom-zone').hidden).toBe(false)
    expect(zonePanels('bottom')).toBe('plugin:acme.code.html plugin:acme.code.css')
    expect(screen.getByText('HTML body')).toBeDefined()
    // Properties opens in the right zone for the same selection.
    expect(zonePanels('right')).toBe('properties')

    act(() => store().selectNode(null))
    expect(screen.getByTestId('bottom-zone').hidden).toBe(true)
    expect(screen.queryByText('HTML body')).toBeNull()
  })

  it('switches panels off from the Panel Manager, Properties included', () => {
    renderWorkspace()
    fireEvent.click(screen.getByRole('button', { name: 'Show or hide panels' }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Properties' }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'CSS' }))
    expect(store().disabledPanels).toEqual(['properties', 'plugin:acme.code.css'])

    selectNewBox()
    expect(zonePanels('right')).toBe('')
    expect(screen.getByTestId('right-sidebar').getAttribute('data-expanded')).toBe('false')
    expect(zonePanels('bottom')).toBe('plugin:acme.code.html')
    // A switched-off panel leaves the rail.
    expect(screen.queryByTestId('panel-rail-plugin:acme.code.css')).toBeNull()
  })

  it('keeps a Code-mode panel out of Design mode: no rail button, no zone, no Panel Manager entry', () => {
    pluginRuntime.registerPanel(manifest, {
      id: 'acme.code.js',
      label: 'JS',
      iconName: 'code',
      placement: 'bottom',
      showWhen: 'selection',
      defaultOpen: true,
      modes: ['code'],
      component: () => <p>JS body</p>,
    })
    renderWorkspace()
    selectNewBox()
    expect(screen.queryByTestId('panel-rail-plugin:acme.code.js')).toBeNull()
    expect(zonePanels('bottom')).toBe('plugin:acme.code.html plugin:acme.code.css')
    fireEvent.click(screen.getByRole('button', { name: 'Show or hide panels' }))
    expect(screen.queryByRole('menuitemcheckbox', { name: 'JS' })).toBeNull()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })

    act(() => store().setEditorMode('code'))
    expect(screen.getByTestId('panel-rail-plugin:acme.code.js')).toBeDefined()
    expect(zonePanels('bottom')).toBe('plugin:acme.code.html plugin:acme.code.css plugin:acme.code.js')
  })

  it('opens a hover zone from its edge, over the canvas, and puts it away the moment the pointer leaves', () => {
    renderWorkspace()
    selectNewBox()
    // Open on hover, from the Panel Manager.
    fireEvent.click(screen.getByRole('button', { name: 'Show or hide panels' }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Bottom drawer' }))
    expect(store().hoverZones).toEqual(['bottom'])

    const drawer = screen.getByTestId('bottom-zone')
    expect(drawer.getAttribute('data-hover')).toBe('true')
    expect(drawer.getAttribute('data-revealed')).toBe('false')

    fireEvent.pointerEnter(screen.getByTestId('bottom-zone-hover-edge'))
    expect(drawer.getAttribute('data-revealed')).toBe('true')
    expect(screen.queryByTestId('bottom-zone-hover-edge')).toBeNull()

    fireEvent.pointerEnter(drawer)
    // Focus inside doesn't pin it: leaving puts it away straight away.
    act(() => screen.getAllByRole('button', { name: 'Move HTML panel' })[0].focus())
    fireEvent.pointerLeave(drawer)
    expect(drawer.getAttribute('data-revealed')).toBe('false')
  })

  it('keeps a hover zone while one of its menus is open, and puts it away once the menu closes', () => {
    renderWorkspace()
    selectNewBox()
    act(() => store().setZoneOpensOnHover('bottom', true))
    const drawer = screen.getByTestId('bottom-zone')
    fireEvent.pointerEnter(screen.getByTestId('bottom-zone-hover-edge'))
    fireEvent.pointerEnter(drawer)

    // Open the HTML panel's placement menu (it renders outside the drawer).
    fireEvent.click(screen.getAllByRole('button', { name: 'Move HTML panel' })[0])
    fireEvent.pointerLeave(drawer)
    expect(drawer.getAttribute('data-revealed')).toBe('true')

    // Close the menu; the next pointer move outside puts the drawer away.
    // Picking the current placement just closes the menu.
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Bottom drawer' }))
    expect(screen.queryByRole('menu')).toBeNull()
    act(() => { fireEvent.pointerMove(document.body) })
    expect(drawer.getAttribute('data-revealed')).toBe('false')
  })

  it('reveals a plugin panel on request, and keeps its hover zone until the pointer has been in and left', () => {
    renderWorkspace()
    selectNewBox()
    act(() => store().setZoneOpensOnHover('bottom', true))
    const drawer = screen.getByTestId('bottom-zone')
    expect(drawer.getAttribute('data-revealed')).toBe('false')

    act(() => requestPanelReveal('acme.code.css'))
    expect(drawer.getAttribute('data-revealed')).toBe('true')
    // Moving around elsewhere doesn't hide it…
    act(() => { fireEvent.pointerMove(document.body) })
    expect(drawer.getAttribute('data-revealed')).toBe('true')
    // …visiting it and leaving does.
    fireEvent.pointerEnter(drawer)
    fireEvent.pointerLeave(drawer)
    expect(drawer.getAttribute('data-revealed')).toBe('false')
  })

  it('switches a panel\'s zone to open on hover from its placement menu', () => {
    renderWorkspace()
    selectNewBox()
    const grips = screen.getAllByRole('button', { name: 'Move HTML panel' })
    fireEvent.click(grips[0])
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Open on hover' }))
    expect(store().hoverZones).toEqual(['bottom'])
  })

  it('reorders panels within a zone', () => {
    renderWorkspace()
    selectNewBox()
    act(() => store().movePanel('plugin:acme.code.css', 'bottom', 'plugin:acme.code.html'))
    expect(zonePanels('bottom')).toBe('plugin:acme.code.css plugin:acme.code.html')
  })

  it('resizes panels sharing a zone from the handle between them', () => {
    renderWorkspace()
    selectNewBox()
    const handle = screen.getByRole('separator', { name: 'Resize HTML and CSS' })
    const slot = (id: string) => document.querySelector<HTMLElement>(`[data-workspace-panel="${id}"]`)!
    // happy-dom has no layout: give both panels a width.
    const rect = (width: number) => ({ width, height: 200, top: 0, left: 0, right: width, bottom: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    slot('plugin:acme.code.html').getBoundingClientRect = () => rect(400)
    slot('plugin:acme.code.css').getBoundingClientRect = () => rect(400)

    fireEvent.keyDown(handle, { key: 'ArrowRight' })
    const sizes = store().panelSizes
    expect(sizes['plugin:acme.code.html']).toBeGreaterThan(1)
    expect(sizes['plugin:acme.code.css']).toBeLessThan(1)
    expect(slot('plugin:acme.code.html').style.getPropertyValue('--pane-grow')).toBe(String(sizes['plugin:acme.code.html']))

    // Double-click shares the space equally again.
    fireEvent.doubleClick(handle)
    expect(store().panelSizes).toEqual({})
  })

  it('never resizes on a hover when a drag lost its release', () => {
    renderWorkspace()
    selectNewBox()
    const handle = screen.getByRole('separator', { name: 'Resize HTML and CSS' })
    fireEvent.pointerDown(handle, { pointerId: 1, buttons: 1, clientX: 100 })
    // The release never arrives: the next move has no button pressed.
    fireEvent.pointerMove(handle, { pointerId: 1, buttons: 0, clientX: 400 })
    fireEvent.pointerMove(handle, { pointerId: 1, buttons: 0, clientX: 500 })
    expect(store().panelSizes).toEqual({})
  })

  it('drops a panel drag whose release it never saw (released over the canvas)', () => {
    renderWorkspace()
    selectNewBox()
    const grip = screen.getAllByRole('button', { name: 'Move CSS panel' })[0]!
    fireEvent.pointerDown(grip, { pointerId: 1, button: 0, buttons: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(window, { pointerId: 1, buttons: 1, clientX: 60, clientY: 60 })
    expect(usePanelDragStore.getState().drag?.panelId).toBe('plugin:acme.code.css')
    fireEvent.pointerMove(window, { pointerId: 1, buttons: 0, clientX: 80, clientY: 80 })
    expect(usePanelDragStore.getState().drag).toBeNull()
  })

  it('puts a revealed hover zone away when it has nothing left to show', () => {
    act(() => store().setZoneOpensOnHover('bottom', true))
    renderWorkspace()
    selectNewBox()
    act(() => store().setRevealedZone('bottom'))
    act(() => store().selectNode(null))
    expect(store().revealedZone).toBeNull()
    // The next selection does not slide the drawer in by itself.
    selectNewBox()
    expect(screen.getByTestId('bottom-zone').dataset.revealed).not.toBe('true')
  })

  it('opens a panel from a command into view: hover zone slid in, switched back on', () => {
    act(() => {
      store().setZoneOpensOnHover('left', true)
      store().setPanelEnabled('agent', false)
    })
    renderWorkspace()
    // A plugin's request leaves a panel the user switched off alone…
    expect(revealPanel('agent')).toBe(false)
    expect(store().isAgentOpen).toBe(false)
    // …an explicit user command switches it back on and shows it.
    act(() => { revealPanel('agent', { enable: true }) })
    expect(store().disabledPanels).not.toContain('agent')
    expect(store().isAgentOpen).toBe(true)
    expect(store().revealedZone).toBe('left')
    // Toggling a panel in view closes it; toggling one slid away reveals it.
    act(() => toggleToolPanelInView('agent'))
    expect(store().isAgentOpen).toBe(false)
    act(() => {
      store().openToolPanel('explorer')
      store().setRevealedZone(null)
    })
    act(() => toggleToolPanelInView('explorer'))
    expect(store().explorerPanelOpen).toBe(true)
    expect(store().revealedZone).toBe('left')
  })

  it('refuses a plugin panel with a placement the editor does not know', () => {
    expect(() => pluginRuntime.registerPanel(manifest, {
      id: 'acme.code.top',
      label: 'Top',
      iconName: 'code',
      placement: 'top' as never,
      component: () => null,
    })).toThrow('unknown placement "top"')
  })

  it('reads the drop target under the pointer', () => {
    document.body.innerHTML = `
      <div data-workspace-zone="bottom">
        <div data-workspace-panel="a"></div>
        <div data-workspace-panel="b"></div>
      </div>`
    const zone = document.querySelector<HTMLElement>('[data-workspace-zone]')!
    const [a, b] = document.querySelectorAll<HTMLElement>('[data-workspace-panel]')
    const rect = (left: number) => ({ left, right: left + 100, top: 0, bottom: 100, width: 100, height: 100, x: left, y: 0, toJSON: () => ({}) })
    a.getBoundingClientRect = () => rect(0) as DOMRect
    b.getBoundingClientRect = () => rect(100) as DOMRect
    const root = { elementFromPoint: () => zone } as unknown as Document

    expect(panelDropTargetAt(120, 10, 'x', ['bottom'], root)).toEqual({ zone: 'bottom', beforeId: 'b' })
    expect(panelDropTargetAt(190, 10, 'x', ['bottom'], root)).toEqual({ zone: 'bottom', beforeId: null })
    // The dragged panel itself is skipped, and zones it can't go to refuse.
    expect(panelDropTargetAt(20, 10, 'a', ['bottom'], root)).toEqual({ zone: 'bottom', beforeId: 'b' })
    expect(panelDropTargetAt(20, 10, 'x', ['right'], root)).toBeNull()
  })
})
