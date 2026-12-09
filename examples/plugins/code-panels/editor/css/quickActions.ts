/**
 * CSS quick actions: snippets inserted into the block the caret is in (the
 * primary rule when there is no caret), sized from the live canvas — the "use the current canvas size as the media
 * query" workflow. Widths are written with `to-rem()` so the stored query is
 * in rem (it scales with the user's font size) while the author still thinks
 * in canvas pixels.
 */

export type QuickAction =
  | { kind: 'media'; widthPx: number }
  | { kind: 'container'; widthPx: number }
  | { kind: 'has-me' }

/** Declarations a quick action adds to the rule itself (layout snippets). */
export type DeclarationAction = 'flex-row' | 'flex-column' | 'grid'

/** A change to the rule text, with where the caret goes; null when the text can't take it. */
export type TextEdit = (text: string) => { text: string; caret: number } | null

const DECLARATIONS: Record<DeclarationAction, string[]> = {
  'flex-row': ['display: flex;', 'flex-direction: row;'],
  'flex-column': ['display: flex;', 'flex-direction: column;'],
  grid: ['display: grid;', 'grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));'],
}

export function quickActionSnippet(action: QuickAction): { prelude: string; body: string } {
  switch (action.kind) {
    case 'media':
      return { prelude: `@media (width >= to-rem(${Math.round(action.widthPx)}px))`, body: '' }
    case 'container':
      return { prelude: `@container (inline-size >= to-rem(${Math.round(action.widthPx)}px))`, body: '' }
    case 'has-me':
      return { prelude: ':has(> &)', body: 'container-type: inline-size;' }
  }
}

/** A `{ … }` block in the rule text: its braces and how deeply it is nested (1 = top level). */
interface Block {
  open: number
  close: number
  depth: number
}

/** Every complete block, outermost first, skipping braces in strings and comments. */
function scanBlocks(text: string): Block[] {
  const blocks: Block[] = []
  const stack: number[] = []
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2)
      if (close === -1) break
      i = close + 1
      continue
    }
    if (ch === '"' || ch === "'") {
      for (i++; i < text.length && text[i] !== ch; i++) if (text[i] === '\\') i++
      continue
    }
    if (ch === '{') stack.push(i)
    if (ch === '}') {
      const open = stack.pop()
      if (open === undefined) return []
      blocks.push({ open, close: i, depth: stack.length + 1 })
    }
  }
  return blocks.sort((a, b) => a.open - b.open)
}

/**
 * The block the strip edits: the innermost block around `caret` — so with the
 * caret inside `@media (…) { | }` or `&:hover { | }` new CSS lands there —
 * else the primary rule (the first top-level block). Null when the text has
 * no complete primary block.
 */
function targetBlock(text: string, caret?: number): Block | null {
  const blocks = scanBlocks(text)
  const primary = blocks.find((block) => block.depth === 1)
  if (!primary) return null
  if (caret === undefined) return primary
  let target: Block | null = null
  for (const block of blocks) {
    if (block.open < caret && caret <= block.close && (!target || block.depth > target.depth)) target = block
  }
  return target ?? primary
}

const indent = (depth: number) => '  '.repeat(depth)

/**
 * Insert `action`'s snippet as the last child of the block at `caret` (the
 * primary rule without one). Returns the new text and the caret position
 * inside the snippet body, or null when the text has no complete block.
 */
export function insertQuickAction(text: string, action: QuickAction, caret?: number): { text: string; caret: number } | null {
  const block = targetBlock(text, caret)
  if (!block) return null
  const { prelude, body } = quickActionSnippet(action)
  const before = text.slice(0, block.close).replace(/\s*$/, '')
  const opensBlock = before.endsWith('{')
  const inner = indent(block.depth)
  const head = `${before}${opensBlock ? '' : '\n'}\n${inner}${prelude} {\n${inner}  `
  const snippet = `${head}${body}\n${inner}}\n${indent(block.depth - 1)}`
  return { text: snippet + text.slice(block.close), caret: head.length + body.length }
}

interface Declaration {
  start: number
  end: number
  prop: string
  value: string
}

/**
 * `[start, end)` of each declaration directly inside `block`, with its
 * property and value. The block's last declaration may go without its `;`
 * (valid CSS); `end` then stops after its value.
 */
