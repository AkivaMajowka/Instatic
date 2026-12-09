/**
 * Nested authoring CSS  <->  flat CSS.
 *
 * The Code panel shows a rule the way it is authored in a code-first builder:
 *
 *   .card {
 *     display: grid;
 *     @media (width >= to-rem(768px)) { grid-template-columns: 1fr 1fr; }
 *     &:hover { outline: 1px solid; }
 *     &__title { font-weight: 700; }
 *     :has(> &) { container-type: inline-size; }
 *   }
 *
 * Instatic stores flat rules (one selector + base declarations + per-condition
 * declarations), and its CSS importer (`cssToStyleRules`) reads flat CSS only.
 * `flattenNestedCss` desugars the authored text into that flat CSS;
 * `nestFlatCss` folds the publisher's flat output for a rule family back into
 * the nested form. Both are pure string transforms over `parseCssTree`.
 */

import {
  CssSyntaxError,
  isAtRulePrelude,
  parseCssTree,
  splitSelectorList,
  type CssBlock,
  type CssNode,
} from './cssTree'

/** At-rules that may nest inside a style rule and map onto Instatic conditions. */
const CONDITIONAL_AT_RULE = /^@(media|container|supports)\b/i

export interface FlattenResult {
  /** Flat CSS text (entries + passthrough at-rules). */
  css: string
  /** The flat style entries, in source order. */
  entries: FlatEntry[]
  /** Top-level non-conditional at-rules (`@keyframes`, …), verbatim. */
  passthrough: string
  errors: string[]
}

export interface FlatEntry {
  /** Conditional at-rule preludes wrapping this entry, outermost first. */
  atRules: string[]
  selector: string
  declarations: string[]
}

/** `to-rem(24px)` → `1.5rem`, using the 16px root size browsers default to. */
export function convertToRem(text: string): string {
  return text.replace(/to-rem\(\s*(-?\d*\.?\d+)\s*px\s*\)/g, (_match, px: string) => {
    const rem = Number((Number.parseFloat(px) / 16).toFixed(4))
    return `${rem}rem`
  })
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * Resolve a nested selector list against its parent list, following CSS
 * nesting: `&` is replaced by the parent; a part without `&` is a descendant
 * (or combinator-relative) selector of the parent. String replacement — rather
 * than `:is()` wrapping — is deliberate: it makes `&__title` produce the BEM
 * class `.card__title`, which is what authors of this syntax expect.
 */
function resolveSelectors(parents: string[] | null, prelude: string): string[] {
  const parts = splitSelectorList(normalizeWhitespace(prelude))
  if (!parents) {
    for (const part of parts) {
      if (part.includes('&')) {
        throw new CssSyntaxError(`"${part}" uses "&" outside a rule.`, 0)
      }
    }
    return parts
  }
  const resolved: string[] = []
  for (const parent of parents) {
    for (const part of parts) {
      resolved.push(part.includes('&') ? part.replaceAll('&', parent) : `${parent} ${part}`)
    }
  }
  return resolved
}

function combineAtRules(atRules: string[]): string {
  if (atRules.length === 1) return atRules[0]
  const allMedia = atRules.every((rule) => /^@media\b/i.test(rule))
  if (!allMedia) {
    throw new CssSyntaxError(
      `Nesting ${atRules.join(' inside ')} is not supported — combine them into one condition.`,
      0,
    )
  }
  const queries = atRules.map((rule) => rule.replace(/^@media\s*/i, ''))
  return `@media ${queries.join(' and ')}`
}

/**
 * Desugar authored nested CSS into flat CSS. Top-level non-conditional
 * at-rules (`@keyframes`, `@font-face`) pass through verbatim.
 */
export function flattenNestedCss(source: string): FlattenResult {
  let tree: CssNode[]
  try {
    tree = parseCssTree(convertToRem(source))
  } catch (err) {
    return { css: '', entries: [], passthrough: '', errors: [err instanceof Error ? err.message : String(err)] }
  }

  const entries: FlatEntry[] = []
  const passthrough: string[] = []
  const errors: string[] = []

  const walk = (nodes: CssNode[], selectors: string[] | null, atRules: string[]) => {
    let current: FlatEntry | null = null
    for (const node of nodes) {
      if (node.type === 'declaration') {
        if (!selectors) {
          errors.push(`"${node.text}" is not inside a selector.`)
          continue
        }
        if (!current) {
          current = { atRules, selector: selectors.join(', '), declarations: [] }
          entries.push(current)
        }
        current.declarations.push(normalizeDeclaration(node.text))
        continue
      }
      // A nested block interrupts the run of declarations: later declarations
      // start a new entry so source order is preserved in the flat output.
      current = null
      if (isAtRulePrelude(node.prelude)) {
        const prelude = normalizeWhitespace(node.prelude)
        if (CONDITIONAL_AT_RULE.test(prelude)) {
          walk(node.children, selectors, [...atRules, prelude])
        } else if (!selectors && atRules.length === 0) {
          passthrough.push(serializeBlock(node, 0))
        } else {
          errors.push(`${prelude.split(/\s/)[0]} cannot be nested inside a rule.`)
        }
        continue
      }
      try {
        walk(node.children, resolveSelectors(selectors, node.prelude), atRules)
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err))
      }
    }
  }

  walk(tree, null, [])

  const blocks: string[] = []
  const valid: FlatEntry[] = []
  for (const entry of entries) {
    const body = entry.declarations.map((decl) => `  ${decl};`).join('\n')
    if (entry.atRules.length === 0) {
      blocks.push(`${entry.selector} {\n${body}\n}`)
      valid.push(entry)
      continue
    }
    try {
      const prelude = combineAtRules(entry.atRules)
      blocks.push(`${prelude} {\n  ${entry.selector} {\n${indent(body, 2)}\n  }\n}`)
      valid.push({ ...entry, atRules: [prelude] })
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err))
    }
  }
  return { css: [...blocks, ...passthrough].join('\n\n'), entries: valid, passthrough: passthrough.join('\n\n'), errors }
}

