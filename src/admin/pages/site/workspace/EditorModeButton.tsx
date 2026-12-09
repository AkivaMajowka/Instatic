/**
 * The rail switch between the editor's Design and Code modes. Each mode keeps
 * its own panel layout; Code mode also turns breakpoints into preview widths
 * only (see `EditorMode`).
 */
import { CodeIcon } from 'pixel-art-icons/icons/code'
import { Button } from '@ui/components/Button'
import { useEditorStore } from '@site/store/store'
import styles from './EditorModeButton.module.css'

export function EditorModeButton() {
  const codeMode = useEditorStore((s) => s.editorMode === 'code')
  const setEditorMode = useEditorStore((s) => s.setEditorMode)
  return (
    <Button
      variant="ghost"
      size="md"
      iconOnly
      pressed={codeMode}
      aria-label="Code mode"
      tooltip={codeMode ? 'Leave Code mode (back to Design)' : 'Code mode: write HTML and CSS, breakpoints as preview widths'}
      data-testid="editor-mode-button"
      className={styles.modeButton}
      onClick={() => setEditorMode(codeMode ? 'design' : 'code')}
    >
      <CodeIcon size={16} aria-hidden="true" />
    </Button>
  )
}
