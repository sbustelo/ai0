# Changelog

All notable changes to **ai0** (`ai0/`, `j0/`, and `skills/`) are documented in this file.

---

## 5.0.19 • 22/dec/2026

Transition release consolidating the three-layer static `AUDIT` engine, `patcher` verification gates and module-mirror `TEST` runner, the `0100-vfs` redesign, `j0` core `self` overlays and service registry, and the reorganized `skills/` and `docs/` trees.

- **Three-Layer Static `AUDIT` Engine & Standalone Intake (`ai0/audit.php`, `ai0/tools/audit/`, `ai0/ai0config/`):**
  - Added standalone `ai0/audit.php` and embeddable RAM intake (`audit-widget.php`) sharing one five-target input pipeline (`checked`, `selected`, `path`, `upload`, `snippet`).
  - Organized findings into three layers (`general`, `principles`, `project`) across `universal`, `strict-ui`, and `j0` profiles configured declaratively through the four-tier `[_]ai0config/audit.json` cascade (`token_whitelists`, `scoped_patterns`, `path_boundaries`, `custom_rules`).
  - Added token-level PHP AST guard and entrypoint verification (`audit-php-ast.php` via `token_get_all()`), universal browser and PHP compatibility checks (`compat-universal.json` with `--bleed` opt-out enforced in `0190-bundler`), secret and dangerous-sink scanning across code, `.json`, and `.env` files, hygiene checks for truncation placeholders and swallowed promises, emergent `_audit-map.json` dependency and cycle analysis, and JS function-body hash diffing (`FNBASE` and `FNDIFF`).
- **`patcher` Verification Gates, `TEST` Runner & Token Discipline (`ai0/tools/patcher/`, `ai0/tests/`, `ai0/tools/smoke/`):**
  - Standardized space-delimited `_ai0` command blocks (`=OLD`, optional `=TO`, and `=NEW` closed with `=== END`) and added `GREP`, `MAP`, `AUDIT`, `TEST`, `FNBASE`, and `FNDIFF`.
  - Added the project-agnostic module-mirror `=== TEST` runner executing `*.test.php` and `*.test.mjs` / `*.test.js` suites via unified `Ai0Runtime` (`runtime.php` and `runtime.node`), rolling back fast red batches automatically and saving diagnostic snapshots under `_j0-temp/failed-tests/`.
  - Enforced pre-commit syntax lint (`php -l` and `node --check`) and a blocking ratchet on newly introduced `fix_needed` findings and broken `MAP` services across `CREATE`, `PATCH`, `RESOLVE`, and `RETRY_HUNK`.
  - Added session `sha1` dump deduplication (`--force` override), signature-only outlines (`DUMP --sigs`), `[Run #NNNN]` churn-loop warnings, localhost loopback/host/CSRF hardening in `ai0-boot.php`, and CLI `smoke-check.php`.
- **`0100-vfs`, `0100-vfs--io` & `0100-vfs--remote` Redesign (`j0/src/0100-vfs*`, `j0/tests/0100-vfs/`):**
  - Rebuilt `0100-vfs` around a unified router (`stat`, `read`, `write`, `remove`, `list`, `mount`, `watch`), total `vfs.kv` facade, `tee` chains, `link`, `memory`, `webStorage`, closed-map SSR-paired `cookie`, and transactional `idb` with cross-tab `BroadcastChannel` notifications.
  - Added `0100-vfs--io` (`pick`, `drop`, `save`, and zip-slip-safe `pack` and `unpack`) and `0100-vfs--remote` (HTTP frame client, offline WAL `mirror` sync with `opId`, and PHP `J0VfsFsStore` and `J0VfsJsonFileStore` with `ifRev` optimistic concurrency), verified by 28 Node and PHP contract test suites.
