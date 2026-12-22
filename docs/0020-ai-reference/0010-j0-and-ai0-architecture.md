# Architecture and Design Specification (`j0 v2` and `ai0`)

This reference defines the physical topology, boundaries, resolution cascades, and placement rules of the `ai0` distribution (`ai0/`, `j0/`, and `skills/`).

---

## 1. Boundary Between `j0` and `ai0`

`j0` and `ai0` ship together as sibling directories at the repository root with a strict one-way dependency:

- **`j0/` (Runtime Library and Modular OS):** Pure PHP 8.2+ and Vanilla ES2020+ primitives organized into `api.php`, `core/`, `quickstart/`, and OS-layered `src/`. `j0` never depends on `ai0` and stays read-only at runtime.
- **`ai0/` (Local Developer Control Plane):** A local web workspace (`Files`, `patcher`, `restore`, `purge`, `i18n-batch`, `AUDIT`, `MAP`, `TEST`) built on top of `j0`. `ai0` is never a runtime prerequisite for deployed applications.

---

## 2. Canonical Topology of `j0/`

```text
j0/
├── api.php                     # Only loose PHP entrypoint at root; defines J0_EXEC and J0_DIR, exposes j0_api()
├── quickstart/                 # Copyable j0_boot() upward-search snippets (j0-bootstrap.php, j0-bootstrap-compact.php)
├── core/                       # Strictly PHP primitives to locate, configure, scan, and load src/ (zero JS/HTML/CSS)
│   ├── j0-api-facade.php       # J0ApiFacade wrapper returned by j0_api()
│   ├── j0-closest.php          # Symlink-safe lexical upward directory search
│   ├── j0-config.php           # 4-tier [_]<ns>config cascade (.json recursive merge, .php guarded first-match)
│   ├── j0-locate*.php          # Union Mount index, mounts, .j0route.php cache, S(), T(), j0_path(), SSR engine
│   ├── j0-parse-entry.php      # FS = SSOT filename parser and order-prefix stripper
│   ├── j0-prefix.php           # Leading-underscore taxonomy (_, __, _🗑️, _📦) and --disabled tag check
│   ├── j0-purge-rules.php      # Temp path and OS junk classification rules
│   ├── j0-scan*.php            # Natural recursive scanner, mtime, and SHA-1 tree signatures
│   ├── j0-self.php             # Recursive self / NNNN-self base-layer overlay resolution
│   └── j0-use*.php             # Domain discovery, lazy PHP domain loader, and logical asset lookup
└── src/                        # OS-layered polyglot modules (0000..0999 ONLY; 1000+ belongs to userland apps)
    ├── 0010-kernel/            # BIOS JS: EventChannel, bus, registry, logger, when/fail/scope, provide/require/ns
    ├── 0100-vfs/               # Base OS: router, kv, tee, memory, cookie, webStorage, transactional idb, SSR PHP
    ├── 0100-vfs--io/           # Capability extension: pick, drop, save, zip-slip-safe pack/unpack
    ├── 0100-vfs--remote/       # Capability extension: HTTP frame transport, mirror WAL sync, PHP Fs/Json stores
    ├── 0110-i18n/              # Base OS: isomorphic PHP/JS L(), M(), j0_get_userlang(), unit JSON dicts, M_dump()
    ├── 0120-assets/            # Base OS: j0_asset_tags() with SHA-1 .sig rebuilds and orphan .min survival
    ├── 0130-cache/             # Base OS: j0_static_html() full-page snapshotting invalidated by asset deps
    ├── 0140-templates/         # Base OS: isomorphic SSR/CSR .html templates, H(), [data-h] hydrator & observer
    ├── 0180-fs-io/             # Base OS: j0_backup_rotate() (_📦) and atomic j0_smart_save()
    ├── 0190-bundler/           # Base OS: concat, local-first minify, --bleed filter, bundle & template builders
    ├── 0500-ipax/              # UI OS: flat deterministic CSS cascade, 4-level tokens, 6 contexts, 34 --ipax-this-*
    ├── 0500-ui-patterns/       # UI OS: 6 declarative JS engines (Emitter, Switcher, Binder, Conditioner, Dragger, Floater)
    ├── 0510-ui-menus/          # UI OS: body-ported dropdowns, Tognazzini submenus, subgrid rows, keyboard nav
    ├── 0520-ui-windows/        # UI OS: fractal j0-app-shell/j0-pane/j0-region layout, 3D flip windows, window sheets
    ├── 0530-ui-dialogs/        # UI OS: native <dialog class="j0-dialog"> and j0.ui.confirm()
    ├── 0540-ui-controls/       # UI OS: buttons, segmented controls, and checkbox fields
    └── 0550-ui-tree/           # UI OS: headless selection model and .j0-tree renderer
```

