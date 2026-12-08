# Icon Picker Module (`0080-icon-picker--ui-widget`)

This module is built to run inside `ai0` and remain portable as a standalone `j0` package or a Tauri desktop app via symlinks. Any change inside this directory must preserve the boundaries below.

## Portable unit

When extracting the icon studio into another `j0` project or a Tauri shell, symlink these directories together:

- `ai0/ui/modules/0019-item-renderer--ui-widget/` (SVG frame compiler, 4-plane renderer, color filter builder)
- `ai0/ui/modules/0080-icon-picker--ui-widget/` (modal UI, transform/box/tint panel, collection tabs)
- `ai0/ai0src/assets/icons/` (SVG frames and icon collections)
- `ai0/ai0src/vendor/` (optional third-party datasets such as emoji search indexes)

Core `j0` dependencies required by the host shell: `j0010-kernel.js` (EventBus), `j0503-binder.js` (range/number sync), and IPAX/j0ui CSS tokens.

## Architectural invariants

1. **No direct network or PHP I/O.** `0080` and `0019` must never call `fetch()`, read `apiUrl`, or assume a PHP backend. All icon listing, uploads, and OS-level exports run through `globalThis.j0.services.iconProvider`.
2. **No external DOM coupling.** `0080` must never query `[data-j0-tree-root]`, Inspector nodes, or host-specific selectors. All communication happens through `globalThis.j0.bus`:
   - Input event: `ai0:icon-picker:open`
   - Output event: `ai0:icon-picker:selected`
3. **Pure renderer configuration.** `0019-item-renderer` takes data through `configure(fsItems, build, resolver, preloadedFrames)` and renders from plain descriptors (`icon`, `customIconFrame`, `transform`, `customIconBox`, `customIconTint`).
4. **Declarative bindings and tokens.** Synchronized sliders and number inputs use `j0503-binder.js` (`data-j0-bind` within `data-j0-bind-scope="ai0-icon-tf"`). Styles use IPAX/j0ui CSS tokens only, with zero hardcoded colors.
5. **License isolation.** First-party `j0` and `ai0` code stays under Apache 2.0. Permissive third-party datasets (such as MIT emoji search engines) live under `ai0/ai0src/vendor/<package>/` with their original license file and are accessed through a separate `j0` IIFE wrapper.

## Host adapter contract (`j0.services.iconProvider`)

Each host environment registers `globalThis.j0.services.iconProvider` before opening the modal:

```js
globalThis.j0.services.iconProvider = {
  // Returns { collections: [{ id, label }], items: [{ value, label, url, collection }] }
  listCollections: async function (ctx) {},

  // Saves a user-selected SVG/PNG/WEBP and returns { value, label, url, collection }
  uploadIcon: async function (file, ctx) {}
};
```

- **Web / `ai0` host:** `j0070-files-inspector.js` registers the default adapter targeting `api.php` (`list_icons`, `upload_icon`).
- **Tauri desktop host:** the desktop shell registers an adapter calling Rust commands via `window.__TAURI__.core.invoke(...)` to scan local icon folders, save custom assets, and write native folder icons (`Icon\r` on macOS, `.ico` + `desktop.ini` on Windows).

## Persisted item metadata (`.ai0root.json`)

The picker emits the following fields on `ai0:icon-picker:selected`, which the host stores per folder or passes to an OS exporter:

| Field | Type | Purpose |
| :--- | :--- | :--- |
| `icon` | `string` | Emoji character or relative asset path |
| `custom_icon_frame` | `string \| false` | Frame key (`folder`, `doc`, `vault`, `pack`) or `false` for no frame |
| `custom_icon_transform` | `object \| null` | `{ preset, h, s, b, c, shadow, shadow_strength }` |
| `custom_icon_box` | `object \| null` | `{ x, y, width, height }` in `16x16` frame coordinates |
| `custom_icon_tint` | `object \| null` | `{ mode, color1, color2, angle, opacity }` for the `#tint` plane |