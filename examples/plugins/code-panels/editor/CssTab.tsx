/**
 * CSS tab — live, code-first editing of the selected element's class.
 *
 * Edits apply as you type (debounced), the way a code-first builder works:
 * there is no Apply step. While you edit, the editor text is the source of
 * truth — the store echo of your own edits never replaces it, so the caret,
 * formatting and comments stay put. Changes from elsewhere (the Properties
 * panel, undo, a collaborator) load in whenever nothing is pending.
 *
 * Deletion is deliberately two-speed. A live apply only removes rules that
 * this editing session created, so a half-typed `&:ho` never deletes your
 * real `&:hover` rule mid-keystroke. Leaving the editor (blur) or ⌘S commits:
 * family rules you removed from the text are deleted then.
 */
import { useEffect, useRef, useState } from 'react'
import type { EditorView } from 'codemirror'
import { Transaction } from '@codemirror/state'
import { EmptyState } from '@instatic/host-ui'
import { useEditorStore } from '@instatic/host-hooks'
import { selectedNode } from './activeTree'
import { showCanvasPreview, useCanvasMeasures } from './canvas'
import { clearCssFocusRequest, pendingCssFocus, subscribeCssFocus } from './cssFocus'
import { cssAuthoring } from './authoring/extensions'
import { CodeEditor } from './CodeEditor'
import { writingCaret, type TextEdit } from './css/quickActions'
import { CssQuickActions } from './CssQuickActions'
import { loadRuleText, planRuleSave, previewRuleCss } from './css/ruleSession'
import { editorState } from './editorApi'
import { openCommandBar } from './CommandBar'
import { editedRuleId, SelectorChips } from './SelectorChips'

/** Typing pause before an edit applies to the canvas. */
const LIVE_APPLY_MS = 300

interface Session {
  ruleId: string | null
  /** Editor text — the source of truth while editing. */
  text: string
  /** The last text that was applied (or loaded). */
  applied: string
  /** Store text produced by our own last apply; anything else is external. */
  echo: string
  /** The text at the last commit (or load). */
  committed: string
  /** Family selectors when the session started (deletable on commit). */
  family: string[]
  /** Selectors this session created (deletable on any apply). */
  created: string[]
}

type Status = { tone: 'ok' | 'warning' | 'danger'; lines: string[] }

function freshSession(ruleId: string | null, text: string, family: string[]): Session {
  return { ruleId, text, applied: text, echo: text, committed: text, family, created: [] }
}

interface CssTabProps {
  pickedRuleId: string | null
  /** The panel header shows the class chips, so the view doesn't. */
  chipsInHeader?: boolean
}

