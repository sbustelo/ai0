# `ai0` Modules, Command Syntax, and Verification Workflow

`ai0` is the local developer control plane for `j0` and general PHP/JS/CSS/HTML projects. It captures bounded context dumps, applies multi-file AI patches atomically with `_📦` backups, and verifies changes locally with `AUDIT`, `MAP`, `FNDIFF`, and `TEST` at zero token cost.

---

## 1. Core Modules in `ai0/`

| Module | Path | Responsibility |
| :--- | :--- | :--- |
| **Core Context** | `ai0/core/` | Resolves active project root, 4-tier `[_]ai0config`, `_j0-temp/` vault, localhost guard, icons, and workspace state. |
| **Files** | `ai0/tools/files/` | Full-viewport browser (Tree and Miller Columns), `View` inspector, `Dump` context generator, `Purge`, `Restore`, folder color labels, `.ai0root.json` icons, and modular context actions (`ai0/ai0src/actions/`). |
| **patcher** | `ai0/tools/patcher/` | Parses and executes `_ai0` command blocks, runs `php -l` and `node --check` syntax gates, creates `_📦` backups, stages partial hunk failures (`RETRY_HUNK` / `RESOLVE`), and performs all-or-nothing rollback on gate or test failure. |
| **AUDIT & MAP** | `ai0/tools/audit/` + `ai0/audit.php` | Pure-PHP static debt/complexity checker, emergent dependency/event/service graph (`_audit-map.json`), JS function-body diff (`FNBASE` / `FNDIFF`), and standalone RAM intake widget. |
| **restore & purge** | `ai0/tools/restore/`, `ai0/tools/purge/` | Batch rollback from `_📦` backups and bulk space reclamation for `_🗑️`, `__`, `_📦`, and OS junk. |
| **Settings & i18n** | `ai0/tools/settings/`, `ai0/tools/i18n-batch/` | UI typography, `DEBUG` mode, bundle rebuilds, and `M_dump()` / unit JSON translation deltas. |
| **Portable Stubs** | `ai0/stubs/` | Copyable single-file entrypoints (`ai0view.php`, `ai0patch.php`, `ai0build.php`) that locate `_ai0/` up to 12 levels upward. |

---

## 2. Official `_ai0` Command Syntax (`patcher-parser.php` SSOT)

### 2.1 Header Pragmas and Safeguards
- `=== ROOT /abs/path/to/project`: Declares the target project root. If it differs from the active Project Root in `ai0`, `patcher` pauses for confirmation.
- **KaTeX safeguard:** Inside `_ai0` blocks emitted from AI chats, replace every literal dollar sign character (`chr(36)`) with `$` (`U+00A7`). The parser restores `$` back to the dollar sign before writing to disk.
- **Nested fences in `CREATE`:** If a created Markdown file contains a 3-backtick fence or `=== END` example, keep the example inside a 3-backtick fence and wrap the outer `_ai0` block in a 4-backtick fence.

### 2.2 Single-Line Commands (No `=== END`)
Enclose paths or patterns containing spaces in double quotes. Do not add a trailing colon after the verb or trailing `===`.

- `=== MOVE src/path dst/path`: Moves or renames a file or directory.
- `=== DISABLE path/to/file`: Prefixes an item with `_`.
- `=== DISCARD path/to/file`: Prefixes an item with `_🗑️`.
- `=== DUMP path/to/file[:start-end] [--optional] [--sigs] [--force]`: Returns verbatim file contents, a line range, or a signature outline (`--sigs`). Session deduplication skips unchanged files unless `--force` is passed.
- `=== TREE [path/to/dir]`: Returns the directory tree.
- `=== GREP pattern`: Searches literal text across the project. Pass the pattern without surrounding quotes and without a leading `--` prefix.
- `=== MAP [symbol_or_file]`: Queries `_audit-map.json` for dependencies, events, services, templates, and tokens.
- `=== AUDIT [path] [--full]`: Runs static quality and architecture checks (`--full` ignores incremental cache).
- `=== TEST [path] [--slow] [--no-rollback]`: Runs mirrored `tests/` and `_tests/` suites (`*.test.php` via `runtime.php`, `*.test.mjs` / `*.test.js` via `runtime.node` when available). Fast red suites roll back the batch and save a diagnostic snapshot under `_j0-temp/failed-tests/`.
- `=== FNBASE path` and `=== FNDIFF path [--allow=fn1,fn2] [--strict]`: Captures and compares JS function-body hashes across refactors.

### 2.3 Block Commands (Always Close With Exact `=== END`)

Create a new file:

```text
=== CREATE path/to/file
full file contents
=== END
```

Patch an existing file with one or more `=OLD` / (optional `=TO`) / `=NEW` hunks:

```text
=== PATCH path/to/file
=OLD
exact anchor line
=NEW
replacement line
=== END
```

Recover from a staged anchor error:

```text
=== RESOLVE batch_id
path/to/file #1 -> start_match=2
=== END
```

```text
=== RETRY_HUNK batch_id path/to/file #1
=OLD
exact anchor line
=NEW
replacement line
=== END
```

### 2.4 Batch Ordering and Anchor Rules
- Emit `MOVE`, `DISABLE`, and `DISCARD` first, then `CREATE`, then `PATCH` targeting final paths, then `AUDIT` and `TEST`.
- Start every `=OLD` and `=TO` anchor on unique executable code or function signatures, never on docblock interior lines (`*`) or generic single closing braces (`}`).

---

## 3. Static `AUDIT` Layers, Profiles, and Waivers

`AUDIT` evaluates `.php`, `.js`, `.css`, and `.html` files across three layers:

1. **`general` (profile `universal`):** File line ceiling (`warn > 150`, `fix > 250`), cognitive complexity (`warn > 15`, `fix > 25`), nesting depth (`warn > 3`, `fix > 4`), function length (`warn > 40L`, `fix > 50L`), code compaction, truncation placeholders, empty catches, dead stubs, security sinks/secrets/bidi, and universal browser/PHP compatibility (`compat-universal.json`, bypassed only via `--bleed`).
2. **`principles` (profile `strict-ui`):** Zero HTML-in-JS, zero static inline `style=""`, zero `!important`, zero hardcoded colors outside token stylesheets, CSS specificity (`B <= 2` target, `#id` forbidden), selector depth, rule size, z-index hygiene, blind JS IIFEs, static EventBus literals, and `J0_EXEC` PHP execution guards.
3. **`project` (profile `j0`):** Project rules loaded from `[_]ai0config/audit.json` and `j0.build.json` (`ipax-this-whitelist` closed 34-token list, `ipax-level-leak`, `j0-dep-leak`, `tier-boundary`, and custom migration rules).

### Explicit Waivers
Use waivers only for intrinsic framework exceptions and always provide a reason in parentheses:

- Next line: `// @ai0-audit-ignore-next-line: rule-id (concrete reason)`
- Whole file: `// @ai0-audit-ignore: rule-id (concrete reason)`