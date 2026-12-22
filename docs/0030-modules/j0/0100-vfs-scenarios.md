# `j0.vfs`: Use Cases, Scenarios, and DX

This document defines the design scenarios and developer experience goals for `j0.vfs`. Normative behavior, error codes, and wire formats live in [0100-vfs-contracts.md](0100-vfs-contracts.md).

---

## 1. Mental Model and Core Principles

1. **Declare storage intent, not physical media:** Application code reads and writes named mounts (`ui:`, `prefs:`, `work:`, `disk:`) without coupling feature logic to cookies, `localStorage`, IndexedDB, or `fetch`. The boot layer or host binds each channel to physical storage.
2. **Never lie about durability:** If a write fails (quota full, storage blocked, network down, revision conflict) or cannot be verified (browser download fallback), VFS reports it explicitly. Silent RAM fallbacks are forbidden.
3. **Progressive adoption by capability:**
   - `0100-vfs` (core): Mount router, `kv` view, `tee` chain, `memory`, `cookie`, `webStorage`, transactional `idb`, and PHP SSR cookie helpers.
   - `0100-vfs--io`: User file exchange (`pick`, `drop`, `save`) and zip-slip-safe ZIP `pack` / `unpack`.
   - `0100-vfs--remote`: Binary-framed HTTP transport, `remote` backend, offline `mirror` WAL sync, and PHP server stores (`J0VfsFsStore`, `J0VfsJsonFileStore`).
   - `0100-vfs--fs` (E2): Direct local file and directory handles via the File System Access API.
   - `0100-vfs--wp` / `j0.host` (E3): Host-specific server and desktop adapters.

---

## 2. Target Scenarios

| # | Application Type | Modules | Typical Mounts | Problem Solved |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Anti-FOUC UI and preferences** | `0100-vfs` | `ui:`, `prefs:` | Renders theme and language on first byte from `j0_ui` cookie while isolating general preferences in `webStorage`. |
| 2 | **Local tool with safe disk write-back** | `0100-vfs` + `--remote` | `draft:`, `disk:` | Keeps browser drafts responsive and writes atomically to disk with `ifRev` optimistic concurrency. |
| 3 | **Creative local editor with images and ZIP** | `0100-vfs` + `--io` | `work:` (`idb`) | Stores binary assets and JSON in IndexedDB, handles dropped files, and packs/unpacks ZIP projects safely. |
| 4 | **File manager or desktop app** | `0100-vfs` + `--remote` | `project:`, `meta:` | Exposes scoped server filesystem trees with path jail and ACL enforcement in PHP. |
| 5 | **Offline-first multi-device app** | `0100-vfs` + `--remote` | `notes:` (`mirror`) | Commits edits and delete tombstones transactionally to local `idb` and flushes to remote on reconnect. |
| 6 | **Static HTML app without a server** | `0100-vfs` + `--io` | `work:` | Opens, edits, and exports local JSON or ZIP packages with zero backend. |

---

## 3. Storage Chains and Boot Composition

Compositions implement the same backend interface as leaf backends and mount identically:

- **`tee` (E1, parallel write):** Writes to multiple layers with explicit acknowledgment (`all`, `primary`, `any`) and optional read-repair. Used for `ui:` (`cookie` primary + `webStorage` backup).
- **`mirror` (client shipped, server change feed in E3):** Pairs a transactional `near` backend (`idb`) with a `far` remote backend (`caps.rev` and `caps.changes`), coalescing writes and tombstones in `/.j0/outbox/`.
- **`stack` and `route` (E2):** Sequential failsafe with `j0:vfs:degraded` events (`stack`) and path-glob routing across mounts (`route`).

---

## 4. Stage Roadmap Summary

| Stage | Delivered Capabilities |
| :--- | :--- |
| **E1 (Shipped)** | Core router, `kv`, `tee`, `memory`, `cookie`, `webStorage`, transactional `idb` (`batch`, `ifRev`), `0100-vfs--io` (`pick`, `drop`, `save`, `isZip`, `pack`, `unpack`), `0100-vfs--remote` (HTTP framing, `remote`, client `mirror` + `vfs.sync`, PHP `J0VfsFsStore` and `J0VfsJsonFileStore`). |
| **E2** | `stack`, `route`, `open`, `copy`, `move`, `du`, `configure`, write receipts (`on`, `strict`), `docs`/`cas`/`json`/`semantic` views, `discover`, `PhpReturnStore`, intake zone bubbling, `0100-vfs--fs`. |
| **E3** | Server change feeds (`SqliteStore` with `caps.changes: true`), `0100-vfs--wp`, `j0.host` desktop transport. |