function normalizeDeclaration(text: string): string {
  const colon = text.indexOf(':')
  if (colon === -1) return normalizeWhitespace(text)
  const property = text.slice(0, colon).trim()
  const value = text.slice(colon + 1).trim()
  // Custom property values are whitespace-significant; keep them verbatim.
  return property.startsWith('--') ? `${property}: ${value}` : `${property}: ${normalizeWhitespace(value)}`
}

function indent(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces)
  return text.split('\n').map((line) => (line ? pad + line : line)).join('\n')
}

function serializeBlock(block: CssBlock, depth: number): string {
  const pad = '  '.repeat(depth)
  const inner = block.children.map((child) =>
    child.type === 'declaration'
      ? `${pad}  ${normalizeDeclaration(child.text)};`
      : serializeBlock(child, depth + 1),
  )
  return `${pad}${normalizeWhitespace(block.prelude)} {\n${inner.join('\n')}\n${pad}}`
}

// ---------------------------------------------------------------------------
// Flat → nested
// ---------------------------------------------------------------------------

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Rewrite `selector` relative to `primary`, replacing every bounded occurrence
 * of the primary selector with `&`. A match is bounded when the next character
 * cannot continue the identifier — except BEM continuations (`__elem`,
 * `--modifier`), which the nested form writes as `&__elem` / `&--modifier`.
 * Returns null when the selector does not reference the primary at all.
 */
export function selectorRelativeTo(selector: string, primary: string): string | null {
  const pattern = new RegExp(`${escapeRegExp(primary)}(?=$|__|--|[^\\w\\-\\\\])`, 'g')
  if (!pattern.test(selector)) return null
  return selector.replace(pattern, '&')
}

interface NestedGroup {
  relative: string
  base: string[]
  conditional: Array<{ prelude: string; declarations: string[] }>
}

function declarationsOf(block: CssBlock): string[] {
  return block.children.flatMap((child) =>
    child.type === 'declaration' ? [normalizeDeclaration(child.text)] : [],
  )
}

/**
 * Fold flat CSS for a rule family (the primary rule plus rules whose selector
 * references it) into one nested block. Selectors that do not reference the
 * primary are appended as separate top-level rules.
 */
export function nestFlatCss(flatCss: string, primary: string): string {
  const groups = new Map<string, NestedGroup>()
  const unrelated: string[] = []
  const groupFor = (relative: string): NestedGroup => {
    let group = groups.get(relative)
    if (!group) {
      group = { relative, base: [], conditional: [] }
      groups.set(relative, group)
    }
    return group
  }
  // The primary group always exists so an empty rule still renders `.x {}`.
  groupFor('&')

  for (const node of parseCssTree(flatCss)) {
    if (node.type !== 'block') continue
    if (!isAtRulePrelude(node.prelude)) {
      const relative = selectorRelativeTo(normalizeWhitespace(node.prelude), primary)
      if (relative === null) unrelated.push(serializeBlock(node, 0))
      else groupFor(relative).base.push(...declarationsOf(node))
      continue
    }
    const prelude = normalizeWhitespace(node.prelude)
    for (const inner of node.children) {
      if (inner.type !== 'block') continue
      const relative = selectorRelativeTo(normalizeWhitespace(inner.prelude), primary)
      if (relative === null) {
        unrelated.push(serializeBlock({ type: 'block', prelude, children: [inner] }, 0))
        continue
      }
      const group = groupFor(relative)
      const existing = group.conditional.find((c) => c.prelude === prelude)
      if (existing) existing.declarations.push(...declarationsOf(inner))
      else group.conditional.push({ prelude, declarations: declarationsOf(inner) })
    }
  }

  const lines: string[] = [`${primary} {`]
  const primaryGroup = groups.get('&')!
  for (const decl of primaryGroup.base) lines.push(`  ${decl};`)
  for (const block of primaryGroup.conditional) pushConditional(lines, block, 1)
  for (const group of groups.values()) {
    if (group.relative === '&') continue
    lines.push('', `  ${group.relative} {`)
    for (const decl of group.base) lines.push(`    ${decl};`)
    for (const block of group.conditional) pushConditional(lines, block, 2)
    lines.push('  }')
  }
  lines.push('}')
  return [lines.join('\n'), ...unrelated].join('\n\n')
}

function pushConditional(
  lines: string[],
  block: { prelude: string; declarations: string[] },
  depth: number,
): void {
  const pad = '  '.repeat(depth)
  // Blank line between a block and whatever precedes it, except right after `{`.
  if (!lines[lines.length - 1].endsWith('{')) lines.push('')
  lines.push(`${pad}${block.prelude} {`)
  for (const decl of block.declarations) lines.push(`${pad}  ${decl};`)
  lines.push(`${pad}}`)
}
