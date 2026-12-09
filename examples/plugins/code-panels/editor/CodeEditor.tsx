/**
 * CodeMirror 6 editor for the Code panel. Bundled with the plugin (the host
 * does not expose its editor component), themed with the host's tokens so it
 * matches the built-in code editor.
 *
 * Uncontrolled at heart: the view owns the document while the user types and
 * reports every change through `onChange`. A `value` prop that differs from
 * the document (a rule switch, an external edit, a hover preview) replaces
 * it — outside the undo history, so ⌘Z only steps through your own edits.
 */
import { useEffect, useRef } from 'react'
import { EditorView, basicSetup } from 'codemirror'
import { EditorState, Prec, Transaction, type Extension } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { tags as t } from '@lezer/highlight'

export type CodeLanguage = 'css' | 'html' | 'javascript'

const theme = EditorView.theme({
  '&': {
    // Transparent: the panel's code card paints the surface.
    backgroundColor: 'transparent',
    color: 'var(--text)',
    height: '100%',
    fontSize: '12px',
    fontFamily: 'var(--font-mono)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)' },
  '.cm-content': { caretColor: 'var(--overlay)', padding: '6px 0' },
  '.cm-cursor': { borderLeftColor: 'var(--overlay)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'var(--overlay-10)' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    border: 'none',
    color: 'var(--text-disabled)',
  },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--overlay-10)' },
  '.cm-tooltip': {
    backgroundColor: 'var(--bg-surface-2)',
    border: '1px solid var(--overlay-10)',
    color: 'var(--text)',
  },
}, { dark: true })

const highlight = syntaxHighlighting(HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--syntax-comment)', fontStyle: 'italic' },
  { tag: [t.keyword, t.modifier, t.controlKeyword, t.definitionKeyword], color: 'var(--syntax-keyword)' },
  { tag: [t.tagName, t.className, t.typeName, t.function(t.variableName)], color: 'var(--syntax-entity)' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--syntax-constant)' },
  { tag: [t.string, t.attributeValue, t.special(t.string)], color: 'var(--syntax-string)' },
  { tag: [t.number, t.unit, t.bool, t.atom, t.color], color: 'var(--syntax-constant)' },
]))

const NO_EXTENSIONS: Extension[] = []

const LANGUAGES: Record<CodeLanguage, () => Extension> = {
  css: () => css(),
  html: () => html(),
  javascript: () => javascript({ typescript: true }),
}

interface CodeEditorProps {
  value: string
  language: CodeLanguage
  readOnly?: boolean
  ariaLabel: string
  onChange: (value: string) => void
  /** ⌘S / Ctrl+S, ⌘↵ / Ctrl+↵, and blur. */
  onCommit?: () => void
  onReady?: (view: EditorView | null) => void
  /** Document position under a primary-button click. */
  onClickPosition?: (position: number, event: MouseEvent) => void
  /** The caret moved (or the document changed under it). */
  onCaret?: (position: number) => void
  /** Extra extensions; must be a stable (module-level) value. */
  extensions?: Extension[]
}

export function CodeEditor({
  value, language, readOnly = false, ariaLabel, onChange, onCommit, onReady, onClickPosition, onCaret, extensions = NO_EXTENSIONS,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  // The view outlives renders, so its listeners read the latest callbacks from
  // a ref. (`useEffectEvent` is not exported by the host's plugin React runtime.)
  const callbacksRef = useRef({ onChange, onCommit, onReady, onClickPosition, onCaret })
  useEffect(() => {
    callbacksRef.current = { onChange, onCommit, onReady, onClickPosition, onCaret }
  })

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const commit = () => {
      callbacksRef.current.onCommit?.()
      return true
    }
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: '',
        extensions: [
          basicSetup,
          theme,
          highlight,
          LANGUAGES[language](),
          EditorState.readOnly.of(readOnly),
          EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
          Prec.highest(keymap.of([
            { key: 'Mod-s', run: commit, preventDefault: true },
            { key: 'Mod-Enter', run: commit },
          ])),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacksRef.current.onChange(update.state.doc.toString())
            if (update.docChanged || update.selectionSet) callbacksRef.current.onCaret?.(update.state.selection.main.head)
          }),
          EditorView.domEventHandlers({
            blur: () => { commit() },
            mousedown: (event, editorView) => {
              if (event.button !== 0) return false
              const position = editorView.posAtCoords({ x: event.clientX, y: event.clientY })
              if (position !== null) callbacksRef.current.onClickPosition?.(position, event)
              return false
            },
          }),
          extensions,
        ],
      }),
    })
    viewRef.current = view
    callbacksRef.current.onReady?.(view)
    return () => {
      callbacksRef.current.onReady?.(null)
      viewRef.current = null
      view.destroy()
    }
  }, [language, readOnly, ariaLabel, extensions])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const current = view.state.doc.toString()
    if (current === value) return
    // Keep the caret where it was (a whole-document replace would move it to
    // the end): previews and echoes change little, and the strip acts on the
    // block around the caret.
    const head = Math.min(view.state.selection.main.head, value.length)
    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
      selection: { anchor: head },
      annotations: Transaction.addToHistory.of(false),
    })
  }, [value, language, readOnly, ariaLabel, extensions])

  return <div ref={hostRef} className="icp-editor" />
}
