/**
 * The Code panel mounted the way the host mounts it: activated through the
 * plugin runtime, rendered by `PluginEditorPanel` (which supplies the plugin
 * context and permission checks), editing the real editor store.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { EditorView } from 'codemirror'
import { CompletionContext } from '@codemirror/autocomplete'
import { EditorState } from '@codemirror/state'
import type { PluginManifest } from '@core/plugin-sdk'
import { activateEditorPlugin, pluginRuntime } from '@core/plugins/runtime'
import { PluginEditorPanel } from '@site/panels/PluginEditorPanel'
import { PluginCanvasOverlayLayer } from '@site/canvas/PluginCanvasOverlayLayer'
import { useEditorStore } from '@site/store/store'
import '@modules/base/index'
import { cssCompletion, htmlClassCompletion } from './authoring/extensions'
import * as plugin from './index'
import { resetPreferencesCache } from './preferences'

const manifest: PluginManifest = {
  id: 'instatic.code-panels',
  name: 'Code Panels',
  version: '0.10.1',
  apiVersion: 1,
  description: 'test',
  permissions: ['editor.code', 'editor.panels', 'editor.canvas', 'editor.commands', 'editor.store.read', 'editor.store.write'],
  grantedPermissions: ['editor.code', 'editor.panels', 'editor.canvas', 'editor.commands', 'editor.store.read', 'editor.store.write'],
  entrypoints: { editor: 'editor/index.js' },
  resources: [],
  adminPages: [],
}

const PANEL_ID = 'instatic.code-panels.code'

function store() {
  return useEditorStore.getState()
}

function editorView(): EditorView {
  const content = document.querySelector('.cm-content')
  if (!(content instanceof HTMLElement)) throw new Error('Code editor not mounted')
  const view = EditorView.findFromDOM(content)
  if (!view) throw new Error('No EditorView for the code editor')
  return view
}

function replaceDoc(view: EditorView, text: string) {
  act(() => {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
  })
}

beforeEach(async () => {
  localStorage.clear()
  resetPreferencesCache()
  pluginRuntime.reset()
  useEditorStore.setState({ site: null, selectedNodeId: null, selectedNodeIds: [], activeClassId: null })
  store().createSite('Test')
  await activateEditorPlugin(manifest, plugin)
})

afterEach(() => {
  cleanup()
  plugin.deactivate()
  pluginRuntime.reset()
})

function selectNewBox(): string {
  const rootId = store().site!.pages[0].rootNodeId
  const id = store().insertNode('base.container', {}, rootId)
  act(() => store().selectNode(id))
  return id
}

describe('Code panel', () => {
  it('registers a Code panel and asks for a selection first', () => {
    expect(pluginRuntime.getPanel(PANEL_ID)?.label).toBe('Code')
    render(<PluginEditorPanel panelId={PANEL_ID} />)
    expect(screen.getByText('Nothing selected')).toBeDefined()
  })

  it('adds a class and applies nested CSS live as you type, keeping shorthands', async () => {
    const nodeId = selectNewBox()
    render(
      <>
        <PluginCanvasOverlayLayer />
        <PluginEditorPanel panelId={PANEL_ID} />
      </>,
    )
    expect(screen.getByText(/No class yet/)).toBeDefined()

    // "+" opens the selector bar, like Etch's "Add Selector".
    fireEvent.click(screen.getByRole('button', { name: 'Add selector (⌘↵)' }))
    const input = await screen.findByRole('combobox', { name: 'Class name' })
    fireEvent.change(input, { target: { value: 'card' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    const card = Object.values(store().site!.styleRules).find((rule) => rule.name === 'card')!
    expect(store().site!.pages[0].nodes[nodeId].classIds).toContain(card.id)

    await waitFor(() => expect(editorView().state.doc.toString()).toBe('.card {\n}'))
    replaceDoc(editorView(), `.card {
  background: tomato;
  @media (width >= to-rem(768px)) {
    gap: 1rem;
  }
  &:hover {
    color: red;
  }
}`)

    // No Apply step: the edit lands after the typing pause.
    await waitFor(() => expect(store().site!.styleRules[card.id].styles).toEqual({ background: 'tomato' }))
    const stored = store().site!.styleRules[card.id]
    const [conditionId] = Object.keys(stored.contextStyles)
    expect(store().site!.conditions?.find((c) => c.id === conditionId)?.condition)
      .toEqual({ kind: 'media', query: '(width >= 48rem)' })
    expect(Object.values(store().site!.styleRules).some((rule) => rule.selector === '.card:hover')).toBe(true)
    expect(screen.queryByRole('button', { name: /Apply/ })).toBeNull()
  })

  it('keeps the author\'s text, comments included, after a live apply', async () => {
    selectNewBox()
    const card = store().createClass('card', { display: 'grid' })
    store().addNodeClass(store().selectedNodeId!, card.id)
    render(<PluginEditorPanel panelId={PANEL_ID} />)
    await waitFor(() => expect(editorView().state.doc.toString()).toContain('display: grid'))

    const authored = '.card {\n  /* # Layout */\n  display: flex;\n  gap: to-rem(16px);\n}'
    replaceDoc(editorView(), authored)
    await waitFor(() => expect(store().site!.styleRules[card.id].styles).toEqual({ display: 'flex', gap: '1rem' }))
    expect(editorView().state.doc.toString()).toBe(authored)
    // No chrome while all is well: messages only appear when something is wrong.
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  })

  it('never deletes an existing rule mid-typing, but removes it on blur when it was deleted from the text', async () => {
    selectNewBox()
    const card = store().createClass('card', { display: 'grid' })
    store().addNodeClass(store().selectedNodeId!, card.id)
    store().createAmbientRule({ selector: '.card:hover', styles: { color: 'red' } })
    render(<PluginEditorPanel panelId={PANEL_ID} />)
    await waitFor(() => expect(editorView().state.doc.toString()).toContain('&:hover'))
    const selectors = () => Object.values(store().site!.styleRules).map((rule) => rule.selector)

    // Half-typed: the hover rule is temporarily `&:ho`.
    replaceDoc(editorView(), '.card {\n  display: grid;\n  &:ho {\n    color: red;\n  }\n}')
    await waitFor(() => expect(selectors()).toContain('.card:ho'))
    expect(selectors()).toContain('.card:hover')

    // Finished typing: the junk rule from this session is cleaned up.
    replaceDoc(editorView(), '.card {\n  display: grid;\n  &:hover {\n    color: blue;\n  }\n}')
    await waitFor(() => expect(selectors()).not.toContain('.card:ho'))

    // Delete the hover block and leave the editor: now it is removed.
    replaceDoc(editorView(), '.card {\n  display: grid;\n}')
    // No chrome while all is well: messages only appear when something is wrong.
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    expect(selectors()).toContain('.card:hover')
    act(() => { fireEvent.blur(editorView().contentDOM) })
    await waitFor(() => expect(selectors()).not.toContain('.card:hover'))
  })

  it('shows syntax errors and leaves the store alone', async () => {
    selectNewBox()
    const card = store().createClass('card', { display: 'grid' })
    store().addNodeClass(store().selectedNodeId!, card.id)
    render(<PluginEditorPanel panelId={PANEL_ID} />)

    await waitFor(() => expect(editorView().state.doc.toString()).toContain('display: grid'))
    replaceDoc(editorView(), '.card { display: flex;')
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Missing "}"/))
    expect(store().site!.styleRules[card.id].styles).toEqual({ display: 'grid' })
  })

  it('follows edits made elsewhere while nothing is pending', async () => {
    selectNewBox()
    const card = store().createClass('card', { display: 'grid' })
    store().addNodeClass(store().selectedNodeId!, card.id)
    render(<PluginEditorPanel panelId={PANEL_ID} />)
    await waitFor(() => expect(editorView().state.doc.toString()).toContain('display: grid'))

    act(() => store().updateClassStyles(card.id, { color: 'blue' }))
    await waitFor(() => expect(editorView().state.doc.toString()).toContain('color: blue'))
  })

  it('creates a page script scoped to the open page', () => {
    render(<PluginEditorPanel panelId={PANEL_ID} />)
    fireEvent.click(screen.getByRole('button', { name: 'JS' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create page script' }))

    const pageId = store().activePageId!
    const script = store().site!.files.find((file) => file.path.startsWith('src/scripts/pages/'))!
    expect(script.type).toBe('script')
    expect(store().siteRuntime.scripts[script.id]?.scope).toEqual({ type: 'pages', pageIds: [pageId] })
  })

  it('edits the selected element\'s HTML live, keeping the node and removing deleted children on blur', async () => {
    const sectionId = selectNewBox()
    const titleId = store().insertNode('base.text', { tag: 'h1', text: 'Hello' }, sectionId)
    const extraId = store().insertNode('base.text', { tag: 'p', text: 'Extra' }, sectionId)
    render(<PluginEditorPanel panelId={PANEL_ID} />)
    fireEvent.click(screen.getByRole('button', { name: 'HTML' }))
    await waitFor(() => expect(editorView().state.doc.toString()).toBe('<div>\n  <h1>Hello</h1>\n  <p>Extra</p>\n</div>'))

    replaceDoc(editorView(), '<section class="hero">\n  <h2>Hello world</h2>\n</section>')
    await waitFor(() => expect(store().site!.pages[0].nodes[titleId].props.text).toBe('Hello world'))
    const nodes = () => store().site!.pages[0].nodes
    expect(nodes()[titleId].props.tag).toBe('h2')
    expect(nodes()[sectionId].props).toMatchObject({ tag: 'section' })
    // Live edits never remove content that existed before the session.
    expect(nodes()[extraId]).toBeDefined()

    act(() => { fireEvent.blur(editorView().contentDOM) })
    await waitFor(() => expect(nodes()[extraId]).toBeUndefined())
    expect(nodes()[sectionId].children).toEqual([titleId])
  })

  it('waits for balanced markup before applying HTML', async () => {
    const sectionId = selectNewBox()
    render(<PluginEditorPanel panelId={PANEL_ID} />)
    fireEvent.click(screen.getByRole('button', { name: 'HTML' }))
    await waitFor(() => expect(editorView().state.doc.toString()).toBe('<div></div>'))
    replaceDoc(editorView(), '<div><p>Half')
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Close <p>.'))
    expect(store().site!.pages[0].nodes[sectionId].children).toEqual([])
  })

  it('completes site class names in class attributes and CSS selectors', () => {
    store().createClass('card')
    store().createClass('card__title')
    const complete = (source: typeof cssCompletion, doc: string) => {
      const state = EditorState.create({ doc })
      return source(new CompletionContext(state, doc.length, true))
    }
    const html = complete(htmlClassCompletion, '<div class="card ca')!
    expect(html.from).toBe('<div class="card '.length)
    expect(html.options.map((o) => o.label)).toEqual(['card__title'])
    const css = complete(cssCompletion, '.card {\n  & .ca')!
    expect(css.options.map((o) => o.label)).toEqual(['.card', '.card__title'])
    expect(complete(htmlClassCompletion, '<div id="ca')).toBeNull()
  })

  it('adds a class to the selection from the ⌘↵ selector bar', async () => {
    const nodeId = selectNewBox()
    store().createClass('card')
    render(<PluginCanvasOverlayLayer />)
    expect(screen.queryByRole('dialog')).toBeNull()

    act(() => { fireEvent.keyDown(document.body, { key: 'Enter', metaKey: true }) })
    const input = await screen.findByRole('combobox', { name: 'Class name' })
    fireEvent.change(input, { target: { value: 'ca' } })
    expect(screen.getByRole('option', { name: 'card' })).toBeDefined()
    fireEvent.change(input, { target: { value: 'card--featured' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    const names = () => store().site!.pages[0].nodes[nodeId].classIds.map((id) => store().site!.styleRules[id].name)
    expect(names()).toEqual(['card--featured'])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('switches code views on and off, and remembers the choice', () => {
    selectNewBox()
    render(<PluginEditorPanel panelId={PANEL_ID} />)
    expect(screen.getByRole('button', { name: 'JS' })).toBeDefined()

    fireEvent.click(screen.getByRole('switch', { name: 'Show JS view' }))
    expect(screen.queryByRole('button', { name: 'JS' })).toBeNull()
    expect(JSON.parse(localStorage.getItem('instatic.code-panels.preferences')!).views.js).toBe(false)

    // With one view left there is nothing to switch between: no tabs.
    fireEvent.click(screen.getByRole('switch', { name: 'Show HTML view' }))
    expect(screen.queryByRole('radiogroup', { name: 'Code view' })).toBeNull()
    expect(screen.getByText(/No class yet/)).toBeDefined()

    fireEvent.click(screen.getByRole('switch', { name: 'Show CSS view' }))
    expect(screen.getByText('All code views are off')).toBeDefined()
  })

  it('keeps the visual Properties panel closed while it is switched off', async () => {
    render(
      <>
        <PluginCanvasOverlayLayer />
        <PluginEditorPanel panelId={PANEL_ID} />
      </>,
    )
    act(() => store().setPropertiesPanel({ collapsed: false }))
    expect(store().propertiesPanel.collapsed).toBe(false)

    fireEvent.click(screen.getByRole('switch', { name: 'Show visual style panel' }))
    await waitFor(() => expect(store().propertiesPanel.collapsed).toBe(true))
    // Selecting an element (or anything else reopening it) is undone at once.
    act(() => { selectNewBox(); store().setPropertiesPanel({ collapsed: false }) })
    expect(store().propertiesPanel.collapsed).toBe(true)

    fireEvent.click(screen.getByRole('switch', { name: 'Show visual style panel' }))
    await waitFor(() => expect(store().propertiesPanel.collapsed).toBe(false))
  })

  it('offers the workflow toggles as ⌘K commands', async () => {
    const command = pluginRuntime.getPluginCommands().find((c) => c.id === 'instatic.code-panels.toggle-visual-panel')!
    expect(command.label).toBe('Toggle visual style panel')
    expect(await command.run()).toEqual({ message: 'Visual style panel off' })
    expect(await command.run()).toEqual({ message: 'Visual style panel on' })
    expect(pluginRuntime.getPluginCommands().map((c) => c.id)).toContain('instatic.code-panels.toggle-css')
  })

  it('opens on ⌘↵ from a focused row that handles Enter itself', async () => {
    selectNewBox()
    let rowEnters = 0
    render(
      <>
        <PluginCanvasOverlayLayer />
        <div role="treeitem" tabIndex={0} onKeyDown={(event) => { event.preventDefault(); rowEnters += 1 }}>Layer</div>
      </>,
    )
    const row = screen.getByRole('treeitem')
    act(() => { fireEvent.keyDown(row, { key: 'Enter', metaKey: true }) })
    expect(await screen.findByRole('combobox', { name: 'Class name' })).toBeDefined()
    expect(rowEnters).toBe(0)
    act(() => { fireEvent.keyDown(row, { key: 'Enter' }) })
    expect(rowEnters).toBe(1)
  })

  it('inserts Emmet markup after or inside the selection from the ⌘⇧↵ insert bar', async () => {
    const sectionId = selectNewBox()
    render(<PluginCanvasOverlayLayer />)
    const nodes = () => store().site!.pages[0].nodes
    const rootId = store().site!.pages[0].rootNodeId

    act(() => { fireEvent.keyDown(document.body, { key: 'Enter', metaKey: true, shiftKey: true }) })
    let input = await screen.findByRole('combobox', { name: 'Elements to insert' })
    fireEvent.change(input, { target: { value: 'p.lead{Hello}' } })
    expect(screen.getByLabelText('Preview').textContent).toBe('<p class="lead">Hello</p>')
    fireEvent.keyDown(input, { key: 'Enter' })

    // After the selection, and the new element is selected.
    const siblings = nodes()[rootId].children
    const newId = siblings[siblings.indexOf(sectionId) + 1]
    expect(nodes()[newId].props).toMatchObject({ tag: 'p', text: 'Hello' })
    expect(store().selectedNodeId).toBe(newId)

    // Shift+Enter puts it inside the selected container.
    act(() => store().selectNode(sectionId))
    act(() => { fireEvent.keyDown(document.body, { key: 'Enter', metaKey: true, shiftKey: true }) })
    input = await screen.findByRole('combobox', { name: 'Elements to insert' })
    fireEvent.change(input, { target: { value: 'h2{Inside}' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    expect(nodes()[sectionId].children.map((id) => nodes()[id].props.text)).toEqual(['Inside'])
  })

  it('previews an option only when the pointer moves, and typing ends the preview', async () => {
    selectNewBox()
    const card = store().createClass('card', { color: 'red' })
    store().addNodeClass(store().selectedNodeId!, card.id)
    render(<PluginEditorPanel panelId={PANEL_ID} />)
    await waitFor(() => expect(editorView().state.doc.toString()).toContain('color: red'))
    const text = editorView().state.doc.toString()
    const grid = () => screen.getByRole('button', { name: 'Insert display grid' })
    const shown = () => editorView().state.doc.toString()

    // The strip can slide an option under a pointer that stayed still.
    fireEvent.pointerEnter(grid())
    fireEvent.pointerMove(grid(), { movementX: 0, movementY: 0 })
    expect(shown()).toBe(text)

    fireEvent.pointerMove(grid(), { movementX: 2, movementY: 0 })
    await waitFor(() => expect(shown()).toContain('display: grid'))

    act(() => editorView().focus())
    fireEvent.keyDown(editorView().contentDOM, { key: 'g' })
    expect(shown()).toBe(text)
    replaceDoc(editorView(), text.replace('color: red', 'color: blue'))
    await waitFor(() => expect(store().site!.styleRules[card.id].styles).toEqual({ color: 'blue' }))
  })

  it('switches the CSS tool strip to flex controls once the rule is flex', async () => {
    selectNewBox()
    const card = store().createClass('card', { display: 'flex' })
    store().addNodeClass(store().selectedNodeId!, card.id)
    render(<PluginEditorPanel panelId={PANEL_ID} />)
    await waitFor(() => expect(editorView().state.doc.toString()).toContain('display: flex'))
    expect(screen.queryByRole('button', { name: 'Insert display grid' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /justify/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'center' }))
    await waitFor(() => expect(store().site!.styleRules[card.id].styles).toMatchObject({ display: 'flex', justifyContent: 'center' }))
  })
})

