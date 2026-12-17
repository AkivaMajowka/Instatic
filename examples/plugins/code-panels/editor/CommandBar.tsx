/**
 * The command bar, a code-first builder's keyboard hub. From anywhere in the
 * editor (canvas included):
 *
 *   ⌘↵ / Ctrl+↵    Selector — add a class to the selected element: pick an
 *                  existing class or type a new one. (Nothing selected:
 *                  opens Insert.)
 *   ⌘⇧↵ / Ctrl+⇧↵  Insert — type an Emmet abbreviation (`ul>li*3{Item}`)
 *                  or HTML; ⏎ inserts it after the selection, ⇧⏎ inside it.
 *                  (⌘I is the editor's AI Assistant.)
 *
 * Tab switches modes, Esc closes. Mounted as a canvas overlay so it lives as
 * long as the editor canvas; the bar itself is portalled to the admin
 * document so the overlay layer's pointer and accessibility settings don't
 * apply to it.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Kbd, SegmentedControl } from '@instatic/host-ui'
import { useEditorStore } from '@instatic/host-hooks'
import { classNamesForClassIds } from '@core/page-tree'
import { selectedNode } from './activeTree'
import { expandAbbreviation } from './authoring/emmet'
import { canvasDocuments } from './canvas'
import { addClassToNode, matchingClassNames } from './classes'
import { requestCssEditorFocus } from './cssFocus'
import { CSS_PANEL_ID, editorState, revealPanel } from './editorApi'
import { setPickedRuleId } from './pickedRule'
import { inDesignMode } from './workspaceSupport'
import { insertHtmlAtSelection, type InsertPlace } from './html/insertHtml'

export type CommandMode = 'selector' | 'insert'

/** The CSS panel on editors with workspace zones. */

const openRequests = new Set<(mode: CommandMode) => void>()

/** Open the command bar (the panels' "+" buttons open the selector). */
export function openCommandBar(mode: CommandMode = 'selector'): void {
  for (const open of openRequests) open(mode)
}

/** Re-scan for canvas frames (they mount and remount with viewport changes). */
const FRAME_SCAN_MS = 1000

function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false
  const el = target as Element
  return Boolean(el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], .cm-editor'))
}

function shortcutMode(event: KeyboardEvent): CommandMode | null {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key !== 'Enter') return null
  return event.shiftKey ? 'insert' : 'selector'
}

/**
 * Calls `onOpen` for ⌘↵ / ⌘⇧↵ pressed outside text fields, in the admin window
 * or any canvas frame — except in the editor's Design mode, which keeps its
 * own keys (the ⌘K commands still open the bar there). Listens in the capture
 * phase: a focused layer row or canvas element treats any Enter as its own.
 */
function useCommandShortcuts(onOpen: (mode: CommandMode) => void): void {
  const openRef = useRef(onOpen)
  useEffect(() => {
    openRef.current = onOpen
  })
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const mode = shortcutMode(event)
      if (!mode || isTypingTarget(event.target) || inDesignMode(editorState())) return
      event.preventDefault()
      event.stopPropagation()
      openRef.current(mode)
    }
    const bound = new Set<Document>()
    const bind = () => {
      for (const doc of [document, ...canvasDocuments()]) {
        if (bound.has(doc)) continue
        doc.addEventListener('keydown', handler, true)
        bound.add(doc)
      }
    }
    bind()
    const timer = setInterval(bind, FRAME_SCAN_MS)
    return () => {
      clearInterval(timer)
      for (const doc of bound) doc.removeEventListener('keydown', handler, true)
    }
  }, [])
}

/** What the insert input becomes: raw HTML as typed, or an expanded abbreviation. */
export function insertMarkup(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  if (text.startsWith('<')) return text
  return expandAbbreviation(text)?.text ?? null
}

const MODES: Array<{ value: CommandMode; label: string; keys: string }> = [
  { value: 'insert', label: 'Insert', keys: '⌘⇧↵' },
  { value: 'selector', label: 'Add class', keys: '⌘↵' },
]

/** Footer key hints, the way the editor's ⌘K palette shows them. */
function footerHints(mode: CommandMode, hasSelection: boolean): Array<{ keys: string; label: string }> {
  if (mode === 'selector') {
    return [{ keys: '↵', label: 'Add' }, { keys: '↑↓', label: 'Choose' }, { keys: 'Tab', label: 'Insert' }, { keys: 'Esc', label: 'Close' }]
  }
  return hasSelection
    ? [{ keys: '↵', label: 'Insert after' }, { keys: '⇧↵', label: 'Inside' }, { keys: 'Tab', label: 'Add class' }, { keys: 'Esc', label: 'Close' }]
    : [{ keys: '↵', label: 'Add to the page' }, { keys: 'Esc', label: 'Close' }]
}

