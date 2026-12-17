/**
 * The CSS tool strip, inside the code card. Like a code-first builder's quick
 * actions it reacts to the rule: plain rules get layout starters (flex,
 * column, grid); a flex rule gets justify / align / direction / wrap; a grid
 * rule gets column presets. Spacing, type and colour menus offer the site's
 * framework tokens. Queries are sized from the live canvas.
 *
 * Everything acts on the block the caret is in: with the caret inside
 * `@media (…) { }` or `&:hover { }`, the options read that block and write
 * into it; elsewhere, the rule itself.
 *
 * Every option is a text edit. Hovering it (or reaching it with the
 * keyboard) previews the edit — the CSS editor shows the resulting code and
 * the canvas shows the result — and clicking applies it.
 */
import { useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useEditorStore } from '@instatic/host-hooks'
import type { CanvasMeasures } from './canvas'
import {
  declarationsAt,
  insertDeclarations,
  insertQuickAction,
  setDeclaration,
  type TextEdit,
} from './css/quickActions'
import { tokenChoices, type TokenOption } from './css/tokens'
import { SideScroll } from './SideScroll'

interface CssQuickActionsProps {
  text: string
  /** Caret in `text`; the strip acts on the block around it. */
  caret: number | undefined
  readonly: boolean
  measures: CanvasMeasures
  onApply: (edit: TextEdit) => void
  onPreview: (edit: TextEdit | null) => void
}

const JUSTIFY: TokenOption[] = ['flex-start', 'center', 'space-between', 'space-around', 'flex-end'].map((v) => ({ label: v, value: v }))
const ALIGN: TokenOption[] = ['stretch', 'center', 'flex-start', 'flex-end', 'baseline'].map((v) => ({ label: v, value: v }))
const COLUMNS: TokenOption[] = [
  { label: '1 column', value: '1fr' },
  { label: '2 columns', value: 'repeat(2, minmax(0, 1fr))' },
  { label: '3 columns', value: 'repeat(3, minmax(0, 1fr))' },
  { label: '4 columns', value: 'repeat(4, minmax(0, 1fr))' },
  { label: 'auto-fit', value: 'repeat(auto-fit, minmax(min(100%, 16rem), 1fr))' },
]


/** Approximate height of one menu row, for choosing a side before render. */
const MENU_ROW_PX = 26
const MENU_GAP_PX = 2
const MENU_MARGIN_PX = 8
const MENU_WIDTH_PX = 180

/**
 * Where a strip menu opens: below its button, or above when there is more
 * room there and not enough below for every option. It is as tall as the
 * room on that side allows (scrolling only if even that is short), and kept
 * inside the window horizontally.
 */
export function menuPlacement(
  rect: Pick<DOMRect, 'left' | 'top' | 'bottom'>,
  optionCount: number,
  viewport: { width: number; height: number } = { width: window.innerWidth, height: window.innerHeight },
): { side: 'below' | 'above'; style: React.CSSProperties } {
  const needed = optionCount * MENU_ROW_PX + MENU_MARGIN_PX
  const below = viewport.height - rect.bottom - MENU_GAP_PX - MENU_MARGIN_PX
  const above = rect.top - MENU_GAP_PX - MENU_MARGIN_PX
  const side = below >= needed || below >= above ? 'below' : 'above'
  const x = Math.max(MENU_MARGIN_PX, Math.min(rect.left, viewport.width - MENU_WIDTH_PX - MENU_MARGIN_PX))
  const style = side === 'below'
    ? { '--menu-x': `${x}px`, '--menu-y': `${rect.bottom + MENU_GAP_PX}px`, '--menu-max-h': `${Math.max(0, below)}px` }
    : { '--menu-x': `${x}px`, '--menu-bottom': `${viewport.height - rect.top + MENU_GAP_PX}px`, '--menu-max-h': `${Math.max(0, above)}px` }
  return { side, style: style as React.CSSProperties }
}

/** Pointer and keyboard handlers that preview `edit` while the control is hovered or focused. */
function previewHandlers(edit: TextEdit, onPreview: (edit: TextEdit | null) => void) {
  return {
    // A move, not an enter: applying an option changes the strip, which can
    // slide another option under a pointer that stayed still.
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.movementX !== 0 || event.movementY !== 0) onPreview(edit)
    },
    onPointerLeave: () => onPreview(null),
    // Keyboard focus only: a menu's first item takes focus on open, which
    // must not preview by itself.
    onFocus: (event: FocusEvent<HTMLButtonElement>) => {
      if (event.currentTarget.matches(':focus-visible')) onPreview(edit)
    },
    onBlur: () => onPreview(null),
  }
}

interface ToolProps {
  edit: TextEdit
  disabled: boolean
  title: string
  ariaLabel?: string
  pressed?: boolean
  onApply: (edit: TextEdit) => void
  onPreview: (edit: TextEdit | null) => void
  children: ReactNode
}

/** A strip button: previews on hover, applies on click. */
function Tool({ edit, disabled, title, ariaLabel, pressed, onApply, onPreview, children }: ToolProps) {
  return (
    <button
      type="button"
      className="icp-tool"
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      {...previewHandlers(edit, onPreview)}
      onClick={() => {
        onPreview(null)
        onApply(edit)
      }}
    >
      {children}
    </button>
  )
}

