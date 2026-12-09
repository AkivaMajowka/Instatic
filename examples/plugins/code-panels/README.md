# Code Panels

Code-first authoring for the selected element, as an editor plugin: **HTML**, **CSS** and **JS** views of the selection, plus a **⌘↵ selector bar**.

| View | What it does |
|---|---|
| **CSS** | Edit the selected element's class as nested CSS: `&:hover`, `&__title`, `:has(> &)`, and `@media` / `@container` / `@supports` blocks inside the rule. **Edits apply live as you type**; there is no Apply step. The tool strip inside the code card inserts a media query at the **current canvas width** (the frame's viewport width, the number on the canvas badge), a container query at the **container's width**, makes the parent a query container, or adds a flex row, flex column or grid layout to the rule. The class chips sit in the CSS panel header next to the title (above the editor on older editors); **+** (or ⌘↵) adds a class; hover a chip for its **×**, which takes the class off the element (the class itself stays in the site). The strip acts on **the block your caret is in**: with the caret inside `@media (…) { }`, `@container (…) { }` or `&:hover { }`, its options read that block (flex/grid options follow it) and write into it; elsewhere, the rule itself. **Hover any option to preview it**: the CSS editor shows the resulting code and the canvas shows the result (the exact CSS a save would publish); move away and both go back, click to apply. The strip is always one row: when it doesn't fit it scrolls sideways (trackpad, or the mouse wheel over it). |
| **HTML** | The selected element's markup, **editable and live**. Edits keep the existing elements: change text, a tag, classes or attributes and the element keeps its id, styles and settings. New elements become new nodes. Type an **Emmet** abbreviation (`section.hero>h1{Hi}+p`) and press Tab. **⌘-click a class** to open it in the CSS view. |
| **JS** | A module script scoped to the open page (`src/scripts/pages/<slug>.ts`), created on demand. "Select .class" inserts a `querySelectorAll` for the selected element's class. |

## Where the views open

**On an Instatic editor with workspace zones** (left and right sidebars plus a bottom drawer under the canvas), the three views are three separate panels. They sit side by side in the bottom drawer and appear when you select an element, like a code-first builder's bottom bar; deselecting puts them away. Drag a panel's header grip to move it to a sidebar, or use the grip's menu. The editor's **Panel Manager** (rail, bottom) switches any panel off, the visual Properties panel included.

**On an editor with a Code mode** (the `</>` switch in the rail), the code panels and the ⌘↵ / ⌘⇧↵ command bar belong to Code mode, and Design mode stays as the editor ships. In Code mode breakpoints are only preview widths: style edits always go to the base styles, so write responsive rules as `@media` / `@container` queries in the CSS panel.

**On an older Instatic editor**, the views share one **Code** panel in the left sidebar. Docked, it shows one view at a time; undock it and stretch it wide to get the three side by side. Switches at the top of the panel turn each view on or off and turn off the host's **Visual panel** (Properties), so selecting goes straight to code. The same switches are ⌘K commands (*Toggle visual style panel*, *Toggle HTML code view*, …), saved in this browser.

The plugin picks the mode itself: it checks `api.editor.panels.placements` for a bottom zone.