- **`j0` Core Overlays, Lifecycle Services, Templates & UI OS (`j0/core/`, `j0/src/`, `j0/examples/`):**
  - Added `j0-self.php` recursive `self` and `NNNN-self` base-layer overlays and `--disabled` tag handling (demonstrated in `j0/examples/550-self/`), clone-safe `.j0route.php` origin checks, `zzNN-` order-prefix parsing, and unified `.sig` asset and bundler signatures.
  - Added `j0015-lifecycle.js` (`j0.when`, `j0.fail`, `j0.scope`) and tier-aware `j0016-services.js` (`j0.provide`, `j0.require`, `j0.optional`, `j0.ns`, `j0.services`), migrated `ai0/ui/modules/` consumers to the service registry, and split oversized UI modules.
  - Added isomorphic `0140-templates`, `0500-ipax` 34-token `--ipax-this-*` CSS rules, adaptive floaters (`j0506b-floater-adapt.js`), `0510-ui-menus` keyboard navigation and row primitives, `0540-ui-controls/c0020-j0-check-field.css`, `0550-ui-tree` branch selection, and renumbered `001` through `006` progressive examples.
- **Core `skills/` & Documentation Structure (`skills/`, `docs/`):**
  - Consolidated core operational protocols in `skills/` (`ai0-perkele-architect-5.1.01.en.md`, `ai0-perkele-session-handoff.en.json`, `noslop.md`, `noslop-docs.md`) and organized `docs/` into `0010-quickguides/`, `0020-ai-reference/`, `0030-modules/`, `5000-in-depth/`, and `9000-design-log/`.

---

## 5.0.12 • 28/nov/2026



- **In-Place File Management (`Files` Context Menu):** Create new folders and files (with automatic collision suggestions), copy, paste, move, and create symlinks directly from the context menu—updating the view live with smooth scroll-to-item and zero page reloads. Right-clicking empty space in Tree or Miller Columns targets the containing folder.
- **Global Project Root Switcher & Context Continuity:** Switch between all declared Project Roots from a single topbar dropdown across every tool (`Files`, `patcher`, `i18n`, `Settings`), with automatic root tracking while navigating and the collapsible root-path widget reused in `patcher`.
- **Duplicate Patch Protection (`patcher` History):** Automatically records applied write batches (7-day TTL) and blocks accidental re-application, reporting the original date, mutation summary, and restore point (with an explicit confirmation fallback when force re-apply is needed).
- **Clearer File Hierarchy, Symlinks & Resizable Columns:** Full symlink resolution in the file browser (italicized Mac OS Classic style), bold `(root)` indicators, cascading dashed guides for disabled/hidden branches across Tree and Miller Columns, clickable left borders to select the parent folder, Numbers-style sticky translucent root header, and resizable column widths in Miller Columns.
- **Improvements & Fixes:** Fixed empty dump output on projects containing non-UTF-8 or unlisted binary files; fixed `Copy Output for AI` on local HTTP `.test` domains; added target headers with smart vertical cursor alignment to context menus and section labels to path/root dropdowns; isolated emoji rendering from custom UI fonts; synced hidden-file visibility filters on navigation; reserved `📦` strictly for `_📦` backups (`↪️` for moves); and completed CSS, SVG, and copy cleanup.


## 5.0.11 • 27/nov/2026

- **Column Navigation (Miller Columns):** Browse folders side-by-side macOS Finder style and switch between Tree and Column views anytime without losing your place. Keyboard navigation is supported.
- **Folder Colors That Show Hierarchy:** Tag folders with 8 colors tuned for both Light and Dark modes. Open folders visually contain their children—both in Tree View and across Miller Columns, making project structure obvious at a glance. The color menu now shows actual swatches; the selected item stands out over any color.
- **Direct Entry & Settings Panel (Gear Icon):** Opening `ai0` now takes you straight to `Files`. Environment controls (`Rebuild UI`, `DEBUG` mode) moved into a dedicated Settings view alongside new **Appearance & Typography** controls: interface / file listing fonts, size and weight, synced between browser and disk.
- **Staged Patch Recovery (`RETRY_HUNK` / `RESOLVE`):** When a single hunk fails to match inside a multi-file batch, `patcher` stages the intact changes so you only retry the failing hunk—without re-emitting the whole patch or burning tokens. Updated `AI-PerkeleProtocols/ai0-perkele-architect.en.md` to `v4.1.11` to match.
- **Consolidated Portable Stubs:** `ai0view.php` stub, alongside `ai0patch.php` and `ai0build.php`.
- **Customization Guide:** Added [`docs/0010-quickguides/0040-customizing-ai0.md`](../0010-quickguides/0040-customizing-ai0.md).

