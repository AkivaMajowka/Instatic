import { describe, expect, it } from 'bun:test'
import { classTokenAt } from './classTokens'

describe('classTokenAt', () => {
  const doc = '<section class="hero hero--dark">\n  <h1 class="hero__title">Hi</h1>\n</section>'

  it('returns the class token under the position', () => {
    expect(classTokenAt(doc, doc.indexOf('hero'))).toBe('hero')
    expect(classTokenAt(doc, doc.indexOf('--dark'))).toBe('hero--dark')
    expect(classTokenAt(doc, doc.indexOf('__title') + 2)).toBe('hero__title')
  })

  it('returns null outside class attributes', () => {
    expect(classTokenAt(doc, doc.indexOf('section'))).toBeNull()
    expect(classTokenAt(doc, doc.indexOf('Hi'))).toBeNull()
  })
})
