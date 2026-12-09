import { definePlugin, permissions } from '@core/plugin-sdk'

export default definePlugin({
  id: 'instatic.code-panels',
  name: 'Code Panels',
  version: '0.10.0',
  description:
    'Code-first authoring for the selected element: live nested CSS with media and container queries sized from the live canvas, editable HTML that keeps your elements, a page-scoped script, Emmet, class autocomplete, a ⌘↵ selector bar, and switches to hide the visual Properties panel or any code view.',
  permissions: [
    permissions.editorCode,
    permissions.editorPanels,
    permissions.editorCanvas,
    permissions.editorCommands,
    permissions.editorStoreRead,
    permissions.editorStoreWrite,
  ],
})
