# IPAX and `j0UI v2` Architecture Reference

`IPAX` and `j0UI v2` separate visual token architecture from UI component structure across two strict planes:

1. **`IPAX` (`0500-ipax`, Levels 0 to 2 -> Level 3 boundary):** Defines neutral and chromatic seeds, typography scale (`--ipax-pt-*`), single-number density geometry, Z-index strata (`--ipax-z-*`), Light/Dark polarity (`mode:light` / `mode:dark`), chromatic groups (`.use-accent-*`), and the 6 directed contexts that populate the closed 34-token `--ipax-this-*` dictionary.
2. **`j0UI v2` (`0510..0550`, Level 3 consumer):** Semantic HTML and flat `.j0-*` component stylesheets. Components are blind to brand, theme, and Light/Dark mode. They read exclusively from `--ipax-this-*`, `--ipax-pt-*`, and `--ipax-z-*`.

---

## 1. Flat Deterministic CSS Cascade (`c0000`..`c0120`)

Universal production CSS (baseline Chrome 109 / Firefox 115 ESR / Safari 15.4) forbids `@layer`, `@container style()`, runtime `color-mix()`, `!important`, and `#id` selectors. Bleeding-edge CSS syntax is permitted only in unbundled compiler sources carrying an explicit `--bleed` path tag (excluded automatically by `0190-bundler`).

Cascade precedence is governed strictly by numeric `SORT_NATURAL` file order and low selector specificity (`B <= 2`, `:where()` base rules):

| Band | Stage | Responsibility |
| :--- | :--- | :--- |
| `c0000` | Reset | `box-sizing: border-box`, root font-size (`--ipax-0-root-size`), zero-specificity `:where()` body defaults. |
| `c0001` | Tokens | Pre-compiled flat Level 0 (`--ipax-0-*`) `hex`/`rgba()` anchors, density scalar, `--ipax-font-*`, `--ipax-pt-6..72`, `--ipax-z-*`. |
| `c0010` | Engine | Level 1 polarity resolution (`[data-ipax~="mode:dark"]`), root-locked form fields, density `calc()` formulas, and Level 2 role sockets (`--ipax-2-*`). |
| `c0020` | Contexts | The 6 directed contexts, `.use-deep`, `.use-context-fields`, and `active:*` styles resolving the 34 `--ipax-this-*` tokens. |
| `c0005..c0030` | Components | Flat, zero-shadow `.j0-*` component geometry and structure (`B <= 2`) inside `0510..0550` and app modules. |
| `c0035..c0060` | Plugins | Optional visual skins (`c0035-ipax-default-relief.css`, bevel, elevation, glass, glow) loaded after components so equal-specificity rules override flat defaults cleanly. |
| `c0080` | Utilities | Minimal orthogonal modifiers (`.use-outline`, `.use-accent`, `.use-muted`) loaded after plugins. |
| `c0090+` | Overrides | Surgical product-specific adjustments loaded last (`B <= 2`). |

---

## 2. Naming Grammar and Attribute Contract

- **Components and Window OS:** `.j0-*` classes and `<j0-*>` custom tags (`.j0-btn`, `.j0-field`, `.j0-row`, `.j0-dialog`, `<j0-window>`, `<j0-pane>`).
- **Directed Contexts (unprefixed):** `.ink-on-paper`, `.paper-on-ink`, `.accent-on-paper`, `.paper-on-accent`, `.accent-on-ink`, `.ink-on-accent`.
- **Orthogonal Modifiers and Groups (`.use-*`):** `.use-deep`, `.use-context-fields`, `.use-accent-ok`, `.use-accent-warn`, `.use-accent-bad`, `.use-paper-<group>`, `.use-ink-<group>`.
- **Single visual attribute (`data-ipax`):** Space-separated `key:value` tokens matched via `[data-ipax~="key:value"]` (`mode:light|dark`, `density:default|compact|mobile`, `active:solid|soft|invert`, `variant:primary|ghost`, `state:active`, `hidden`).
- **JS behavioral hooks (`data-j0-*`):** Reserved strictly for JS behavior (`data-j0-action`, `data-j0-bind`, `data-j0-float`). Never bind JS to `id=""`.

