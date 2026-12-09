/**
 * Code panels — code-first HTML / CSS / JS authoring for the selected element,
 * plus the ⌘↵ selector bar for adding classes from anywhere in the editor.
 *
 * On an editor with workspace zones the three views are separate panels in
 * the bottom drawer, opening on selection; on an older editor they share one
 * Code panel. On an editor with a Code mode, the panels and the command bar
 * belong to that mode, leaving Design mode as the editor ships.
 */
import type { EditorPluginApi } from '@core/plugin-sdk'
import { CodePanel } from './CodePanel'
import { bindEditorApi, CSS_PANEL_ID, editorState } from './editorApi'
import { CodePanelsOverlay } from './CodePanelsOverlay'
import { CommandBar, openCommandBar } from './CommandBar'
import { CODE_VIEWS, toggleView, toggleVisualPanel } from './preferences'
import { injectStyles, removeStyles } from './styles'
import { supportsWorkspaceZones, zonePanel } from './workspaceSupport'
import { CssPanel, HtmlPanel, JsPanel } from './ZonePanels'
import { CssPanelHeader } from './SelectorChips'

export function activate(api: EditorPluginApi) {
  bindEditorApi(api)
  injectStyles()
  const zones = supportsWorkspaceZones(api)
  api.editor.canvas.registerOverlay({
    id: 'instatic.code-panels.overlay',
    showInLiveMode: true,
    // With zones, hiding Properties is the editor's Panel Manager; the
    // plugin's own guard only runs on older editors.
    component: zones ? CommandBar : CodePanelsOverlay,
  })
  if (zones) registerZonePanels(api)
  else registerCombinedPanel(api)
  registerSelectionCommands(api)
}

/** Wrappers a code-first builder offers in ⌘K, beyond the editor's own "Wrap layer in container". */
const WRAPPERS = [
  { id: 'section', label: 'Wrap in section', moduleId: 'base.container', defaults: { tag: 'section', customTag: '', htmlAttributes: {} } },
  { id: 'link', label: 'Wrap in link', moduleId: 'base.link', defaults: { href: '#', text: '', target: '', htmlAttributes: {} } },
  { id: 'span', label: 'Wrap in span', moduleId: 'base.container', defaults: { tag: 'custom', customTag: 'span', htmlAttributes: {} } },
] as const

/** ⌘K commands for the selection and the command bar. */
function registerSelectionCommands(api: EditorPluginApi) {
  for (const wrapper of WRAPPERS) {
    api.editor.commands.register({
      id: `instatic.code-panels.wrap-${wrapper.id}`,
      label: wrapper.label,
      subtitle: 'Wrap the selected layers in a new element',
      iconName: 'code',
      keywords: ['wrap', wrapper.id, 'layer', 'element'],
      workspaces: ['site'],
      run: () => {
        const state = editorState()
        const ids = state.selectedNodeIds.length > 0 ? state.selectedNodeIds : state.selectedNodeId ? [state.selectedNodeId] : []
        if (ids.length === 0) return { message: 'Select a layer first' }
        const wrapperId = state.wrapNodes(ids, wrapper.moduleId, { ...wrapper.defaults })
        if (wrapperId) state.selectNode(wrapperId)
        return { message: wrapperId ? `Wrapped in ${wrapper.id}` : 'Could not wrap the selection' }
      },
    })
  }
  api.editor.commands.register({
    id: 'instatic.code-panels.insert',
    label: 'Insert elements…',
    subtitle: 'Type an Emmet abbreviation or HTML (\u2318\u21e7\u21b5)',
    shortcutLabel: '\u2318\u21e7\u21b5',
    iconName: 'code',
    keywords: ['insert', 'emmet', 'html', 'add', 'element'],
    workspaces: ['site'],
    run: () => openCommandBar('insert'),
  })
  api.editor.commands.register({
    id: 'instatic.code-panels.add-selector',
    label: 'Add selector to the selection…',
    subtitle: 'Add or create a class (\u2318\u21b5)',
    shortcutLabel: '\u2318\u21b5',
    iconName: 'code',
    keywords: ['class', 'selector', 'add'],
    workspaces: ['site'],
    run: () => openCommandBar('selector'),
  })
}

/**
 * Editors with workspace zones: three panels in the bottom drawer that open
 * on selection. Moving them and switching them (or Properties) off is the
 * editor's own Panel Manager.
 */
function registerZonePanels(api: EditorPluginApi) {
  const fields = { placement: 'bottom', showWhen: 'selection', defaultOpen: true, modes: ['code'] } as const
  api.editor.panels.register(zonePanel({ id: 'instatic.code-panels.html', label: 'HTML', iconName: 'code', accent: 'lilac', component: HtmlPanel }, fields))
  api.editor.panels.register(zonePanel({ id: CSS_PANEL_ID, label: 'CSS', iconName: 'paint-bucket', accent: 'sky', component: CssPanel }, { ...fields, headerComponent: CssPanelHeader }))
  api.editor.panels.register(zonePanel({ id: 'instatic.code-panels.js', label: 'JS', iconName: 'box', accent: 'peach', component: JsPanel }, fields))
}

/** Older editors: one Code panel with its own view switches and ⌘K toggles. */
function registerCombinedPanel(api: EditorPluginApi) {
  api.editor.panels.register({
    id: 'instatic.code-panels.code',
    label: 'Code',
    iconName: 'code',
    accent: 'lilac',
    component: CodePanel,
  })
  api.editor.commands.register({
    id: 'instatic.code-panels.toggle-visual-panel',
    label: 'Toggle visual style panel',
    subtitle: 'Show or hide the Properties panel when an element is selected',
    iconName: 'code',
    keywords: ['properties', 'inspector', 'styles', 'visual', 'hide', 'show', 'code'],
    workspaces: ['site'],
    run: () => ({ message: toggleVisualPanel() ? 'Visual style panel on' : 'Visual style panel off' }),
  })
  for (const view of CODE_VIEWS) {
    api.editor.commands.register({
      id: `instatic.code-panels.toggle-${view.value}`,
      label: `Toggle ${view.label} code view`,
      subtitle: `Show or hide the ${view.label} view in the Code panel`,
      iconName: 'code',
      keywords: ['code', 'panel', view.label.toLowerCase(), 'hide', 'show'],
      workspaces: ['site'],
      run: () => ({ message: toggleView(view.value) ? `${view.label} view on` : `${view.label} view off` }),
    })
  }
}

export function deactivate() {
  removeStyles()
  bindEditorApi(null)
}
