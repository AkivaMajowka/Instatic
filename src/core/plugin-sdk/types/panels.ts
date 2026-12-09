// ---------------------------------------------------------------------------
// Editor panels — workspace panels registered by a plugin
// ---------------------------------------------------------------------------

/**
 * Optional accent override for the editor panel rail. When omitted, the host
 * assigns a deterministic identity tint from the panel id + label and avoids
 * repeats inside the visible plugin rail group.
 */
export type PluginEditorPanelAccent =
  | 'mint'
  | 'sky'
  | 'lilac'
  | 'peach'
  | 'rose'
  | 'lime'
  | 'gold'
  | 'cyan'
  | 'violet'
  | 'coral'

/**
 * Where an editor panel sits in the Site editor workspace: one of the three
 * zones (left sidebar, right sidebar, the bottom drawer) or floating over the
 * canvas. Users can move any panel; this is only where it starts.
 */
export type PluginEditorPanelPlacement = 'left' | 'right' | 'bottom' | 'floating'

/**
 * The Site editor's modes. `'design'` is the visual editor as it ships;
 * `'code'` is for hand-written HTML and CSS — breakpoints are only preview
 * widths there and style edits land on the base styles.
 */
export type PluginEditorMode = 'design' | 'code'

/**
 * Editor panel registered by a plugin via `editor.panels.register`. Opens
 * from the rail into its zone (`placement`, the left sidebar by default);
 * panels in one zone stack, and the user can move or switch off any panel.
 *
 *   • `id` MUST start with `<pluginId>.` — namespace-locked at registration
 *   • `iconName` is one of the icon files in the `pixel-art-icons` package
 *     (e.g. `'box-stack'`, `'colors-swatch'`). The host renders that icon in
 *     the rail.
 *   • `component` is a real React component. The host renders it inside
 *     the panel body — chrome (header + close button) is host-provided.
 *
 * The plugin's bundle externalizes `react` / `@instatic/host-ui` /
 * `@instatic/host-hooks`, so the component runs against the host's
 * React instance. See `definePluginPanel` in `builders/panel.ts`.
 */
export interface PluginEditorPanel {
  id: string
  label: string
  iconName: string
  accent?: PluginEditorPanelAccent
  /** Optional keyboard shortcut hint shown in the rail tooltip. */
  shortcutLabel?: string
  /** Zone the panel opens in until the user moves it. Default `'left'`. */
  placement?: PluginEditorPanelPlacement
  /**
   * `'selection'` shows the panel only while an element is selected — for
   * panels about the selection (code views, inspectors), so selecting opens
   * them and deselecting puts them away. Default `'always'`.
   */
  showWhen?: 'always' | 'selection'
  /** Open the panel without a rail click until the user closes it. Default `false`. */
  defaultOpen?: boolean
  /**
   * Editor modes the panel belongs to; in other modes it is hidden, rail
   * button and Panel Manager entry included. Default: every mode. A code
   * view would set `['code']`, keeping Design mode as it ships.
   */
  modes?: readonly PluginEditorMode[]
  component: import('react').ComponentType<{
    panel: { id: string; pluginId: string; label: string }
  }>
  /**
   * Optional compact controls rendered in the panel header, right after the
   * title (e.g. the selected element's class chips). One slim row: keep it
   * short — it scrolls sideways when the panel is narrow. Shares the body's
   * plugin context; share state between the two through your own store.
   */
  headerComponent?: import('react').ComponentType<{
    panel: { id: string; pluginId: string; label: string }
  }>
}

export interface RegisteredPluginEditorPanel extends PluginEditorPanel {
  pluginId: string
}