---

## 5.0.10 • 26/nov/2026

- **Unified `Files` Workspace (`View` Inspector + `Dump` + `Purge` + `Restore`):**
  - Evolved `dumper` into **`Files`** (`ai0/tools/files/`), a full-viewport (`100dvh`) desktop-style browser with a resizable splitter, persistent VFS tab/tree state, and 4 integrated right-pane tools: **`View`** (Finder-style inspector with metadata, permissions lock, inline rename, preview, and `↩ Container` reset), **`Dump`**, **`Purge`** (with header-aligned `Delete selected items (N)` CTA), and **`Restore`**.
  - Added folder visual orientation for large repositories: `.ai0root.json` custom SVG/emoji icons via the **Icon Picker** modal (`ai0-icons.php` SSOT) and **Finder-style cascading folder color labels** using opaque surface mixing calibrated for Light and Dark modes.
  - Added shallow 1-level browsing outside the active Project Root with explicit *Set this as project root* confirmation and a *Declared Project Roots* switcher.
- **Topbar `Project Root` Chip, Omnibar & Postel Path Resolver (`0018-omnibar--ui-widget`, `ai0-path-resolver.php`):**
  - Decoupled **Project Root** (persisted in `_j0-temp/ai0-state.json`) from **Browse Path** (`?browse=`), keeping `patcher` and `i18n-batch` anchored to the active project while exploring arbitrary directories in `Files`.
  - Added the **Omnibar** (`Path, ai0 commands, or terms to search for...`): accepts pasted multi-line `ai0 commands` (submitting to `patcher` on `Enter`), resolves contextual paths via Postel's Principle (`ai0-path-resolver.php`), and falls back to live recursive tree search with bulk match checkboxes and a path-menu `🔍 Search results in <root>` entry.
- **Simplified `patcher` & `=== ROOT: ===` Safety Guard:**
  - Removed redundant directory navigation and `Target Folder Items` from `patcher`, auto-clearing the commands textarea after error-free execution, and replacing *"payload"* terminology with **`ai0 commands`**.
  - Added `// Project root:` headers to `DUMP` outputs and `=== ROOT: /abs/path ===` pragma parsing in `PatcherParser`; when declared root differs from the active Project Root, `patcher` halts and opens a confirmation modal before touching disk.
- **`j0 v2` UI OS Modules (`0510-ui-menus`, `0520-ui-windows`) & Modular `ai0` Actions (`ai0/ai0src/actions/`):**
  - Added `j0/src/0510-ui-menus/` (body-ported dropdowns immune to `backdrop-filter`, directional safe-zone submenus, centralized `--j0ui-z-*` tokens) and ported `j0/src/0520-ui-windows/` (`j0-pane` / `j0-region[role="head|body|foot"]` fractal layout, 3D Flip `j0-window`, and `j0ui-window-sheet`).
  - Added modular context-menu actions under `ai0/ai0src/actions/` (`rename`, `toggle`, `snapshot`, `color`, `open-in-finder` with `finder.svg`, `open-in-browser`, `open-in-editor`, `discard`).

---

## 5.0.02 • 24/nov/2026

