import { describe, expect, it } from 'bun:test'
import { parseCssTree } from './cssTree'
import { convertToRem, flattenNestedCss, nestFlatCss, selectorRelativeTo } from './nestedCss'

describe('parseCssTree', () => {
  it('keeps braces and semicolons inside strings and parens out of the structure', () => {
    const tree = parseCssTree(`.a { content: "{;}"; background: url(data:x;y); }`)
    expect(tree).toEqual([
      {
        type: 'block',
        prelude: '.a',
        children: [
          { type: 'declaration', text: 'content: "{;}"' },
          { type: 'declaration', text: 'background: url(data:x;y)' },
        ],
      },
    ])
  })

  it('drops comments', () => {
    expect(parseCssTree(`/* # Layout */ .a { /* note */ color: red; }`)).toEqual([
      { type: 'block', prelude: '.a', children: [{ type: 'declaration', text: 'color: red' }] },
    ])
  })

  it('reports unbalanced braces', () => {
    expect(() => parseCssTree('.a { color: red;')).toThrow(/Missing "}"/)
    expect(() => parseCssTree('.a { color: red; } }')).toThrow(/Unexpected/)
  })
})

describe('convertToRem', () => {
  it('converts px to rem at a 16px root', () => {
    expect(convertToRem('@media (width >= to-rem(768px))')).toBe('@media (width >= 48rem)')
    expect(convertToRem('gap: to-rem( 12px )')).toBe('gap: 0.75rem')
    expect(convertToRem('margin: to-rem(-8px)')).toBe('margin: -0.5rem')
  })
})

describe('flattenNestedCss', () => {
  it('desugars nested selectors, BEM sugar, :has(> &) and nested media', () => {
    const { css, errors } = flattenNestedCss(`
      .card {
        display: grid;
        @media (width >= to-rem(768px)) {
          grid-template-columns: 1fr 1fr;
        }
        &:hover { outline: 1px solid; }
        &__title { font-weight: 700; }
        :has(> &) { container-type: inline-size; }
        > img { width: 100%; }
      }
    `)
    expect(errors).toEqual([])
    expect(css).toBe([
      '.card {\n  display: grid;\n}',
      '@media (width >= 48rem) {\n  .card {\n    grid-template-columns: 1fr 1fr;\n  }\n}',
      '.card:hover {\n  outline: 1px solid;\n}',
      '.card__title {\n  font-weight: 700;\n}',
      ':has(> .card) {\n  container-type: inline-size;\n}',
      '.card > img {\n  width: 100%;\n}',
    ].join('\n\n'))
  })

  it('places a selector nested inside a media block under that media query', () => {
    const { css, errors } = flattenNestedCss(`.btn { @media (hover: hover) { &:hover { color: red; } } }`)
    expect(errors).toEqual([])
    expect(css).toBe('@media (hover: hover) {\n  .btn:hover {\n    color: red;\n  }\n}')
  })

  it('combines nested media queries with "and" and rejects mixed condition kinds', () => {
    expect(flattenNestedCss(`.a { @media (width >= 40rem) { @media (hover: hover) { color: red; } } }`).css)
      .toBe('@media (width >= 40rem) and (hover: hover) {\n  .a {\n    color: red;\n  }\n}')
    const mixed = flattenNestedCss(`.a { @media (width >= 40rem) { @container (width > 1px) { color: red; } } }`)
    expect(mixed.errors[0]).toMatch(/not supported/)
  })

  it('keeps declaration order when a nested block interrupts declarations', () => {
    const { css } = flattenNestedCss(`.a { color: red; &:hover { color: blue; } padding: 0; }`)
    expect(css).toBe('.a {\n  color: red;\n}\n\n.a:hover {\n  color: blue;\n}\n\n.a {\n  padding: 0;\n}')
  })

  it('expands selector lists on both levels', () => {
    const { css } = flattenNestedCss(`.a, .b { &:hover, &:focus-visible { color: red; } }`)
    expect(css).toBe('.a:hover, .a:focus-visible, .b:hover, .b:focus-visible {\n  color: red;\n}')
  })

  it('passes top-level @keyframes through and refuses nested ones', () => {
    const top = flattenNestedCss(`@keyframes spin { to { rotate: 1turn; } }`)
    expect(top.errors).toEqual([])
    expect(top.css).toBe('@keyframes spin {\n  to {\n    rotate: 1turn;\n  }\n}')
    expect(flattenNestedCss(`.a { @keyframes x { to { color: red; } } }`).errors[0]).toMatch(/cannot be nested/)
  })

  it('returns parse errors instead of throwing', () => {
    expect(flattenNestedCss('.a { color: red;').errors[0]).toMatch(/Missing/)
    expect(flattenNestedCss('& { color: red; }').errors[0]).toMatch(/outside a rule/)
  })
})

describe('selectorRelativeTo', () => {
  it('replaces bounded occurrences, including BEM continuations', () => {
    expect(selectorRelativeTo('.card', '.card')).toBe('&')
    expect(selectorRelativeTo('.card:hover', '.card')).toBe('&:hover')
    expect(selectorRelativeTo('.card__title', '.card')).toBe('&__title')
    expect(selectorRelativeTo('.card--wide .x', '.card')).toBe('&--wide .x')
    expect(selectorRelativeTo(':has(> .card)', '.card')).toBe(':has(> &)')
  })

  it('does not match a longer class name', () => {
    expect(selectorRelativeTo('.cards', '.card')).toBeNull()
    expect(selectorRelativeTo('.card-x', '.card')).toBeNull()
  })
})

describe('nestFlatCss', () => {
  const flat = [
    '.card {\n  display: grid;\n}',
    '@media (width >= 48rem) {\n  .card {\n    grid-template-columns: 1fr 1fr;\n  }\n}',
    '.card:hover {\n  outline: 1px solid;\n}',
    '@media (hover: hover) {\n  .card:hover {\n    color: red;\n  }\n}',
    ':has(> .card) {\n  container-type: inline-size;\n}',
  ].join('\n')

  it('folds a rule family into one nested block', () => {
    expect(nestFlatCss(flat, '.card')).toBe(`.card {
  display: grid;

  @media (width >= 48rem) {
    grid-template-columns: 1fr 1fr;
  }

  &:hover {
    outline: 1px solid;

    @media (hover: hover) {
      color: red;
    }
  }

  :has(> &) {
    container-type: inline-size;
  }
}`)
  })

  it('round-trips: flattening the nested text yields the same rules', () => {
    const nested = nestFlatCss(flat, '.card')
    const { css, errors } = flattenNestedCss(nested)
    expect(errors).toEqual([])
    expect(nestFlatCss(css, '.card')).toBe(nested)
  })

  it('renders an empty primary rule', () => {
    expect(nestFlatCss('', '.card')).toBe('.card {\n}')
  })
})