export function CommandBar() {
  const node = useEditorStore(selectedNode)
  const site = useEditorStore((s) => s.site)
  const [mode, setMode] = useState<CommandMode | null>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const show = (requested: CommandMode) => {
    // Adding a class needs a selection; without one the bar opens on Insert,
    // which appends to the page.
    const next = requested === 'selector' && !node ? 'insert' : requested
    setQuery('')
    setActive(0)
    setError(null)
    setMode(next)
  }
  useCommandShortcuts(show)
  const showRef = useRef(show)
  useEffect(() => {
    showRef.current = show
  })
  useEffect(() => {
    const request = (next: CommandMode) => showRef.current(next)
    openRequests.add(request)
    return () => {
      openRequests.delete(request)
    }
  }, [])

  // The element went away while the bar was open: close it for good, so it
  // can't pop back up on the next selection.
  if (mode === 'selector' && !node) {
    setMode(null)
    return null
  }
  if (!mode) return null

  const close = () => setMode(null)
  const switchMode = (next: CommandMode = mode === 'selector' ? 'insert' : 'selector') => {
    if (next === mode || (next === 'selector' && !node)) return
    setMode(next)
    setQuery('')
    setActive(0)
    setError(null)
    inputRef.current?.focus()
  }

  const current = node ? classNamesForClassIds(site?.styleRules, node.classIds) : []
  const suggestions = mode === 'selector' ? matchingClassNames(query, current) : []
  const typed = query.trim().replace(/^\./, '')
  const options = mode === 'selector' && typed && !suggestions.includes(typed) && !current.includes(typed) ? [typed, ...suggestions] : suggestions
  const isNew = (name: string) => name === typed && !suggestions.includes(typed)
  const markup = mode === 'insert' ? insertMarkup(query) : null

  const addClass = (name: string | undefined) => {
    if (!name || !node) return
    try {
      const rule = addClassToNode(node.id, name)
      close()
      if (rule) {
        // Next step is writing its CSS: show the CSS panel (sliding its zone
        // in if it opens on hover) and put the caret in the rule.
        setPickedRuleId(rule.id)
        revealPanel(CSS_PANEL_ID)
        requestCssEditorFocus(rule.id)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^\[\w+\]\s*/, '') : String(err))
    }
  }

  const insert = (place: InsertPlace) => {
    if (!markup) {
      setError(query.trim() ? 'Not an abbreviation or HTML element.' : null)
      return
    }
    const outcome = insertHtmlAtSelection(markup, place)
    if (outcome.ok) close()
    else setError(outcome.message ?? 'Nothing was inserted.')
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'Tab') {
      event.preventDefault()
      switchMode()
    } else if (mode === 'selector' && event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => Math.min(index + 1, options.length - 1))
    } else if (mode === 'selector' && event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (mode === 'selector') addClass(options[active] ?? (typed || undefined))
      else insert(event.shiftKey ? 'inside' : 'after')
    }
  }

  const label = mode === 'selector' ? 'Add class to the selected element' : 'Insert elements'
  return createPortal(
    <div className="icp-command-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close() }}>
      <div className="icp-command-panel" role="dialog" aria-modal="true" aria-label={label}>
        <div className="icp-command-input-row">
          <input
            ref={inputRef}
            className="icp-command-input"
            value={query}
            placeholder={mode === 'selector' ? 'Add a class…' : 'Emmet or HTML — section.hero>h1{Title}+p'}
            role="combobox"
            aria-label={mode === 'selector' ? 'Class name' : 'Elements to insert'}
            aria-expanded={options.length > 0}
            aria-autocomplete="list"
            aria-controls="icp-command-options"
            aria-activedescendant={options[active] ? `icp-command-option-${active}` : undefined}
            autoFocus
            spellCheck={false}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
              setError(null)
            }}
            onKeyDown={onKeyDown}
          />
          <SegmentedControl
            aria-label="Command bar mode"
            size="sm"
            value={mode}
            options={MODES.map((option) => ({
              value: option.value,
              label: option.label,
              tooltip: option.keys,
              ariaLabel: `${option.label} (${option.keys})`,
            }))}
            onChange={(next) => switchMode(next)}
          />
        </div>
        {mode === 'selector' && (
          <div className="icp-command-context">
            {current.length > 0
              ? current.map((name) => <span key={name} className="icp-chip">.{name}</span>)
              : <span>No classes yet</span>}
          </div>
        )}
        {error && <div className="icp-command-error" role="alert">{error}</div>}
        {mode === 'selector' && options.length > 0 && (
          <ul className="icp-command-results" id="icp-command-options" role="listbox" aria-label="Classes">
            {options.map((name, index) => (
              <li
                key={name}
                id={`icp-command-option-${index}`}
                role="option"
                aria-selected={index === active}
                className="icp-command-row"
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => {
                  event.preventDefault()
                  addClass(name)
                }}
              >
                <span className="icp-command-row-icon" aria-hidden="true">.</span>
                <span className="icp-command-row-label">{name}</span>
                {isNew(name) && <span className="icp-command-row-detail">Create class</span>}
              </li>
            ))}
          </ul>
        )}
        {mode === 'insert' && markup && (
          <div className="icp-command-results">
            <pre className="icp-command-preview" aria-label="Preview">{markup}</pre>
          </div>
        )}
        <footer className="icp-command-footer" aria-hidden="true">
          {footerHints(mode, Boolean(node)).map((hint) => (
            <span key={hint.keys} className="icp-command-hint"><Kbd>{hint.keys}</Kbd> {hint.label}</span>
          ))}
        </footer>
      </div>
    </div>,
    document.body,
  )
}
