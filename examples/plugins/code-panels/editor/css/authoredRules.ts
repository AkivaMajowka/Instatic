/**
 * Flat authored entries → registry rules, keeping declarations as written.
 *
 * The site importer (`cssToStyleRules`) reads declarations back through the
 * browser's CSSOM, which expands every shorthand into longhands — in a real
 * browser `background: tomato` comes back as ten `background-*` properties.
 * That is right for importing foreign stylesheets, wrong for an editor: what
 * the author typed must be what they read back. This module builds the same
 * `NewStyleRule` / `ConditionDef` shapes straight from the authored text,
 * reusing the core helpers for storage keys, the property security gate,
 * selector binding and condition identity.
 *
 * One normalization is kept on purpose: `padding` / `margin` shorthands are
 * stored per side, the registry's canonical shape (the Properties panel edits
 * sides, and the publisher collapses four sides back into the shorthand).
 */
import {
  breakpointMediaQuery,
  classKindSelector,
  makeConditionDef,
  selectorBindingClassName,
  splitCssSelectorList,
  type Breakpoint,
  type Condition,
  type ConditionDef,
} from '@core/page-tree'
import { isEmittableProperty } from '@core/publisher'
import { cssPropertyNameToStorageKey } from '@core/css-substitution'
import type { NewStyleRule } from '@core/siteImport'
import type { FlatEntry } from './nestedCss'

export interface AuthoredRulesResult {
  rules: NewStyleRule[]
  conditions: ConditionDef[]
  warnings: string[]
}

const SIDES = ['Top', 'Right', 'Bottom', 'Left'] as const

/** Split a value on top-level whitespace (keeps `calc(1px + 2px)` together). */
function splitTopLevel(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const ch of value) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (/\s/.test(ch) && depth === 0) {
      if (current) parts.push(current)
      current = ''
      continue
    }
    current += ch
  }
  if (current) parts.push(current)
  return parts
}

/**
 * `padding: 1rem 2rem` → per-side storage keys. Values built from `var()` /
 * `env()` stay a shorthand: one variable may hold several side values.
 */