---

## 3. The 4-Level Token Ladder

Tokens flow strictly downward. A level may only read from the same level or a lower level:

```text
Level 0 (--ipax-0-*)    -> Raw pre-compiled palette anchors, density scalar, radii, font stacks, Z-strata
Level 1 (--ipax-1-*)    -> Polarity mirror (mode:light / mode:dark) + dark tuning, root-locked fields, derived spacing
Level 2 (--ipax-2-*)    -> Post-polarity composition sockets for chromatic groups (.use-accent-*, .use-paper-*, .use-ink-*)
Level 3 (--ipax-this-*) -> Closed 34-token local container dictionary consumed by all components
```

### Neutral Seeds and Tricontrast Chromatic Groups
- **`paper` and `ink`** are mid-centric reading anchors (`#EBEBED` / `#242528` default) to avoid pure white-on-black halation.
- **`paper-x` and `ink-x`** (`#FFFFFF`, `#000000`) are extremes reserved for sunken field wells, high-contrast labels (`on-accent`), and `.use-deep`.
- **Every chromatic group** (`accent`, `ok`, `warn`, `bad`, or custom domain groups) defines 4 tokens: `*-i` (legible on light `paper`), `*-p` (legible on dark `ink`), `*` (mode-invariant solid fill), and `on-*` (mode-invariant label). In `mode:dark`, Level 1 swaps `paper <-> ink`, `paper-x <-> ink-x`, and `*-p <-> *-i`.

### Typography Scale and Z-Index Strata
- **Fonts:** `--ipax-font-sans`, `--ipax-font-headings`, `--ipax-font-ui`, `--ipax-font-serif`, `--ipax-font-body`, `--ipax-font-mono`.
- **Type Scale (`rem`):** `--ipax-pt-6` (`0.5rem`) through `--ipax-pt-72` (`6.063rem`). Never hardcode `px` or arbitrary `rem` font sizes in components.
- **Single-Number Density:** `--ipax-0-density` (`36` default, `28` compact, `44` mobile with `48px` coarse-pointer floor) derives `--ipax-1-control-height` and `--ipax-1-space-1..4`.
- **Z-Index Strata:** `--ipax-z-base` (`0`), `--ipax-z-sticky` (`20`), `--ipax-z-window` (`100`), `--ipax-z-sheet` (`200`), `--ipax-z-modal` (`80000`), `--ipax-z-menu` / `--ipax-z-dropdown` (`90000`), `--ipax-z-safezone` (`90010`), `--ipax-z-submenu` (`90020`), `--ipax-z-popover` (`95000`), `--ipax-z-toast` (`99000`), `--ipax-z-tooltip` (`99900`), `--ipax-z-drag` (`99999`).

---

## 4. Closed 34-Token `--ipax-this-*` Whitelist

Components must read only these 34 `--ipax-this-*` tokens (plus `--ipax-pt-*` and `--ipax-z-*`). Any unlisted `--ipax-this-*` name or direct `--ipax-{0,1,2}-*` read in component CSS is a hard architecture violation.

| Partition | Approved Tokens |
| :--- | :--- |
| **Context Base and Links (5)** | `--ipax-this-paper`, `--ipax-this-ink`, `--ipax-this-accent`, `--ipax-this-link`, `--ipax-this-visited` |
| **Contextual Surfaces (3)** | `--ipax-this-surface-sunken`, `--ipax-this-surface-raised`, `--ipax-this-surface-overlay` |
| **Tints, Muted, and Hairline (4)** | `--ipax-this-muted`, `--ipax-this-tint`, `--ipax-this-hairline`, `--ipax-this-accent-tint` |
| **Solid Accent and Active State (4)** | `--ipax-this-accent-fill`, `--ipax-this-on-accent`, `--ipax-this-active-bg`, `--ipax-this-active-ink` |
| **Fields, Control Border, and Scrim (5)** | `--ipax-this-field-bg`, `--ipax-this-field-ink`, `--ipax-this-field-muted`, `--ipax-this-control-border`, `--ipax-this-scrim` |
| **Geometry, Motion, and Weights (13)** | `--ipax-this-control-height`, `--ipax-this-space-1`, `--ipax-this-space-2`, `--ipax-this-space-3`, `--ipax-this-space-4`, `--ipax-this-radius-window`, `--ipax-this-radius-control`, `--ipax-this-radius-pill`, `--ipax-this-border-width`, `--ipax-this-focus-width`, `--ipax-this-transition`, `--ipax-this-weight`, `--ipax-this-weight-strong` |

