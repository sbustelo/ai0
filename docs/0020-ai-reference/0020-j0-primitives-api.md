# `j0 v2` Core and Base OS API Reference

Complete factual reference for `j0/quickstart/`, `j0/api.php`, `j0/core/`, and `j0/src/0010..0190`. Every PHP file can be included standalone via `require_once` or loaded by domain via `j0_use()`. For UI OS patterns and components (`0500..0550`), see [0022-j0-ui-os-api.md](0022-j0-ui-os-api.md).

---

## 1. Bootstrap, Constants, and Public Facade

### `j0_boot()` (`j0/quickstart/j0-bootstrap.php` and `j0-bootstrap-compact.php`)
Walks lexically upward up to 12 levels (preserving symlinks) to locate `api.php`, caches `__j0_api__` in `.j0route.php` (validated by `__j0_origin__`), and loads `j0`.

```php
require_once __DIR__ . '/j0/quickstart/j0-bootstrap.php';

$ok = j0_boot(__DIR__, [
    'targets'     => ['_j0/api.php', 'j0/api.php', 'vendors/j0/api.php', 'vendor/j0/api.php'],
    'cache_route' => true,
    'max_levels'  => 12,
    'on_missing'  => 'strict', // 'strict' (HTTP 500 + exit) or 'silent' (returns bool)
]);
```

### Runtime Constants
| Constant | Role |
| :--- | :--- |
| `J0_EXEC` | Execution guard required by all non-entrypoint PHP files and guarded configs. |
| `J0_DIR` | Normalized absolute path to the `j0/` directory (defined by `j0/api.php`). |
| `J0_ROOT_PATH` | Optional explicit project root override for `j0_project_root()`. |
| `J0_BASE_URL` | Optional URL prefix for `j0_path_to_web_url()` and `S()`. |
| `J0_MODE` | `'dev'` (default) or `'prod'` (enables `_j0manifest.php` and `assets-map.json` lookups). |
| `J0_PROTECTED_PATH` | Directory outside webroot holding production `_j0manifest.php` and `assets-map.json`. |
| `J0_SIMULATE_CORE` | When `true`, `j0_scan_is_excluded_name()` hides higher-tier entries (`--plus`, `--pro`, `--god`). |

### `j0_api()` (`j0/api.php` -> `j0/core/j0-api-facade.php`)
Returns the singleton `J0ApiFacade` exposing core loader and locator methods without hardcoding internal paths:
- `root(): string`, `use(string ...$domains): array`, `assetPath(string $key): ?string`, `assetDir(string $key): ?string`
- `projectRoot(): string`, `mount(string|array $dirs, ?string $projectRoot = null): void`
- `src(string $id, array $options = []): string`, `text(string $id, array $vars = [], array $options = []): mixed`, `path(string $id, array $options = []): string`

---

## 2. Core PHP Primitives (`j0/core/`)

### Domain and Asset Discovery (`j0-use.php`, `j0-use-assets.php`)
- `j0_root(): string` — Normalized `j0/` root path.
- `j0_src_layers(?string $addDir = null): array` and `j0_register_src_layer(string $srcDir): void` — Registers extra modular `src/` layers mounted above `j0/src/`.
- `j0_discover_domains(): array` — Scans top-level `j0/` directories and `src/<module>[--capability]` folders once per request.
- `j0_use(string ...$domains): array` — Lazily includes all `.php` files for one or more domains (`'core'`, `'vfs'`, `'i18n'`, `'assets'`, `'cache'`, `'templates'`, `'fs-io'`, `'bundler'`, `'all'`).
- `j0_asset_path(string $key): ?string` — Resolves an exact filename or prefix-stripped logical key (for example `'kernel.js'`) to its absolute path.
- `j0_asset_dir(string $key): ?string` — Resolves a module directory by semantic key (`'0500-ipax'`, `'vfs'`, `'0500-ui-patterns'`).

### `self` Overlay Cascade (`j0-self.php`)
- `j0_self_dirs(string $dir): array` — Lists active immediate subdirectories whose semantic ID is `'self'`.
- `j0_self_chain(string $rootDir): array` — Recursively resolves `self` / `NNNN-self` base layers from lowest precedence (deepest base) to highest (`$rootDir`) with `realpath` cycle protection.
- `j0_self_src_dirs(string $baseDir, bool $appendSrc = false): array` — Resolves modular `src/` directories across a `self` chain.

