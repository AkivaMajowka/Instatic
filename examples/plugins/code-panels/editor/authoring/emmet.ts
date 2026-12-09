/**
 * Emmet-style abbreviations for the HTML view: type `section.hero>h1{Hi}+p`
 * and press Tab.
 *
 * A focused subset of the Emmet syntax, written for this plugin:
 *   name  .class  #id  [attr="value" flag]  {text}
 *   >  child     +  sibling     ^  climb up     (…)  group
 *   *N repeat, with `$` (`$$` zero-padded) numbering the copies
 * A missing tag name is implied from the parent (`ul>.item` → `li`), else
 * `div` (or `span` inside inline elements).
 */

interface AbbrElement {
  kind: 'element'
  name: string | null
  id: string | null
  classes: string[]
  attrs: Array<[string, string | null]>
  text: string | null
  repeat: number
  children: AbbrNode[]
}

interface AbbrGroup {
  kind: 'group'
  repeat: number
  children: AbbrNode[]
}

type AbbrNode = AbbrElement | AbbrGroup

const INLINE = new Set(['a', 'abbr', 'b', 'button', 'cite', 'code', 'em', 'i', 'label', 'small', 'span', 'strong', 'sub', 'sup', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'])
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const IMPLIED_CHILD: Record<string, string> = { ul: 'li', ol: 'li', table: 'tr', tbody: 'tr', thead: 'tr', tr: 'td', select: 'option', dl: 'dt' }

/** Well-known element names a bare word may expand to. */
const KNOWN_TAGS = new Set([
  'a', 'abbr', 'address', 'article', 'aside', 'audio', 'b', 'blockquote', 'br', 'button', 'caption', 'cite', 'code',
  'dd', 'del', 'details', 'dfn', 'dialog', 'div', 'dl', 'dt', 'em', 'fieldset', 'figcaption', 'figure', 'footer', 'form',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'i', 'img', 'input', 'ins', 'kbd', 'label', 'legend', 'li',
  'main', 'mark', 'menu', 'nav', 'ol', 'option', 'output', 'p', 'picture', 'pre', 'q', 's', 'samp', 'search', 'section',
  'select', 'small', 'source', 'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'textarea', 'tfoot',
  'th', 'thead', 'time', 'tr', 'u', 'ul', 'var', 'video',
])

class Reader {
  pos = 0
  readonly src: string
  constructor(src: string) {
    this.src = src
  }
  peek(): string {
    return this.src[this.pos] ?? ''
  }
  done(): boolean {
    return this.pos >= this.src.length
  }
  take(re: RegExp): string {
    const match = re.exec(this.src.slice(this.pos))
    if (!match || match.index !== 0) return ''
    this.pos += match[0].length
    return match[0]
  }
  /** Text up to the matching `close`, honouring quotes; null when unterminated. */
  until(close: string): string | null {
    let out = ''
    let quote = ''
    while (!this.done()) {
      const c = this.src[this.pos++]
      if (quote) {
        if (c === quote) quote = ''
      } else if (c === '"' || c === "'") quote = c
      else if (c === close) return out
      out += c
    }
    return null
  }
}

function parseAttrs(body: string): Array<[string, string | null]> | null {
  const attrs: Array<[string, string | null]> = []
  const re = /\s*([^\s="']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/y
  let index = 0
  while (index < body.length) {
    if (/^\s*$/.test(body.slice(index))) break
    re.lastIndex = index
    const match = re.exec(body)
    if (!match) return null
    attrs.push([match[1], match[2] ?? match[3] ?? match[4] ?? null])
    index = re.lastIndex
  }
  return attrs
}

function parseElement(r: Reader): AbbrNode | null {
  if (r.peek() === '(') {
    r.pos++
    const children = parseSequence(r)
    if (!children || r.peek() !== ')') return null
    r.pos++
    return { kind: 'group', repeat: parseRepeat(r), children }
  }
  const el: AbbrElement = { kind: 'element', name: null, id: null, classes: [], attrs: [], text: null, repeat: 1, children: [] }
  const name = r.take(/^[a-zA-Z][\w:-]*/)
  if (name) el.name = name
  let parts = name ? 1 : 0
  for (;;) {
    // A repeat can come before or after the class/attribute/text parts
    // (`li*3{Item $}` and `li{Item $}*3` are the same).
    if (r.peek() === '*' && el.repeat === 1) {
      el.repeat = parseRepeat(r)
      continue
    }
    const c = r.peek()
    if (c === '.' || c === '#') {
      r.pos++
      const value = r.take(/^[\w$@-]+(?:[\w$@:/-]*[\w$@-])?/)
      if (!value) return null
      if (c === '.') el.classes.push(value)
      else el.id = value
    } else if (c === '[') {
      r.pos++
      const body = r.until(']')
      const attrs = body === null ? null : parseAttrs(body)
      if (!attrs) return null
      el.attrs.push(...attrs)
    } else if (c === '{') {
      r.pos++
      const text = r.until('}')
      if (text === null) return null
      el.text = (el.text ?? '') + text
    } else break
    parts++
  }
  if (parts === 0) return null
  if (el.repeat === 1) el.repeat = parseRepeat(r)
  return el
}

function parseRepeat(r: Reader): number {
  if (r.peek() !== '*') return 1
  r.pos++
  const count = Number(r.take(/^\d+/))
  return Number.isFinite(count) && count > 0 ? Math.min(count, 100) : 1
}

/** Parse a sequence of items joined by `>`, `+` and `^`. */
function parseSequence(r: Reader): AbbrNode[] | null {
  const root: AbbrNode[] = []
  const stack: AbbrNode[][] = [root]
  for (;;) {
    const item = parseElement(r)
    if (!item) return null
    stack[stack.length - 1].push(item)
    const op = r.peek()
    if (op === '+') {
      r.pos++
    } else if (op === '>') {
      r.pos++
      const parent: AbbrNode = item.kind === 'group' ? (item.children[item.children.length - 1] ?? item) : item
      stack.push(parent.children)
    } else if (op === '^') {
      while (r.peek() === '^') {
        r.pos++
        if (stack.length > 1) stack.pop()
      }
    } else {
      return root
    }
  }
}

export function parseAbbreviation(abbr: string): AbbrNode[] | null {
  if (!abbr || /\s/.test(abbr.replace(/\{[^}]*\}|\[[^\]]*\]/g, ''))) return null
  const r = new Reader(abbr)
  const nodes = parseSequence(r)
  if (!nodes || !r.done()) return null
  // A bare word only expands when it names an element (so prose stays prose).
  const only = nodes.length === 1 ? nodes[0] : null
  if (only?.kind === 'element' && only.children.length === 0 && only.classes.length === 0 && !only.id
    && only.attrs.length === 0 && only.text === null && only.repeat === 1 && !(only.name && KNOWN_TAGS.has(only.name.toLowerCase()))) {
    return null
  }
  return nodes
}

function numbered(value: string, index: number, count: number): string {
  return value.replace(/\$+/g, (run) => String(index).padStart(Math.min(run.length, String(count).length + run.length - 1), '0'))
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}

const CARET = '\u0000'

function renderNodes(nodes: AbbrNode[], parentTag: string | null, depth: number, indent: string): string[] {
  const lines: string[] = []
  for (const node of nodes) {
    for (let i = 1; i <= node.repeat; i++) {
      if (node.kind === 'group') {
        lines.push(...renderNodes(node.children.map((child) => withIndex(child, i, node.repeat)), parentTag, depth, indent))
        continue
      }
      lines.push(...renderElement(withIndex(node, i, node.repeat) as AbbrElement, parentTag, depth, indent))
    }
  }
  return lines
}

function withIndex(node: AbbrNode, index: number, count: number): AbbrNode {
  if (count === 1 && node.repeat === 1) return node
  if (node.kind === 'group') return node
  return {
    ...node,
    id: node.id && numbered(node.id, index, count),
    classes: node.classes.map((cls) => numbered(cls, index, count)),
    attrs: node.attrs.map(([name, value]) => [name, value && numbered(value, index, count)]),
    text: node.text && numbered(node.text, index, count),
  }
}

function renderElement(el: AbbrElement, parentTag: string | null, depth: number, indent: string): string[] {
  const pad = indent + '  '.repeat(depth)
  if (!el.name && el.classes.length === 0 && !el.id && el.attrs.length === 0 && el.text !== null && el.children.length === 0) {
    return [pad + el.text]
  }
  const tag = el.name ?? IMPLIED_CHILD[parentTag ?? ''] ?? (parentTag && INLINE.has(parentTag) ? 'span' : 'div')
  let open = `<${tag}`
  if (el.id) open += ` id="${escapeAttr(el.id)}"`
  if (el.classes.length > 0) open += ` class="${escapeAttr(el.classes.join(' '))}"`
  for (const [name, value] of el.attrs) open += value === null ? ` ${name}` : ` ${name}="${escapeAttr(value)}"`
  if (tag === 'a' && !el.attrs.some(([name]) => name === 'href')) open += ` href="${CARET}"`
  if (tag === 'img' && !el.attrs.some(([name]) => name === 'src')) open += ` src="${CARET}"`
  open += '>'
  if (VOID.has(tag)) return [pad + open]
  if (el.children.length === 0) return [`${pad}${open}${el.text ?? CARET}</${tag}>`]
  const inner = renderNodes(el.children, tag, depth + 1, indent)
  if (el.text) inner.unshift(`${pad}  ${el.text}`)
  return [pad + open, ...inner, `${pad}</${tag}>`]
}

export interface Expansion {
  text: string
  /** Offset of the first place to type (an empty element or attribute). */
  caret: number
}

/** Expand an abbreviation; continuation lines start with `indent`. */
export function expandAbbreviation(abbr: string, indent = ''): Expansion | null {
  const nodes = parseAbbreviation(abbr)
  if (!nodes) return null
  const lines = renderNodes(nodes, null, 0, indent)
  const text = lines.join('\n').slice(indent.length)
  const caret = text.indexOf(CARET)
  return { text: text.replaceAll(CARET, ''), caret: caret < 0 ? text.length : caret }
}

/**
 * The abbreviation ending at the end of `lineBefore` (the line's text up to
 * the cursor): everything after the line's last complete tag, leading
 * whitespace dropped. Null when the cursor is inside a tag.
 */
export function abbreviationBefore(lineBefore: string): string | null {
  const lastOpen = lineBefore.lastIndexOf('<')
  if (lastOpen >= 0 && lineBefore.indexOf('>', lastOpen) < 0) return null
  const tail = lastOpen >= 0 ? lineBefore.slice(lineBefore.indexOf('>', lastOpen) + 1) : lineBefore
  const abbr = tail.replace(/^\s+/, '')
  return abbr || null
}
