/**
 * Plugin requests to bring one of their panels into view
 * (`editor.panels.reveal`). The runtime only relays them: the Site editor's
 * workspace listens and opens the panel — sliding its zone in when that zone
 * opens on hover.
 */
type PanelRevealListener = (panelId: string) => void

const listeners = new Set<PanelRevealListener>()

export function requestPanelReveal(panelId: string): void {
  for (const listener of listeners) listener(panelId)
}

export function subscribePanelReveal(listener: PanelRevealListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
