/**
 * Which workspace panels exist for this user, where each sits, and which are
 * showing right now. Visibility:
 *
 *   available (permissions) && enabled (Panel Manager) && open && in context
 *
 * where "in context" is a selection for Properties and for plugin panels
 * registered with `showWhen: 'selection'`. A plugin panel registered for
 * other editor modes (`modes`) isn't available in the current one.
 */
import type { RegisteredPluginEditorPanel } from '@core/plugin-sdk'
import type { EditorStore } from '@site/store/types'
import { isToolPanelOpen } from '@site/store/slices/uiSlice'
import { isPluginPanelOpen } from '@site/store/slices/workspaceSlice'
import {
  BUILT_IN_PANELS,
  orderedPanelIds,
  placementOf,
  placementsFor,
  pluginPanelIdOf,
  type PanelPlacement,
  type ToolPanelId,
  type WorkspacePanelId,
} from './workspaceModel'

export interface WorkspaceAccess {
  /** Can edit the draft site (style and runtime tools, plugin panels). */
  editable: boolean
  canUseAiChat: boolean
  /** Can save the site (Properties). */
  canSaveSite: boolean
  /** Phone layout: Properties fills the workspace as a docked panel. */
  phone?: boolean
}

export interface WorkspacePanelEntry {
  id: WorkspacePanelId
  label: string
  placement: PanelPlacement
  placements: readonly PanelPlacement[]
  /** The user may use this panel at all. */
  available: boolean
  /** Not switched off in the Panel Manager. */
  enabled: boolean
  /** Opened from the rail (or open by default). */
  open: boolean
  /** Showing now. */
  visible: boolean
  plugin: RegisteredPluginEditorPanel | null
}

type WorkspaceState = Pick<
  EditorStore,
  | 'editorMode'
  | 'panelPlacements'
  | 'panelOrder'
  | 'disabledPanels'
  | 'pluginPanelOpen'
  | 'propertiesPanelMode'
  | 'propertiesPanel'
  | 'selectedNodeId'
  | 'selectedSelectorClassId'
  | 'selectedSelectorClassIds'
  | 'isAgentOpen'
  | 'explorerPanelOpen'
  | 'selectorsPanelOpen'
  | 'frameworkPanelOpen'
  | 'dependenciesPanelOpen'
>

function hasStyleSelection(state: WorkspaceState): boolean {
  return Boolean(state.selectedNodeId || state.selectedSelectorClassId || state.selectedSelectorClassIds.length > 0)
}

export function workspacePanelEntries(
  state: WorkspaceState,
  plugins: readonly RegisteredPluginEditorPanel[],
  access: WorkspaceAccess,
): WorkspacePanelEntry[] {
  return orderedPanelIds(state, plugins).map((id) => {
    const enabled = !state.disabledPanels.includes(id)
    const pluginId = pluginPanelIdOf(id)
    if (pluginId !== null) {
      const plugin = plugins.find((panel) => panel.id === pluginId) ?? null
      const open = plugin ? isPluginPanelOpen(state.pluginPanelOpen, plugin) : false
      const inContext = plugin?.showWhen === 'selection' ? state.selectedNodeId !== null : true
      const available = access.editable && plugin !== null && (plugin.modes?.includes(state.editorMode) ?? true)
      return {
        id,
        label: plugin?.label ?? pluginId,
        placement: placementOf(state, id, plugins),
        placements: placementsFor(id),
        available,
        enabled,
        open,
        visible: available && enabled && open && inContext,
        plugin,
      }
    }
    const builtIn = BUILT_IN_PANELS.find((panel) => panel.id === id)!
    if (id === 'properties') {
      const open = !state.propertiesPanel.collapsed
      return {
        id,
        label: builtIn.label,
        placement: access.phone ? 'right' : placementOf(state, id, plugins),
        placements: builtIn.placements,
        available: access.canSaveSite,
        enabled,
        open,
        visible: access.canSaveSite && enabled && open && hasStyleSelection(state),
        plugin: null,
      }
    }
    const tool = id as ToolPanelId
    const available = tool === 'agent' ? access.canUseAiChat : access.editable || tool === 'explorer'
    const open = isToolPanelOpen(state, tool)
    return {
      id,
      label: builtIn.label,
      placement: placementOf(state, id, plugins),
      placements: builtIn.placements,
      available,
      enabled,
      open,
      visible: available && enabled && open,
      plugin: null,
    }
  })
}
