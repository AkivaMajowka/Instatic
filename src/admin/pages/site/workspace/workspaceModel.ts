/**
 * The Site editor workspace: every editor panel — the built-in tools,
 * Properties, and each plugin panel — has a placement in one of three zones
 * (left sidebar, right sidebar, bottom drawer) or floats over the canvas.
 *
 * A zone shows all of its visible panels at once: stacked in the sidebars,
 * side by side in the bottom drawer. A zone with nothing to show takes no
 * space, so panels that only apply to a selection (Properties, code panels)
 * make their zone appear on select and disappear on deselect.
 *
 * Pure functions over the stored layout. Visibility, which needs the editor
 * state (open flags, selection, permissions), lives in `workspacePanels.ts`.
 */
import type { PanelMode, PanelPlacement, PanelZone } from '@admin/state/workspaceLayoutStorage'

export type { PanelPlacement, PanelZone }

/**
 * The Site editor's two modes. Design is the visual editor as it ships:
 * breakpoints and custom contexts scope style edits. Code is for authoring
 * HTML and CSS by hand: breakpoints are only canvas preview widths, style
 * edits always land on the base styles, and code-mode panels show. Each mode
 * keeps its own panel layout.
 */
export type EditorMode = 'design' | 'code'

export const EDITOR_MODES: readonly EditorMode[] = ['design', 'code']

export function isEditorMode(value: unknown): value is EditorMode {
  return value === 'design' || value === 'code'
}

export const PANEL_ZONES: readonly PanelZone[] = ['left', 'right', 'bottom']
export const PANEL_PLACEMENTS: readonly PanelPlacement[] = ['left', 'right', 'bottom', 'floating']

/** Built-in tool panels opened from the rail. */
export type ToolPanelId = 'explorer' | 'framework' | 'selectors' | 'dependencies' | 'agent'
export type PluginPanelKey = `plugin:${string}`
export type WorkspacePanelId = ToolPanelId | 'properties' | PluginPanelKey

export interface BuiltInPanel {
  id: ToolPanelId | 'properties'
  label: string
  defaultPlacement: PanelPlacement
  /** Placements the panel supports. */
  placements: readonly PanelPlacement[]
}

/** Built-in panels in their default order. */
export const BUILT_IN_PANELS: readonly BuiltInPanel[] = [
  { id: 'explorer', label: 'Explorer', defaultPlacement: 'left', placements: PANEL_PLACEMENTS },
  { id: 'framework', label: 'Framework', defaultPlacement: 'left', placements: PANEL_PLACEMENTS },
  { id: 'selectors', label: 'Selectors', defaultPlacement: 'left', placements: PANEL_PLACEMENTS },
  { id: 'dependencies', label: 'Dependencies', defaultPlacement: 'left', placements: PANEL_PLACEMENTS },
  { id: 'agent', label: 'AI Assistant', defaultPlacement: 'left', placements: PANEL_PLACEMENTS },
  // The inspector: docked in the right sidebar or floating (its own width and
  // phone layout make it a right-hand panel).
  { id: 'properties', label: 'Properties', defaultPlacement: 'right', placements: ['right', 'floating'] },
]

export function isPanelPlacement(value: unknown): value is PanelPlacement {
  return typeof value === 'string' && (PANEL_PLACEMENTS as readonly string[]).includes(value)
}

export function pluginPanelKey(panelId: string): PluginPanelKey {
  return `plugin:${panelId}`
}

export function pluginPanelIdOf(key: string): string | null {
  return key.startsWith('plugin:') ? key.slice('plugin:'.length) : null
}

/** What the model needs to know about a registered plugin panel. */
export interface PluginPanelDefaults {
  id: string
  label: string
  placement?: PanelPlacement
  showWhen?: 'always' | 'selection'
  defaultOpen?: boolean
  /** Modes the panel belongs to; every mode when absent. */
  modes?: readonly EditorMode[]
}

/** The persisted part of the workspace layout. */
export interface WorkspaceLayout {
  /** Placement overrides; panels without one sit at their default. */
  panelPlacements: Record<string, PanelPlacement>
  /** Panel order after the user moved panels; unknown ids are ignored. */
  panelOrder: string[]
  /** Panels switched off in the Panel Manager. */
  disabledPanels: string[]
  /** Properties stores its placement as docked (right) / floating. */
  propertiesPanelMode: PanelMode
}

export function defaultPlacement(id: string, plugins: readonly PluginPanelDefaults[]): PanelPlacement {
  const builtIn = BUILT_IN_PANELS.find((panel) => panel.id === id)
  if (builtIn) return builtIn.defaultPlacement
  const pluginId = pluginPanelIdOf(id)
  return plugins.find((panel) => panel.id === pluginId)?.placement ?? 'left'
}

export function placementsFor(id: string): readonly PanelPlacement[] {
  return BUILT_IN_PANELS.find((panel) => panel.id === id)?.placements ?? PANEL_PLACEMENTS
}

export function placementOf(layout: WorkspaceLayout, id: string, plugins: readonly PluginPanelDefaults[]): PanelPlacement {
  if (id === 'properties') return layout.propertiesPanelMode === 'floating' ? 'floating' : 'right'
  const stored = layout.panelPlacements[id]
  return stored && placementsFor(id).includes(stored) ? stored : defaultPlacement(id, plugins)
}

/** Every known panel id: built-ins first, then plugin panels in registration order. */
export function knownPanelIds(plugins: readonly PluginPanelDefaults[]): WorkspacePanelId[] {
  return [...BUILT_IN_PANELS.map((panel) => panel.id), ...plugins.map((panel) => pluginPanelKey(panel.id))]
}

/** Panel ids in display order: the user's order first, then new panels at the end. */
export function orderedPanelIds(layout: WorkspaceLayout, plugins: readonly PluginPanelDefaults[]): WorkspacePanelId[] {
  const known = knownPanelIds(plugins)
  const knownSet = new Set<string>(known)
  const ordered = layout.panelOrder.filter((id): id is WorkspacePanelId => knownSet.has(id))
  const placed = new Set<string>(ordered)
  return [...ordered, ...known.filter((id) => !placed.has(id))]
}

/**
 * The panel order after moving `id` into `placement`, just before `beforeId`
 * (a panel already in that zone), or after the zone's last panel when
 * `beforeId` is null.
 */
export function orderAfterMove(
  layout: WorkspaceLayout,
  plugins: readonly PluginPanelDefaults[],
  id: string,
  placement: PanelPlacement,
  beforeId: string | null,
): string[] {
  const order = orderedPanelIds(layout, plugins).filter((panelId) => panelId !== id)
  let index = beforeId === null ? -1 : order.indexOf(beforeId as WorkspacePanelId)
  if (index < 0) {
    const lastInZone = order.reduce(
      (last, panelId, at) => (placementOf(layout, panelId, plugins) === placement ? at : last),
      -1,
    )
    index = lastInZone < 0 ? order.length : lastInZone + 1
  }
  return [...order.slice(0, index), id, ...order.slice(index)]
}