---

## 3. Resolution Cascades and Invariants

### 3.1 `self` Overlay Cascade (`j0-self.php`)
Any project or engine directory can contain `self/` or `NNNN-self/` subdirectories (symlinks in development, copies in production, disabled via `--disabled`). `j0_self_chain()` resolves layers recursively from lowest precedence (deepest `self` base) to highest precedence (the current directory) with cycle protection.

### 3.2 Union Mount Precedence (`j0-locate*.php`)
`j0_locate()`, `S()`, `T()`, and `j0_path()` check `.j0route.php` (validated by `__j0_origin__`), then the Union Mount index, then an optional pruned ring search (`deep: true`). The Union Mount index layers from lowest to highest precedence:

1. `j0/src/` (expanded through `self`)
2. Extra modular directories registered via `j0_register_src_layer()` (expanded through `self`)
3. `<project_root>/src/` (expanded through `self`)
4. Ad-hoc directories mounted via `j0_mount()`

### 3.3 Configuration Cascade (`j0-config.php`)
`j0_config_domains()` resolves `[_]<namespace>config/` across four levels (`1 > 2 > 3 > 4`, each expanding `self`):

1. `<PROJECT_ROOT>/_<ns>config/` (private local overrides and guarded PHP secrets)
2. `<PROJECT_ROOT>/<ns>config/` (project-shared declarative config tracked in Git)
3. `<ENGINE_DIR>/_<ns>config/` (engine-local private overrides)
4. `<ENGINE_DIR>/<ns>config/` (engine factory defaults)

`j0_config_json()` merges `.json` files recursively bottom-up (`4 -> 1`). `j0_config_php()` returns the first matching `.php` file top-down (`1 -> 4`) guarded by `J0_EXEC`.

### 3.4 Production Survival and JS Lifecycle
- **Orphan `.min` survival:** Production deployments can omit raw source directories and `0190-bundler`. `0120-assets` detects and serves existing `.min.js` / `.min.css` bundles without errors.
- **JS readiness and isolation:** Every JS module in `src/` runs inside a strict-mode IIFE anchored on `globalThis.j0`. Modules coordinate readiness via `j0.when()`, register tiered services via `j0.provide()` (`core < plus < pro < god`), share internal helpers via `j0.ns()`, and clean up listeners via `j0.scope()`.

---

## 4. Progressive Adoption Phases

- **Phase 10 (Standalone pieces):** Include one or two PHP or JS files directly (`j0010-kernel.js`, `p0040-build.php`) inside any existing repository with no imposed layout.
- **Phase 20 (Unified facade):** Boot `j0/api.php` (directly or via `j0_boot()`) and load PHP domains lazily with `j0_use()`.
- **Phase 40 (OS and UI OS layers):** Adopt `0100-vfs`, `0110-i18n`, `0120-assets`, `0140-templates`, `0500-ipax`, and `0500-ui-patterns`.
- **Phase 60 (Full `ai0` + `j0` ecosystem):** Build userland applications in `src/1xxx+` with `self` overlays, automated `AUDIT`/`MAP`/`TEST` gates, and atomic `_ai0` patch workflows.

---

## 5. Autonomous Placement Decision Matrix

Apply these six checks in order whenever placing a new file or capability:

1. Is it strictly PHP required to find, configure, scan, or load `src/`? If yes, place it in `j0/core/`. Otherwise it is forbidden in `j0/core/`.
2. Must it run in the JS runtime before every other client module? If yes, place it in `j0/src/00xx-*` (BIOS zone).
3. Is it a headless runtime service, storage engine, i18n resolver, asset tag emitter, cache, template engine, atomic I/O helper, or bundler? If yes, place it in its own single-concern module under `j0/src/01xx-*`.
4. Is it a reusable declarative UI pattern, CSS engine, or component primitive? If yes, place it in `j0/src/05xx-*`.
5. Is it an application workflow, editor, or developer tool? If yes, place it in userland (`src/1xxx+`).
6. Is there an immediate verified consumer for this abstraction? If no, document the boundary and do not write speculative code.

---

## 6. `ai0` Entrypoints and Tools Summary

Every tool in `ai0/tools/*/` resolves its context through `ai0_resolve_context()` in two modes: direct local server access (`/_ai0/`) or a copied portable stub (`ai0view.php`, `ai0patch.php`, `ai0build.php` from `ai0/stubs/`). Runtime state, audit caches, and compiled `ai0` UI bundles live in `<PROJECT_ROOT>/_j0-temp/`, keeping `ai0/` and `j0/` read-only when symlinked.