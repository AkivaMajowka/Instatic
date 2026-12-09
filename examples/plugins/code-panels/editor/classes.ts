/**
 * Class assignment shared by the CSS tab's "Add class" field and the ⌘↵
 * selector bar: link an existing class by name, or create it.
 */
import type { StyleRule } from '@core/page-tree'
import { editorState } from './editorApi'

/** Add the class `name` (a leading `.` is ignored) to the node. Returns the rule. */
export function addClassToNode(nodeId: string, rawName: string): StyleRule | null {
  const name = rawName.trim().replace(/^\./, '')
  if (!name) return null
  const state = editorState()
  const existing = Object.values(state.site?.styleRules ?? {}).find(
    (rule) => rule.kind === 'class' && rule.name === name,
  )
  const rule = existing ?? state.createClass(name)
  state.addNodeClass(nodeId, rule.id)
  return rule
}

/** Site class names matching `query` (prefix matches first), minus `exclude`. */
export function matchingClassNames(query: string, exclude: readonly string[], limit = 8): string[] {
  const needle = query.trim().replace(/^\./, '').toLowerCase()
  const names = new Set<string>()
  for (const rule of Object.values(editorState().site?.styleRules ?? {})) {
    if (rule.kind === 'class' && !exclude.includes(rule.name)) names.add(rule.name)
  }
  const ranked = [...names]
    .filter((name) => name.toLowerCase().includes(needle))
    .sort((a, b) => Number(!a.toLowerCase().startsWith(needle)) - Number(!b.toLowerCase().startsWith(needle)) || a.localeCompare(b))
  return ranked.slice(0, limit)
}