- **Resilient Resource Locator & Location-Independent Primitives (`S()`, `T()`):**
  - Added lexical Union Mount indexing across host-mounted directories (`j0_mount()`), project `src/`, and `j0/src/` with project-over-system shadowing and an `O(1)` self-healing `.j0route.php` OPcache map (`flock` + atomic `rename()`).
  - `S(id)` resolves direct public URLs for web assets, gatekeeper routes (`api/serve.php`) for restricted tiers (`--isprotected`, `--registered`, `--plus`, `--pro`), and disk paths for PHP files; `T(id, vars)` renders HTML templates (with `<j0-ifphp>` / `<j0-ifjs>` filtering, inline `{S()}` / `{L()}` / `{M()}` macros, and `{{{raw}}}` / `{{escaped}}` interpolation), inline SVGs, and JSON resources without hardcoded paths.
  - Added copyable Layer 0 bootstrappers (`j0/quickstart/j0-bootstrap.php` and `j0-bootstrap-compact.php`) plus standalone and project-bootstrap examples, and removed the unused legacy `H()` alias.
- **OS-Layered Module Topology, Declarative UI Engines & Isomorphic VFS (`00xx`–`1xxx`):**
  - Structured `j0/src/` into numbered load zones (`0000` BIOS, `0100` Base OS, `0500` UI OS, and `1000+` reserved exclusively for userland applications).
  - Added zero-ID declarative UI engines under `0500-ui-patterns`: **Emitter** (`data-j0-action`), **Switcher** (tab/pane groups), **Binder** (two-way control synchronization with scaling and transforms), **Conditioner** (`show-when` / `hide-when` / `enable-when`), and **Dragger** (pointer and keyboard dragging with bounds, snapping, collision modes, and momentum).
  - Anchored the JS kernel (`01-j0kernel.js`) and VFS (`0100-vfs`, `0100-vfs--remote`) on `globalThis` so shared logic and storage run identically in browser windows, Web Workers, and sandboxed plugin threads, paired with PHP SSR cookie sync (`p0010-vfs-ssr.php`) to eliminate theme FOUC on first byte.
- **Deletion-Safe Build Signatures & Automatic Dependency Tracking:**
  - Replaced `mtime`-only checks with deterministic SHA-1 tree signatures (`path|mtime|size`) so deleted, renamed, or replaced files always invalidate cached bundles.
  - Added multi-bundle discovery (`j0-bundles.php`) and automatic dependency propagation between `j0-asset-tags.php` and `j0-static-html.php` so static HTML snapshots rebuild automatically whenever any underlying JS or CSS source changes.
- **Read-Only Engine Isolation & `ai0` Tooling Upgrades (`dumper`, `patcher`, `purge`, UI):**
  - Routed all runtime state (`ai0-state.json`) and compiled UI bundles into `<PROJECT_ROOT>/_j0-temp/ai0-ui/`, keeping `ai0/` and `j0/` strictly read-only when symlinked across projects.
  - **`dumper`:** Added a root master checkbox with bidirectional tri-state propagation (allowing an entire directory to be unchecked and a single inner file re-checked and exported cleanly), live included-file counts, a stateful `Collapse all` / `Expand all` toggle, and symlinked directory traversal during export.
  - **`patcher`:** Added KaTeX clipboard corruption bypass (`$` to `$` normalization), PHP token-level detection for glued variables and collapsed single-line statements, nested-fence tracking in `CREATE` blocks, and closest-line diagnostics when an anchor fails to match.
  - **`purge`:** Added preselected cleanup for OS metadata junk (`.DS_Store`, `Thumbs.db`, `._*`, `Desktop.ini`, `.directory`) alongside `_🗑️`, `__`, and `_📦` items.
  - **Persistent Theme Switch & Semantic CSS Tokens:** Replaced the transient theme button with `<j0-theme-switch>` backed by `j0.vfs` + SSR cookie persistence and strict semantic CSS token reuse (zero hardcoded colors).
- **Protocol & Documentation:**
  - Updated `AI-PerkeleProtocols/ai0-perkele-architect.en.md` to `v4.1.9`, enforcing CSS token SSOT and banning hardcoded color literals.
  - Added `docs/j0-tutorial.md` and consolidated `docs/j0 & ai0 architecture.md`.

