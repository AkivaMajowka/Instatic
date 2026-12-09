/**
 * How page nodes map to markup and back — the vocabulary the editable HTML
 * view speaks.
 *
 * Only the base modules whose markup is a plain function of their props are
 * *editable*: text, container, link, image, button and inline SVG. Every other
 * module (loops, lists, forms, components, slots, video, …) renders markup the
 * author cannot write back faithfully; those nodes are *opaque*: shown as
 * rendered, their classes and inline styles stay editable, and changes inside
 * them are reported rather than applied.
 *
 * The plugin can't read the host's module registry, so the props written for
 * new nodes are complete here (every field of the module's props schema).
 */
import type { PageNode } from '@core/page-tree'
import {
  BUILTIN_HTML_TAGS,
  CUSTOM_HTML_TAG_VALUE,
  VOID_HTML_ELEMENTS,
  normalizeAnchorTarget,
  resolveHtmlTag,
  sanitizeRenderableHtmlAttribute,
} from '@core/htmlAttributes'

export const TEXT_TAGS: ReadonlySet<string> = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'div', 'small', 'strong', 'em',
])

const BUILTIN_TAGS: ReadonlySet<string> = new Set(BUILTIN_HTML_TAGS)

/** Elements the HTML view never turns into nodes. */
const REFUSED_TAGS: ReadonlySet<string> = new Set([
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'base', 'link', 'meta',
  'template', 'slot', 'noscript', 'html', 'head', 'body',
])

/** Elements with a dedicated module the HTML view can't create; add them from the Add panel. */
const MODULE_ONLY_TAGS: ReadonlySet<string> = new Set([
  'form', 'input', 'select', 'textarea', 'option', 'label', 'fieldset', 'video', 'audio', 'picture', 'source',
])

export type EditableModule = 'base.text' | 'base.container' | 'base.link' | 'base.image' | 'base.button' | 'base.svg'

const EDITABLE_MODULES: ReadonlySet<string> = new Set<EditableModule>([
  'base.text', 'base.container', 'base.link', 'base.image', 'base.button', 'base.svg',
])

export function isEditableModule(moduleId: string): moduleId is EditableModule {
  return EDITABLE_MODULES.has(moduleId)
}

/** Modules whose children are page nodes the HTML view edits. */
export function editsChildren(node: PageNode): boolean {
  return node.moduleId === 'base.container' || node.moduleId === 'base.link' || node.moduleId === 'base.body'
}

