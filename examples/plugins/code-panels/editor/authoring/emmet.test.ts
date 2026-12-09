import { describe, expect, it } from 'bun:test'
import { abbreviationBefore, expandAbbreviation } from './emmet'

const expand = (abbr: string, indent = '') => expandAbbreviation(abbr, indent)?.text ?? null

describe('expandAbbreviation', () => {
  it('expands nesting, siblings, classes, ids and text', () => {
    expect(expand('section.hero>h1.hero__title{Hello}+p')).toBe(
      '<section class="hero">\n  <h1 class="hero__title">Hello</h1>\n  <p></p>\n</section>',
    )
    expect(expand('#app.a.b')).toBe('<div id="app" class="a b"></div>')
  })

  it('repeats with numbering and implies child tags', () => {
    expect(expand('ul>.item-$*3')).toBe(
      '<ul>\n  <li class="item-1"></li>\n  <li class="item-2"></li>\n  <li class="item-3"></li>\n</ul>',
    )
    expect(expand('ul>li*2>a')).toBe(
      '<ul>\n  <li>\n    <a href=""></a>\n  </li>\n  <li>\n    <a href=""></a>\n  </li>\n</ul>',
    )
  })

  it('accepts the repeat before or after text and classes', () => {
    const expected = '<ul class="list">\n  <li class="list__item">Item 1</li>\n  <li class="list__item">Item 2</li>\n</ul>'
    expect(expand('ul.list>li.list__item*2{Item $}')).toBe(expected)
    expect(expand('ul.list>li.list__item{Item $}*2')).toBe(expected)
  })

  it('climbs with ^ and groups with ()', () => {
    expect(expand('div>p^span')).toBe('<div>\n  <p></p>\n</div>\n<span></span>')
    expect(expand('(header>nav)+footer')).toBe('<header>\n  <nav></nav>\n</header>\n<footer></footer>')
  })

  it('reads attributes and keeps void elements open-only', () => {
    expect(expand('a[href="/about" target=_blank]{About}')).toBe('<a href="/about" target="_blank">About</a>')
    expect(expand('img.logo[alt=""]')).toBe('<img class="logo" alt="" src="">')
  })

  it('indents continuation lines and places the caret in the first empty spot', () => {
    const result = expandAbbreviation('div>p', '    ')!
    expect(result.text).toBe('<div>\n      <p></p>\n    </div>')
    expect(result.text.slice(0, result.caret)).toBe('<div>\n      <p>')
  })

  it('leaves prose and unknown bare words alone', () => {
    expect(expand('Hello world')).toBeNull()
    expect(expand('hello')).toBeNull()
    expect(expand('div{unclosed')).toBeNull()
  })
})

describe('abbreviationBefore', () => {
  it('takes the text after the last complete tag', () => {
    expect(abbreviationBefore('  ul>li*3')).toBe('ul>li*3')
    expect(abbreviationBefore('<div>p.lead')).toBe('p.lead')
    expect(abbreviationBefore('<div class="a')).toBeNull()
  })
})
