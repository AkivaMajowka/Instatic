import { describe, expect, it } from 'bun:test'
import { flattenNestedCss } from './nestedCss'
import { declarationsAt, insertDeclarations, insertQuickAction, setDeclaration, writingCaret } from './quickActions'

describe('insertQuickAction', () => {
  it('appends a media query sized from the canvas width to the primary block', () => {
    const text = '.card {\n  display: grid;\n}'
    const result = insertQuickAction(text, { kind: 'media', widthPx: 812.4 })!
    expect(result.text).toBe('.card {\n  display: grid;\n\n  @media (width >= to-rem(812px)) {\n    \n  }\n}')
    // Caret lands inside the new block body.
    expect(result.text.slice(result.caret - 4, result.caret + 4)).toBe('    \n  }')
  })

  it('fills an empty primary block without a leading blank line', () => {
    const result = insertQuickAction('.card {\n}', { kind: 'has-me' })!
    expect(result.text).toBe('.card {\n  :has(> &) {\n    container-type: inline-size;\n  }\n}')
  })

  it('inserts into the primary block even when other top-level rules follow', () => {
    const text = '.card {\n  color: red;\n}\n\n.other {\n  color: blue;\n}'
    const result = insertQuickAction(text, { kind: 'container', widthPx: 480 })!
    expect(result.text.startsWith('.card {\n  color: red;\n\n  @container (inline-size >= to-rem(480px)) {')).toBe(true)
    expect(result.text.endsWith('.other {\n  color: blue;\n}')).toBe(true)
  })

  it('produces text that flattens cleanly', () => {
    const result = insertQuickAction('.card {\n  display: grid;\n}', { kind: 'media', widthPx: 768 })!
    const withBody = result.text.slice(0, result.caret) + 'gap: 1rem;' + result.text.slice(result.caret)
    expect(flattenNestedCss(withBody)).toMatchObject({
      css: '.card {\n  display: grid;\n}\n\n@media (width >= 48rem) {\n  .card {\n    gap: 1rem;\n  }\n}',
      errors: [],
    })
  })

  it('ignores braces inside comments and strings', () => {
    const text = '.card {\n  content: "}"; /* } */\n}'
    expect(insertQuickAction(text, { kind: 'has-me' })?.text.endsWith('container-type: inline-size;\n  }\n}')).toBe(true)
  })

  it('returns null for text without a complete block', () => {
    expect(insertQuickAction('.card {', { kind: 'has-me' })).toBeNull()
  })
})

describe('insertDeclarations', () => {
  it('adds layout declarations after the rule’s own declarations, before nested rules', () => {
    const text = '.card {\n  color: red;\n\n  &:hover {\n    color: blue;\n  }\n}'
    const result = insertDeclarations(text, 'flex-row')!
    expect(result.text).toBe('.card {\n  color: red;\n  display: flex;\n  flex-direction: row;\n\n  &:hover {\n    color: blue;\n  }\n}')
    expect(result.text.slice(0, result.caret).endsWith('flex-direction: row;')).toBe(true)
  })

  it('fills an empty rule', () => {
    expect(insertDeclarations('.card {\n}', 'grid')!.text).toBe(
      '.card {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));\n}',
    )
  })
})

describe('declarationsAt / setDeclaration', () => {
  const text = '.card {\n  display: flex;\n  /* note; with semicolon */\n  gap: 1rem;\n\n  &:hover {\n    color: blue;\n  }\n}'

  it('reads only the rule’s own declarations', () => {
    expect(declarationsAt(text)).toEqual({ display: 'flex', gap: '1rem' })
  })

  it('replaces an existing declaration in place', () => {
    const result = setDeclaration(text, 'gap', 'var(--space-l)')!
    expect(result.text).toBe(text.replace('gap: 1rem;', 'gap: var(--space-l);'))
  })

  it('adds a missing declaration before nested rules', () => {
    const result = setDeclaration(text, 'justify-content', 'center')!
    expect(declarationsAt(result.text)['justify-content']).toBe('center')
    expect(result.text.indexOf('justify-content')).toBeLessThan(result.text.indexOf('&:hover'))
  })
})

