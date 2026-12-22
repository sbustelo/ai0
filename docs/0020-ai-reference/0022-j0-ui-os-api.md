# `j0 v2` UI OS API Reference (`0500..0550`)

Complete reference for declarative JS interaction patterns (`0500-ui-patterns`) and UI OS component primitives (`0510..0550`). All modules run inside strict-mode IIFEs anchored on `globalThis.j0`, use `.j0-*` classes and `data-j0-*` / `data-ipax` hooks, and communicate over `globalThis.j0.bus` using static `j0:*` event literals. For IPAX tokens and CSS architecture, see [0025-ipax-and-j0ui-architecture.md](0025-ipax-and-j0ui-architecture.md).

---

## 1. Declarative UI Patterns (`0500-ui-patterns/`)

### 1.1 Emitter (`j0501-emitter.js`)
Dispatches delegated `click` and `touchend` events (with 50 ms double-fire guard and disabled checks) onto `j0.bus`.
- **Attributes:** `data-j0-action="domain:event"`, optional JSON `data-j0-payload='{"id":1}'`.
- **Payload:** `{ trigger, originalEvent, ...parsedPayload }`.

### 1.2 Switcher (`j0502-switcher.js`)
Coordinates tab triggers and content panels with zero custom JS.
- **Attributes:** `[data-j0-tab-group="name"]` + `[data-j0-target="key"]` on triggers; `[data-j0-pane-group="name"]` + `[data-j0-panel="key"]` on panels. Active state uses `data-ipax` (`state:active`).
- **JS API:** `j0.ui.switchPane(scopeOrName, key)`, `j0.ui.activateItem(groupEl, itemEl)`.

### 1.3 Binder (`j0503-binder.js`, `j0503b-binder-runtime.js`)
Two-way synchronization across inputs, sliders, selects, textareas, checkboxes, radios, `<output>`, and text nodes.
- **Attributes:** `data-j0-bind="key"`, `data-j0-bind-scope="name"`, `data-j0-bind-scale="100"`, `data-j0-bind-format="2"`, `data-j0-bind-transform="length|percent|round|abs|invert|bool"`, `data-j0-bind-debounce="150"`.
- **JS API:** `j0.ui.bind(key, val, scopeRef)`, `j0.ui.initBindings(container)`, `j0.ui.bindTransforms` (extensible transform map).
- **Events:** Emits `j0:ui:bind-change`; listens to `j0:ui:ready` and `j0:window:close`.

### 1.4 Conditioner (`j0504-conditioner.js`)
Controls visibility and availability declaratively from named state channels.
- **Attributes:** `data-j0-show-when="channel:value"`, `data-j0-hide-when="channel:value"`, `data-j0-enable-when="channel:value"` (space-separated OR clauses).
- **JS API:** `j0.ui.setState(channel, value)`, `j0.ui.getState(channel)`.
- **Events:** Emits and listens to `j0:ui:state-change` `{ channel, value }`; listens to `j0:ui:ready`.

### 1.5 Dragger (`j0505-dragger.js` .. `j0505f-drag-init.js`)
Pointer-capture and keyboard dragging (`Arrow*`, `Home`, `End`, `PageUp`, `PageDown`, `Escape`) with bounds, coordinate transforms, snapping, momentum, ghost preview, auto-scroll, and multi-thumb collision groups.
- **Declarative attributes:** `data-j0-draggable`, `data-j0-drag-axis="x|y|xy"`, `data-j0-drag-ghost`, `data-j0-drag-snap="0.05"`, `data-j0-drag-group-container`, `data-j0-drag-collide="push|stop|snap"`, `data-j0-drag-order="min,max"`.
- **JS API:**
  - `j0.ui.draggable(el, opts) -> { destroy() }`
  - `j0.ui.draggableGroup(elements, opts) -> { getPositions(), setPosition(el, pct), destroy() }`
  - `j0.ui.dragBounds`: `rect(el)`, `circle(el)`, `viewport()`
  - `j0.ui.dragTransform`: `cartesian()`, `axisX()`, `axisY()`, `polar()`
- **Events:** Listens to `j0:ui:ready`, `j0:ui:dom-updated`, and `j0:window:close`.

