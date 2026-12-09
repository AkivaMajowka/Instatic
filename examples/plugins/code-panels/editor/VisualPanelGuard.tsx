/**
 * Keeps the host's visual Properties panel closed while the user has turned
 * it off, so selecting an element opens only the code panels. The check runs
 * in a layout effect: a panel the host opens is closed again before the
 * browser paints, so it never flashes. Turning the preference back on opens
 * the panel again.
 */
import { useLayoutEffect, useRef } from 'react'
import { useEditorStore } from '@instatic/host-hooks'
import { editorState } from './editorApi'
import { usePreferences } from './preferences'

export function VisualPanelGuard() {
  const { visualPanel } = usePreferences()
  const open = useEditorStore((s) => !s.propertiesPanel.collapsed)
  const wasEnabled = useRef(visualPanel)

  useLayoutEffect(() => {
    if (!visualPanel && open) editorState().setPropertiesPanel({ collapsed: true })
    if (visualPanel && !wasEnabled.current) editorState().setPropertiesPanel({ collapsed: false })
    wasEnabled.current = visualPanel
  }, [visualPanel, open])

  return null
}
