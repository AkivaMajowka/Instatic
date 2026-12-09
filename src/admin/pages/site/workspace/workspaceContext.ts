/**
 * Hooks the workspace zones, rail and Panel Manager share: the user's access
 * (provided once by the editor body) and the resolved panel entries.
 */
import { createContext, useContext, useSyncExternalStore } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { pluginRuntime } from '@core/plugins/runtime'
import type { RegisteredPluginEditorPanel } from '@core/plugin-sdk'
import { useEditorStore } from '@site/store/store'
import { usePanelDragStore } from './panelDrag'
import type { PanelZone } from './workspaceModel'
import { workspacePanelEntries, type WorkspaceAccess, type WorkspacePanelEntry } from './workspacePanels'

export const WorkspaceAccessContext = createContext<WorkspaceAccess>({
  editable: true,
  canUseAiChat: true,
  canSaveSite: true,
})

export function useWorkspaceAccess(): WorkspaceAccess {
  return useContext(WorkspaceAccessContext)
}

const subscribePluginRuntime = (callback: () => void) => pluginRuntime.subscribe(callback)
const getPluginPanels = () => pluginRuntime.getPanels()
const NO_PLUGIN_PANELS: readonly RegisteredPluginEditorPanel[] = []

export function usePluginPanels(): readonly RegisteredPluginEditorPanel[] {
  return useSyncExternalStore(subscribePluginRuntime, getPluginPanels, () => NO_PLUGIN_PANELS)
}

export function useWorkspacePanels(): WorkspacePanelEntry[] {
  const access = useWorkspaceAccess()
  const plugins = usePluginPanels()
  const state = useEditorStore(useShallow((s) => ({
    editorMode: s.editorMode,
    panelPlacements: s.panelPlacements,
    panelOrder: s.panelOrder,
    disabledPanels: s.disabledPanels,
    pluginPanelOpen: s.pluginPanelOpen,
    propertiesPanelMode: s.propertiesPanelMode,
    propertiesPanel: s.propertiesPanel,
    selectedNodeId: s.selectedNodeId,
    selectedSelectorClassId: s.selectedSelectorClassId,
    selectedSelectorClassIds: s.selectedSelectorClassIds,
    isAgentOpen: s.isAgentOpen,
    explorerPanelOpen: s.explorerPanelOpen,
    selectorsPanelOpen: s.selectorsPanelOpen,
    frameworkPanelOpen: s.frameworkPanelOpen,
    dependenciesPanelOpen: s.dependenciesPanelOpen,
  })))
  return workspacePanelEntries(state, plugins, access)
}

/**
 * Whether a zone takes space: it has a panel showing, or a panel drag is on
 * and the dragged panel may land there (the zone opens as a drop target).
 */
export function useZoneOpen(zone: PanelZone): boolean {
  const entries = useWorkspacePanels()
  const dragTargetable = usePanelDragStore((s) => Boolean(s.drag?.placements.includes(zone)))
  return dragTargetable || entries.some((entry) => entry.visible && entry.placement === zone)
}

/** Whether a zone takes layout space: open, and not set to open on hover (then it overlays). */
export function useZoneTakesSpace(zone: PanelZone): boolean {
  const open = useZoneOpen(zone)
  const onHover = useEditorStore((s) => s.hoverZones.includes(zone))
  return open && !onHover
}
