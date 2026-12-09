/**
 * Feature detection for the editor's workspace zones. An editor with zones
 * lists its panel placements on `api.editor.panels.placements` and honours
 * the panel fields below; an older editor has neither, and gets the single
 * combined Code panel instead.
 */
import type { EditorPluginApi, PluginEditorPanel } from '@core/plugin-sdk'

/** Panel fields an editor with workspace zones reads. */
export interface ZonePanelFields {
  placement: 'left' | 'right' | 'bottom' | 'floating'
  showWhen: 'always' | 'selection'
  defaultOpen: boolean
  /** Slim controls in the panel header, right after the title. */
  headerComponent?: PluginEditorPanel['component']
}

export function supportsWorkspaceZones(api: EditorPluginApi): boolean {
  const panels: object = api.editor.panels
  if (!('placements' in panels)) return false
  const placements = (panels as { placements: unknown }).placements
  return Array.isArray(placements) && placements.includes('bottom')
}

export function zonePanel(panel: PluginEditorPanel, fields: ZonePanelFields): PluginEditorPanel {
  const withFields: PluginEditorPanel & ZonePanelFields = { ...panel, ...fields }
  return withFields
}