describe('the block at the caret', () => {
  const text = '.card {\n  display: flex;\n\n  @media (width >= to-rem(315px)) {\n    \n  }\n}'
  const inMedia = text.indexOf('    \n  }') + 4

  it('adds a declaration inside the @media block the caret is in, indented for it', () => {
    const result = setDeclaration(text, 'gap', 'var(--space-l)', inMedia)!
    expect(result.text).toBe('.card {\n  display: flex;\n\n  @media (width >= to-rem(315px)) {\n    gap: var(--space-l);\n  }\n}')
    // The rule's own declarations are untouched.
    expect(declarationsAt(result.text)).toEqual({ display: 'flex' })
    expect(declarationsAt(result.text, inMedia)).toEqual({ gap: 'var(--space-l)' })
  })

  it('reads and replaces declarations of the caret block only', () => {
    const withGap = setDeclaration(text, 'gap', '1rem', inMedia)!.text
    const caret = withGap.indexOf('gap: 1rem;')
    const result = setDeclaration(withGap, 'gap', '2rem', caret)!
    expect(result.text).toBe(withGap.replace('gap: 1rem;', 'gap: 2rem;'))
    expect(declarationsAt(withGap, caret)).toEqual({ gap: '1rem' })
  })

  it('inserts layout starters and nested queries into the caret block', () => {
    const flex = insertDeclarations(text, 'flex-column', inMedia)!
    expect(flex.text).toContain('  @media (width >= to-rem(315px)) {\n    display: flex;\n    flex-direction: column;\n  }')
    const nested = insertQuickAction(text, { kind: 'container', widthPx: 200 }, inMedia)!
    expect(nested.text).toBe('.card {\n  display: flex;\n\n  @media (width >= to-rem(315px)) {\n    @container (inline-size >= to-rem(200px)) {\n      \n    }\n  }\n}')
    expect(nested.text.slice(nested.caret - 6, nested.caret + 6)).toBe('      \n    }')
  })

  it('uses the primary rule when the caret is outside every block', () => {
    expect(setDeclaration('.card {\n}', 'color', 'red', 0)!.text).toBe('.card {\n  color: red;\n}')
  })

  it('produces text that flattens into the media query', () => {
    const result = setDeclaration(text, 'gap', '1rem', inMedia)!
    expect(flattenNestedCss(result.text)).toMatchObject({
      css: '.card {\n  display: flex;\n}\n\n@media (width >= 19.6875rem) {\n  .card {\n    gap: 1rem;\n  }\n}',
      errors: [],
    })
  })
})

describe('a last declaration without its semicolon', () => {
  const text = '.card {\n  display: flex\n}'

  it('is read', () => {
    expect(declarationsAt(text)).toEqual({ display: 'flex' })
  })

  it('gets its semicolon before a new declaration', () => {
    expect(setDeclaration(text, 'padding', '1rem')!.text).toBe('.card {\n  display: flex;\n  padding: 1rem;\n}')
    expect(insertDeclarations(text, 'grid')!.text.startsWith('.card {\n  display: flex;\n')).toBe(true)
  })

  it('is replaced cleanly', () => {
    expect(setDeclaration(text, 'display', 'grid')!.text).toBe('.card {\n  display: grid;\n}')
  })

  it('gets its semicolon before the writing caret', () => {
    const result = writingCaret(text)!
    expect(result.text.slice(0, result.caret)).toBe('.card {\n  display: flex;\n  ')
  })
})

describe('writingCaret', () => {
  it('opens an indented line in an empty rule', () => {
    const result = writingCaret('.card {\n}')!
    expect(result.text).toBe('.card {\n  \n}')
    expect(result.text.slice(0, result.caret)).toBe('.card {\n  ')
  })

  it('opens a fresh line after the rule’s last own declaration', () => {
    const text = '.card {\n  color: red;\n\n  &:hover {\n    color: blue;\n  }\n}'
    const result = writingCaret(text)!
    expect(result.text).toBe('.card {\n  color: red;\n  \n\n  &:hover {\n    color: blue;\n  }\n}')
    expect(result.text.slice(0, result.caret)).toBe('.card {\n  color: red;\n  ')
  })
})
