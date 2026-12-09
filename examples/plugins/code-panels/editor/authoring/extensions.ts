/**
 * Authoring helpers for the code editors: Emmet expansion (Tab) in HTML, and
 * completions drawn from the live site — class names in `class="…"` and CSS
 * selectors, custom properties inside `var(…)`.
 *
 * Module-level values: CodeMirror extensions must be stable across renders.
 * Completion sources read the editor store and the canvas at completion time,
 * so they always offer what exists now.
 */
import {
  acceptCompletion,
  completionStatus,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete'
import { EditorState, Prec, type Extension } from '@codemirror/state'
import { keymap, type EditorView } from '@codemirror/view'
import { activeCanvasDocument } from '../canvas'
import { editorState } from '../editorApi'
import { classTokenHighlight } from '../html/classTokens'
import { abbreviationBefore, expandAbbreviation } from './emmet'

function siteClassNames(): string[] {
  const rules = editorState().site?.styleRules ?? {}
  const names = new Set<string>()
  for (const rule of Object.values(rules)) if (rule.kind === 'class') names.add(rule.name)
  return [...names].sort()
}

function collectCustomProperties(rules: CSSRuleList, out: Set<string>): void {
  // Duck-typed: canvas rules come from the iframe's realm, so `instanceof` fails.
  for (const rule of rules) {
    const style = (rule as Partial<CSSStyleRule>).style
    if (style) {
      for (let i = 0; i < style.length; i++) {
        const name = style.item(i)
        if (name.startsWith('--')) out.add(name)
      }
    }
    if ('cssRules' in rule) collectCustomProperties((rule as CSSGroupingRule).cssRules, out)
  }
}

/** Custom properties declared by the canvas's stylesheets (tokens, framework, site CSS). */
function canvasCustomProperties(): string[] {
  const doc = activeCanvasDocument(editorState().activeBreakpointId)
  const out = new Set<string>()
  for (const sheet of doc?.styleSheets ?? []) {
    try {
      collectCustomProperties(sheet.cssRules, out)
    } catch (_err) {
      // Cross-origin stylesheets can't be read; they can't declare site tokens either.
    }
  }
  return [...out].sort()
}

export function htmlClassCompletion(context: CompletionContext): CompletionResult | null {
  const attribute = context.matchBefore(/\bclass\s*=\s*"[^"]*/)
  if (!attribute) return null
  const word = context.matchBefore(/[^\s"]*/)
  if (!word || (word.from === word.to && !context.explicit && !attribute.text.endsWith(' '))) return null
  const present = new Set(attribute.text.replace(/^[^"]*"/, '').split(/\s+/))
  const options: Completion[] = siteClassNames()
    .filter((name) => !present.has(name) || name === word.text)
    .map((name) => ({ label: name, type: 'class' }))
  return { from: word.from, options, validFor: /^[^\s"]*$/ }
}

export function cssCompletion(context: CompletionContext): CompletionResult | null {
  const variable = context.matchBefore(/var\(\s*-[\w-]*/)
  if (variable) {
    const from = variable.from + variable.text.indexOf('-')
    return {
      from,
      options: canvasCustomProperties().map((name) => ({ label: name, type: 'variable' })),
      validFor: /^-[\w-]*$/,
    }
  }
  const selector = context.matchBefore(/(?:^|[\s,>+~&(])\.[\w-]*/)
  if (selector) {
    const from = selector.from + selector.text.indexOf('.')
    return {
      from,
      options: siteClassNames().map((name) => ({ label: `.${name}`, type: 'class' })),
      validFor: /^\.[\w-]*$/,
    }
  }
  return null
}

/** Tab: accept an open completion, else expand an Emmet abbreviation. */
function tabCommand(view: EditorView): boolean {
  if (completionStatus(view.state) === 'active') return acceptCompletion(view)
  const range = view.state.selection.main
  if (!range.empty) return false
  const line = view.state.doc.lineAt(range.head)
  const before = line.text.slice(0, range.head - line.from)
  const abbr = abbreviationBefore(before)
  if (!abbr) return false
  const indent = /^\s*/.exec(line.text)?.[0] ?? ''
  const expansion = expandAbbreviation(abbr, indent)
  if (!expansion) return false
  const from = range.head - abbr.length
  view.dispatch({
    changes: { from, to: range.head, insert: expansion.text },
    selection: { anchor: from + expansion.caret },
    scrollIntoView: true,
    userEvent: 'input.complete',
  })
  return true
}

export const htmlAuthoring: Extension[] = [
  classTokenHighlight,
  Prec.high(keymap.of([{ key: 'Tab', run: tabCommand }])),
  EditorState.languageData.of(() => [{ autocomplete: htmlClassCompletion }]),
]

export const cssAuthoring: Extension[] = [
  Prec.high(keymap.of([{ key: 'Tab', run: (view) => completionStatus(view.state) === 'active' && acceptCompletion(view) }])),
  EditorState.languageData.of(() => [{ autocomplete: cssCompletion }]),
]
