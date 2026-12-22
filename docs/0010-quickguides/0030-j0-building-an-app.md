# Building an Application with `j0`

This guide explains how to structure and build a complete application on top of `j0` using its filesystem conventions, PHP primitives, Vanilla JS kernel, isomorphic templates, and `j0UI v2` / `IPAX` styling.

---

## 1. Canonical Project Layout

A `j0` application keeps its root minimal and places all application code inside `src/` using numeric layers starting at `1000` (`0000`–`0999` are reserved for `j0` OS layers):

```text
my-app/
├── index.php                  # Entry point: boots j0, declares modules, renders shell
├── j0/  (or _j0/)             # Linked or vendorized j0 library (read-only at runtime)
├── myconfig/                  # Optional declarative .json and guarded .php config
├── self--disabled/            # Optional overlay hook for extending a base app without editing it
└── src/                       # Application modules (1000–9999), discovered in SORT_NATURAL order
    ├── 1000-core/             # App-specific PHP helpers (p0010-*.php)
    ├── 1100-feature-a/        # Co-located PHP, JS, CSS, and HTML templates
    │   ├── p0010-api.php
    │   ├── j0010-feature-a.js
    │   ├── c0010-feature-a.css
    │   └── h0010-card.html
    └── 1200-theme/            # App Level 0/1 IPAX token overrides (c0010-theme.css)
```

### File Naming Rules (`FS = SSOT`)
- **Numeric order:** Prefix folders (`1000-`, `1100-`) and files (`p0010-`, `j0010-`, `c0010-`, `h0010-`) with 4 digits so `SORT_NATURAL` controls load and bundle order without manifests.
- **Lifecycle markers:** Prefix with `_` to disable, `__` or `_🗑️` to mark for purge, or add `--disabled` to ignore a file or folder without deleting it.

---

## 2. Bootstrapping `j0` (`index.php`)

Copy `j0/quickstart/j0-bootstrap.php` (or require `j0/api.php` directly) and load the `j0` domains your app needs with `j0_use()`:

```php
<?php
declare(strict_types=1);

define('J0_EXEC', true);

require_once __DIR__ . '/j0/api.php';

// Load only the OS domains you need
j0_use('vfs', 'i18n', 'assets', 'templates', 'bundler');

// Read first-byte SSR theme state from j0_ui cookie (zero FOUC)
$theme = j0_vfs_ui_attr('theme', 'light');
$debug = j0_is_local() && isset($_GET['debug']);
```

If your app lives in a nested directory or shares a single `j0/` across multiple local projects, use `j0_boot(__DIR__)` from `j0/quickstart/j0-bootstrap.php`. It walks upward up to 12 levels for `_j0/api.php`, `j0/api.php`, `vendors/j0/api.php`, or `vendor/j0/api.php` and caches the resolved path in `.j0route.php`.

---

## 3. Delivering CSS, JS & Templates (`0120-assets` + `0140-templates`)

Use `j0_asset_tags()` to compile and serve CSS and JS directories automatically. In development (`$debug = true`), it emits individual file tags; in production, it emits a single `.min.css` / `.min.js` tag and survives even if raw source folders are omitted from the server.

```php
<?php
$cssSources = [
    j0_asset_dir('0500-ipax'),
    j0_asset_dir('0540-ui-controls'),
    __DIR__ . '/src',
];

$jsSources = [
    j0_asset_dir('0010-kernel'),
    j0_asset_dir('0100-vfs'),
    j0_asset_dir('0140-templates'),
    j0_asset_dir('0500-ui-patterns'),
    __DIR__ . '/src',
];
?>
<!DOCTYPE html>
<html lang="en" data-ipax="mode:<?= $theme ?> density:default">
<head>
    <meta charset="UTF-8">
    <?= j0_asset_tags($cssSources, __DIR__ . '/dist/app', '/dist', 'css', $debug) ?>
    <?= j0_render_client_templates([__DIR__ . '/src']) ?>
</head>
<body class="ink-on-paper">
    <?= T('card', ['title' => 'Hello j0']) ?>
    <?= j0_asset_tags($jsSources, __DIR__ . '/dist/app', '/dist', 'js', $debug) ?>
</body>
</html>
```

### Location-Independent Resources (`S()` and `T()`)
- `S('logo.svg')` resolves the public URL (or absolute path for `.php` files) across `j0/src`, extra mounted layers, and your `src/` without hardcoded relative paths.
- `T('card', ['title' => 'Hello'])` renders `h0010-card.html` on the server (stripping `<j0-ifjs>` blocks and unwrapping `<j0-ifphp>`).
- On the client, any element with `<div data-h="card" data-j0-props='{"title":"Hello"}'></div>` is automatically hydrated from `<template id="j0-tpl--card">` by `0140-templates/j0020-observer.js`.

---

## 4. Writing Client JS Modules (Blind IIFE + EventBus)

Every JS file inside `src/` runs in an isolated IIFE anchored to `globalThis.j0`. Never use `import`/`export` between sibling files, never use `innerHTML` to assemble UI markup, and never bind JS behavior to `id=""` attributes.

```js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.bus) {
        return;
    }

    // Wait for dependencies asynchronously
    j0.when(['vfs'], function (deps) {
        const scope = j0.scope();

        // Listen to declarative [data-j0-action="app:save"] clicks from Emitter
        scope.on('app:save', function () {
            deps.vfs.kv().set('last_saved', String(Date.now()));
            j0.bus.emit('app:saved', { ok: true });
        });
    });

    // Expose a service for other modules without globals
    j0.provide('featureA', {
        ping: function () { return 'pong'; }
    }, { tier: 'core' });
})();
```

---

## 5. Styling with `IPAX` & `j0UI v2`

- Configure polarity, density, and variants through the single `data-ipax="key:value"` attribute (`mode:light|dark`, `density:default|compact|mobile`).
- Apply one of the 6 directed contexts (`.ink-on-paper`, `.paper-on-ink`, `.accent-on-paper`, `.paper-on-accent`, `.accent-on-ink`, `.ink-on-accent`) to containers.
- Inside your component CSS (`c0005`..`c0030`, flat specificity `B <= 2`), read exclusively from the closed 34-token `--ipax-this-*` dictionary, `--ipax-pt-*` font sizes, and `--ipax-z-*` strata. Never use `@layer`, runtime `color-mix()`, `!important`, `#id` selectors, or hardcoded hex colors outside `c0001` token stylesheets.

---

## 6. Configuration Cascade & `self` Overlays

- **Configuration (`j0-config.php`):** Call `j0_config_domains($projectRoot, $engineDir, 'myapp')` to resolve `[_]myappconfig` from highest to lowest precedence. Use `j0_config_json()` for merged declarative settings and `j0_config_php()` (guarded by `J0_EXEC`) for secrets.
- **Vendorized Overlays (`self`):** To extend an existing `j0` app without editing its source files, place or symlink the base app inside `self/` (or `0010-self/`). `j0_self_chain()` resolves layers from deepest `self` base up to your root directory, allowing your `src/` to override specific modules cleanly.

---

## 7. Next References

- [0032-j0-vfs.md](0032-j0-vfs.md): Storage channels, `vfs.kv`, IndexedDB, `--io`, and `--remote`.
- [0020-j0-primitives-api.md](../0020-ai-reference/0020-j0-primitives-api.md): Complete PHP core and Base OS API reference.
- [0022-j0-ui-os-api.md](../0020-ai-reference/0022-j0-ui-os-api.md): Complete UI patterns, menus, windows, dialogs, controls, and tree API reference.