/** A bare text run: `base.text` with no element of its own. */
export function isTextRun(node: PageNode): boolean {
  return node.moduleId === 'base.text' && node.props.tag === 'none'
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

export function hasHref(node: PageNode): boolean {
  return str(node.props.href).trim() !== ''
}

/** The element an editable node renders as, or null for a text run. */
export function editableTag(node: PageNode): string | null {
  switch (node.moduleId) {
    case 'base.text': {
      const tag = str(node.props.tag, 'p')
      if (tag === 'none') return null
      return TEXT_TAGS.has(tag) ? tag : 'p'
    }
    case 'base.container': return resolveHtmlTag(node.props.tag, node.props.customTag)
    case 'base.link': return 'a'
    case 'base.image': return 'img'
    case 'base.button': return hasHref(node) ? 'a' : 'button'
    case 'base.svg': return 'svg'
    default: return null
  }
}

/** Attributes a module derives from its own props (not `htmlAttributes`). */
const OWNED_ATTRIBUTES: Record<EditableModule, ReadonlySet<string>> = {
  'base.text': new Set(),
  'base.container': new Set(),
  'base.link': new Set(['href', 'target', 'rel']),
  'base.image': new Set(['src', 'alt', 'loading', 'decoding', 'fetchpriority', 'srcset', 'sizes']),
  'base.button': new Set(['href', 'target', 'rel', 'disabled', 'type']),
  'base.svg': new Set(),
}

export function ownedAttributes(moduleId: EditableModule): ReadonlySet<string> {
  return OWNED_ATTRIBUTES[moduleId]
}

/** The module's own attributes, printed from props. Defaults are left out. */
export function propAttributes(node: PageNode): Array<[string, string]> {
  const p = node.props
  switch (node.moduleId) {
    case 'base.link': {
      const attrs: Array<[string, string]> = [['href', str(p.href, '#')]]
      if (str(p.target)) attrs.push(['target', str(p.target)])
      return attrs
    }
    case 'base.image': {
      const attrs: Array<[string, string]> = [['src', str(p.src)]]
      if (p.loading === 'eager') attrs.push(['loading', 'eager'])
      if (p.decoding === 'sync' || p.decoding === 'auto') attrs.push(['decoding', str(p.decoding)])
      if (p.fetchPriority === 'high' || p.fetchPriority === 'low') attrs.push(['fetchpriority', str(p.fetchPriority)])
      return attrs
    }
    case 'base.button': {
      const attrs: Array<[string, string]> = []
      if (hasHref(node)) {
        attrs.push(['href', str(p.href)])
        if (str(p.target)) attrs.push(['target', str(p.target)])
      } else {
        attrs.push(['type', p.buttonType === 'reset' ? 'reset' : 'button'])
        if (p.disabled === true) attrs.push(['disabled', ''])
      }
      return attrs
    }
    default:
      return []
  }
}

/** The module's own props, read from an element's attributes. */
export function propsFromAttributes(moduleId: EditableModule, el: Element): Record<string, unknown> {
  const attr = (name: string) => el.getAttribute(name)
  switch (moduleId) {
    case 'base.link':
      return { href: attr('href') ?? '#', target: normalizeAnchorTarget(attr('target')) }
    case 'base.image': {
      const loading = attr('loading') === 'eager' ? 'eager' : 'lazy'
      const decoding = attr('decoding')
      const priority = attr('fetchpriority')
      return {
        src: attr('src') ?? '',
        loading,
        decoding: decoding === 'sync' || decoding === 'auto' ? decoding : 'async',
        fetchPriority: priority === 'high' || priority === 'low' ? priority : 'auto',
      }
    }
    case 'base.button':
      if (el.tagName.toLowerCase() === 'a') {
        return { href: attr('href') ?? '', target: normalizeAnchorTarget(attr('target')), disabled: false, buttonType: 'button' }
      }
      return { href: '', target: '', disabled: el.hasAttribute('disabled'), buttonType: attr('type') === 'reset' ? 'reset' : 'button' }
    default:
      return {}
  }
}

export interface AttributeHarvest {
  attributes: Record<string, string>
  /** Attribute names the security gate refused. */
  dropped: string[]
}

/** Authored attributes for `props.htmlAttributes`: everything except class, style and module-owned names. */
export function harvestAttributes(moduleId: EditableModule, el: Element): AttributeHarvest {
  const owned = OWNED_ATTRIBUTES[moduleId]
  const attributes: Record<string, string> = {}
  const dropped: string[] = []
  for (const { name, value } of [...el.attributes]) {
    const key = name.toLowerCase()
    if (key === 'class' || key === 'style' || owned.has(key)) continue
    const safe = sanitizeRenderableHtmlAttribute(key, value)
    if (safe === null) dropped.push(key)
    else attributes[key] = safe
  }
  return { attributes, dropped }
}

export function storedHtmlAttributes(node: PageNode): Record<string, string> {
  const raw = node.props.htmlAttributes
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, string> = {}
  for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string') out[name] = value
  }
  return out
}

/** Text content of a text-only element: `<br>` → newline, whitespace collapsed like the browser. */
export function elementText(el: Element): string {
  let out = ''
  for (const child of el.childNodes) {
    if (child.nodeType === 3) out += (child.textContent ?? '').replace(/\s+/g, ' ')
    else if (child.nodeType === 1 && (child as Element).tagName.toLowerCase() === 'br') out += '\n'
  }
  return out.replace(/^ +| +$/g, '').replace(/ *\n */g, '\n')
}

/** True when the element holds only text (and `<br>`s). */
export function isTextOnly(el: Element): boolean {
  for (const child of el.children) {
    if (child.tagName.toLowerCase() !== 'br') return false
  }
  return true
}

export type ElementPlan =
  | { kind: 'module'; moduleId: EditableModule; tag: string }
  | { kind: 'refused'; reason: string }

