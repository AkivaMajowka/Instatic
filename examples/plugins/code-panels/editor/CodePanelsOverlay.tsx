/**
 * Always-mounted pieces of the plugin on editors without workspace zones,
 * hosted as a canvas overlay: the ⌘↵ selector bar and the guard that keeps
 * the visual Properties panel closed when the user turned it off.
 */
import { CommandBar } from './CommandBar'
import { VisualPanelGuard } from './VisualPanelGuard'

export function CodePanelsOverlay() {
  return (
    <>
      <VisualPanelGuard />
      <CommandBar />
    </>
  )
}
