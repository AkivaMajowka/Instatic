/**
 * HTML tab — live, code-first editing of the selected element's markup.
 *
 * The source is printed from the page tree (see `html/treeSource.ts`) and
 * edits are reconciled back onto the existing nodes (`html/editHtml.ts`), so
 * editing text, classes, attributes or a tag keeps the element — its id,
 * styles and settings — instead of rebuilding it. New elements become new
 * nodes; elements you remove are removed when you leave the editor.
 *
 * Same session model as the CSS tab: edits apply after a typing pause, the
 * editor text stays yours while you type, and outside changes load in when
 * nothing is pending. ⌘-click (Ctrl-click) a class to open it in CSS.
 */
import { useEffect, useRef, useState } from 'react'
import { EmptyState } from '@instatic/host-ui'
import { useEditorStore } from '@instatic/host-hooks'
import type { EditorStore } from '@site/store/types'
import { activeTree } from './activeTree'
import { activeCanvasDocument, findCanvasElement } from './canvas'
import { CodeEditor } from './CodeEditor'
import { editorState } from './editorApi'
import { htmlAuthoring } from './authoring/extensions'
import { classTokenAt } from './html/classTokens'
import { applyHtmlEditPlan, isEmptyPlan, markupProblem, planHtmlEdit } from './html/editHtml'
import { nodeSource } from './html/treeSource'

/** Typing pause before an edit applies to the canvas. */
const LIVE_APPLY_MS = 300
/** Re-read interval for the source (canvas renders land after store changes). */
const SOURCE_POLL_MS = 400

type SourceState = Pick<EditorStore, 'site' | 'activeDocument' | 'activePageId'>

function renderedElementFor(activeBreakpointId: string): (nodeId: string) => Element | null {
  const doc = activeCanvasDocument(activeBreakpointId)
  return (nodeId) => (doc ? findCanvasElement(doc, nodeId) : null)
}

function currentSource(state: SourceState, nodeId: string, activeBreakpointId: string): string | null {
  const tree = activeTree(state)
  if (!tree || !state.site || !tree.nodes[nodeId]) return null
  return nodeSource(nodeId, {
    tree,
    styleRules: state.site.styleRules,
    renderedElement: renderedElementFor(activeBreakpointId),
  })
}

function useSource(nodeId: string | null, activeBreakpointId: string): string | null {
  const site = useEditorStore((s) => s.site)
  const [source, setSource] = useState<string | null>(null)
  useEffect(() => {
    const read = () => {
      const next = nodeId ? currentSource(editorState(), nodeId, activeBreakpointId) : null
      setSource((prev) => (prev === next ? prev : next))
    }
    read()
    const timer = setInterval(read, SOURCE_POLL_MS)
    return () => clearInterval(timer)
  }, [nodeId, activeBreakpointId, site])
  return source
}

interface Session {
  nodeId: string | null
  text: string
  applied: string
  /** Source produced by our own last apply; anything else is external. */
  echo: string
  /** The last source read from the store (polled, so it can lag an apply). */
  source: string
  committed: string
  /** Nodes this session created (a live edit may remove them again). */
  created: string[]
  /** The ids in the parent the text stands for after the last live apply. */
  span: string[]
}

type Status = { tone: 'ok' | 'warning' | 'danger'; lines: string[] }

function freshSession(nodeId: string | null, text: string): Session {
  return { nodeId, text, applied: text, echo: text, source: text, committed: text, created: [], span: nodeId ? [nodeId] : [] }
}

interface HtmlTabProps {
  /** A class was ⌘-clicked — open it in the CSS view. */
  onClassClick: (className: string) => void
}

export function HtmlTab({ onClassClick }: HtmlTabProps) {
  const nodeId = useEditorStore((s) => s.selectedNodeId)
  const activeBreakpointId = useEditorStore((s) => s.activeBreakpointId)
  const source = useSource(nodeId, activeBreakpointId)
  const [session, setSession] = useState<Session>(() => freshSession(null, ''))
  const [status, setStatus] = useState<Status>({ tone: 'ok', lines: [] })
  const pending = session.text !== session.applied

  if (source !== null) {
    if (session.nodeId !== nodeId) {
      setSession(freshSession(nodeId, source))
      setStatus({ tone: 'ok', lines: [] })
    } else if (source !== session.source) {
      // Changed outside this editor while nothing was pending: follow the store.
      if (!pending && source !== session.echo) setSession(freshSession(nodeId, source))
      else setSession((prev) => ({ ...prev, source }))
    }
  }

  const apply = (text: string, mode: 'live' | 'commit') => {
    if (!nodeId) return
    const problem = markupProblem(text)
    if (problem) {
      setStatus({ tone: mode === 'commit' ? 'danger' : 'warning', lines: [problem] })
      return
    }
    const state = editorState()
    const tree = activeTree(state)
    if (!tree || !state.site) return
    const outcome = planHtmlEdit(tree, state.site.styleRules, nodeId, text, {
      mode,
      sessionCreated: new Set(session.created),
      renderedElement: renderedElementFor(activeBreakpointId),
      span: session.span,
    })
    try {
      if (!isEmptyPlan(outcome)) applyHtmlEditPlan(outcome, editorState, activeTree)
    } catch (err) {
      console.error('[plugin:instatic.code-panels] HTML apply failed:', err)
      setStatus({ tone: 'danger', lines: [err instanceof Error ? err.message : String(err)] })
      return
    }

    // The edited element was replaced (e.g. a new root tag): follow it.
    let nextNodeId = nodeId
    if (!outcome.replacement.includes(nodeId)) {
      nextNodeId = outcome.replacement[0] ?? null
      editorState().selectNode(nextNodeId)
    }
    const after = editorState()
    const afterTree = activeTree(after)
    const echo = nextNodeId ? currentSource(after, nextNodeId, activeBreakpointId) ?? '' : ''
    setSession((prev) => {
      // Keep the last polled source: it may still be the pre-apply one.
      if (mode === 'commit' || !nextNodeId) return { ...freshSession(nextNodeId, text), echo, source: prev.source }
      const created = [...new Set([...prev.created, ...outcome.created])].filter((id) => afterTree?.nodes[id])
      return { ...prev, nodeId: nextNodeId, applied: text, echo, created, span: outcome.replacement }
    })
    setStatus(outcome.warnings.length > 0 ? { tone: 'warning', lines: outcome.warnings } : { tone: 'ok', lines: [] })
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

  if (!nodeId) {
    return <EmptyState title="Nothing selected" body="Select an element on the canvas to edit its HTML." />
  }
  if (source === null) {
    return <EmptyState title="Not available" body="The selected element isn't part of the open document." />
  }

  const commit = () => {
    if (session.text !== session.committed || session.created.length > 0) apply(session.text, 'commit')
  }

  return (
    <div className="icp-tab">
      <div className="icp-card">
      {status.lines.length > 0 && (
        <div className="icp-status" data-tone={status.tone} role="status" title={status.lines.join(' · ')}>
          {status.lines.join(' · ')}
        </div>
      )}
      <CodeEditor
        value={session.text}
        language="html"
        ariaLabel="HTML of the selected element"
        extensions={htmlAuthoring}
        onChange={(text) => setSession((prev) => ({ ...prev, text }))}
        onCommit={commit}
        onClickPosition={(position, event) => {
          if (!event.metaKey && !event.ctrlKey) return
          const className = classTokenAt(session.text, position)
          if (className) onClassClick(className)
        }}
      />
      </div>
    </div>
  )
}
