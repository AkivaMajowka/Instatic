/**
 * Minimal, tolerant CSS block parser for the Code panel.
 *
 * The browser CSSOM cannot be used here: authored text is *nested* CSS with
 * builder sugar (`&__elem`, `to-rem()`), which CSSOM either rejects or rewrites.
 * This parser only understands structure — blocks, declarations and comments —
 * and leaves every value verbatim, so the flatten/nest transforms can be pure
 * string operations on top of it.
 */

export interface CssDeclaration {
  type: 'declaration'
  /** Full declaration text without the trailing `;`, e.g. `color: red`. */
  text: string
}

export interface CssBlock {
  type: 'block'
  /** Everything before `{`, trimmed (a selector list or an at-rule prelude). */
  prelude: string
  children: CssNode[]
}

export type CssNode = CssDeclaration | CssBlock

export class CssSyntaxError extends Error {
  readonly offset: number

  constructor(message: string, offset: number) {
    super(message)
    this.name = 'CssSyntaxError'
    this.offset = offset
  }
}

/** Remove `/* … *\/` comments, keeping string literals intact. */
export function stripComments(source: string): string {
  let out = ''
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    if (ch === '"' || ch === "'") {
      const end = skipString(source, i)
      out += source.slice(i, end)
      i = end
      continue
    }
    if (ch === '/' && source[i + 1] === '*') {
      const close = source.indexOf('*/', i + 2)
      i = close === -1 ? source.length : close + 2
      continue
    }
    out += ch
    i++
  }
  return out
}

function skipString(source: string, start: number): number {
  const quote = source[start]
  let i = start + 1
  while (i < source.length) {
    if (source[i] === '\\') {
      i += 2
      continue
    }
    if (source[i] === quote) return i + 1
    i++
  }
  return source.length
}

/**
 * Parse CSS text into a block tree. Throws `CssSyntaxError` on unbalanced
 * braces so the panel can show an inline error instead of saving a half rule.
 */
export function parseCssTree(source: string): CssNode[] {
  const text = stripComments(source)
  const stack: CssBlock[] = [{ type: 'block', prelude: '', children: [] }]
  let buffer = ''
  let parenDepth = 0

  const flushDeclaration = () => {
    const decl = buffer.trim()
    buffer = ''
    if (decl) stack[stack.length - 1].children.push({ type: 'declaration', text: decl })
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"' || ch === "'") {
      const end = skipString(text, i)
      buffer += text.slice(i, end)
      i = end - 1
      continue
    }
    if (ch === '(') parenDepth++
    if (ch === ')') parenDepth = Math.max(0, parenDepth - 1)
    if (parenDepth > 0) {
      buffer += ch
      continue
    }
    if (ch === '{') {
      const block: CssBlock = { type: 'block', prelude: buffer.trim(), children: [] }
      buffer = ''
      if (!block.prelude) throw new CssSyntaxError('A block is missing its selector.', i)
      stack[stack.length - 1].children.push(block)
      stack.push(block)
      continue
    }
    if (ch === '}') {
      flushDeclaration()
      if (stack.length === 1) throw new CssSyntaxError('Unexpected "}".', i)
      stack.pop()
      continue
    }
    if (ch === ';') {
      flushDeclaration()
      continue
    }
    buffer += ch
  }
  if (stack.length > 1) {
    throw new CssSyntaxError(`Missing "}" to close "${stack[stack.length - 1].prelude}".`, text.length)
  }
  if (buffer.trim()) {
    // A trailing declaration outside any block is not CSS we can place.
    throw new CssSyntaxError(`"${buffer.trim()}" is outside a rule.`, text.length)
  }
  return stack[0].children
}

/**
 * Split a selector list on top-level commas (commas inside `:is(a, b)` or
 * attribute strings stay put).
 */
export function splitSelectorList(selector: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i]
    if (ch === '"' || ch === "'") {
      const end = skipString(selector, i)
      current += selector.slice(i, end)
      i = end - 1
      continue
    }
    if (ch === '(' || ch === '[') depth++
    if (ch === ')' || ch === ']') depth--
    if (ch === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

export function isAtRulePrelude(prelude: string): boolean {
  return prelude.startsWith('@')
}
