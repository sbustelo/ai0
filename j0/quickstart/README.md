# `j0` Quickstart and Bootstrap Guide

Place or symlink `j0/` anywhere in or above your project root (`_j0/`, `j0/`, `vendors/j0/`, or `vendor/j0/`). No Composer or hardcoded absolute paths are required.

---

## 1. How `j0_boot()` Works

`j0-bootstrap.php` (and its compact sibling `j0-bootstrap-compact.php`) provides one function:

```php
j0_boot(__DIR__);
```

1. **Cached Route (`.j0route.php`):** On the first run, `j0_boot()` walks upward lexically (up to 12 levels, preserving symlinks) until it finds `api.php` in `_j0/`, `j0/`, `vendors/j0/`, or `vendor/j0/`. It loads `api.php` and writes a `J0_EXEC`-guarded `.j0route.php` cache next to the caller directory so subsequent requests load in O(1).
2. **Self-Healing and Clone Safety:** Every `.j0route.php` stores `__j0_origin__`. If you move or clone the project folder, or if `j0` moves on disk, `j0_boot()` invalidates the stale route and resolves the new path automatically.
3. **Zero Scanner Noise:** Because `.j0route.php` starts with `.`, `j0_scan_files()`, `ai0`, and `.*` ignore rules skip it automatically.

---

## 2. Two Integration Patterns

### Pattern A: Standalone PHP Script (`j0/examples/001-standalone-php/`)

Copy `j0_boot()` into your PHP script (or include a copied `j0-bootstrap.php`), call `j0_boot(__DIR__)`, and load the domains you need:

```php
j0_boot(__DIR__);
j0_use('bundler');
```

> **Symlink Rule:** You can symlink the `j0/` directory itself, but always copy `j0-bootstrap.php` into your project rather than symlinking the bootstrap file. Otherwise PHP resolves `__DIR__` to the shared `j0` repository instead of your project folder.

### Pattern B: Centralized Project Bootstrap (`j0/examples/002-project-bootstrap/`)

For multi-page applications, place `j0_boot(__DIR__)` and `j0_use('assets', 'cache')` inside one project file (for example `php/bootstrap.php`), and include it from your pages with a normal relative path:

```php
require_once __DIR__ . '/php/bootstrap.php';
```

Only `php/bootstrap.php` searches for `j0` and writes `.j0route.php`. Internal pages reuse the loaded runtime directly.

---

## 3. Customizing Search Locations

Pass custom relative paths in the `targets` option (supported by both `j0-bootstrap.php` and `j0-bootstrap-compact.php`):

```php
j0_boot(__DIR__, [
    'targets' => ['vendors/j0/api.php', '_j0/api.php', 'j0/api.php'],
]);
```