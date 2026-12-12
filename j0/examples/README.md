# j0 Progressive Examples (000 Foundations & 500 Framework Series)

Each directory in `j0/examples/` is portable and demonstrates one progressive step in adopting `j0`, from a single standalone PHP script up to a multi-layer `j0` framework application.

## 000 Series: Library & UI Primitives

1. **[`001-standalone-php/`](001-standalone-php/hello-j0.php)** - **Layer 0 Locator & Core Scanner:** Drop `j0_boot()` into a single PHP script with zero hardcoded paths or Composer. Locates `j0/api.php` upward and caches `.j0route.php` bound to `__j0_origin__`, healing automatically if moved.
2. **[`002-project-bootstrap/`](002-project-bootstrap/index.php)** - **Centralized Bootstrap, Bundler & Static HTML Cache:** Centralizes `j0_boot()` in `php/bootstrap.php`, compiles `j0010-kernel.js` + `0100-vfs` into `dist/app-runtime.min.js`, and persists a static `index.html` snapshot (`?debug=1` bypasses cache).
3. **[`003-locator-and-templates/`](003-locator-and-templates/demo-locate.php)** - **Union Mount Locator (`S` / `T`):** Resolves URLs (`S()`) and renders HTML templates (`T()`) without hardcoded filesystem paths.
4. **[`004-vfs-and-ui-patterns/`](004-vfs-and-ui-patterns/index.php)** - **Isomorphic VFS + Declarative UI Engines:** Combines SSR theme cookies (`j0_vfs_ui_attr`) with client-side Emitter, Binder, Conditioner, and Switcher patterns (`dist/j0-runtime.min.{css,js}`).
5. **[`005-tognazzini-menu/`](005-tognazzini-menu/index.php)** - **Bruce Tognazzini Safe-Triangle Submenu:** Combines IPAX tokens, `0510-ui-menus` diagonal safe-zone polygons, self-contained `dist/demo-menu.min.{css,js}` bundles, and automatic `index.html` generation.
6. **[`006-tree-selection/`](006-tree-selection/index.php)** - **Declarative Tree & Multi-Selection Model:** Demonstrates `0550-ui-tree` keyboard navigation and selection state on top of IPAX tokens.

## 200 Series: Complete Standalone Applications

- **[`200-shlemiel-painter/`](200-shlemiel-painter/)** - **The Shlemiel Painter (Arcade Game):** Retro 80s pixel-art arcade game illustrating $O(n^2)$ vs. $O(n)$ work using sprites built in `201-sprite-editor/`.
- **[`201-sprite-editor/`](201-sprite-editor/)** - **Pixel-Art Sprite & Animation Editor:** Full `j0` + IPAX interactive application for authoring, mirroring, rotating, and exporting playable sprite sheets.

Each `200`-series app includes an empty `j0/` directory with a `README.md`: inside this repo `j0_boot()` resolves `j0/api.php` upward, and when copied elsewhere you drop `api.php`, `core/`, and `src/` into that `j0/` slot.

## 500 Series: Framework Architecture

- **[`550-self/`](550-self/index.php)** - **Vendorized Overlay Cascade (`self` & `--disabled`):** Shows how a `j0` distribution or full application mounts upstream base layers inside `self` (`0010-self`, `0020-self`) with bottom-up `SORT_NATURAL` precedence while keeping `self--disabled` tracked in Git at zero runtime scan cost.

## Portability Guarantee

- **Move with `j0/` (sibling or ancestor):** `.j0route.php` detects directory moves automatically, binds to the nearest `j0/`, updates `dist/` when sources change, and serves `dist/*.css` safely even when `j0/` sits outside `DOCUMENT_ROOT`.
- **Copy standalone (without `j0/` or without PHP):** Examples `002`, `004`, and `005` run out of the box from their pre-built `dist/` bundles and static `index.html`.