### Upward Search and 4-Tier Config (`j0-closest.php`, `j0-config.php`)
- `j0_closest(string $startDir, array $targets, int $maxLevels = 12): ?array` — Lexical symlink-safe upward search returning `root`, `match`, `base_dir`, `target_abs`, `origin_abs`, `up_rel`, and `down_rel`.
- `j0_is_local(bool $allowCli = false): bool` — True for `127.0.0.1`, `::1`, `localhost`, `*.test`, `*.local` (and CLI when `$allowCli` is `true`).
- `j0_config_domains(string $projectRoot, string $engineDir, string $namespace = 'j0'): array` — Builds the 4-tier `[_]<ns>config` list (`1 > 2 > 3 > 4`, expanding `self`).
- `j0_config_json(string $name, array $domains): array` — Recursively merges declarative `.json` configs from lowest priority to highest (`4 -> 1`).
- `j0_config_php(string $name, array $domains): ?array` — Resolves guarded `.php` configs top-down first-match (`1 -> 4`).

### FS = SSOT Prefixes, Entry Parser, Scanner, and Purge Rules (`j0-prefix.php`, `j0-parse-entry.php`, `j0-purge-rules.php`, `j0-scan*.php`)
- `j0_has_disabled_tag(string $name): bool` — True when the stem carries `--disabled`.
- `j0_normalize_prefix_text(string $text): string` — Strips `U+FE0F` for macOS APFS emoji matching.
- `j0_default_prefix_config(): array` and `j0_classify_prefix(string $name, array $prefixConfig = []): array` — Classifies `_🗑️`, `_📦`, `__`, and `_*`.
- `j0_order_prefix_pattern(): string`, `j0_strip_order_prefix(string $name): string`, `j0_parse_entry_head(string $head): array`, `j0_parse_entry(string $name, array $prefixConfig = []): array` — Extracts `state`, `marker`, `is_hidden`, `is_separator`, `order`, `asset_type`, `sem_id`, `tags`, and `comment`.
- `j0_is_temp_dirname(string $segment): bool`, `j0_is_temp_path(string $path): bool`, `j0_match_os_junk(string $name, array $prefixConfig = []): ?string`, `j0_classify_purge_item(string $name, array $prefixConfig = [], bool $insideTemp = false): ?array` — SSOT rules for Space Reclamation (`Purge`).
- `j0_scan_files(string $dir, array $extensions = [], array $ignorePrefixes = ['_', '.'], array $excludePaths = [], string $sortMode = 'tree'): array` — Recursive symlink-safe scanner (`'tree'` or `'flat'` natural sort).
- `j0_dir_max_mtime(...)` and `j0_dir_signature(...)` — Latest `mtime` and deletion-safe SHA-1 tree fingerprint (`path|mtime|size`).

### Resilient Locator, Mounts, and SSR Primitives (`j0-locate*.php`)
- `j0_locate_init(string $projectRoot, ?string $routeFile = null): void`, `j0_project_root(): string`
- `j0_mount(string|array $dirs, ?string $projectRoot = null): void`, `j0_register_mount(string $name, string $physicalDir, string $logicalDir): void`, `j0_auto_bind_core_mounts(): void`
- `j0_logical_path(string $absPath): string`, `j0_path_to_web_url(string $absPath): ?string`
- `j0_route_cache_read(): array`, `j0_route_cache_write(array $routes): bool`
- `j0_locate_parse_module(string $dirName): array`, `j0_locate_index(): array`, `j0_locate_ring_search(string $targetName, int $maxDepth = 4): ?string`
- `j0_locate(string $id, string $kind = 'any', array $options = []): ?array` — Options: `['deep' => bool, 'cache' => bool]`.
- `j0_path(string $id, array $options = []): string` — Resolves an absolute filesystem path for server-side resources.
- `j0_src(string $id, array $options = []): string` and shortcut `S($id, $options)` — Returns a public web URL for assets, `api/serve.php?s=...` for non-public tiers, or an absolute disk path for `.php` files.
- `j0_text(string $id, array $vars = [], array $options = []): mixed` and shortcuts `j0_tpl()` / `T()` — Renders HTML templates (stripping `<j0-ifjs>`, unwrapping `<j0-ifphp>`, resolving `data-php-action`, `{S()}`/`{L()}`/`{M()}` macros, `if="{{flag}}"`, `data-j0-s`, `{{{raw}}}`, and `{{escaped|fallback}}`), inline `<svg>`, or decoded `.json`.
- Low-level SSR helpers: `j0_compile_ssr_html()`, `j0_render_ssr_template()`, `j0_interpolate_text()`, `j0_resolve_text_macros()`.

