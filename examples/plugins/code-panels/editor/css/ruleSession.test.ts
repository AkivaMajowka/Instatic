import { beforeEach, describe, expect, it } from 'bun:test'
import { useEditorStore } from '@site/store/store'
import { findRuleFamily, loadRuleText, planRuleSave, previewRuleCss, type LoadedRule } from './ruleSession'

function store() {
  return useEditorStore.getState()
}

function site() {
  return store().site!
}

/** Run a save plan through the same store actions the panel uses. */
function save(primaryId: string, loaded: LoadedRule, text: string) {
  const plan = planRuleSave(site(), primaryId, loaded, text)
  if (!plan.ok) throw new Error(plan.errors.join('\n'))
  store().applyCssRules(plan.rules, plan.conditions, 'replace')
  if (plan.deleteSelectors.length > 0) store().deleteCssRules(plan.deleteSelectors)
  return plan
}

beforeEach(() => {
  useEditorStore.setState({ site: null, selectedNodeId: null, selectedNodeIds: [], activeClassId: null })
  store().createSite('Test')
})

describe('findRuleFamily', () => {
  it('collects rules that reference the primary in every selector part', () => {
    const card = store().createClass('card', { display: 'grid' })
    const hover = store().createAmbientRule({ selector: '.card:hover', styles: { color: 'red' } })
    store().createAmbientRule({ selector: '.cards', styles: { color: 'blue' } })
    store().createAmbientRule({ selector: '.card, .other', styles: { color: 'green' } })
    const ids = findRuleFamily(site(), card.id).map((rule) => rule.id)
    expect(ids).toEqual([card.id, hover.id])
  })
})

describe('loadRuleText / planRuleSave', () => {
  it('shows base styles, viewport contexts and related rules as nested text', () => {
    const card = store().createClass('card', { display: 'grid' })
    store().setClassContextStyles(card.id, 'tablet', { gap: '8px' })
    store().createAmbientRule({ selector: '.card:hover', styles: { color: 'red' } })
    const tablet = site().breakpoints.find((bp) => bp.id === 'tablet')!

    expect(loadRuleText(site(), card.id)?.text).toBe(`.card {
  display: grid;

  @media ${tablet.mediaQuery} {
    gap: 8px;
  }

  &:hover {
    color: red;
  }
}`)
  })

  it('round-trips an authored media query into a reusable condition without rounding it', () => {
    const card = store().createClass('card', { display: 'grid' })
    const loaded = loadRuleText(site(), card.id)!
    save(card.id, loaded, `.card {
  display: grid;
  @media (max-width: 760px) {
    display: block;
  }
}`)

    const stored = site().styleRules[card.id]
    expect(stored.styles).toEqual({ display: 'grid' })
    const contextIds = Object.keys(stored.contextStyles)
    expect(contextIds).toHaveLength(1)
    // 760px is NOT snapped to the 768px tablet context.
    expect(contextIds[0]).not.toBe('tablet')
    const condition = site().conditions?.find((c) => c.id === contextIds[0])
    expect(condition?.condition).toEqual({ kind: 'media', query: '(max-width: 760px)' })
    expect(loadRuleText(site(), card.id)?.text).toContain('@media (max-width: 760px) {\n    display: block;')
  })

  it('round-trips the quick-action forms: range media query, container query and :has(> &)', () => {
    const card = store().createClass('card', { display: 'grid' })
    const loaded = loadRuleText(site(), card.id)!
    save(card.id, loaded, `.card {
  display: grid;
  @media (width >= to-rem(768px)) {
    grid-template-columns: 1fr 1fr;
  }
  @container (inline-size >= to-rem(480px)) {
    gap: 2rem;
  }
  :has(> &) {
    container-type: inline-size;
  }
}`)

    const text = loadRuleText(site(), card.id)!.text
    expect(text).toContain('@media (width >= 48rem) {\n    grid-template-columns: 1fr 1fr;')
    expect(text).toContain('@container (inline-size >= 30rem) {\n    gap: 2rem;')
    expect(text).toContain(':has(> &) {\n    container-type: inline-size;')
  })

  it('creates nested selectors as rules and deletes family members removed from the text', () => {
    const card = store().createClass('card', { display: 'grid' })
    store().createAmbientRule({ selector: '.card:hover', styles: { color: 'red' } })
    const loaded = loadRuleText(site(), card.id)!

    const plan = save(card.id, loaded, `.card {
  display: flex;
  &__title { font-weight: 700; }
}`)

    expect(plan.deleteSelectors).toEqual(['.card:hover'])
    const selectors = Object.values(site().styleRules).map((rule) => rule.selector)
    expect(selectors).toContain('.card__title')
    expect(selectors).not.toContain('.card:hover')
    expect(site().styleRules[card.id].styles).toEqual({ display: 'flex' })
    // The primary keeps its identity (node classIds reference the id).
    expect(site().styleRules[card.id].selector).toBe('.card')
  })

  it('clears the primary when its declarations are all removed', () => {
    const card = store().createClass('card', { display: 'grid', color: 'red' })
    const loaded = loadRuleText(site(), card.id)!
    save(card.id, loaded, '.card {\n}')
    expect(site().styleRules[card.id].styles).toEqual({})
  })

  it('never treats an edited primary selector as a rename', () => {
    const card = store().createClass('card', { color: 'red' })
    const loaded = loadRuleText(site(), card.id)!
    const plan = planRuleSave(site(), card.id, loaded, '.cardx {\n  color: red;\n}')
    expect(plan.ok).toBe(false)
    expect(site().styleRules[card.id].styles).toEqual({ color: 'red' })
  })

  it('refuses to save text with syntax errors', () => {
    const card = store().createClass('card', { display: 'grid' })
    const loaded = loadRuleText(site(), card.id)!
    const plan = planRuleSave(site(), card.id, loaded, '.card { display: flex;')
    expect(plan.ok).toBe(false)
  })
})

describe('previewRuleCss', () => {
  it('emits the CSS a save would publish, without touching the site', () => {
    const card = store().createClass('card', { display: 'grid' })
    const loaded = loadRuleText(site(), card.id)!
    const before = JSON.stringify(site().styleRules)

    const css = previewRuleCss(site(), card.id, loaded, `.card {
  display: flex;
  gap: 8px;
  @media (width >= 600px) {
    gap: 16px;
  }
  &:hover {
    color: red;
  }
}`)!

    expect(css).toContain('.card {')
    expect(css).toContain('display: flex')
    expect(css).toMatch(/@media \(width >= 600px\) \{\s*\.card \{\s*gap: 16px/)
    expect(css).toContain('.card:hover {')
    expect(JSON.stringify(site().styleRules)).toBe(before)
  })

  it('returns null for text that does not parse', () => {
    const card = store().createClass('card', { display: 'grid' })
    const loaded = loadRuleText(site(), card.id)!
    expect(previewRuleCss(site(), card.id, loaded, '.card { display: flex;')).toBeNull()
  })
})