/** Which module a new element becomes. */
export function planElement(el: Element): ElementPlan {
  const tag = el.tagName.toLowerCase()
  if (REFUSED_TAGS.has(tag)) {
    return { kind: 'refused', reason: tag === 'script' ? '<script> was ignored — write behaviour in the JS view.' : `<${tag}> isn't allowed here.` }
  }
  if (MODULE_ONLY_TAGS.has(tag)) return { kind: 'refused', reason: `<${tag}> has its own module — add it from the Add panel.` }
  if (tag === 'a') return { kind: 'module', moduleId: 'base.link', tag }
  if (tag === 'img') return { kind: 'module', moduleId: 'base.image', tag }
  if (tag === 'svg') return { kind: 'module', moduleId: 'base.svg', tag }
  if (tag === 'button' && isTextOnly(el)) return { kind: 'module', moduleId: 'base.button', tag }
  if (TEXT_TAGS.has(tag) && isTextOnly(el)) return { kind: 'module', moduleId: 'base.text', tag }
  if (resolveHtmlTag(CUSTOM_HTML_TAG_VALUE, tag) !== tag) return { kind: 'refused', reason: `<${tag}> isn't a valid element name here.` }
  return { kind: 'module', moduleId: 'base.container', tag }
}

/** Container `tag` / `customTag` props for an element name. */
export function containerTagProps(tag: string): { tag: string; customTag: string } {
  return BUILTIN_TAGS.has(tag) ? { tag, customTag: '' } : { tag: CUSTOM_HTML_TAG_VALUE, customTag: tag }
}

export function isVoidTag(tag: string): boolean {
  return VOID_HTML_ELEMENTS.has(tag)
}

/** SVG markup stored on `base.svg`, without the root class (classes ride on `classIds`). */
export function svgMarkup(el: Element): string {
  const clone = el.cloneNode(true) as Element
  clone.removeAttribute('class')
  clone.removeAttribute('style')
  return clone.outerHTML
}

/** Complete props for a node created from `el`. */
export function newNodeProps(moduleId: EditableModule, el: Element, attributes: Record<string, string>): Record<string, unknown> {
  const tag = el.tagName.toLowerCase()
  switch (moduleId) {
    case 'base.text':
      return { text: elementText(el), tag, htmlAttributes: attributes }
    case 'base.container':
      return { ...containerTagProps(tag), htmlAttributes: attributes }
    case 'base.link':
      return { ...propsFromAttributes(moduleId, el), text: isTextOnly(el) ? elementText(el) : '', htmlAttributes: attributes }
    case 'base.image':
      return { ...propsFromAttributes(moduleId, el), htmlAttributes: attributes }
    case 'base.button':
      return { ...propsFromAttributes(moduleId, el), label: elementText(el), htmlAttributes: attributes }
    case 'base.svg':
      return { svg: svgMarkup(el), title: '' }
  }
}

/** Can an existing editable node take on this element in place (keeping its id)? */
export function canBecome(node: PageNode, el: Element): boolean {
  const tag = el.tagName.toLowerCase()
  switch (node.moduleId) {
    case 'base.text': return !isTextRun(node) && TEXT_TAGS.has(tag) && isTextOnly(el)
    case 'base.container': {
      const plan = planElement(el)
      return plan.kind === 'module' && (plan.moduleId === 'base.container' || plan.moduleId === 'base.text')
    }
    case 'base.link': return tag === 'a'
    case 'base.image': return tag === 'img'
    case 'base.button': return (tag === 'button' || tag === 'a') && isTextOnly(el)
    case 'base.svg': return tag === 'svg'
    default: return false
  }
}

/** camelCase storage key → CSS property name. */
export function storageKeyToCssProperty(key: string): string {
  if (key.startsWith('--')) return key
  return key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, '-$1-')
}

/** CSS property name → camelCase storage key. */
export function cssPropertyToStorageKey(name: string): string {
  const trimmed = name.trim()
  if (trimmed.startsWith('--')) return trimmed
  return trimmed.toLowerCase().replace(/^-(webkit|moz|ms)-/, '$1-').replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())
}

export function inlineStyleText(styles: Record<string, unknown> | undefined): string {
  if (!styles) return ''
  return Object.entries(styles)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${storageKeyToCssProperty(key)}: ${String(value)}`)
    .join('; ')
}

export function parseInlineStyle(text: string | null): Record<string, string> {
  const out: Record<string, string> = {}
  if (!text) return out
  for (const declaration of text.split(';')) {
    const colon = declaration.indexOf(':')
    if (colon < 0) continue
    const name = declaration.slice(0, colon).trim()
    const value = declaration.slice(colon + 1).trim()
    if (name && value) out[cssPropertyToStorageKey(name)] = value
  }
  return out
}
