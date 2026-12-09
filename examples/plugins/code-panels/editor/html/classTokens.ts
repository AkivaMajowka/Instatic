/**
 * Class tokens in the HTML view are links: highlighted, and ⌘-click (Ctrl-click)
 * opens the class in the CSS view — the HTML → CSS jump of a code-first builder.
 */
import { Decoration, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import type { EditorView } from 'codemirror'

const CLASS_ATTRIBUTE = /\bclass\s*=\s*"([^"]*)"/g

/** `[from, to)` ranges of each class token inside one class="…" match. */
function tokenRanges(valueStart: number, value: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  for (const token of value.matchAll(/\S+/g)) {
    const from = valueStart + (token.index ?? 0)
    ranges.push([from, from + token[0].length])
  }
  return ranges
}

/** The class token at `position` in `doc`, or null outside class attributes. */
export function classTokenAt(doc: string, position: number): string | null {
  for (const match of doc.matchAll(CLASS_ATTRIBUTE)) {
    const valueStart = (match.index ?? 0) + match[0].indexOf('"') + 1
    for (const [from, to] of tokenRanges(valueStart, match[1])) {
      if (position >= from && position <= to) return doc.slice(from, to)
    }
  }
  return null
}

const classMark = Decoration.mark({ class: 'icp-class-token', attributes: { title: '⌘-click to edit in CSS' } })

const decorator = new MatchDecorator({
  regexp: CLASS_ATTRIBUTE,
  decorate: (add, from, _to, match) => {
    const valueStart = from + match[0].indexOf('"') + 1
    for (const [tokenFrom, tokenTo] of tokenRanges(valueStart, match[1])) add(tokenFrom, tokenTo, classMark)
  },
})

/** Highlights class tokens so they read as clickable. */
export const classTokenHighlight = [
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = decorator.createDeco(view)
      }
      update(update: ViewUpdate) {
        this.decorations = decorator.updateDeco(update, this.decorations)
      }
    },
    { decorations: (plugin) => plugin.decorations },
  ),
]
