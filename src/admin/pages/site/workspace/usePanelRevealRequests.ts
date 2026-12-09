/**
 * Answers plugins' `editor.panels.reveal(id)`: open the panel and, when its
 * zone opens on hover, slide the zone in. A zone revealed this way stays
 * until the pointer has been in it and left, or the canvas is clicked (see
 * `useHoverZone`) — so it never disappears before the author gets to it.
 */
import { useEffect } from 'react'
import { pluginRuntime } from '@core/plugins/runtime'
import { subscribePanelReveal } from '@core/plugins/panelReveal'
import { revealPanel } from './revealPanel'
import { pluginPanelKey } from './workspaceModel'

export function usePanelRevealRequests(): void {
  useEffect(() => subscribePanelReveal((panelId) => {
    if (pluginRuntime.getPanel(panelId)) revealPanel(pluginPanelKey(panelId))
  }), [])
}
