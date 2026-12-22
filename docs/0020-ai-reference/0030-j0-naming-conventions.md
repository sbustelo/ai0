# `j0` and `ai0` Filesystem Naming Conventions

Directory hierarchy, numeric prefixes, and leading markers act as the Single Source of Truth (`FS = SSOT`). Load order, visibility, capability extensions, build tiers, and lifecycle state are declared directly on disk without per-module manifests.

---

## 1. Leading Underscore Taxonomy (`j0-prefix.php`)

A leading underscore (`_`) marks operational invisibility. Scanners, bundlers, config loaders, and context dumps exclude `_` entries by default (add `_*` to `.gitignore` and deployment ignore rules).

The second character separates human intent from mechanical state:

| Prefix | Actor | State | Behavior |
| :--- | :--- | :--- | :--- |
| `_🗑️` (`U+1F5D1`) | System / AI | `discard` | Deferred deletion via `=== DISCARD path`. Hidden from active workflows, reversible by removing the prefix, and preselected in `Purge`. |
| `_📦` (`U+1F4E6`) | System | `backup` | Timestamped backup (`_📦file_2026-12-15T11-00-00.ext`) or snapshot archive. Grouped by batch in `Restore` and preselected in `Purge`. |
| `__` | Human | `discard` | Fast human shorthand for marking an item for deletion without an emoji. Preselected in `Purge` and excluded in `Dump`. |
| `_*` (other) | Human | `disabled` | Disabled module (`=== DISABLE path`), private notes, or local runtime vault (`_ai0`, `_j0`, `_j0-temp`, `_ai0config`). Unchecked by default in `Purge`. |

### Unicode APFS Normalization
On macOS APFS, emoji filenames containing Variation Selector-16 (`U+FE0F`) may lose that selector depending on the tool. `j0_normalize_prefix_text()` strips `U+FE0F` so `_🗑️` and `_📦` match consistently across Finder, Terminal, and PHP.

---

## 2. Entry Grammar (`j0-parse-entry.php`)

Module folders and files follow a deterministic grammar parsed by `j0_parse_entry()`:

```text
[prefix][asset-type][order]-[semantic-id]--[tag1]-[tag2] [optional human note].[ext]
```

- **Order (`[order]`):** 2 to 4 digits with optional lowercase letter (`0010-`, `0019a-`), or tail-order markers (`zz-`, `zz05-`, mapped to order `10000+`). Use increments of 10 (`0010`, `0020`, `0030`) so `SORT_NATURAL` controls load and concatenation order.
- **Visual separator (`___`):** A stem starting with `___` after the order prefix (for example `0100-___ user actions.md`) is classified as `is_separator: true`.
- **Semantic ID (`[semantic-id]`):** Lowercase `kebab-case` identifier (`0100-vfs`, `0510-ui-menus`).
- **Double-hyphen tags (`--tag1-tag2`):**
  - `--disabled`: Disables any file or directory in place (`j0_has_disabled_tag()`), ignored by scanners and config loaders without renaming the leading prefix.
  - `--bleed`: Marks a file or folder as bleeding-edge syntax (for example experimental CSS or compiler sources). `0190-bundler` excludes `--bleed` sources automatically from universal bundles unless `allow_bleed` is set.
  - `--<capability>`: Declares an optional extension attached to a root module (`0100-vfs--io`, `0100-vfs--remote`).
  - `--<tier>`: Declares access tier (`--public`, `--registered`, `--plus`, `--pro`, `--god`, `--isprotected`) per `j0.build.json`.
- **Human note:** Text after the first space is ignored by mechanical parsers and stored as `comment`.

---

## 3. File Naming Inside Modules

- **Strict lowercase:** Every directory and file inside `j0` and `ai0` modules must use lowercase `kebab-case`.
- **Globally unique names:** Do not use generic names (`index.js`, `style.css`, `script.js`) inside modules so stack traces stay unambiguous.
- **Asset type + order prefix:**

| Prefix | Asset Type | Example |
| :--- | :--- | :--- |
| `p` | PHP module (`.php`) | `p0010-asset-tags.php` |
| `j` | JavaScript IIFE module (`.js`) | `j0010-kernel.js` |
| `c` | Stylesheet (`.css`) | `c0010-j0-menus.css` |
| `h` | Isomorphic HTML template (`.html`) | `h0010-greeting-card.html` |

---

## 4. Configuration Cascade and Security Split

`j0_config_domains()` resolves `[_]<ns>config/` from highest to lowest precedence (`project/_config > project/config > engine/_config > engine/config`, each expanding `self/`).

- At the root level, both `<ns>config/` (shared in Git) and `_<ns>config/` (local private) are active containers.
- Inside any config directory, any file starting with `_` or carrying `--disabled` is ignored.
- **Secrets (`.php`):** Credentials, tokens, and functional configs must live in `.php` files guarded by `if (!defined('J0_EXEC')) { exit; }` returning an array.
- **Declarative settings (`.json`):** Non-sensitive rules, taxonomies, and UI defaults use `.json`.