---

## 5.0.01 • 21/nov/2026

- **KaTeX guards:** PHP guards for Gemini 4 brand new KaTeX code corruption quirk. Perkele Architect Protocol — Quality, or That's a Paddlin' updated to v4.1.8.
- **Decoupled Public Entry Point & Lazy Domain Loader (`j0/api.php`, `j0/core/j0-use.php`):**
  - Added `j0/api.php` (`j0_api()`) as a single public boundary façade so consumer projects locate one file and resolve framework capabilities without hardcoding internal `j0` directory paths (`core/`, `tooling/`, `src/`).
  - Added `j0/core/j0-use.php` (`j0_use()`, `j0_root()`, `j0_asset_path()`, `j0_asset_dir()`) to lazily load module domains (`core`, `tooling`, `vfs`, `all`) and resolve logical client assets while keeping every individual `j0` PHP module 100% standalone-includable via `require_once`.
- **Patcher KaTeX Corruption Scanner (`ai0/tools/patcher/patcher-katex-guard.php`, `patcher-engine.php`, `patcher-view.php`):**
  - Added `PatcherKatexGuard` to audit incoming `CREATE` and `PATCH` (`START`, `END`, `REPLACE`) payloads on code files for chat clipboard math-parser artifacts (`\vert{}`, `\%`, `\&`, `\#`, `\_`, and LaTeX math commands), skipping `.md` and `.tex` documentation files.
  - Wired non-blocking `warnings` into `PatcherEngine::execute()` and rendered them in `patcher-view.php` under `Batch Result`.
- **Protocol Output Guardrail (`AI-PerkeleProtocols/perkele-architect.en.md` v4.1.3):**
  - Enforced single-condition `if` splits in PHP blocks and pure string concatenation in JS/CSS/HTML blocks to prevent chat KaTeX inline-math collisions on copy.


---

## [5.0] — `ai0` Integration & Perkele Architect Protocol (2026-11-21)

### Added
- **`ai0/` Suite (`v0.11`):** Replaced legacy single-file `project-dumper` with a modular, zero-dependency developer tooling suite (`dumper`, `patcher`, `restore`, `purge`, `DevTools` Control Panel, and portable single-file stubs).
- **3-Layer `j0 v2` Topology (`core/`, `tooling/`, `src/`):** Organized `ai0/j0/` by architectural layer instead of file extension: unified `01-j0kernel.js` (EventBus + Registry + passive Logger) and core PHP functions in `j0/core/`, build/IO utilities in `j0/tooling/`, and vertical polyglot modules (`vfs/` + `vfs--remote/` capability extension) in `j0/src/`.
- **4-Level Configuration Cascade (`[_]ai0config`):** Added `j0-config.php` supporting `<PROJECT_ROOT>/_ai0config` > `<PROJECT_ROOT>/ai0config` > `<AI0_DIR>/_ai0config` > `<AI0_DIR>/ai0config`, enforcing `.php` files with `J0_EXEC` guards for secrets and `.json` for declarative rules.
- **Semantic Prefix Taxonomy (`j0-prefix.php` & `docs/j0-naming-conventions.md`):** Formalized `_` (human disabled/private), `__` (human discard / mark for deletion), `_🗑️` (mechanical/AI discard / mark for deletion), and `_📦` (mechanical backup/archive), plus pseudo-BEM module naming (`NNNN-name--tags`).
- **Deterministic Patch Operations:** Added `=== MOVE: src -> dst ===` and `=== DISCARD: path ===` alongside `CREATE`, `PATCH` (`1-Line First` anchoring), and `DISABLE`.
- **Architecture & Primitives Documentation:** Added `docs/architecture.md` and `docs/j0-primitives.md`.