### 1.6 Floater and Adapt (`j0506-floater.js`, `j0506b-floater-adapt.js`)
Teleports floating overlays to `document.body`, clamps coordinates inside the viewport, inherits ancestor IPAX context and density, flips vertically when space below is insufficient, and enforces global quiescence on outside clicks, `scroll`, `resize`, `Escape`, and `j0:ui:dismiss`.
- **Attributes:** `data-j0-float="id"` on trigger; `data-j0-float-id="id"`, optional `data-j0-float-mode="pinned"` on panel.
- **JS API:** `j0.ui.floatAt(el, x, y, opts)`, `j0.ui.floatOpen(trigger, el)`, `j0.ui.floatClose(el)`, `j0.ui.floatCloseAll()`, `j0.ui.floatAdapt` (`apply`, `revert`, `flipY`).
- **Events:** Emits `j0:ui:floater-open`, `j0:ui:floater-close`, and `j0:ui:dismiss`; listens to `j0:ui:dismiss`.

---

## 2. Menus, Dropdowns, and Subgrid Rows (`0510-ui-menus/`)

Detailed module contract: [0510-ui-menus.md](../0030-modules/j0/0510-ui-menus.md).

- **JS API:** `j0.ui.menus.closeAll()`, `j0.ui.inSubmenuSafeZone(px, py, sub)`.
- **Containers and rows:** `.j0-menu`, `.j0-submenu`, `.j0-dropdown-menu`, `.j0-list`, `.j0-menu-strip`, `.j0-menu-header`, `.j0-menu-separator`, and 6-column subgrid `.j0-row` (`.j0-row-expander`, `.j0-row-gutter`, `.j0-row-media`, `.j0-row-body`, `.j0-row-title`, `.j0-row-subtitle`, `.j0-row-trailing`, `.j0-row-disclosure`).
- **Visual variants (`data-ipax`):** `checked:tint|tonal|active`, `hover:outline|active`, `media:lg`, `icons:group`, `variant:destructive`.
- **Interactive hooks:**
  - Submenus (multi-level Tognazzini safe-triangle): `data-j0-submenu-trigger="id"`, `data-j0-submenu="id"`, optional `data-j0-safezone="off"`, debug variable `--submenu-hover-area`.
  - Dropdowns: `data-j0-dropdown-trigger="id"`, `data-j0-dropdown-menu="id"`, `data-j0-dropdown-option`, `data-j0-value`, `data-j0-href`, `data-j0-selected`, `data-j0-dropdown-sync`, `data-j0-placeholder`, `aria-multiselectable="true"`.
  - Menu items and sections: `role="menuitem|menuitemcheckbox|menuitemradio"`, `data-j0-stay-open`, `data-j0-alt-label` (swaps on `Alt` key), `data-j0-section-toggle="id"`, `data-j0-section="id"`, `data-j0-free-keys` (exempts inputs inside menus from menu typeahead).
- **Events:** `j0:dropdown:change`, `j0:menu:action`, `j0:list:section-toggle`.

---

## 3. Window OS, Dialogs, Controls, and Tree (`0520..0550`)

### 3.1 Shell, Windows, 3D Flip, and Sheets (`0520-ui-windows/`)
- **Fractal layout tags:** `<j0-app-shell>`, `<j0-viewport>`, `<j0-dock-slot>`, `<j0-workspace>`, `<j0-window>`, `<j0-layout active>`, `<j0-pane axis="x|y" role="nav|main">`, `<j0-region role="head|body|foot">`, `<j0-mount>`, `<j0-icon-toggle>`.
- **3D Flip (`j0010-j0-flip.js`):** Add `.is-flippable` with `.j0-window-perspective` and front/back `.j0-window-face` elements. Controlled via `j0:window:flip-turn` and `j0:window:flip-back`.
- **Window Sheets (`j0020-j0-window-sheet.js`):** Scoped modal overlay inside `[data-j0-sheet-host]` or `<j0-window>`, hydrating templates compiled by `0140-templates` (`template[id="j0-tpl--{id}"]`). Triggered via `data-j0-sheet-open="tpl-id"` + `data-j0-sheet-placement="top"` or bus events `j0:sheet:open` / `j0:sheet:close`.

### 3.2 Native Dialogs (`0530-ui-dialogs/`)
- `j0.ui.dialog({ title, icon, message, modal, onCancel, actions })`: Opens a native `<dialog class="j0-dialog">`. Each action supports `{ label, style: 'primary' | 'danger', value, onClick, emit, payload }`.
- `await j0.ui.confirm({ title, icon, message, confirmLabel, cancelLabel, danger }) -> Promise<boolean>`.
- **Event:** Listens to `j0:dialog:open`.

