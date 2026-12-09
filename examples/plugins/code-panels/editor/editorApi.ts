/**
 * Holds the editor API handed to `activate()`, so panel components — which
 * the host renders with only `{ panel }` props — can call store actions.
 *
 * Writes go through the store's own actions (`applyCssRules`,
 * `insertImportedNodes`, `updateFileContent`, …) on the live state returned by
 * `api.editor.store.read()`. Those actions run the editor's history and
 * real-time co-editing write path; a raw `api.editor.store.transaction` draft
 * edit would bypass both and never reach the server. The plugin still
 * declares `editor.store.write`, because writing is what it does.
 */
import type { EditorPluginApi } from '@core/plugin-sdk'

let api: EditorPluginApi | null = null

export function bindEditorApi(next: EditorPluginApi | null): void {
  api = next
}

/** Live editor store state, including its actions. */
export function editorState(): ReturnType<EditorPluginApi['editor']['store']['read']> {
  if (!api) throw new Error('[plugin:instatic.code-panels] editor API used before activate()')
  return api.editor.store.read()
}

/** The CSS panel's id on editors with workspace zones. */
export const CSS_PANEL_ID = 'instatic.code-panels.css'

/**
 * Bring one of the plugin's panels into view (`editor.panels.reveal`): opens
 * it and slides its zone in when the zone opens on hover. Editors without it
 * simply skip this.
 */
export function revealPanel(panelId: string): void {
  if (!api) return
  const panels: object = api.editor.panels
  if ('reveal' in panels && typeof panels.reveal === 'function') panels.reveal(panelId)
}