**Command bar.** Press **⌘↵** (Ctrl+↵) anywhere in the editor, canvas included, to add a class to the selected element: it suggests existing classes as you type, and Enter adds the class, creating it if it's new. The CSS panel then opens on that class with the caret on a fresh line, ready to type; if its zone opens on hover, the zone slides in and stays until you've moved through it and away (or click the canvas). Press **⌘⇧↵** for **Insert**: type an Emmet abbreviation (`section.hero>h1{Title}+p`) or HTML, see the result, then ⏎ inserts it after the selection or ⇧⏎ inside it. Tab switches between the two. (⌘I stays the editor's AI Assistant.) ⌘K also gets *Insert elements…*, *Add selector…* and *Wrap in section / link / span*.

**Tool strip.** The CSS card's strip follows the rule: a plain rule offers flex, column and grid; a flex rule offers direction, justify, align and wrap; a grid rule offers column presets. Gap, padding, margin, font size and colour menus list the site's framework tokens (plain values when the site has none). A menu opens downwards, or upwards when there's more room above (as in the bottom drawer), and scrolls when even that isn't enough, so every option stays reachable.

**Autocomplete.** In `class="…"` and CSS selectors the editors suggest the site's classes; inside `var(` they suggest the custom properties the canvas declares (tokens, framework, site CSS). Tab accepts.

## Editing model

- **Live.** Changes land about 300 ms after you stop typing. Each change is an undo step in the editor.
- **What you type stays.** Declarations are stored as written: `background: tomato` stays one line, not ten longhands. While you edit, your text, including comments and formatting, stays in the editor. Comments last until you leave the rule (they are not stored).
- **Safe deletes.** A half-typed selector (`&:ho`) never deletes your real `&:hover` rule mid-keystroke, and deleting an element from the HTML never removes it mid-edit. Rules and elements you remove from the text are deleted when you leave the editor or press ⌘S.
- **Balanced HTML only.** HTML applies once every tag is complete and closed (`Close <p>.` tells you what is missing), so the browser's forgiving parser never turns half-typed markup into structure.
- **Follows the canvas.** Edits from the Properties panel, undo, or a collaborator load into the editor whenever nothing is pending.

## HTML editing model

The HTML is printed from the page tree, not scraped from the canvas, so what you edit is what is stored. Each edit is aligned with the existing nodes, list by list:

- an element that can still be the same node (same module, compatible tag) is **patched in place**: text, tag, classes, attributes and inline style;
- an element identical to a node elsewhere in the same list is a **move**;
- anything else is **created** (classes are linked by name, unknown names create classes) or **removed**.

Text, container, link, image, button and inline SVG elements are editable. Other modules (loops, lists, forms, components, slots, video) render markup that can't be written back: their classes and style still apply, and changes inside them are reported instead of applied. `<script>`, inline event handlers and other unsafe markup are refused with a message; image alt text belongs to the Media Library.

Edits go through the editor's public actions (`updateNodeProps`, `insertImportedNodes`, `moveNode`, `deleteNodes`, class actions), so they join undo history and real-time co-editing. Typing in one element is one undo step.

## Responsive model

Breakpoints are only a preview here. You write the query you mean, and the panel stores it as written:

```css
.card {
  display: grid;

  @media (width >= to-rem(768px)) {   /* stored as (width >= 48rem) */
    grid-template-columns: 1fr 1fr;
  }

  :has(> &) {
    container-type: inline-size;
  }

  @container (inline-size >= to-rem(480px)) {
    gap: 2rem;
  }
}
```

Each apply flattens the text and writes it with `applyCssRules(…, 'replace')`:

- the class keeps its id, cascade order and node assignments;
- nested selectors become their own rules, and nested rules you delete from the text are deleted;
- each query becomes a reusable site **condition** (or folds into a viewport context whose media query matches **exactly**). A `(max-width: 760px)` is never rounded to a nearby 768px breakpoint.

`to-rem(<n>px)` converts at a 16px root. `padding` / `margin` are stored per side (the registry's canonical shape) and published back as the shorthand.

## Install

```sh
cd examples/plugins/code-panels
bun ../../../src/core/plugin-sdk/cli/index.ts build   # → ../code-panels.plugin.zip
```

Upload `code-panels.plugin.zip` at **Plugins → Upload plugin** and approve the permissions. Then open the **Code** panel from the Site editor rail. While developing, `bun ../../../src/core/plugin-sdk/cli/index.ts dev` syncs rebuilds into the running CMS.

## Permissions

| Permission | Why |
|---|---|
| `editor.code` | The panel is an editor entrypoint (unsandboxed admin-window code). |
| `editor.panels` | Registers the Code panel. |
| `editor.canvas` | Mounts the always-on pieces as a canvas overlay: the ⌘↵ selector bar, and on older editors the guard that keeps the visual panel closed when it's switched off. |
| `editor.commands` | On older editors, adds the workflow toggles to ⌘K. |
| `editor.store.read` | Reads the selection, style rules, conditions and site scripts. |
| `editor.store.write` | Writes rules and scripts. Writes go through the store's actions so they enter undo history and real-time co-editing. |

## Limits

- **Structural HTML edits take several undo steps.** Text edits coalesce into one step, but an edit that adds, moves and removes elements runs one store action per change, because the store doesn't let plugins batch a tree edit.
- **Moves stay within one parent.** Dragging markup into another element recreates it there (classes and attributes survive, other settings don't).
- **Emmet is a subset.** Elements, `.class`, `#id`, `[attr]`, `{text}`, `>`, `+`, `^`, `*N` with `$`, and groups. No CSS abbreviations.
- **Visual panel off hides everything in it.** Properties also holds module settings (loop sources, form options, component parameters, media). Edit text, links and image sources in HTML; switch the visual panel back on (⌘K) for the rest.
- **Separate panels need workspace zones.** On an older editor the views share one Code panel; undock and widen it for the side-by-side layout.
- **Bundle size.** CodeMirror is bundled with the plugin (about 260 KB gzipped), because the host doesn't expose its code editor to plugins.

## Tests

```sh
bun test examples/plugins/code-panels
```

The tests cover CSS parsing, flattening, re-nesting and quick actions; HTML printing, the markup check and reconciling edits against the real editor store (identity, moves, safe deletes, undo coalescing); Emmet expansion; completions; the selector bar; and the panel mounted the way the host mounts it.