### 3.3 Core Controls (`0540-ui-controls/`)
- **Buttons (`c0005-j0-buttons.css`):** `.j0-btn` with `data-ipax` variants (`size:sm|lg`, `variant:primary|ghost|icon|cta`) and semantic chromatic groups (`.use-accent-bad`, `.use-accent-ok`, `.use-accent-warn`). Height locks to `var(--ipax-this-control-height)`.
- **Segmented Control (`c0010-j0-segmented.css`, `j0010-j0-segmented.js`):** `.j0-segmented` (`data-j0-segmented="group"`) + `.j0-segment-btn` (`data-j0-segment="value"`). Programmatic API: `j0.ui.setSegment(groupName, value)`. Emits `j0:segmented:change`.
- **Checkbox Field (`c0020-j0-check-field.css`):** `.j0-check-field` wrapping `.j0-check-row`, `.j0-check-text`, `.j0-help`, and `.j0-validity-message`. `data-ipax` keys: `label:start|hidden`, `size:sm|lg`, `validity:error|warning`, `access:readonly`, `required:on`.

### 3.4 Headless Selection Model and Tree (`0550-ui-tree/`)
- `j0.createSelectionModel({ items, activeRules, defaultChecked, propagation: 'cascade' | 'independent' })`: Returns `{ nodes, rootIds, isDetached, isVisible, isLeafChecked, getBranchState, toggleNode, setRuleBlocked, setVisibleIds, getEffectiveLeaves, getBlockedCounts, setPropagation, getPropagation, setMixed, getSelectedIds }`.
- `j0.createBranchPolicy(state, helpers)`: Pluggable branch propagation policy used by `createSelectionModel`.
- `j0.mountTree(hostEl, { model, renderItem, detachedHintId, variant: 'tree' | 'group', labelClick: 'select' | 'toggle', ariaLabel })`: Returns `{ render(), search(query), revealNode(id), setLabelClick(mode) }`.
- **Events:** `j0:tree:selection-changed`, `j0:tree:select`, `j0:tree:reveal`.

---

## 4. UI OS Bus Event Schema Reference

Every UI OS event registers its required fields in `j0.bus.schema` for `j0.QA` validation:

| Event | Required Schema Fields | Optional / Polymorphic Fields |
| :--- | :--- | :--- |
| `j0:ui:ready` | `{}` | none |
| `j0:ui:dom-updated` | `{ container: 'object' }` | none |
| `j0:ui:bind-change` | `{ key: 'string' }` | `val` (any), `source` (`Element \| null`) |
| `j0:ui:state-change` | `{ channel: 'string', value: 'string' }` | none |
| `j0:ui:dismiss` | `{}` | `source` (`Element \| null`), `keepAncestors` (`Element[] \| null`) |
| `j0:ui:floater-open` | `{ target: 'object', x: 'number', y: 'number' }` | `trigger` (`Element \| null`) |
| `j0:ui:floater-close` | `{ target: 'object' }` | none |
| `j0:dropdown:change` | `{ id: 'string', value: 'string', href: 'string', values: 'object' }` | none |
| `j0:menu:action` | `{ id: 'string', value: 'string', checked: 'string', alt: 'boolean' }` | none |
| `j0:list:section-toggle` | `{ id: 'string', expanded: 'boolean' }` | none |
| `j0:window:close` | `{}` | `trigger` (`Element \| null`) |
| `j0:window:flip-turn` | `{}` | `target`, `trigger` |
| `j0:window:flip-back` | `{}` | `target`, `trigger` |
| `j0:sheet:open` | `{ templateId: 'string' }` | `placement`, `props`, `trigger`, `targetHost` |
| `j0:sheet:close` | `{}` | `templateId`, `trigger`, `targetHost` |
| `j0:dialog:open` | `{}` | `title`, `icon`, `message`, `modal`, `onCancel`, `actions` |
| `j0:segmented:change` | `{ group: 'string', value: 'string', trigger: 'object' }` | none |
| `j0:tree:selection-changed` | `{ id: 'string' }` | none |
| `j0:tree:select` | `{ id: 'string', node: 'object' }` | none |
| `j0:tree:reveal` | `{ id: 'string' }` | none |