function blockDeclarations(text: string, block: Block): Declaration[] {
  const out: Declaration[] = []
  const record = (from: number, to: number, end: number) => {
    const raw = text.slice(from, to)
    const colon = raw.indexOf(':')
    if (colon <= 0) return
    const lead = raw.length - raw.trimStart().length
    out.push({ start: from + lead, end, prop: raw.slice(0, colon).trim().toLowerCase(), value: raw.slice(colon + 1).trim() })
  }
  let depth = 0
  let segmentStart = block.open + 1
  for (let i = block.open + 1; i < block.close; i++) {
    const ch = text[i]
    if (ch === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2)
      i = close === -1 ? block.close : close + 1
      if (depth === 0) segmentStart = i + 1
      continue
    }
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) segmentStart = i + 1
    } else if (ch === ';' && depth === 0) {
      record(segmentStart, i, i + 1)
      segmentStart = i + 1
    }
  }
  // A last declaration without its `;`.
  const tail = text.slice(segmentStart, block.close)
  if (depth === 0 && tail.trim()) record(segmentStart, block.close, segmentStart + tail.trimEnd().length)
  return out
}

/** `text` up to `at` with trailing space trimmed, ending a declaration left without its `;`. */
function closedBefore(text: string, at: number): string {
  const before = text.slice(0, at).replace(/\s*$/, '')
  return /[;{}]$|\*\/$/.test(before) ? before : `${before};`
}

/**
 * The declarations of the block at `caret` (the primary rule without one),
 * property → value — not those of rules nested inside it. The strip reads
 * these to offer flex or grid options for the block being edited.
 */
export function declarationsAt(text: string, caret?: number): Record<string, string> {
  const block = targetBlock(text, caret)
  const declarations: Record<string, string> = {}
  if (!block) return declarations
  for (const declaration of blockDeclarations(text, block)) declarations[declaration.prop] = declaration.value
  return declarations
}

/**
 * Add declaration lines to `block`, after its own declarations and before
 * any rules nested in it. Returns the new text and the caret after the
 * inserted lines.
 */
function insertDeclarationLines(text: string, block: Block, lines: readonly string[]): { text: string; caret: number } {
  // Before the first nested rule (a line ending in `{` inside the block), else at the end.
  const body = text.slice(block.open + 1, block.close)
  const nested = body.search(/\n[^\n;{}]*\{/)
  const at = nested === -1 ? block.close : block.open + 1 + nested
  const lead = text.slice(0, at)
  // Keep the whitespace that separated the declarations from what follows.
  const gap = lead.slice(lead.replace(/\s*$/, '').length)
  const before = closedBefore(text, at)
  const inner = indent(block.depth)
  const insert = lines.map((line) => `\n${inner}${line}`).join('')
  const head = before + insert
  const rest = text.slice(at)
  // At the block's end the closing brace gets its own line (dropping any
  // blank, indented line it had); before a nested rule the gap stays.
  const separator = at === block.close
    ? `\n${indent(block.depth - 1)}`
    : gap.includes('\n') ? gap : '\n'
  return { text: head + separator + rest, caret: head.length }
}

/** Add `action`'s declarations to the block at `caret` (the primary rule without one). */
export function insertDeclarations(text: string, action: DeclarationAction, caret?: number): { text: string; caret: number } | null {
  const block = targetBlock(text, caret)
  return block ? insertDeclarationLines(text, block, DECLARATIONS[action]) : null
}

/**
 * Set one declaration in the block at `caret` (the primary rule without
 * one): replace its value when the block already declares the property,
 * otherwise add it.
 */
export function setDeclaration(text: string, prop: string, value: string, caret?: number): { text: string; caret: number } | null {
  const block = targetBlock(text, caret)
  if (!block) return null
  const existing = blockDeclarations(text, block).find((declaration) => declaration.prop === prop)
  if (existing) {
    const replacement = `${prop}: ${value};`
    return {
      text: text.slice(0, existing.start) + replacement + text.slice(existing.end),
      caret: existing.start + replacement.length,
    }
  }
  return insertDeclarationLines(text, block, [`${prop}: ${value};`])
}

/**
 * Where to put the caret to start writing in the primary rule: on a fresh,
 * indented line (added to the text) inside an empty rule, or right after the
 * rule's last own declaration. Null when the text has no complete rule.
 */
export function writingCaret(text: string): { text: string; caret: number } | null {
  const block = targetBlock(text)
  if (!block) return null
  const body = text.slice(block.open + 1, block.close)
  if (body.trim() === '') {
    const line = `\n${indent(block.depth)}`
    return { text: `${text.slice(0, block.open + 1)}${line}\n${text.slice(block.close)}`, caret: block.open + 1 + line.length }
  }
  // A fresh line after the rule's last own declaration (or at the top when it only nests).
  const last = blockDeclarations(text, block).at(-1)
  const before = last ? closedBefore(text, last.end) : text.slice(0, block.open + 1)
  const line = `\n${indent(block.depth)}`
  return { text: `${before}${line}${text.slice(last?.end ?? block.open + 1)}`, caret: before.length + line.length }
}
