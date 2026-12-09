import { describe, expect, it } from 'bun:test'
import { formatElement, formatNodes, stripEditorAttributes } from './htmlSource'

const canvasElementSource = (el: Element) => formatElement(stripEditorAttributes(el))

function element(html: string): Element {
  const host = document.createElement('div')
  host.innerHTML = html.trim()
  return host.firstElementChild!
}

describe('canvasElementSource', () => {
  it('strips canvas-only attributes and pretty-prints block children', () => {
    const el = element(`
      <section class="hero" data-node-id="n1" data-module-id="base.container" tabindex="0" data-canvas-selected="true">
        <h1 class="hero__title" data-node-id="n2" data-module-id="base.text" tabindex="0">Hello <strong>world</strong></h1>
        <img src="/a.png" alt="" data-node-id="n3" data-module-id="base.image">
      </section>`)
    expect(canvasElementSource(el)).toBe(`<section class="hero">
  <h1 class="hero__title">Hello <strong>world</strong></h1>
  <img src="/a.png" alt>
</section>`)
  })

  it('keeps an authored tabindex on non-canvas elements and escapes text', () => {
    const el = element('<p data-node-id="n1"><a href="?a=1&amp;b=2" tabindex="0">1 &lt; 2</a></p>')
    expect(canvasElementSource(el)).toBe('<p><a href="?a=1&amp;b=2" tabindex="0">1 &lt; 2</a></p>')
  })

  it('prints comments on their own line and top-level runs one per line', () => {
    const el = element('<div><!-- base.loop (not rendered) --><span>a</span></div>')
    expect(formatElement(el)).toBe('<div>\n  <!-- base.loop (not rendered) -->\n  <span>a</span>\n</div>')
    const host = document.createElement('div')
    host.innerHTML = '<p>a</p>  text  <hr>'
    expect(formatNodes([...host.childNodes])).toBe('<p>a</p>\ntext\n<hr>')
  })
})
