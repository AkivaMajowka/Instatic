/**
 * JS tab — a module script scoped to the page open in the canvas.
 *
 * Instatic has no per-element scripts; JavaScript lives in site script files
 * with a page/template scope. The tab finds (or creates) the script scoped to
 * exactly this page under `src/scripts/pages/`, so page behaviour is one click
 * away from the element being styled, and it only ships on that page.
 */
import { useRef, useState } from 'react'
import type { EditorView } from 'codemirror'
import { EmptyState } from '@instatic/host-ui'
import { useEditorStore } from '@instatic/host-hooks'
import type { SiteFile } from '@core/files/schemas'
import type { SiteRuntimeConfig } from '@core/site-runtime'
import { selectedNode } from './activeTree'
import { CodeEditor } from './CodeEditor'
import { editorState } from './editorApi'

const PAGE_SCRIPT_DIR = 'src/scripts/pages/'

const NEW_SCRIPT = `// Runs on this page only, as a module, once the DOM is ready.
`

export function pageScriptFor(
  files: SiteFile[],
  runtime: SiteRuntimeConfig,
  pageId: string,
): SiteFile | null {
  return files.find((file) => {
    if (file.type !== 'script' || !file.path.startsWith(PAGE_SCRIPT_DIR)) return false
    const scope = runtime.scripts[file.id]?.scope
    return scope?.type === 'pages' && scope.pageIds.length === 1 && scope.pageIds[0] === pageId
  }) ?? null
}

function uniqueScriptPath(files: SiteFile[], base: string): string {
  const taken = new Set(files.map((file) => file.path))
  let path = `${PAGE_SCRIPT_DIR}${base}.ts`
  for (let n = 2; taken.has(path); n++) path = `${PAGE_SCRIPT_DIR}${base}-${n}.ts`
  return path
}

export function JsTab() {
  const site = useEditorStore((s) => s.site)
  const runtime = useEditorStore((s) => s.siteRuntime)
  const isComponent = useEditorStore((s) => s.activeDocument?.kind === 'visualComponent')
  const pageId = useEditorStore((s) => s.activePageId)
  const node = useEditorStore(selectedNode)
  const [draft, setDraft] = useState<{ fileId: string | null; base: string; text: string }>({
    fileId: null, base: '', text: '',
  })
  const [error, setError] = useState<string | null>(null)
  const viewRef = useRef<EditorView | null>(null)

  const page = site?.pages.find((candidate) => candidate.id === pageId) ?? null
  const file = site && page ? pageScriptFor(site.files, runtime, page.id) : null
  const stored = file?.content ?? ''
  const dirty = draft.text !== draft.base
  if (draft.fileId !== (file?.id ?? null) || (!dirty && draft.base !== stored)) {
    setDraft({ fileId: file?.id ?? null, base: stored, text: stored })
  }

  if (isComponent || !page) {
    return <EmptyState title="Open a page" body="Scripts attach to pages. Open a page to write its script." />
  }

  const create = () => {
    const state = editorState()
    if (!state.site) return
    try {
      const base = (page.slug || page.id).replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '') || 'page'
      const id = state.createFile(uniqueScriptPath(state.site.files, base), 'script', NEW_SCRIPT)
      state.patchScriptRuntimeConfig(id, {
        enabled: true,
        runInCanvas: true,
        format: 'module',
        placement: 'body-end',
        timing: 'dom-ready',
        scope: { type: 'pages', pageIds: [page.id] },
      })
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  if (!file) {
    return (
      <div className="icp-tab">
        {error && <div className="icp-status" data-tone="danger" role="alert">{error}</div>}
        <div className="icp-empty">
          No script for this page. <button type="button" className="icp-link" onClick={create}>Create page script</button>
        </div>
      </div>
    )
  }

  const apply = () => {
    if (!dirty) return
    editorState().updateFileContent(file.id, draft.text)
    setDraft((prev) => ({ ...prev, base: prev.text }))
  }

  const firstClass = node?.classIds.map((id) => site?.styleRules[id]).find((rule) => rule?.kind === 'class')
  const insertSelector = () => {
    const view = viewRef.current
    if (!view || !firstClass) return
    // Escaped for the selector (`md:flex`) and quoted as a JS string.
    const snippet = `document.querySelectorAll(${JSON.stringify(`.${CSS.escape(firstClass.name)}`)})`
    const { from, to } = view.state.selection.main
    view.dispatch({ changes: { from, to, insert: snippet }, selection: { anchor: from + snippet.length } })
    view.focus()
  }

  return (
    <div className="icp-tab">
      <div className="icp-card">
      <div className="icp-bar icp-card-bar" role="toolbar" aria-label="Script">
        <span className="icp-path" title={file.path}>{file.path}</span>
        <span className="icp-spacer" />
        <button type="button" className="icp-tool" disabled={!firstClass} onClick={insertSelector}>
          {firstClass ? `Select .${firstClass.name}` : 'Select element'}
        </button>
        <button type="button" className="icp-tool" data-primary={dirty ? 'true' : undefined} disabled={!dirty} onClick={apply}>
          {dirty ? 'Apply ⌘S' : 'Applied'}
        </button>
      </div>
      {error && <div className="icp-status" data-tone="danger" role="alert">{error}</div>}
      <CodeEditor
        value={draft.text}
        language="javascript"
        ariaLabel={`Script ${file.path}`}
        onChange={(text) => setDraft((prev) => ({ ...prev, text }))}
        onCommit={apply}
        onReady={(view) => { viewRef.current = view }}
      />
      </div>
    </div>
  )
}