/** A strip button that opens a short menu of values, each previewed on hover. */
function ToolMenu({ label, title, prop, options, declare, disabled, onApply, onPreview }: {
  label: string
  title: string
  prop: string
  options: TokenOption[]
  declare: (prop: string, value: string) => TextEdit
  disabled: boolean
  onApply: (edit: TextEdit) => void
  onPreview: (edit: TextEdit | null) => void
}) {
  const [rect, setRect] = useState<DOMRect | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const close = () => {
    onPreview(null)
    setRect(null)
  }
  const place = rect ? menuPlacement(rect, options.length) : null
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="icp-tool"
        disabled={disabled || options.length === 0}
        title={title}
        aria-haspopup="menu"
        aria-expanded={rect !== null}
        onClick={() => (rect ? close() : setRect(buttonRef.current?.getBoundingClientRect() ?? null))}
      >
        {label} ▾
      </button>
      {rect && createPortal(
        <div
          className="icp-menu"
          role="menu"
          aria-label={title}
          data-place={place!.side}
          style={place!.style}
          onKeyDown={(event) => { if (event.key === 'Escape') close() }}
        >
          <div className="icp-menu-scrim" onMouseDown={close} />
          <div className="icp-menu-list">
            {options.map((option) => {
              const edit = declare(prop, option.value)
              return (
                <button
                  key={option.value}
                  type="button"
                  role="menuitem"
                  className="icp-menu-item"
                  autoFocus={option === options[0]}
                  {...previewHandlers(edit, onPreview)}
                  onClick={() => {
                    close()
                    onApply(edit)
                  }}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

export function CssQuickActions({ text, caret, readonly, measures, onApply, onPreview }: CssQuickActionsProps) {
  const framework = useEditorStore((s) => s.site?.settings.framework)
  const tokens = tokenChoices(framework)
  const declarations = declarationsAt(text, caret)
  const declare = (prop: string, value: string): TextEdit => (t) => setDeclaration(t, prop, value, caret)
  const display = declarations.display ?? ''
  const isFlex = display === 'flex' || display === 'inline-flex'
  const isGrid = display === 'grid' || display === 'inline-grid'
  const width = measures.viewportWidth
  const container = measures.container
  const actions = { onApply, onPreview }
  const menu = (label: string, title: string, prop: string, options: TokenOption[]) => (
    <ToolMenu label={label} title={title} prop={prop} options={options} declare={declare} disabled={readonly} {...actions} />
  )
  const direction = declarations['flex-direction'] === 'column' ? 'column' : 'row'
  const wrapped = declarations['flex-wrap'] === 'wrap'

  return (
    <SideScroll className="icp-bar icp-card-bar" label="Insert">
      <Tool
        edit={(t) => (width ? insertQuickAction(t, { kind: 'media', widthPx: width }, caret) : null)}
        disabled={!width || readonly}
        title="Media query at the canvas width"
        ariaLabel={width ? `Insert media query at the canvas width, ${width}px` : 'Insert media query'}
        {...actions}
      >
        @media {width ?? '–'}
      </Tool>
      <Tool
        edit={(t) => (container ? insertQuickAction(t, { kind: 'container', widthPx: container.width }, caret) : null)}
        disabled={!container || readonly}
        title={container?.source === 'container' ? 'Container query at the container width' : 'Container query at the parent width'}
        ariaLabel={container
          ? `Insert container query at the ${container.source === 'container' ? 'container' : 'parent'} width, ${container.width}px`
          : 'Insert container query'}
        {...actions}
      >
        @container {container?.width ?? '–'}
      </Tool>
      <Tool edit={(t) => insertQuickAction(t, { kind: 'has-me' }, caret)} disabled={readonly} title="Make the parent a query container" ariaLabel="Make the parent a query container" {...actions}>
        :has(&gt;&amp;)
      </Tool>
      <span className="icp-divider" aria-hidden="true" />

      {isFlex ? (
        <>
          <Tool
            edit={declare('flex-direction', direction === 'column' ? 'row' : 'column')}
            disabled={readonly}
            title="Switch flex direction"
            ariaLabel={`Flex direction: ${direction} (switch)`}
            {...actions}
          >
            {direction === 'column' ? '↓ column' : '→ row'}
          </Tool>
          {menu('justify', 'Justify content', 'justify-content', JUSTIFY)}
          {menu('align', 'Align items', 'align-items', ALIGN)}
          <Tool edit={declare('flex-wrap', wrapped ? 'nowrap' : 'wrap')} disabled={readonly} pressed={wrapped} title="Wrap onto new lines" {...actions}>
            wrap
          </Tool>
        </>
      ) : isGrid ? (
        <>
          {menu('columns', 'Grid columns', 'grid-template-columns', COLUMNS)}
          <Tool edit={declare('place-items', 'center')} disabled={readonly} title="Center items" {...actions}>center</Tool>
        </>
      ) : (
        <>
          <Tool edit={(t) => insertDeclarations(t, 'flex-row', caret)} disabled={readonly} title="Display: flex row" ariaLabel="Insert display flex row" {...actions}>flex</Tool>
          <Tool edit={(t) => insertDeclarations(t, 'flex-column', caret)} disabled={readonly} title="Display: flex column" ariaLabel="Insert display flex column" {...actions}>column</Tool>
          <Tool edit={(t) => insertDeclarations(t, 'grid', caret)} disabled={readonly} title="Display: grid" ariaLabel="Insert display grid" {...actions}>grid</Tool>
        </>
      )}
      <span className="icp-divider" aria-hidden="true" />

      {(isFlex || isGrid) && menu('gap', 'Gap', 'gap', tokens.spacing)}
      {menu('padding', 'Padding', 'padding', tokens.spacing)}
      {menu('margin', 'Margin', 'margin', tokens.spacing)}
      {menu('font', 'Font size', 'font-size', tokens.fontSize)}
      {menu('color', 'Text colour', 'color', tokens.color)}
      {menu('bg', 'Background colour', 'background-color', tokens.color)}
    </SideScroll>
  )
}