---

## 5. Control Geometric Invariants and Window OS Scroll Law

- **Unified outer control height:** `.j0-btn`, `.j0-field`, `.j0-dropdown-trigger`, `.j0-btn-group`, and `.j0-segmented` all lock their outer bounding box to `var(--ipax-this-control-height)` so adjacent controls on any toolbar or form row align identically across `default`, `compact`, and `mobile` densities.
- **Inline flow controls (`checkbox`, `radio`):** Size relative to local `em` (`1.2em`) so controls scale with text rows and trees. Clamp checkbox `border-radius` (`min(calc(var(--ipax-this-radius-control) * 0.35), 0.24em)`) so pill themes never turn checkboxes into radio circles.
- **Window OS Scroll Law (`0520-ui-windows`):** Structure layouts as `<j0-app-shell>` -> `<j0-viewport>` / `<j0-workspace>` -> `<j0-window>` -> `<j0-layout>` -> `<j0-pane>` -> `<j0-region role="head|body|foot">`. Only `.j0-scroll-area` inside `j0-region[role="body"]` scrolls; every flex ancestor in the chain must keep `min-height: 0`.

---

## 6. Plugin Architecture (`c0035`..`c0060`)

Core components ship flat and shadow-free. Optional visual skins live in `c0035`..`c0060` stylesheets loaded after components:

```css
/* Core component (c0005..c0030): flat geometry only */
.j0-btn {
    background-color: var(--ipax-this-paper);
    color: var(--ipax-this-ink);
    border: var(--ipax-this-border-width) solid var(--ipax-this-control-border);
    border-radius: var(--ipax-this-radius-control);
}

/* Optional skin plugin (c0035..c0060): overrides at equal specificity B <= 2 */
.j0-btn {
    background-image: var(--ipax-1-gloss-raised);
    box-shadow: var(--ipax-1-shadow-raised);
}
```

Plugins never require extra HTML wrappers, `@layer`, or `!important`.

---

## 7. Forbidden External Patterns (AI Guardrail)

| Problem | Canonical `j0` + `IPAX` Solution | Forbidden External Pattern |
| :--- | :--- | :--- |
| **Dark mode FOUC** | Read `j0_ui` cookie in PHP (`j0_vfs_ui_attr()`) and emit `data-ipax="mode:dark"` on `<html>` on the first byte. | Inline blocking `<script>` in `<head>` or `<meta name="color-scheme">` hacks. |
| **Dark mode CSS** | `[data-ipax~="mode:dark"]` in `c0010-ipax-engine.css`. | `@media (prefers-color-scheme: dark)` inside components or `.dark` utility classes. |
| **Component styling** | Flat `.j0-*` components reading `--ipax-this-*` + optional `c0035..c0060` plugins. | Tailwind utility strings in HTML or static inline `style=""` attributes. |
| **Specificity control** | Deterministic `c0000`..`c0120` file order + `B <= 2` selectors. | `@layer`, `@container style()`, `!important`, `#id` selectors, deep nesting. |
| **Visual DOM state** | `data-ipax="state:active hidden"` matched with `~=`. | `.is-active`, `.open`, `data-j0-hidden`, or JS `el.style.display = 'none'`. |
| **JS-generated UI** | `.html` templates (`0140-templates`) via SSR `T()` or CSR `j0.mountTemplate()`. | HTML strings in JS, `.innerHTML` templates, or imperative widget DOM builders. |
| **Colors and sizing** | Pre-compiled flat `hex`/`rgba()` tokens in `c0001`/`c0010`, `--ipax-pt-*`, and `--ipax-z-*`. | Hardcoded hex colors in components, runtime `color-mix()`, literal `px` font sizes, or magic `z-index` integers. |