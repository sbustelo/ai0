# `0510-ui-menus` Module Contract

Declarative menu, dropdown, and structured list engine for `j0 v2` (UI OS Zone `0500`). Provides body-ported overlays immune to ancestor `overflow: hidden` or `backdrop-filter`, multi-level submenus protected by Bruce Tognazzini's Safe-Triangle geometry, 6-column subgrid rows, full WAI-ARIA keyboard navigation, and collapsible list sections.

---

## 1. Files and Dependencies

### Module Files (`j0/src/0510-ui-menus/`)
- `c0010-j0-menus.css`: Menu, submenu, dropdown, strip, header, separator, and safe-zone visual overlay rules.
- `c0020-j0-rows.css`: 6-column CSS subgrid layout (`.j0-row`: expander, gutter, media, body, trailing, disclosure).
- `c0022-j0-row-states.css`: Hover, focus, checked, mixed, radio, selected, disabled, and destructive row states.
- `j0004-j0-menu-keys.js`: WAI-ARIA roving focus (`Arrow*`, `Home`, `End`, `Tab`, `Escape`), horizontal `.j0-menu-strip` navigation, and 500 ms typeahead (ignoring `[data-j0-free-keys]` inputs).
- `j0005-j0-dropdowns.js`: Single-select and multi-select (`aria-multiselectable="true"`) body-ported dropdowns with optional trigger label sync (`data-j0-dropdown-sync`).
- `j0008-j0-submenu-geom.js`: Pointer-to-submenu triangle math (`j0.ui.inSubmenuSafeZone()`) and `--j0-safezone-clip` polygon updates on `.j0-submenu::before`.
- `j0010-j0-menus.js`: Multi-level submenu stack controller (`OPEN_DELAY_MS`, `SIBLING_CLOSE_MS`, `OUTSIDE_CLOSE_MS`, keyboard `ArrowRight` / `ArrowLeft` / `Escape`).
- `j0012-j0-menu-items.js`: Checkbox/radio item toggling, desktop press-drag-release menu gesture, `Alt`-key alternate labels (`data-j0-alt-label`), `j0:menu:action` dispatch, and `j0.ui.menus.closeAll()`.
- `j0014-j0-list-sections.js`: Collapsible section toggle (`data-j0-section-toggle` / `data-j0-section`).

### Required Dependencies
- `0010-kernel` (`globalThis.j0.bus`)
- `0500-ipax` (`c0001-ipax-tokens.css`, `c0010-ipax-engine.css`, `c0020-ipax-contexts.css`)
- `0500-ui-patterns` (`j0506-floater.js` and `j0506b-floater-adapt.js`)

---

## 2. Multi-Level Safe-Triangle Implementation

When a submenu opens, `j0008-j0-submenu-geom.js` computes the triangle from the current pointer vertex to the near top and bottom corners of the submenu (flipping automatically if the submenu opens to the left) and stores its coordinates in memory:

- `j0.ui.inSubmenuSafeZone(px, py, sub)` evaluates cross-product point-in-triangle tests plus pointer advancement toward the submenu so diagonal cursor travel never closes an active submenu prematurely.
- `.j0-submenu::before` (`pointer-events: none`) renders the live polygon solely for optional visual debugging via `--submenu-hover-area` (default `transparent`).
- The submenu stack in `j0010-j0-menus.js` supports arbitrary multi-level nesting (`stack[]`). Add `data-j0-safezone="off"` on a submenu to disable safe-triangle protection explicitly.

---

## 3. Z-Index Layer Contract (`0500-ipax`)

| Layer Token | Value | Role |
| :--- | :---: | :--- |
| `--ipax-z-modal` | `80000` | Modals and backdrops (below menus) |
| `--ipax-z-menu` / `--ipax-z-dropdown` | `90000` | Parent context menus and dropdown lists |
| `--ipax-z-safezone` | `90010` | Safe-zone stratum |
| `--ipax-z-submenu` | `90020` | `.j0-submenu` panels (above parent menus) |

---

## 4. Declarative HTML Contract

### Submenu Trigger and Panel
```html
<div class="j0-menu" role="menu">
    <button type="button" role="menuitem" class="j0-menu-item j0-row" data-j0-submenu-trigger="demo-export">
        <span class="j0-row-body">Export</span>
        <span class="j0-row-disclosure"></span>
    </button>
</div>

<div class="j0-submenu" role="menu" data-j0-submenu="demo-export" data-ipax="hidden">
    <button type="button" role="menuitem" class="j0-menu-item j0-row" data-j0-value="png">
        <span class="j0-row-body">PNG Image</span>
    </button>
</div>
```

### Body-Ported Dropdown
```html
<div class="j0-dropdown">
    <button type="button" class="j0-dropdown-trigger" data-j0-dropdown-trigger="root-picker" data-j0-dropdown-sync aria-haspopup="listbox" aria-expanded="false">
        <span class="j0-dropdown-label">Project Root</span>
        <span class="j0-dropdown-caret" aria-hidden="true">▾</span>
    </button>

    <div class="j0-dropdown-menu" role="listbox" data-j0-dropdown-menu="root-picker" data-ipax="hidden">
        <button type="button" role="option" class="j0-dropdown-option j0-row" style="--j0-dd-depth: 0;" data-j0-dropdown-option data-j0-value="/path" data-j0-selected="true">
            <span class="j0-row-body j0-dropdown-label">Project Root</span>
        </button>
    </div>
</div>
```

---

## 5. Programmatic API and Bus Events

- `j0.ui.menus.closeAll()` — Closes all active menus, submenus, and dropdowns via `j0.ui.floatCloseAll()`.
- `j0.ui.inSubmenuSafeZone(px, py, sub)` — Returns `true` when pointer coordinates lie inside the active safe triangle.
- **Bus events:** `j0:dropdown:change` `{ id, value, href, values }`, `j0:menu:action` `{ id, value, checked, alt }`, `j0:list:section-toggle` `{ id, expanded }`.