---

## 3. BIOS JS Micro-Kernel (`j0/src/0010-kernel/`)

Anchored on `globalThis.j0` so identical code runs in browser windows, Web Workers, and sandboxed runtimes.

### Bus, Registry, and Logger (`j0010-kernel.js`)
- `new j0.EventChannel(name)`: Isolated pub/sub channel with `emit(action, payload)`, `on(action, handler) -> off`, `off(action, handler)`, `once(action, handler) -> off`.
- `j0.bus`: Global `EventChannel`. Set `j0.QA = true` to enforce `typeof` payload validation against `j0.bus.schema[action]`.
- `j0.register(name, instance)`, `j0.get(name)`, `j0.has(name)` over `j0.registry` (`Map`).
- `j0.logger`: Circular 200-entry buffer with `log(msg, data)`, `warn(msg, data)`, `error(msg, data)`, `history()`, `clear()`.

### Lifecycle and Scopes (`j0015-lifecycle.js`)
- `j0.when(deps, onReady, onFail) -> cancel`: Waits until every module/service in `deps` is registered (`ready`), passing `{ [name]: instance }`, or invokes `onFail({ name, reason })` if any dependency calls `j0.fail()`.
- `j0.fail(name, reason)`: Marks a module failed and emits `j0:module:failed`.
- `j0.scope()`: Returns `{ add(fn), on(action, fn), once(action, fn), when(deps, onReady, onFail), dispose() }` for LIFO cleanup on unmount.

### Tiered Services and Internal Namespaces (`j0016-services.js`)
- `j0.provide(name, instance, { tier, rank })`: Registers a service respecting tier precedence (`core: 10 < plus: 20 < pro: 30 < god: 40`). Higher tiers override lower tiers; lower tiers do not overwrite higher tiers.
- `j0.optional(name)`: Returns service instance or `null`.
- `j0.require(name)`: Returns service instance or throws `Error`.
- `j0.ns(nsName)`: Returns a persistent null-prototype object for private intra-module sharing (never use ad-hoc globals on `j0`).
- `j0.services`: Proxy reading/writing `j0.optional()` and `j0.provide()`.

**Kernel Bus Events (`j0.bus.schema`):**
- `j0:module:registered`: `{ name: 'string' }`
- `j0:module:failed`: `{ name: 'string', reason: 'string' }`
- `j0:service:provided`: `{ name: 'string', tier: 'string' }`
- `j0:error`: `{ channel: 'string', action: 'string', error: 'string' }`
- `j0:log`: `{ level: 'string', msg: 'string' }`

---

## 4. Virtual File System (`0100-vfs/`, `0100-vfs--io/`, `0100-vfs--remote/`)

Normative specification: [0100-vfs-contracts.md](../0030-modules/j0/0100-vfs-contracts.md).

