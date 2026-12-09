/**
 * Editable HTML round-trips through the real editor store: print a subtree,
 * edit the text, reconcile it back, and check that nodes keep their identity.
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import type { PageNode } from '@core/page-tree'
import { useEditorStore } from '@site/store/store'
import '@modules/base/index'
import { activeTree } from '../activeTree'
import { applyHtmlEditPlan, markupProblem, onlyAdds, planHtmlEdit, type HtmlEditPlan, type PlanOptions } from './editHtml'
import { nodeSource } from './treeSource'

function store() {
  return useEditorStore.getState()
}

function page() {
  return store().site!.pages[0]
}

function node(id: string): PageNode {
  return page().nodes[id]
}

const noCanvas = () => null

function source(id: string): string {
  return nodeSource(id, { tree: page(), styleRules: store().site!.styleRules, renderedElement: noCanvas })
}

function edit(id: string, text: string, options: Partial<PlanOptions> = {}): HtmlEditPlan {
  const plan = planHtmlEdit(page(), store().site!.styleRules, id, text, {
    mode: 'commit',
    sessionCreated: new Set(),
    renderedElement: noCanvas,
    ...options,
  })
  applyHtmlEditPlan(plan, store, activeTree)
  return plan
}

let sectionId = ''
let titleId = ''
let bodyId = ''

beforeEach(() => {
  useEditorStore.setState({ site: null, selectedNodeId: null, selectedNodeIds: [] })
  store().createSite('Test')
  const rootId = page().rootNodeId
  sectionId = store().insertNode('base.container', { tag: 'section' }, rootId)
  titleId = store().insertNode('base.text', { tag: 'h1', text: 'Hello' }, sectionId)
  bodyId = store().insertNode('base.text', { tag: 'p', text: 'Body copy' }, sectionId)
  const hero = store().createClass('hero')
  store().addNodeClass(sectionId, hero.id)
})

describe('nodeSource', () => {
  it('prints the subtree from the page tree', () => {
    expect(source(sectionId)).toBe('<section class="hero">\n  <h1>Hello</h1>\n  <p>Body copy</p>\n</section>')
  })
})

describe('reconcileHtml', () => {
  it('edits text, tags, classes and attributes in place, keeping node ids', () => {
    const result = edit(sectionId, `<section class="hero hero--dark" id="top">
  <h2 class="hero__title">Hello there</h2>
  <p>Body copy</p>
</section>`)
    expect(result.replacement).toEqual([sectionId])
    expect(node(sectionId).children).toEqual([titleId, bodyId])
    expect(node(titleId).props).toMatchObject({ tag: 'h2', text: 'Hello there' })
    expect(node(sectionId).props.htmlAttributes).toEqual({ id: 'top' })
    const names = (id: string) => node(id).classIds.map((cid) => store().site!.styleRules[cid].name)
    expect(names(sectionId)).toEqual(['hero', 'hero--dark'])
    expect(names(titleId)).toEqual(['hero__title'])
  })

  it('adds new elements as nodes and removes deleted ones on commit', () => {
    edit(sectionId, `<section class="hero">
  <h1>Hello</h1>
  <a href="/about" target="_blank">About <strong>us</strong></a>
</section>`)
    const children = node(sectionId).children
    expect(children[0]).toBe(titleId)
    expect(page().nodes[bodyId]).toBeUndefined()
    const link = node(children[1])
    expect(link.moduleId).toBe('base.link')
    expect(link.props).toMatchObject({ href: '/about', target: '_blank' })
    expect(link.children.map((id) => node(id).props)).toEqual([
      expect.objectContaining({ text: 'About ', tag: 'none' }),
      expect.objectContaining({ text: 'us', tag: 'strong' }),
    ])
    expect(source(sectionId)).toBe(
      '<section class="hero">\n  <h1>Hello</h1>\n  <a href="/about" target="_blank">About <strong>us</strong></a>\n</section>',
    )
  })

  it('keeps pre-existing nodes during a live edit and removes only nodes the session created', () => {
    const live = edit(sectionId, '<section class="hero">\n  <h1>Hello</h1>\n  <p>New</p>\n</section>', { mode: 'live' })
    // The old paragraph was matched and edited in place.
    expect(node(sectionId).children).toEqual([titleId, bodyId])
    expect(node(bodyId).props.text).toBe('New')
    expect(live.created).toEqual([])

    const added = edit(sectionId, '<section class="hero">\n  <h1>Hello</h1>\n  <p>New</p>\n  <hr>\n</section>', { mode: 'live' })
    const [hrId] = added.created
    expect(node(sectionId).children).toEqual([titleId, bodyId, hrId])

    // Deleting both mid-edit: only the session's own <hr> goes; the paragraph stays.
    edit(sectionId, '<section class="hero">\n  <h1>Hello</h1>\n</section>', { mode: 'live', sessionCreated: new Set([hrId]) })
    expect(node(sectionId).children).toEqual([titleId, bodyId])
  })

  it('keeps siblings added in a live edit of a child from duplicating on the next pause', () => {
    const first = edit(titleId, '<h1>Hello</h1>\n<p>new</p>', { mode: 'live' })
    expect(first.created).toHaveLength(1)
    const [newId] = first.created
    expect(node(sectionId).children).toEqual([titleId, newId, bodyId])

    const second = edit(titleId, '<h1>Hello</h1>\n<p>newer</p>', {
      mode: 'live',
      span: first.replacement,
      sessionCreated: new Set(first.created),
    })
    expect(second.created).toEqual([])
    expect(node(sectionId).children).toEqual([titleId, newId, bodyId])
    expect(node(newId).props.text).toBe('newer')
  })

  it('treats an identical element moved within its list as a move', () => {
    edit(sectionId, '<section class="hero">\n  <p>Body copy</p>\n  <h1>Hello</h1>\n</section>')
    expect(node(sectionId).children).toEqual([bodyId, titleId])
  })

  it('reports refused markup instead of applying it', () => {
    const result = edit(sectionId, '<section class="hero" onclick="x()">\n  <h1>Hello</h1>\n  <p>Body copy</p>\n  <script>alert(1)</script>\n</section>')
    expect(result.warnings.join(' ')).toContain('onclick')
    expect(result.warnings.join(' ')).toContain('<script>')
    expect(node(sectionId).children).toEqual([titleId, bodyId])
    expect(node(sectionId).props.htmlAttributes).toEqual({})
  })

  it('turns a text element with inline children into a container', () => {
    const result = edit(bodyId, '<p>Body <em>copy</em></p>')
    const [replacement] = result.replacement
    expect(replacement).not.toBe(bodyId)
    expect(node(replacement).moduleId).toBe('base.container')
    expect(node(sectionId).children).toEqual([titleId, replacement])
    expect(source(replacement)).toBe('<p>Body <em>copy</em></p>')
  })

  it('plans nothing for an unchanged edit', () => {
    const plan = edit(sectionId, source(sectionId))
    expect(plan.updates).toEqual([])
    expect(plan.lists).toEqual([])
    expect(plan.deletes).toEqual([])
  })

  it('coalesces typing in one element into a single undo step', () => {
    edit(titleId, '<h1>Hello w</h1>', { mode: 'live' })
    edit(titleId, '<h1>Hello wo</h1>', { mode: 'live' })
    edit(titleId, '<h1>Hello world</h1>', { mode: 'live' })
    expect(node(titleId).props.text).toBe('Hello world')
    store().undo()
    expect(node(titleId).props.text).toBe('Hello')
  })
})

describe('onlyAdds', () => {
  const plan = (id: string, text: string) => planHtmlEdit(page(), store().site!.styleRules, id, text, {
    mode: 'commit',
    sessionCreated: new Set(),
    renderedElement: noCanvas,
  })

  it('accepts markup added inside or after an element that prints back exactly', () => {
    const printed = source(sectionId)
    const close = printed.lastIndexOf('</')
    expect(onlyAdds(plan(sectionId, `${printed.slice(0, close)}<hr>${printed.slice(close)}`), page())).toBe(true)
    expect(onlyAdds(plan(sectionId, `${printed}\n<hr>`), page())).toBe(true)
  })

  it('refuses an insert that would also change, reorder or remove existing nodes', () => {
    const changed = '<section class="hero">\n  <h1>Changed</h1>\n  <p>Body copy</p>\n  <hr>\n</section>'
    const reordered = '<section class="hero">\n  <p>Body copy</p>\n  <h1>Hello</h1>\n  <hr>\n</section>'
    const dropped = '<section class="hero">\n  <h1>Hello</h1>\n  <hr>\n</section>'
    expect(onlyAdds(plan(sectionId, changed), page())).toBe(false)
    expect(onlyAdds(plan(sectionId, reordered), page())).toBe(false)
    expect(onlyAdds(plan(sectionId, dropped), page())).toBe(false)
  })
})

describe('markupProblem', () => {
  it('accepts balanced markup and waits on half-typed markup', () => {
    expect(markupProblem('<div class="a"><img src="x"><br/></div>')).toBeNull()
    expect(markupProblem('<p>1 &lt; 2</p><!-- note -->')).toBeNull()
    expect(markupProblem('<div><sectio')).toBe('Finish the tag you are typing.')
    expect(markupProblem('<div><p>x</div>')).toBe('Close <p> before </div>.')
    expect(markupProblem('<div>')).toBe('Close <div>.')
    expect(markupProblem('<a href="x>y">t</a>')).toBeNull()
  })
})
