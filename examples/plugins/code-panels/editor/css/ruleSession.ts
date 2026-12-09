/**
 * Load / save one style rule "family" as nested CSS text.
 *
 * A family is the rule the user picked (the primary) plus every editable rule
 * whose selector references it — `.card:hover`, `.card__title`,
 * `:has(> .card)` — so the nested text the author writes round-trips:
 *
 *   load:  registry rules ──generateClassCSS──▶ flat CSS ──nestFlatCss──▶ text
 *   save:  text ──flattenNestedCss──▶ flat entries ──authoredRules──▶ rules
 *          ──▶ store.applyCssRules(…, 'replace') + store.deleteCssRules(removed)
 *
 * Reading goes through the publisher's own emitter, so the panel shows exactly
 * what is published. Writing keeps declarations as authored (see
 * `authoredRules`) instead of round-tripping them through the CSSOM. Nested `@media` /
 * `@container` / `@supports` blocks become site conditions (or fold into a
 * viewport context whose media query matches exactly) — the author's query
 * is never rounded to a nearby breakpoint.
 */

import {
  isGeneratedClass,
  isGeneratedClassLocked,
  styleRuleSelector,
  type ConditionDef,
  type SiteShell,
  type StyleRule,
} from '@core/page-tree'
import { generateClassCSS, sanitizeModuleCSS } from '@core/publisher'
import { cssToStyleRules, type NewStyleRule } from '@core/siteImport'
import { splitSelectorList } from './cssTree'
import { authoredRules } from './authoredRules'
import { flattenNestedCss, nestFlatCss, selectorRelativeTo } from './nestedCss'

export type RuleSite = Pick<SiteShell, 'styleRules' | 'breakpoints' | 'conditions'>

export interface LoadedRule {
  /** The primary rule's CSS selector, e.g. `.card`. */
  selector: string
  /** Nested CSS text for the whole family. */
  text: string
  /** Selectors shown in `text` — anything missing on save gets deleted. */
  familySelectors: string[]
  /** True for framework-generated rules, which the registry locks. */
  readonly: boolean
}

export type SavePlan =
  | {
      ok: true
      rules: NewStyleRule[]
      conditions: ConditionDef[]
      /** Family members the author removed from the text. */
      deleteSelectors: string[]
      warnings: string[]
    }
  | { ok: false; errors: string[] }

function isEditableMember(rule: StyleRule): boolean {
  return !isGeneratedClass(rule) && !rule.scope && !rule.rawCss
}

/**
 * The primary rule plus every editable rule whose selector list references
 * the primary in *every* part. (`.card, .other` is excluded: nesting it would
 * turn `.other` into a descendant of `.card` on the way back.)
 */
export function findRuleFamily(site: RuleSite, primaryId: string): StyleRule[] {
  const primary = site.styleRules[primaryId]
  if (!primary) return []
  const primarySelector = styleRuleSelector(primary)
  const members = Object.values(site.styleRules).filter((rule) => {
    if (rule.id === primaryId || !isEditableMember(rule)) return false
    const parts = splitSelectorList(styleRuleSelector(rule))
    return parts.length > 0 && parts.every((part) => selectorRelativeTo(part, primarySelector) !== null)
  })
  return [primary, ...members]
}

export function loadRuleText(site: RuleSite, primaryId: string): LoadedRule | null {
  const family = findRuleFamily(site, primaryId)
  const primary = family[0]
  if (!primary) return null
  const selector = styleRuleSelector(primary)
  const flat = generateClassCSS(
    Object.fromEntries(family.map((rule) => [rule.id, rule])),
    site.breakpoints,
    site.conditions ?? [],
  )
  return {
    selector,
    text: nestFlatCss(flat, selector),
    familySelectors: family.map(styleRuleSelector),
    readonly: isGeneratedClass(primary) || isGeneratedClassLocked(primary),
  }
}

/** An empty payload for the primary, so `replace` clears it instead of skipping it. */
function emptyPrimary(primary: StyleRule): NewStyleRule {
  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = primary
  return {
    ...rest,
    styles: {},
    contextStyles: {},
    stylePriorities: undefined,
    contextStylePriorities: undefined,
  }
}

export interface SaveOptions {
  /**
   * Selectors that may be deleted when they no longer appear in the text.
   * Defaults to the loaded family — pass a narrower set for live edits, so a
   * half-typed nested selector never deletes an existing rule mid-keystroke.
   */
  deletable?: ReadonlyArray<string>
}