export function CssTab({ pickedRuleId, chipsInHeader = false }: CssTabProps) {
  const node = useEditorStore(selectedNode)
  const site = useEditorStore((s) => s.site)
  const activeBreakpointId = useEditorStore((s) => s.activeBreakpointId)
  const [session, setSession] = useState<Session>(() => freshSession(null, '', []))
  const [status, setStatus] = useState<Status>({ tone: 'ok', lines: [] })
  const viewRef = useRef<EditorView | null>(null)
  // Hover preview of a strip option: the text it would produce. While set,
  // the editor shows it and its echo is not an edit (the ref is read by the
  // editor's change listener, which runs outside render).
  const [preview, setPreview] = useState<string | null>(null)
  const previewRef = useRef<string | null>(null)
  // Caret in the real text: the strip edits the block it is in.
  const [caret, setCaret] = useState<number | undefined>(undefined)
  const measures = useCanvasMeasures(activeBreakpointId, node?.id ?? null)

  const classIds = (node?.classIds ?? []).filter((id) => site?.styleRules[id])
  const ruleId = editedRuleId(classIds, pickedRuleId)
  const loaded = site && ruleId ? loadRuleText(site, ruleId) : null
  const loadedText = loaded?.text ?? ''
  const pending = session.text !== session.applied

  if (session.ruleId !== ruleId) {
    setCaret(undefined)
    setSession(freshSession(ruleId, loadedText, loaded?.familySelectors ?? []))
    setStatus({ tone: 'ok', lines: [] })
  } else if (!pending && loadedText !== session.echo) {
    // Changed outside this editor while nothing was pending: follow the store.
    setSession(freshSession(ruleId, loadedText, loaded?.familySelectors ?? []))
  }

  const apply = (text: string, mode: 'live' | 'commit') => {
    if (!ruleId) return
    const state = editorState()
    if (!state.site) return
    const current = loadRuleText(state.site, ruleId)
    if (!current || current.readonly) return
    const deletable = mode === 'live' ? session.created : [...new Set([...session.family, ...session.created])]
    const plan = planRuleSave(state.site, ruleId, current, text, { deletable })
    if (!plan.ok) {
      setStatus({ tone: 'danger', lines: plan.errors })
      return
    }
    const result = state.applyCssRules(plan.rules, plan.conditions, 'replace')
    const removal = plan.deleteSelectors.length > 0 ? state.deleteCssRules(plan.deleteSelectors) : null

    const after = editorState().site
    const echo = after ? loadRuleText(after, ruleId) : null
    // A blocked selector was not written: it is not this session's to delete later.
    const written = plan.rules.map((rule) => rule.selector).filter((selector) => !result.blockedSelectors.includes(selector))
    setSession((prev) => {
      if (mode === 'commit') return { ...freshSession(ruleId, text, echo?.familySelectors ?? []), echo: echo?.text ?? '' }
      const created = [...new Set([...prev.created, ...written.filter((s) => !prev.family.includes(s))])]
        .filter((selector) => written.includes(selector))
      return { ...prev, applied: text, echo: echo?.text ?? '', created }
    })
    const problems = [
      ...result.blockedSelectors.map((selector) => `${selector} is a locked framework rule.`),
      ...(removal && removal.deleted === 0
        ? [`Couldn't remove ${plan.deleteSelectors.join(', ')}: ${[...removal.missingSelectors, ...removal.blockedSelectors].join(', ')} changed meanwhile.`]
        : []),
      ...plan.warnings,
    ]
    setStatus(problems.length > 0 ? { tone: 'warning', lines: problems } : { tone: 'ok', lines: [] })
  }

  // Live apply after a typing pause.
  const applyRef = useRef(apply)
  useEffect(() => {
    applyRef.current = apply
  })
  useEffect(() => {
    if (session.text === session.applied) return
    const timer = setTimeout(() => applyRef.current(session.text, 'live'), LIVE_APPLY_MS)
    return () => clearTimeout(timer)
  }, [session.text, session.applied])

  // A focus request (a class was just added): once that rule is loaded, put
  // the caret in it, ready to type.
  const [focusTick, setFocusTick] = useState(0)
  useEffect(() => subscribeCssFocus(() => setFocusTick((tick) => tick + 1)), [])
  useEffect(() => {
    const wanted = pendingCssFocus()
    const view = viewRef.current
    if (!wanted || wanted !== session.ruleId || !view || view.state.doc.toString() !== session.text) return
    const target = writingCaret(session.text)
    if (!target) {
      clearCssFocusRequest()
      return
    }
    // After the zone has slid in (a hidden zone is inert and can't take focus).
    const frame = requestAnimationFrame(() => {
      clearCssFocusRequest()
      const shown = view.state.doc.toString()
      if (target.text !== shown) view.dispatch({ changes: { from: 0, to: shown.length, insert: target.text } })
      view.dispatch({ selection: { anchor: target.caret }, scrollIntoView: true })
      view.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [focusTick, session.ruleId, session.text])

  // Show the previewed rule on the canvas, exactly as it would publish.
  useEffect(() => {
    if (preview === null || !ruleId) return
    const site = editorState().site
    const current = site ? loadRuleText(site, ruleId) : null
    const css = site && current ? previewRuleCss(site, ruleId, current, preview) : null
    return css ? showCanvasPreview(css) : undefined
  }, [preview, ruleId])

  if (!node) {
    return <EmptyState title="Nothing selected" body="Select an element on the canvas to edit its CSS." />
  }

  const commit = () => {
    if (session.text !== session.committed || session.created.length > 0) {
      apply(session.text, 'commit')
    }
  }

  const showPreview = (edit: TextEdit | null) => {
    const next = edit && !(loaded?.readonly ?? true) ? edit(session.text) : null
    const text = next && next.text !== session.text ? next.text : null
    previewRef.current = text
    setPreview(text)
  }

  /** End a hover preview: the real text back in the editor, outside the undo history. */
  const endPreview = () => {
    previewRef.current = null
    setPreview(null)
    const view = viewRef.current
    const shown = view?.state.doc.toString()
    if (!view || shown === undefined || shown === session.text) return
    view.dispatch({
      changes: { from: 0, to: shown.length, insert: session.text },
      selection: { anchor: Math.min(caret ?? 0, session.text.length) },
      annotations: Transaction.addToHistory.of(false),
    })
  }

  /** Apply a strip option: an undoable edit of the real text, caret where the snippet wants it. */
  const applyEdit = (edit: TextEdit) => {
    endPreview()
    const view = viewRef.current
    if (!view) return
    const next = edit(session.text)
    if (!next) {
      setStatus({ tone: 'danger', lines: ['Fix the rule\u2019s braces first.'] })
      return
    }
    view.dispatch({ changes: { from: 0, to: session.text.length, insert: next.text }, selection: { anchor: next.caret } })
    view.focus()
  }

  const readonly = loaded?.readonly ?? true
  const problem = preview !== null
    ? { tone: 'ok' as const, text: 'Preview — click to apply' }
    : readonly && loaded
    ? { tone: 'ok' as const, text: 'Framework utility — read-only' }
    : status.lines.length > 0 ? { tone: status.tone, text: status.lines.join(' · ') } : null

  return (
    <div className="icp-tab">
      {!chipsInHeader && <SelectorChips />}

      {loaded ? (
        <div
          className="icp-card"
          data-previewing={preview !== null ? 'true' : undefined}
          // Typing goes into the real text, even with the pointer resting on an option.
          onKeyDownCapture={() => { if (previewRef.current !== null && viewRef.current?.hasFocus) endPreview() }}
        >
          <CssQuickActions
            text={session.text}
            caret={caret}
            readonly={readonly}
            measures={measures}
            onApply={applyEdit}
            onPreview={showPreview}
          />
          {problem && (
            <div className="icp-status" data-tone={problem.tone} role="status" title={problem.text}>{problem.text}</div>
          )}
          <CodeEditor
            value={preview ?? session.text}
            language="css"
            readOnly={readonly}
            ariaLabel={`CSS for ${loaded.selector}`}
            extensions={cssAuthoring}
            onChange={(text) => {
              if (previewRef.current === null) setSession((prev) => ({ ...prev, text }))
            }}
            onCaret={(position) => {
              if (previewRef.current === null) setCaret(position)
            }}
            onCommit={commit}
            onReady={(view) => { viewRef.current = view }}
          />
        </div>
      ) : (
        <div className="icp-empty">
          No class yet. <button type="button" className="icp-link" onClick={() => openCommandBar('selector')}>Add one</button> or press ⌘↵.
        </div>
      )}
    </div>
  )
}
