# Example 550: `self` Overlay Cascade & `--disabled` Tag

Demonstrates how to use `j0` as a full application framework where an entire app or `j0` distribution can extend a vendorized base without modifying upstream files or polluting a public Git repository.

---

## 1. What `self` Is

Inside `j0/`, inside `src/`, or inside any `j0` application root, a subdirectory whose semantic ID (`sem_id`) is `self` represents a **vendorized base distribution of that exact unit**:

- `j0/self/` (or `j0/0010-self/`, `j0/0020-self/`) mounts one or more base `j0` distributions under `j0/`.
- `<app>/self/` (or `<app>/0010-self/`) mounts one or more base distributions of the application itself.
- `src/self/` mounts a base `src/` tree directly inside `src/`.

During local development, `self` can be a symlink pointing to a clean upstream checkout. For standalone deployments, a future flatten/bake step can materialize the overlay stack into a single directory without duplicates.

---

## 2. Precedence Order (`SORT_NATURAL` Bottom-Up)

`j0_self_chain()` resolves layers recursively from lowest precedence (deepest base) to highest precedence (the local directory):

1. **Framework `src/` layers:** `j0/0010-self/src` -> `j0/0020-self/src` -> `j0/src`.
2. **Registered extra `src/` layers:** any layer added via `j0_register_src_layer()` (plus its own `self` chain).
3. **Application `src/` layers:** `<app>/0010-self/src` -> `<app>/0020-self/src` -> `<app>/src`.
4. **Mounted asset directories:** non-modular paths added via `j0_mount()`.

### Resolution Rules Across the Stack

- **Point lookups (`S()`, `T()`, `j0_path()`, `j0_locate()`):** higher layers win when two layers expose the same semantic key (`sem_id:file`, `tpl:id`, or filename).
- **Domain and asset directory lookups (`j0_use()`, `j0_asset_dir()`):** domains merge bottom-up in `SORT_NATURAL` order so additive extension modules load after base modules, while `j0_asset_dir()` returns the highest-precedence directory for a given domain.

---

## 3. Standard `--disabled` Tag

Repositories ship with `self--disabled/` by default so Git tracks the documented extension slot with zero scanner overhead:

- Any file or directory carrying `--disabled` in its `--` tag block (for example `self--disabled`, `0010-self--disabled`, or `0050-experimental--disabled`) has state `disabled`, identical to a leading `_` prefix.
- Scanners (`j0_scan_files()`, `j0_discover_domains()`, `AUDIT`, and `DUMP` directory walks) skip `--disabled` entries in `O(1)` by name.
- Unlike `_` (local human state), `--disabled` items are tracked in Git and are never offered for deletion by `Purge`.

To activate a base layer, rename `self--disabled` to `self` (or `0010-self`) and place or symlink the upstream distribution inside it.