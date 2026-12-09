/**
 * Open a panel and bring it into view — what any command that names a panel
 * means (Spotlight, a plugin's `editor.panels.reveal`). Setting the open flag
 * alone is not enough: the panel's zone may open on hover (hidden until
 * revealed), or the panel may be switched off in the Panel Manager.
 *
 * A revealed hover zone stays until the pointer has been in it and left, or
 * the canvas is clicked (see `useHoverZone`).
 */
import { pluginRuntime } from '@core/plugins/runtime'
import { useEditorStore } from '@site/store/store'
import { isToolPanelOpen } from '@site/store/slices/uiSlice'
import { placementOf, pluginPanelIdOf, type ToolPanelId, type WorkspacePanelId } from './workspaceModel'

interface RevealOptions {
  /**
   * Switch the panel back on when it is off in the Panel Manager — for an
   * explicit user command. A plugin's request leaves the user's choice alone.
   */
  enable?: boolean
}

/** Open `id` and slide its zone in when that zone opens on hover. False when it stays off. */
export function revealPanel(id: WorkspacePanelId, { enable = false }: RevealOptions = {}): boolean {
  const state = useEditorStore.getState()
  if (state.disabledPanels.includes(id)) {
    if (!enable) return false
    state.setPanelEnabled(id, true)
  }
  const pluginId = pluginPanelIdOf(id)
  if (pluginId !== null) state.setPluginPanelOpen(pluginId, true)
  else if (isToolPanel(id)) state.openToolPanel(id)
  const zone = hoverZoneOf(id)
  if (zone) state.setRevealedZone(zone)
  return true
}

/**
 * A command's toggle for a tool panel, matching the rail: a panel that is not
 * open — or open in a hover zone that is slid away — is revealed; one in view
 * closes.
 */
export function toggleToolPanelInView(id: ToolPanelId): void {
  const state = useEditorStore.getState()
  const zone = hoverZoneOf(id)
  const inView = isToolPanelOpen(state, id) && !state.disabledPanels.includes(id) && (!zone || state.revealedZone === zone)
  if (inView) state.toggleToolPanel(id)
  else revealPanel(id, { enable: true })
}

function isToolPanel(id: WorkspacePanelId): id is ToolPanelId {
  return id !== 'properties' && pluginPanelIdOf(id) === null
}

/** The zone `id` sits in when that zone opens on hover, else null. */
function hoverZoneOf(id: WorkspacePanelId) {
  const state = useEditorStore.getState()
  const placement = placementOf(state, id, pluginRuntime.getPanels())
  return placement !== 'floating' && state.hoverZones.includes(placement) ? placement : null
}