### Changed
- **Dual License (`Apache 2.0` + `CC BY 4.0`):** Replaced MIT with Apache License 2.0 for all source code (`ai0/`) and Creative Commons Attribution 4.0 International for documentation, protocols, and declarative data (`AI-PerkeleProtocols/`, `docs/`, `README.md`, `LEAME.md`, `ai0/ai0config/`).
- **`AI-PerkeleProtocols/`:** Published the English architect skill (`perkele-architect.en.md` v4.1.1) and deterministic continuity handoff spec (`perkele-session-handoff.en.json`), standardized `PERKELE`, `PADDLIN`, and `TABLA` as interchangeable triggers for the 5-step Forced Audit & Self-Evolution Protocol, and refined `PERKELE-PHANTOM-WRITER-V2.02.es.md`.

### Deprecated / Discarded
- Deleted legacy `project-dumper/` docs (`USAGE.md`, `USO.md`) and superseded `CALIDAD O TABLA` v4.0.15 / v3.510 files.

---

## [4.0.11 – 4.0.15] — 2026-10-23
- Migrated `CALIDAD O TABLA` system prompt from JSON to Markdown, later refined locally to `V4.0.15.md` with strict internal `PATH:` header rules and Markdown fence protections.

## [3.520 + Anti-Bullshit r.2026-09-03] — 2026-09-03
- Added standalone bilingual epistemic control specifications (`anti-bullshit protocol.en.txt` and `anti-bullshit protocol.es.txt`) enforcing `UNKNOWN DATA` / `DATO DESCONOCIDO` thresholds.

## [3.510 Handoff] — 2026-08-07
- Added `FILE PAYLOAD` mirror-copy terminal instructions to `PEDIDO DE CIERRE V3.510.es.json` for deterministic cross-session continuity.

## [3.517 – 3.520] — 2026-05-01 to 2026-06-09
- Added biological precedence rule (`v3.517`), model tier reminder (`v3.518`), HTML comment syntax rules (`v3.519`), and anti-rush safeguards (`v3.520`).

## [3.508 – 3.513 & Phantom Writer v2.01] — 2026-04-03 to 2026-04-08
- Consolidated repository under `AI-PerkeleProtocols/`, retiring `AI-First-Directive/` and early `STYLE-WRITER` drafts.
- Introduced `PERKELE-PHANTOM-WRITER-V2.01.es.md` with Phase 0–4 style absorption and anti-cliché rules.

## [3.504 – 3.507] — 2026-03-14 to 2026-03-18
- Released bilingual `CALIDAD O TABLA` / `QUALITY OR PADDLIN'` v3.504, URL-friendly directory naming, and iterative anti-regression patches through v3.507.

## [Project Dumper v2.11.0 & Coding Kernel v3.019] — 2026-02-24
- Released `_project-dump2.11.0.php` featuring smart `default` vs `all` profiles, interface-only pruning (`interface-*.js`), `vendor`/`node_modules` summaries, compact mode, binary detection, and web UI with clipboard/download actions.
- Added `ANTI-BULLSHIT CODING KERNEL V3.019.json`.

## [AI-Perkele-Protocol v1.0] — 2025-12-09
- Introduced the initial `PERKELE-PROTOCOL.txt` override mechanism and updated bilingual READMEs.

## [AI-First-Directive v1.0 – v2.111] — 2025-08-21 to 2025-10-21
- **2025-10-21:** Expanded `AI-First-Directive` to `v2.109` and `v2.111` in Spanish and English with dedicated documentation.
- **2025-08-22 to 2025-08-23:** Added continuity summary rule, Jef Raskin's Three Laws of Interaction Design adapted to AI-Human interaction, and stability principles.
- **2025-08-21:** Initial release of **AI-DevTools** with `project-dumper/_project-dump.php` (v1.0) and `AI-First-Directive`.



---

_ai0 & j0 v5.0.19 • 2026-12-22 • Santiago Bustelo • [Apache 2.0 / CC BY 4.0 License](../LICENSE)_