function expandSides(prefix: 'padding' | 'margin', value: string): Record<string, string> | null {
  if (/\b(var|env)\(/.test(value)) return null
  const parts = splitTopLevel(value)
  if (parts.length < 1 || parts.length > 4) return null
  const [top, right = top, bottom = top, left = right] = parts
  const values = [top, right, bottom, left]
  return Object.fromEntries(SIDES.map((side, i) => [`${prefix}${side}`, values[i]]))
}

interface ParsedDeclarations {
  styles: Record<string, string>
  priorities: Record<string, 'important'>
}

function parseDeclarations(declarations: string[], selector: string, warnings: string[]): ParsedDeclarations {
  const styles: Record<string, string> = {}
  const priorities: Record<string, 'important'> = {}
  for (const declaration of declarations) {
    const colon = declaration.indexOf(':')
    if (colon <= 0) {
      warnings.push(`"${declaration}" in ${selector} is not a declaration.`)
      continue
    }
    const property = declaration.slice(0, colon).trim()
    let value = declaration.slice(colon + 1).trim()
    let important = false
    const bang = value.match(/\s*!\s*important\s*$/i)
    if (bang) {
      important = true
      value = value.slice(0, bang.index).trim()
    }
    if (!value) continue
    const kebab = property.startsWith('--') ? property : property.toLowerCase()
    const key = cssPropertyNameToStorageKey(kebab)
    if (!isEmittableProperty(key)) {
      warnings.push(`"${property}" is not allowed in site CSS and was dropped.`)
      continue
    }
    const sides = key === 'padding' || key === 'margin' ? expandSides(key, value) : null
    const entries = sides ? Object.entries(sides) : [[key, value] as const]
    for (const [storageKey, storageValue] of entries) {
      // Later declarations win, as in CSS; re-inserting moves the key last.
      delete styles[storageKey]
      styles[storageKey] = storageValue
      if (important) priorities[storageKey] = 'important'
      else delete priorities[storageKey]
    }
  }
  return { styles, priorities }
}

/** Strip one pair of wrapping parens: `(width > 1px)` → `width > 1px`. */
function unwrapParens(query: string): string {
  const q = query.trim()
  if (!q.startsWith('(') || !q.endsWith(')')) return q
  let depth = 0
  for (let i = 0; i < q.length; i++) {
    if (q[i] === '(') depth++
    if (q[i] === ')') depth--
    if (depth === 0 && i < q.length - 1) return q
  }
  return q.slice(1, -1).trim()
}

/** Parse a combined conditional prelude into a site condition. */
export function preludeCondition(prelude: string): Condition | null {
  const media = prelude.match(/^@media\s+(.+)$/i)
  if (media) return { kind: 'media', query: media[1].trim() }
  const supports = prelude.match(/^@supports\s+(.+)$/i)
  if (supports) return { kind: 'supports', query: unwrapParens(supports[1]) }
  const container = prelude.match(/^@container\s+(.+)$/i)
  if (container) {
    const rest = container[1].trim()
    const named = rest.match(/^([a-zA-Z_][\w-]*)\s+(.+)$/)
    if (named && !/^(not|and|or|style)$/i.test(named[1])) {
      return { kind: 'container', name: named[1], query: unwrapParens(named[2]) }
    }
    return { kind: 'container', query: unwrapParens(rest) }
  }
  return null
}

/**
 * Split a selector list into separately stored rules only when its parts bind
 * to different classes (the importer's rule: a class-free list or a list on
 * one class stays one rule).
 */
function selectorsForStorage(selectorList: string): string[] {
  const parts = splitCssSelectorList(selectorList)
  if (parts.length <= 1) return parts
  const bindings = parts.map(selectorBindingClassName)
  if (bindings.every((binding) => binding === null)) return [selectorList]
  if (bindings[0] !== null && bindings.every((binding) => binding === bindings[0])) return [selectorList]
  return parts
}

export function authoredRules(
  entries: FlatEntry[],
  breakpoints: ReadonlyArray<Pick<Breakpoint, 'id' | 'width' | 'mediaQuery'>>,
): AuthoredRulesResult {
  const warnings: string[] = []
  const conditions = new Map<string, ConditionDef>()
  const rules = new Map<string, NewStyleRule>()

  const contextIdFor = (prelude: string): string | null => {
    const condition = preludeCondition(prelude)
    if (!condition) {
      warnings.push(`${prelude} is not a supported condition.`)
      return null
    }
    if (condition.kind === 'media') {
      // A viewport context only when its media query matches exactly.
      const viewport = breakpoints.find((bp) => breakpointMediaQuery(bp) === condition.query)
      if (viewport) return viewport.id
    }
    const def = makeConditionDef(condition)
    conditions.set(def.id, def)
    return def.id
  }

  for (const entry of entries) {
    const contextId = entry.atRules.length > 0 ? contextIdFor(entry.atRules[0]) : null
    if (entry.atRules.length > 0 && !contextId) continue
    for (const selector of selectorsForStorage(entry.selector)) {
      const parsed = parseDeclarations(entry.declarations, selector, warnings)
      let rule = rules.get(selector)
      if (!rule) {
        const binding = selectorBindingClassName(selector)
        const isClass = binding !== null && classKindSelector(binding) === selector
        rule = {
          name: isClass ? binding : selector,
          kind: isClass ? 'class' : 'ambient',
          selector,
          order: rules.size,
          styles: {},
          contextStyles: {},
        }
        rules.set(selector, rule)
      }
      if (contextId) {
        rule.contextStyles[contextId] = { ...rule.contextStyles[contextId], ...parsed.styles }
        if (Object.keys(parsed.priorities).length > 0) {
          rule.contextStylePriorities = {
            ...rule.contextStylePriorities,
            [contextId]: { ...rule.contextStylePriorities?.[contextId], ...parsed.priorities },
          }
        }
      } else {
        rule.styles = { ...rule.styles, ...parsed.styles }
        if (Object.keys(parsed.priorities).length > 0) {
          rule.stylePriorities = { ...rule.stylePriorities, ...parsed.priorities }
        }
      }
    }
  }

  return { rules: [...rules.values()], conditions: [...conditions.values()], warnings }
}