/**
 * Whether `text` has a top-level block for `selector` — the rule the session
 * edits. Comments are skipped; whitespace in the prelude is normalised.
 */
function hasTopLevelBlock(text: string, selector: string): boolean {
  const normalise = (value: string) => value.replace(/\s+/g, ' ').trim()
  const wanted = normalise(selector)
  let depth = 0
  let prelude = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2)
      if (close === -1) break
      i = close + 1
      continue
    }
    if (ch === '{') {
      if (depth === 0 && normalise(prelude) === wanted) return true
      depth++
      prelude = ''
    } else if (ch === '}') {
      depth = Math.max(0, depth - 1)
      prelude = ''
    } else if (ch === ';' && depth === 0) {
      prelude = ''
    } else if (depth === 0) {
      prelude += ch
    }
  }
  return false
}

/**
 * The selectors in `candidates` that can be deleted right now: they still
 * exist and are not locked framework rules. The host deletes nothing when
 * any selector in a batch is missing or locked, so one rule removed
 * elsewhere meanwhile must not cancel the rest.
 */
function deletableNow(site: RuleSite, candidates: ReadonlyArray<string>): string[] {
  const unlocked = new Set(
    Object.values(site.styleRules)
      .filter((rule) => !isGeneratedClass(rule) && !isGeneratedClassLocked(rule))
      .map(styleRuleSelector),
  )
  return candidates.filter((selector) => unlocked.has(selector))
}

export function planRuleSave(
  site: RuleSite,
  primaryId: string,
  loaded: LoadedRule,
  text: string,
  options: SaveOptions = {},
): SavePlan {
  const primary = site.styleRules[primaryId]
  if (!primary) return { ok: false, errors: ['This rule no longer exists.'] }
  if (loaded.readonly) return { ok: false, errors: ['Framework utility rules are read-only.'] }

  const flat = flattenNestedCss(text)
  if (flat.errors.length > 0) return { ok: false, errors: flat.errors }
  // An edited (or half-typed) selector is not a rename: saving would clear
  // the class and create another one. The rule stays as it is until the
  // selector reads right again.
  if (!hasTopLevelBlock(text, loaded.selector)) {
    return { ok: false, errors: [`Keep the rule's selector ${loaded.selector} — rename a class from the Selectors panel.`] }
  }

  // Style rules come straight from the authored declarations (shorthands kept
  // as typed); only verbatim at-rules such as @keyframes go through the
  // site importer, which owns their raw-CSS handling.
  const authored = authoredRules(flat.entries, site.breakpoints)
  const passthrough = flat.passthrough
    ? cssToStyleRules(flat.passthrough, { breakpoints: [], mediaTolerance: 0 })
    : null
  const invalid = passthrough?.warnings.filter((w) => w.kind === 'invalid-rule') ?? []
  if (invalid.length > 0) return { ok: false, errors: invalid.map((w) => w.message) }

  const rules = [...authored.rules, ...(passthrough?.rules ?? [])]
  const written = new Set(rules.map((rule) => rule.selector))
  if (!written.has(loaded.selector)) rules.unshift(emptyPrimary(primary))

  return {
    ok: true,
    rules,
    conditions: [...authored.conditions, ...(passthrough?.conditions ?? [])],
    deleteSelectors: deletableNow(site, options.deletable ?? loaded.familySelectors).filter(
      (selector) => selector !== loaded.selector && !written.has(selector),
    ),
    warnings: [
      ...authored.warnings,
      ...(passthrough?.warnings.filter((w) => w.kind !== 'invalid-rule').map((w) => w.message) ?? []),
    ],
  }
}

/**
 * The CSS the canvas would get if `text` were saved — for previewing an edit
 * without touching the site. Runs the same planner as a save and the
 * publisher's own emitter, so the preview is exactly the published output.
 * Null when the text doesn't parse.
 */
export function previewRuleCss(site: RuleSite, primaryId: string, loaded: LoadedRule, text: string): string | null {
  const plan = planRuleSave(site, primaryId, loaded, text)
  if (!plan.ok) return null
  const conditions = [...(site.conditions ?? [])]
  for (const condition of plan.conditions) {
    if (!conditions.some((known) => known.id === condition.id)) conditions.push(condition)
  }
  const rules: Record<string, StyleRule> = {}
  plan.rules.forEach((rule, index) => {
    const id = `preview-${index}`
    rules[id] = { ...rule, id, order: index, createdAt: 0, updatedAt: 0 }
  })
  return sanitizeModuleCSS(generateClassCSS(rules, site.breakpoints, conditions))
}
