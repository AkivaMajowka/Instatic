import { describe, expect, it } from 'bun:test'
import { authoredRules, preludeCondition } from './authoredRules'
import { flattenNestedCss } from './nestedCss'

const BREAKPOINTS = [
  { id: 'tablet', width: 768, mediaQuery: '(max-width: 768px)' },
]

function rulesFor(text: string) {
  const flat = flattenNestedCss(text)
  expect(flat.errors).toEqual([])
  return authoredRules(flat.entries, BREAKPOINTS)
}

describe('authoredRules', () => {
  it('keeps shorthands exactly as typed (no CSSOM longhand expansion)', () => {
    const { rules } = rulesFor('.card { background: tomato; border: 1px solid; font: 600 1rem/1.4 serif; }')
    expect(rules).toEqual([{
      name: 'card',
      kind: 'class',
      selector: '.card',
      order: 0,
      styles: { background: 'tomato', border: '1px solid', font: '600 1rem/1.4 serif' },
      contextStyles: {},
    }])
  })

  it('stores padding and margin per side, but keeps var() shorthands whole', () => {
    const { rules } = rulesFor('.a { padding: 1rem 2rem; margin: var(--gap); }')
    expect(rules[0].styles).toEqual({
      paddingTop: '1rem', paddingRight: '2rem', paddingBottom: '1rem', paddingLeft: '2rem',
      margin: 'var(--gap)',
    })
  })

  it('maps properties to storage keys, keeps custom properties and records !important', () => {
    const { rules } = rulesFor('.a { grid-template-columns: 1fr 1fr; --Brand_color: red; color: blue !important; }')
    expect(rules[0].styles).toEqual({ gridTemplateColumns: '1fr 1fr', '--Brand_color': 'red', color: 'blue' })
    expect(rules[0].stylePriorities).toEqual({ color: 'important' })
  })

  it('drops properties the security gate refuses, with a warning', () => {
    const { rules, warnings } = rulesFor('.a { behavior: url(x.htc); color: red; }')
    expect(rules[0].styles).toEqual({ color: 'red' })
    expect(warnings[0]).toMatch(/behavior/)
  })

  it('folds a media query into a viewport context only on an exact match', () => {
    const { rules, conditions } = rulesFor(`.a {
      @media (max-width: 768px) { color: red; }
      @media (max-width: 760px) { color: blue; }
    }`)
    expect(Object.keys(rules[0].contextStyles)).toEqual(['tablet', 'media:(max-width: 760px)'])
    expect(conditions).toEqual([{
      id: 'media:(max-width: 760px)',
      label: '(max-width: 760px)',
      condition: { kind: 'media', query: '(max-width: 760px)' },
    }])
  })

  it('stores nested variants as ambient rules and the bare class as a class rule', () => {
    const { rules } = rulesFor('.card { color: red; &:hover { color: blue; } &__title { font-weight: 700; } }')
    expect(rules.map((r) => [r.selector, r.kind, r.name])).toEqual([
      ['.card', 'class', 'card'],
      ['.card:hover', 'ambient', '.card:hover'],
      ['.card__title', 'class', 'card__title'],
    ])
  })

  it('merges repeated selectors, later declarations winning', () => {
    const { rules } = rulesFor('.a { color: red; &:hover { color: blue; } color: green; padding: 0; }')
    expect(rules[0].styles).toEqual({
      color: 'green', paddingTop: '0', paddingRight: '0', paddingBottom: '0', paddingLeft: '0',
    })
  })
})

describe('preludeCondition', () => {
  it('parses media, container (named and anonymous) and supports preludes', () => {
    expect(preludeCondition('@media (width >= 48rem)')).toEqual({ kind: 'media', query: '(width >= 48rem)' })
    expect(preludeCondition('@container (inline-size >= 30rem)')).toEqual({ kind: 'container', query: 'inline-size >= 30rem' })
    expect(preludeCondition('@container card (width > 1px)')).toEqual({ kind: 'container', name: 'card', query: 'width > 1px' })
    expect(preludeCondition('@container (a > 1px) and (b > 2px)')).toEqual({ kind: 'container', query: '(a > 1px) and (b > 2px)' })
    expect(preludeCondition('@supports (display: grid)')).toEqual({ kind: 'supports', query: 'display: grid' })
  })
})