### Core Router, Views, Chains, and Utilities (`0100-vfs/`)
- **Mounts:** `j0.vfs.mount(name, backend, opts)`, `j0.vfs.unmount(name)`, `j0.vfs.mounts()`, `await j0.vfs.ready(name)`, `j0.vfs.caps(spec)`.
- **Operations:** `await j0.vfs.stat(spec)`, `await j0.vfs.read(spec, as = 'text', { withStat })`, `await j0.vfs.write(spec, data, { ifRev, mime, meta, opId })`, `await j0.vfs.remove(spec, { ifRev, recursive, opId })`, `await j0.vfs.list(spec, { cursor, limit, since, recursive, hidden })`.
- **Synchronous KV view:** `const kv = j0.vfs.kv(mount = 'prefs')` -> `get(key, def, { maxAge })`, `set(key, val)`, `remove(key)`, `has(key)`, `keys(prefix = '')`. Never throws; reports failures via `j0:vfs:storage-error`.
- **Parallel chain:** `j0.vfs.tee(layers, { ack: 'all' | 'primary' | 'any', readOrder, repair })`.
- **Backends (`j0.vfs.backends`):** `memory(opts)`, `webStorage('local' | 'session', { prefix })`, `cookie({ name, map, path, maxAge, secure })`, `idb({ db, maxValueBytes })` (supports transactional `batch(ops)`).
- **Utilities:** `j0.vfs.path` (`norm`, `join`, `parent`, `base`, `ext`, `under`, `match`, `isMount`, `parseSpec`), `j0.vfs.hash` (`crc32`, `crc32Hex`, `crc32Blob`), `j0.vfs.VfsError`.
- **PHP SSR (`p0010-vfs-ssr.php`):** `j0_vfs_read_ui_cookie(array $map = [], string $cookieName = 'j0_ui'): array` and `j0_vfs_ui_attr(string $key, string $default = '', array $map = []): string`.

### Browser I/O and ZIP Extension (`0100-vfs--io/`)
Exposes `j0.vfs.io`:
- `isZip(input)`: Checks `PK\x03\x04` and `PK\x05\x06` signatures.
- `await pack(spec, { format: 'zip' }) -> Blob` and `await unpack(input, spec, { maxBytes, maxEntries, onExists }) -> { count, skipped, paths }` (enforces zip-slip protection and streaming output byte caps).
- `await pick({ multiple, accept, types, startIn }) -> IntakeItem[]`
- `drop(el, handler, { onHover }) -> off` (captures `DataTransfer` synchronously and installs root file-drop navigation guard).
- `await save(blobOrProducer, { name, mime, types }) -> { via: 'picker' | 'download', handle, bytes } | null`.

### Remote Transport, Offline Mirror, and PHP Stores (`0100-vfs--remote/`)
- **Client:** `j0.vfs.remote({ endpoint, channel, auth, timeout, caps })`, `j0.vfs.mirror({ near, far, onConflict, seed, maxBytes, clientId, lockName })`, `j0.vfs.sync.state(spec)`, `await j0.vfs.sync.flush(mount)`.
- **PHP Server (`p0100-vfs-remote*.php`):** `J0VfsRemoteDispatcher`, `J0VfsRemoteHttp::handle(...)` (`application/x-j0-frame` binary framing + JSON envelopes), `J0VfsFsStore`, `J0VfsJsonFileStore`, `J0VfsRemotePath`, `J0VfsRemoteException`.
- **Bus Events (14):** `j0:vfs:mounted`, `j0:vfs:unmounted`, `j0:vfs:changed`, `j0:vfs:storage-error`, `j0:vfs:quota-exceeded`, `j0:vfs:degraded`, `j0:vfs:conflict`, `j0:vfs:offline`, `j0:vfs:online`, `j0:vfs:auth-required`, `j0:vfs:sync-state`, `j0:vfs:syncing`, `j0:vfs:synced`, `j0:vfs:sync-error`.

---

## 5. Isomorphic Localization (`0110-i18n/`)

### PHP (`p0010-i18n.php`, `p0020-i18n-dict.php`)
- `j0_i18n_config(array $options): void` — Keys: `langs`, `provider`, `override`, `unit_dirs`, `collect_enabled`, `md_plugin`.
- `j0_get_userlang(): string` — Resolution chain: `provider` -> `override` -> `j0_ui` cookie (`l`) -> `Accept-Language` -> primary lang.
- `j0_i18n_interpolate(string $text, array $vars = []): string` — Replaces `{name}` and `{0}` placeholders.
- `L(string|array $primary, mixed ...$args): string` — Short UI strings (positional `L('Save', 'Guardar')` or associative `L(['en' => 'Save', 'es' => 'Guardar'], $vars, $lang)`).
- `M(string $id, string $source = '', array $vars = [], array $options = []): string` — Unit-colocated JSON dictionaries (`<unit>/i18n/<lang>.json`) with optional `format: 'markdown'` plugin.
- `j0_i18n_load_dict(string $lang): array` and `M_dump(bool $asJson = true): string|array`.

