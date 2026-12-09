/**
 * Panel layout styles. Plugin bundles have no CSS-module pipeline, so the
 * plugin injects one namespaced (`icp-`) stylesheet built only from host
 * design tokens and removes it on deactivate.
 */
const STYLE_ELEMENT_ID = 'instatic-code-panels-styles'

const CSS = `
.icp-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  height: 100%;
  min-height: 0;
  padding: 0 var(--space-xs) var(--space-xs);
}
.icp-tab {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-xs);
  min-height: 0;
}
.icp-row {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
}
.icp-wrap { flex-wrap: wrap; }
.icp-spacer { flex: 1; }

/* One slim row: selector chips, or the tool strip inside a card. */
.icp-bar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 4px;
  min-height: 22px;
  overflow-x: auto;
  scrollbar-width: none;
}
.icp-chip,
.icp-tool,
.icp-icon-button {
  flex: 0 0 auto;
  height: 20px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-subtle);
  font: inherit;
  font-size: var(--text-xs);
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}
.icp-chip {
  background: var(--overlay-10);
  color: var(--text);
  font-family: var(--font-mono);
}
.icp-chip[aria-pressed='true'] {
  background: var(--accent-1);
  color: var(--bg-body);
}
.icp-icon-button {
  width: 20px;
  padding: 0;
  font-size: var(--text-s);
  text-align: center;
}
.icp-tool:hover:not(:disabled),
.icp-icon-button:hover,
.icp-chip:hover { background: var(--overlay-10); color: var(--text); }
.icp-chip[aria-pressed='true']:hover { background: var(--accent-1); color: var(--bg-body); }
.icp-tool:disabled { opacity: 0.4; cursor: default; }
.icp-tool[data-primary='true'] { color: var(--text); background: var(--overlay-10); }
.icp-chip:focus-visible,
.icp-tool:focus-visible,
.icp-icon-button:focus-visible,
.icp-link:focus-visible { outline: 1px solid var(--overlay); }
.icp-divider {
  flex: 0 0 1px;
  align-self: stretch;
  margin: 3px 2px;
  background: var(--overlay-10);
}
.icp-path {
  overflow: hidden;
  color: var(--text-subtle);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The code card: tool strip on top, editor filling the rest. */
.icp-card {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border-radius: var(--radius);
  background: var(--bg-surface);
}
.icp-card-bar {
  flex-wrap: nowrap;
  padding: 3px 4px 0;
}
.icp-bar::-webkit-scrollbar { display: none; }
/* Chips in the panel header, after the title: shorter, flush. */
.icp-header-bar {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  margin-left: 6px;
  gap: 3px;
}
.icp-header-bar .icp-chip,
.icp-header-bar .icp-icon-button {
  height: 18px;
  line-height: 18px;
}
.icp-header-bar .icp-chip { text-transform: none; letter-spacing: 0; }

/* A chip with its remove button: the × shows on hover / focus, inside the
   chip's right edge. */
.icp-chip-wrap {
  position: relative;
  display: inline-flex;
  flex: 0 0 auto;
}
.icp-chip-wrap .icp-chip { transition: padding-right 120ms ease; }
.icp-chip-wrap:hover .icp-chip,
.icp-chip-wrap:focus-within .icp-chip { padding-right: 18px; }
.icp-chip-remove {
  position: absolute;
  top: 50%;
  right: 2px;
  width: 14px;
  height: 14px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-subtle);
  font: inherit;
  font-size: var(--text-xs);
  line-height: 14px;
  text-align: center;
  cursor: pointer;
  opacity: 0;
  pointer-events: none;
  transform: translateY(-50%);
  transition: opacity 120ms ease;
}
.icp-chip-wrap:hover .icp-chip-remove,
.icp-chip-wrap:focus-within .icp-chip-remove { opacity: 1; pointer-events: auto; }
.icp-chip-remove:hover,
.icp-chip-remove:focus-visible { background: var(--overlay-10); color: var(--text); outline: none; }
.icp-chip-wrap[data-active='true'] .icp-chip-remove { color: var(--bg-body); }
.icp-chip-wrap[data-active='true'] .icp-chip-remove:hover { background: var(--overlay-20); color: var(--bg-body); }
.icp-card[data-previewing='true'] .icp-editor { box-shadow: inset 2px 0 0 var(--accent-3); }
.icp-card[data-previewing='true'] .icp-status { color: var(--accent-3); }
.icp-editor {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.icp-editor .cm-editor { height: 100%; }
.icp-status {
  flex: 0 0 auto;
  overflow: hidden;
  padding: 2px 8px;
  color: var(--text-subtle);
  font-size: var(--text-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.icp-status[data-tone='warning'] { color: var(--warning); }
.icp-status[data-tone='danger'] { color: var(--danger); }
.icp-empty {
  padding: var(--space-xs) 2px;
  color: var(--text-subtle);
  font-size: var(--text-xs);
}
.icp-tool[aria-pressed='true'] { color: var(--text); background: var(--overlay-10); }
.icp-menu-scrim { position: fixed; inset: 0; z-index: 1000; }
.icp-menu-list {
  position: fixed;
  top: var(--menu-y);
  left: var(--menu-x);
  z-index: 1001;
  display: flex;
  flex-direction: column;
  min-width: 140px;
  /* As tall as the room on its side allows (see menuPlacement). */
  max-height: var(--menu-max-h);
  overflow-y: auto;
  padding: 4px;
  border-radius: var(--radius);
  background: var(--bg-surface-2);
  box-shadow: 0 0 0 1px var(--overlay-10), var(--shadow-panel);
}
.icp-menu[data-place='above'] .icp-menu-list { top: auto; bottom: var(--menu-bottom); }
.icp-menu-item {
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  text-align: left;
  cursor: pointer;
}
.icp-menu-item:hover,
.icp-menu-item:focus-visible { background: var(--overlay-10); outline: none; }
.icp-link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--text);
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.icp-columns {
  --icp-columns: 3;
  display: grid;
  flex: 1;
  grid-template-columns: repeat(var(--icp-columns), minmax(0, 1fr));
  gap: var(--space-s);
  min-height: 0;
}
.icp-column {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  min-width: 0;
  min-height: 0;
}
.icp-column-title {
  margin: 0;
  font-size: var(--text-xs);
  font-weight: 600;
  text-transform: uppercase;
  color: var(--text-subtle);
}
.icp-toggles { gap: var(--space-xs); }
.icp-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  padding: 2px var(--space-s);
  border: 0;
  border-radius: var(--radius);
  background: transparent;
  color: var(--text-subtle);
  font: inherit;
  font-size: var(--text-xs);
  cursor: pointer;
}
.icp-toggle:hover { background: var(--overlay-10); }
.icp-toggle:focus-visible { outline: 1px solid var(--overlay); }
.icp-toggle[aria-checked='true'] { color: var(--text); }
.icp-toggle-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px var(--text-subtle);
}
.icp-toggle[aria-checked='true'] .icp-toggle-dot { background: var(--overlay); box-shadow: none; }
.icp-class-token {
  cursor: pointer;
  text-decoration: underline dotted;
  text-underline-offset: 2px;
}
.icp-class-token:hover { text-decoration-style: solid; }
.icp-command-context .icp-chip { cursor: default; }

/* Command bar — the editor's ⌘K palette look: scrim + blur backdrop, one
   surface panel, a large input row, card rows, a key-hint footer. */
.icp-command-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--spotlight-z-index);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 28vh;
  background: var(--scrim-50);
  backdrop-filter: blur(var(--backdrop-blur));
  animation: icp-fade-in 120ms ease-out;
}
.icp-command-panel {
  display: flex;
  flex-direction: column;
  width: var(--spotlight-width);
  max-width: calc(100vw - 32px);
  max-height: min(60vh, 560px);
  overflow: hidden;
  border: 1px solid var(--overlay-10);
  border-radius: var(--panel-radius);
  background: var(--bg-surface);
  box-shadow: var(--shadow-panel);
  color: var(--text);
  animation: icp-rise-in 120ms ease-out;
}
@keyframes icp-fade-in { from { opacity: 0; } }
@keyframes icp-rise-in { from { opacity: 0; transform: translateY(8px); } }
.icp-command-input-row {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-l);
  padding: var(--space-5xl) var(--space-4xl) var(--space-2xl);
}
.icp-command-input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text-bright);
  font-family: var(--font-sans);
  font-size: var(--text-3xl);
  font-weight: 500;
  line-height: 1;
}
.icp-command-input::placeholder { color: var(--text-disabled); }
.icp-command-context {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3xs);
  padding: 0 var(--space-4xl) var(--space-s);
  color: var(--text-subtle);
  font-size: var(--text-s);
}
.icp-command-error {
  padding: 0 var(--space-4xl) var(--space-s);
  color: var(--danger-light);
  font-size: var(--text-s);
}
.icp-command-results {
  display: grid;
  flex: 1;
  gap: var(--space-px);
  min-height: 0;
  margin: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--space-s);
  list-style: none;
}
.icp-command-row {
  display: flex;
  align-items: center;
  gap: var(--space-l);
  min-height: 48px;
  padding: 0 var(--space-l);
  border-radius: var(--panel-radius);
  background: var(--bg-surface-3);
  cursor: pointer;
  user-select: none;
  transition: background 160ms ease;
}
.icp-command-row[aria-selected='true'] { background: var(--bg-surface-4); }
.icp-command-row-icon {
  display: inline-grid;
  flex-shrink: 0;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--accent-1) 13%, transparent);
  color: var(--accent-1);
  font-family: var(--font-mono);
  font-weight: 700;
}
.icp-command-row[aria-selected='true'] .icp-command-row-icon {
  background: color-mix(in srgb, var(--accent-1) 22%, transparent);
}
.icp-command-row-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: var(--text-l);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.icp-command-row-detail { color: var(--text-muted); font-size: var(--text-s); }
.icp-command-preview {
  margin: 0;
  padding: var(--space-l);
  border-radius: var(--panel-radius);
  background: var(--bg-surface-3);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: var(--text-s);
  white-space: pre-wrap;
}
.icp-command-footer {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-l);
  height: 36px;
  padding: 0 var(--space-2xl);
  background: var(--overlay-5);
}
.icp-command-hint {
  display: flex;
  align-items: center;
  gap: var(--space-3xs);
  color: var(--text-disabled);
  font-size: var(--text-xs);
  white-space: nowrap;
}
`

export function injectStyles(): void {
  if (document.getElementById(STYLE_ELEMENT_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ELEMENT_ID
  style.textContent = CSS
  document.head.appendChild(style)
}

export function removeStyles(): void {
  document.getElementById(STYLE_ELEMENT_ID)?.remove()
}