### JavaScript (`j0010-i18n.js`)
- Registered as `j0.i18n` (`j0.register('i18n', api)`) with shortcuts `j0.L`, `j0.M`, and `j0.getUserLang(el)`.
- Methods: `configure({ langs, lang, collectEnabled })`, `loadDict(lang, dict)` (emits `j0:i18n:loaded` `{ lang: 'string' }`), `getUserLang(el)` (respects closest `[lang]` and `<html lang>`), `interpolate(text, vars)`, `L(...)`, `M(id, source, vars, opts)`, `M_dump()`.

---

## 6. Assets, Cache, Templates, FS-IO, and Bundler (`0120..0190`)

### Assets (`0120-assets/p0010-asset-tags.php`)
- `j0_asset_tags(string|array $sources, string $outBase, string $webBase, string $ext, bool $debug = false, array $buildOptions = []): string` — Rebuilds stale bundles via SHA-1 `.sig`, survives missing source dirs in production when `.min` exists, and emits either one `.min` tag or individual debug tags.
- `j0_asset_deps(?array $appendFiles = null): array` — Returns all scanned source files for automatic `j0_static_html()` invalidation.

### Static HTML Cache (`0130-cache/p0010-static-html.php`)
- `j0_static_html(string $phpFile, callable $renderCallback, array $dependencies = [], bool $bypass = false): void` — Serves sibling `.html` snapshot when its `.sig` matches all tracked dependencies; otherwise renders, saves atomically, and outputs.

### Isomorphic Templates (`0140-templates/`)
- **PHP (`p0010-templates.php`):** `H($id, $vars, $options): string` (string wrapper around `j0_text()`), `j0_template_id_from_file($absFile, $rawHtml = ''): string`, `j0_compile_client_template($absFile, ?$explicitId = null): array`, `j0_render_client_templates(string|array $sources): string` (emits `<template id="j0-tpl--{id}">` blocks for `<head>`).
- **JS (`j0005-hydrator-dom.js`, `j0010-hydrator.js`, `j0020-observer.js`):** `j0.hydrateFragment(fragment, data, base)`, `j0.mountTemplate(tplName, rootEl, extraData)`, `j0.stripComponentMeta(fragment)`, `j0.helpers`, and `j0.templates` (`deriveId`, `stripServerBlocks`, `register`, `load`, `mount`, `hydrate`, `mountSubtree`; auto-hydrates on `DOMContentLoaded` and `j0.bus` `dom:updated`).
- **Declarative template syntax:** `[data-h="tpl-id"]` auto-mount, `data-j0-props='{...}'`, inner HTML `slot`, `if="{{flag}}"`, `data-j0-s="asset.png"`, `data-j0-templateid`, `data-j0-meta`, `<j0-ifphp>`, `<j0-ifjs>`, and `{L()}` / `{M()}` / `{S()}` macros.

### Atomic FS-IO (`0180-fs-io/`)
- `j0_backup_rotate(string $filePath, string $prefix = "_\u{1F4E6}", ?string $timestamp = null, bool $move = false): string|false`
- `j0_smart_save(string $targetFile, string $content, bool $backup = true, string $backupPrefix = "_\u{1F4E6}"): array` — Writes via temp file + `rename()` only if MD5 changed.

### Bundler (`0190-bundler/`)
- `j0_concat_files(array $files, string $separator = "\n", string $header = '', bool $includeFileMarkers = false): string`
- `j0_minify_css(string $code, array $options = []): string` and `j0_minify_js(string $code, array $options = []): string` — Checks `local_plugin` callable and `plugins/minify-local.php` first; remote minification requires `'allow_remote' => true`; preserves `/*! ... */` banners.
- `j0_discover_bundles(string $rootDir, string $ext, array $options = []): array` and `j0_build_bundles(string $rootDir, string $ext, array $options = []): array`
- `j0_build_bundle(array $options): array` — Compiles raw + `.min` bundles; automatically excludes `--bleed` paths unless `'allow_bleed' => true` or output path carries `--bleed`.
- `j0_build_templates(array $options): array` — Compiles `.html` templates into one file and fails closed on duplicate template IDs (`reason: 'id_collision'`).