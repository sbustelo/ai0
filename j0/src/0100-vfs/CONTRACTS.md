# `j0.vfs` Contracts

Draft v1. Normative for `0100-vfs` and its `--*` extensions. `RESERVED` sections freeze a shape now and ship later. `OPEN` items lack a verified source and block nothing until their stage.

`docs/vfs-casos-y-escenarios.md` defines scenarios and DX. This file defines exact behavior and wins on the points listed in section 0.

## 0. Deviations from the scenarios document

| Scenarios doc | This contract | Reason |
|---|---|---|
| `route` predicates on `(path, data)`, criteria by type or size | Path globs only | `stat`, `read` and `remove` carry only a path. Data predicates make reads ambiguous and rules unserializable |
| `tee(['local:/', 'cloud:/'])` | `remote` is rejected inside `stack` and `tee` | Without a journal it fakes offline tolerance and loses writes. Only `mirror` (E3) takes `remote` as `far` |
| Receipt field `tier` | `layer`, `acked` | `tier` already means the product tier in `j0.build.json` |
| Receipt field `persisted` | `durable` | `persisted` collides with `caps.persistent` and `navigator.storage.persisted()` |
| `opId` with `rand4` | `rand8` | 24 bits can collide, and idempotent dedupe then drops a write silently |
| `EINVALID_REPLY` | `EPROTOCOL` | One code for every malformed or unexpected reply |
| `io.save(..., { deferPicker })` | Picker order chosen by source type | See section 15 |

## 1. Invariants

1. The app names a channel and declares needs. The boot or the host decides physical storage.
2. A write is reported done only after a layer confirmed it. No silent fallback to RAM. `memory` exists only as an explicit mount or an explicit `stack` layer that emits `degraded`.
3. Core operations take exact paths. No glob, alias or semantic lookup inside `read`, `write` or `remove`.
4. `null` means `ENOENT` and nothing else. Any other failure throws `VfsError` (base API) or returns `false` plus an event (`vfs.kv`).
5. Backends never touch `j0.bus`. The router emits every event.
6. Pre-release: no compatibility shims, no in-engine migrations. Keys and databases written by the previous `0100-vfs` are not read.
7. VFS is not a secret store. Cookie and Web Storage are readable by any script on the page.
8. Implementation obeys the `AUDIT` ceilings.

## 2. Stages

| Stage | Ships |
|---|---|
| E1 | `0100-vfs`: `vfs.path`, `VfsError`, `vfs.hash.crc32`, router with the five ops (`stat`, `read`, `write`, `remove`, `list`) plus `mount`, `unmount`, `mounts`, `ready`, `caps`, `probe` and the base events. Backends `memory`, `cookie` (SSR compatible with `p0010-vfs-ssr.php`), `webStorage` (one envelope per key, no silent RAM fallback), `idb` (`rev`, `ifRev`). Chain `tee` (the `ui:` profile). View `kv`. `0100-vfs--io`: `pick`, `drop`, `save`, `isZip`, `pack`, `unpack` (`0020-editor-zip.js` promoted with `maxBytes`, `maxEntries` and `PK\x05\x06`). `0100-vfs--remote`: HTTP transport, `remote` backend mounted directly with the `auth()` hook, `p0100-vfs-remote.php` with `FsStore` (`ai0`) and `JsonFileStore` (`201-sprite-editor`), `ifRev` CAS. Close: migration of `ai0` and `201-sprite-editor`, conformance tests for what ships, `AUDIT` and `MAP` clean |
| E2 | `stack`, `route`, `open`, `copy`, `move`, `du`, `configure`, receipts (`on`, `strict`), views `docs` `cas` `json` `semantic`, `vfs.snapshot` with `j0.panic()`, `discover`, `PhpReturnStore`, full intake chains (zones, bubbling, `transform`, `ingest`), `0100-vfs--fs` |
| E3 | `mirror` (WAL, change feed, `seed`), `batch` and `caps.transactional` on `idb`, `SqliteStore`, `0100-vfs--wp`, `j0.host` transport adapter |

Every section of this file stays normative and frozen. The table decides only what is coded when. E1 is cut to what has a consumer today.

E1 behavior where a deferred feature touches a shipped one:

- `mount` accepts `receipts: 'off'` only. Any other value throws `EUNSUPPORTED` until E2.
- `vfs.remote({ endpoint, channel, auth, caps })` takes its caps from the options. The default matches `FsStore` and `JsonFileStore` (`rev`, `binary`, `persistent`, `mtime`). `discover` replaces the manual declaration in E2.
- `vfs.io.drop(el, handler)` captures every item synchronously, runs one handler per element, and the page root cancels `dragover` and `drop` for Files. Zones, bubbling and `transform` are E2.
- `open`, `copy`, `move`, `du` and `configure` do not exist in E1.
- `vfs.docs` and `vfs.blobs` are removed with the old code. B5 confirms with a GREP that no consumer uses them.

Frozen at E1 even when implemented later: `rev` and `ifRev`, `list({ cursor, limit, since, recursive })`, `Stat.deleted`, `caps` field names, error codes, transport call shape and envelope, event names and payloads (section 11).

## 3. Addressing

- A spec is `mount:/path`. Mount grammar: `[a-z][a-z0-9-]{0,31}`.
- Path grammar: starts with `/`, segments separated by `/`, no empty segment, no `.` or `..`, no `\`, no control characters (U+0000 to U+001F, U+007F). A trailing `/` is accepted in `list` and `remove` arguments and stripped. Segment at most 255 UTF-8 bytes, path at most 1024 bytes. Violations throw `EINVAL`.
- Paths are case-sensitive and not Unicode-normalized. Backends on case-insensitive media declare `caps.caseSensitive: false`.
- Directories are implicit: `/a` is a directory iff a file exists under `/a/`. Writing under a file throws `ENOTDIR`. Writing a file where a directory exists throws `EISDIR`. Backends with `caps.emptyDirs` also expose `mkdir(path)`.
- Reserved: `/.j0/**` (journal, checkpoints, probes) and `/.cas/**` (content-addressed blobs). Hidden from `list` unless `{ hidden: true }`. Only the VFS writes `/.j0/`; a caller write throws `EPERM`.
- `vfs.path`: `norm`, `join`, `parent`, `base`, `ext`, `under(p, dir)`, `match(glob, p)`.
- Glob grammar (route rules, server ACL): literal segments, `*` (exactly one segment), `**` (zero or more segments). Nothing else is a metacharacter.

## 4. Data model

```js
Stat = {
  path,      // normalized
  kind,      // 'file' | 'dir'
  size,      // files only, bytes of the stored encoding
  mime,      // files only
  mtime,     // ms epoch, present iff caps.mtime, assigned by the backend (server time for remote)
  rev,       // opaque string, present iff caps.rev
  meta,      // JSON object, at most 4 KiB serialized
  deleted    // true only on tombstones returned by list({ since })
}
```

- `write` accepts `string` (text, mime `text/plain` unless given), `Blob`, `ArrayBuffer`, typed array or `DataView` (bytes, mime `application/octet-stream` unless given), or a JSON value: plain object, array, number, boolean or `null` (stored as JSON, mime `application/json`). `undefined`, functions, symbols, non-finite numbers and cycles throw `EINVAL`. A string is never JSON-encoded implicitly.
- `read(path, as)` with `as` in `'text' | 'json' | 'blob' | 'bytes'`. `text` decodes UTF-8 with `fatal: true`. Invalid UTF-8 or invalid JSON throws `ECORRUPT`. Backends always receive an explicit `as`. `vfs.read` defaults it to `'text'`.
- `rev` is compared by equality only. `idb`: per-database counter. `remote`: the server's rev. `FsStore`: sha1 of the content (the value `201-sprite-editor` already sends as `baseHash`).

## 5. Backend contract

```js
backend = {
  caps,                                      // 5.2
  probe(),                                   // { ok, reason? }; synchronous when caps.sync
  stat(path),                                // Stat | null
  read(path, as),                            // { data, stat } | null
  write(path, data, { ifRev, mime, meta }),  // Stat
  remove(path, { ifRev, recursive }),        // number of files removed
  list(dir, { cursor, limit, since, recursive, hidden }),
                                             // { entries: Stat[], cursor: string|null, checkpoint?: string }
  // optional
  batch(ops), move(src, dst), copy(src, dst), mkdir(path), watch(cb),
  // required iff caps.sync
  statSync, readSync, writeSync, removeSync, listSync
}
```

### 5.1 Semantics

- Each write is atomic per path: readers see the old or the new value, never a partial one.
- `ifRev`: `undefined` is unconditional, `null` is create-only, a string must equal the current rev. A mismatch throws `ECONFLICT` with `err.current` (Stat or `null`). Any `ifRev` on a backend without `caps.rev` throws `EUNSUPPORTED`.
- `remove`: an absent path returns `0` (with `ifRev` it throws `ECONFLICT`). A directory with descendants and no `recursive` throws `ENOTEMPTY`. `recursive` with `ifRev` throws `EINVAL`. Backends with `caps.changes` record tombstones.
- `list`: children of `dir` (files and directories) in a total, stable, backend-defined order. Callers must not assume a collation. `recursive: true` returns every descendant file (no directories), each with `size`. `limit` defaults to 500, maximum 5000. `cursor` is opaque. Pages never repeat an entry, and entries written during pagination may or may not appear.
- `since` needs `caps.changes`. It returns entries changed after the checkpoint, including tombstones (`deleted: true`). The last page returns `checkpoint`. A checkpoint older than the backend's tombstone retention throws `ESTALE`.
- `batch(ops)` applies a set of writes and removes all-or-nothing. It needs `caps.transactional`.
- Absent `move` or `copy`: the core uses read, write and remove. If the sequence fails after the first write, the error carries `partial: true`.
- `watch(cb) -> off` reports external changes only (other tabs, other processes) as `cb({ op, path })`.
- `probe` checks that the medium works now (storage: write and remove under `/.j0/probe`; cookie: set and read back). A failing probe marks the mount `unavailable`.

### 5.2 Capabilities

| Cap | Meaning |
|---|---|
| `sync` | Has the `*Sync` twins |
| `binary` | Stores bytes and Blobs |
| `rev` | Provides `rev` and honors `ifRev` |
| `changes` | Supports `since` and tombstones |
| `persistent` | Survives a browser restart (best effort, the browser may evict) |
| `ssr` | The server can read it on the first request |
| `mtime` | `Stat.mtime` is provided |
| `caseSensitive`, `emptyDirs`, `transactional`, `watch`, `move` | As named |
| `maxValueBytes`, `maxTotalBytes` | Number or `null` |

An absent cap is `false`. `vfs.caps()` reports `persistent: false` for an `unavailable` mount.

## 6. Errors

| Code | Thrown when | Retryable |
|---|---|---|
| `ENOENT` | `copy` or `move` source missing | no |
| `EEXIST` | Mount name taken, `copy` or `move` target exists with `onExists: 'error'` | no |
| `EISDIR`, `ENOTDIR`, `ENOTEMPTY` | Namespace shape conflicts (section 3, `remove`) | no |
| `ECONFLICT` | `ifRev` mismatch. `err.current` holds the current Stat | no |
| `EQUOTA` | Quota exceeded. No partial write | no |
| `EPERM` | ACL, missing session, browser permission, reserved path | no |
| `EOFFLINE` | Network failure or timeout | yes |
| `EUNSUPPORTED` | Missing cap or type. `err.unmet` lists the caps | no |
| `EINVAL` | Invalid path, value, option or composition | no |
| `ECORRUPT` | Stored value cannot be decoded | no |
| `EIO` | The medium failed. `err.cause` holds the original | maybe |
| `EINTEGRITY` | Receipt verification failed (section 10) | no |
| `EPROTOCOL` | Reply is not a valid envelope. `err.status` holds the HTTP status | no |
| `ENOMOUNT` | Unknown mount | no |
| `ESTALE` | Checkpoint expired (E3) | no |
| `EINTAKE_LOOP` | Intake transform depth exceeded (E2) | no |

`VfsError` fields: `name: 'VfsError'`, `code`, `message`, `mount`, `path`, `op`, `retryable`, plus `cause`, `current`, `unmet`, `status`, `partial` when applicable.

Failure style by layer:

- Base API (`vfs.*`, `open()` handles, views `docs` `cas` `json`): throws.
- `vfs.kv`: total. `get` returns the default. `set` and `remove` return a boolean. Every failure emits `storage-error`. A corrupt value returns the default, emits `ECORRUPT`, and stays untouched until an explicit `set`.

## 7. Router API

```js
vfs.configure({ appId })                       // once at boot; required when any mount uses receipts
vfs.mount(name, backend, { receipts })         // 'off' | 'on' | 'strict'
vfs.unmount(name)
vfs.mounts()                                   // [{ name, caps, state }]
await vfs.ready(name)                          // { ok, reason? } after probe
vfs.caps(spec)                                 // 'mount' or 'mount:/path' (resolves route targets)
vfs.open('mount:/prefix', { access, need })    // jailed handle, same ops, relative paths

await vfs.stat(spec)                           // Stat | null
await vfs.read(spec, as, { withStat })         // value | null, or { data, stat }
await vfs.write(spec, data, { ifRev, mime, meta })  // { stat, receipt }
await vfs.remove(spec, { ifRev, recursive })   // number
await vfs.list(spec, { cursor, limit, recursive, hidden })
await vfs.copy(src, dst, { recursive, onExists })   // number of files
await vfs.move(src, dst, { onExists })              // number of files
await vfs.du(spec)                             // sum of file sizes below spec
vfs.hash.crc32(bytes, prev)
vfs.path.*
```

- `mount` registers synchronously and never throws for unavailable storage. A taken name throws `EEXIST`. Probes run immediately. Operations on an `unavailable` mount throw `EUNSUPPORTED` with `reason` (for example `'idb-unavailable'`).
- `receipt` is `null` when the mount mode is `off`.
- `open(spec, { access: 'r' | 'rw', need })`: `need` is a subset of the boolean caps. It is validated at open and throws `EUNSUPPORTED` with `unmet`. The client jail is ergonomics. The server ACL is the real boundary.
- `copy` and `move` work across mounts and are not atomic across mounts. `onExists`: `'error'` (default), `'overwrite'`, `'skip'`.
- `vfs.get`, `vfs.set`, `vfs.remove`, `vfs.blobs`, `registerDriver`, `getDriver`, `mode`, `setMode`, `registerUiSync` and `isPersistent` do not exist. Use `vfs.kv()`, `vfs.cas()`, `vfs.caps(spec).persistent`.

## 8. Views

Views are thin and derived. They add no storage of their own.

### 8.1 `vfs.kv(mount = 'prefs')`

Requires `caps.sync` on the mount.

```js
kv.get(key, def = null, { maxAge })   // string | def
kv.set(key, value)                    // boolean
kv.remove(key)                        // boolean
kv.has(key)
kv.keys(prefix = '')
```

- Key to path: `'/' + encodeURIComponent(key)`. `keys()` decodes. An empty key is invalid.
- Values are strings. Numbers and booleans are coerced with `String()`. Other types are rejected: `set` returns `false` and emits `storage-error` with reason `invalid-value`.
- `maxAge` (ms) compares against `stat.mtime`. On a mount without `caps.mtime` it returns the default and emits `storage-error` with `EUNSUPPORTED`. Reads never mutate: expired entries are not deleted.

### 8.2 `vfs.docs(mount, collection)`

Requires `caps.rev`.

```js
await docs.list({ cursor, limit })       // { entries: [{ id, title, preview, meta, rev, mtime }], cursor }
await docs.get(id)                       // { id, title, preview, meta, data, blobs, rev, mtime } | null
await docs.save(doc, { force })          // doc with the new rev
await docs.remove(id, { ifRev })         // boolean
await docs.referencedBlobs()             // Set of hashes
```

- Stored at `/<collection>/<id>.json` with body `{ data, blobs }`. `Stat.meta` carries `{ title, preview, ...meta }`, so `list` never reads bodies.
- `save` uses `ifRev: doc.rev ?? null`: a new doc is create-only, an existing doc is checked. `force: true` is unconditional. A missing `id` gets 128 random bits from `crypto.getRandomValues`.
- `updatedAt` and `dirty` do not exist. `mtime` replaces `updatedAt`. Sync state lives in the journal.
- `exportJson`, `importJson` and `syncOrphans` are removed. Packaging moves to `--io` `pack` and `unpack`. Orphans: `cas.orphans(await docs.referencedBlobs())`.

### 8.3 `vfs.cas(mount)`

Requires `caps.binary` and `caps.rev`.

```js
await cas.put(blob)                 // hash
await cas.get(hash, { verify })     // Blob | null
await cas.has(hash)
await cas.remove(hash)
await cas.list()                    // hashes
await cas.orphans(referenced)       // hashes not in the referenced iterable
```

- Hash: lowercase hex SHA-256 from `crypto.subtle.digest`. Where unavailable (insecure context) every call throws `EUNSUPPORTED`. The previous fnv1a fallback is dropped because identity needs collision resistance.
- Stored at `/.cas/<hash>`. `put` writes with `ifRev: null` and treats `ECONFLICT` as already stored. Blobs above 64 MiB throw `EUNSUPPORTED` (the digest is one-shot in memory). The limit is an option.

### 8.4 `vfs.json(spec)` (RESERVED, E2)

`get(pointer)`, `set(pointer, value)`, `remove(pointer)` with JSON Pointer (RFC 6901). Read-modify-write with `ifRev` and at most 3 retries, then `ECONFLICT`. Requires `caps.rev`. A remote server may later implement JSON Merge Patch (RFC 7396) for the same calls.

### 8.5 `vfs.semantic(mount, { root = '/' })` (RESERVED, E2)

Read-only derived view. The core stays exact-path.

- Convention: `[order]-[semId][--tags].[ext]`, for example `0010-logo--dark.svg`. Grammar SSOT: `j0/core/j0-parse-entry.php` and `j0-locate-index.php`. The JS port must give identical results on shared fixtures (filename to `{ order, semId, tags, ext }`) used by both PHP and JS tests.
- `resolve(query, { prefer })`: `query` is a `semId` with or without extension (`'logo'`, `'imagen.jpg'`), case-insensitive on `semId`. `prefer` is an ordered list of extensions without dot and applies only when the query has no extension. Returns `Stat & { semId, order, ext, tags }` or `null`.
- Selection among candidates: filter by `ext` when given, rank by `prefer`, then ascending `order`, then path. Deterministic. `resolveAll(query)` returns every candidate in that order.
- The caller reads bytes with `vfs.read(stat.path, as)` and chooses rendering from `stat.mime` and `ext` (inline an `svg`, mount a `png` or `jpg` in `<img>`).
- Index: built from `list(root, { recursive: true })` and refreshed by `changed` events of the mount.
- `discover` may publish a compiled index per channel: `"semantic": { "version": 1, "rev": "...", "entries": [{ "path", "semId", "order", "tags", "ext", "mime", "size", "rev" }] }`. The client uses it instead of scanning until a `changed` event or a different `rev` invalidates it. Absent means scan.
- The view never writes.

## 9. Chains

A chain is a `backend`. It mounts like any other.

### 9.1 `vfs.stack(layers, { promote = false })`

Sequential failsafe.

- Read: first available layer that holds the path. With `promote: true` the hit is copied into the layers above it, with no `changed` event.
- Write and remove: the first available layer only. If it throws `EIO`, `EQUOTA`, `EOFFLINE` or `EPERM`, the next layer is tried and `degraded` is emitted once per transition (and once more with `recovered: true`). Other errors propagate.
- `list`: union, upper layer wins on equal paths.
- caps: `rev`, `changes`, `transactional` false. `sync`, `binary`, `caseSensitive`, `mtime`, `persistent`, `ssr`: AND over layers (a write may land in any layer). Limits: minimum.

### 9.2 `vfs.tee(layers, { ack = 'all', readOrder = 'first', repair = false })`

Parallel write.

- Primary is `layers[0]`. Writes go to every layer (sequentially when all are sync).
- `ack: 'all'` needs every layer. `'primary'` needs the primary. `'any'` needs one. If the ack is not met the call throws `EIO` with `err.layers = [{ index, code }]`.
- No rollback. A failed layer whose ack was still satisfied emits `degraded`, and the layers diverge until repaired or overwritten.
- `readOrder`: `'first'`, `'last'`, or an array of indexes. The first hit wins. With `repair: true` the winner is copied to layers that miss or differ, best effort and without `changed`.
- caps: `persistent` and `ssr` follow the durability rule: OR with `all`, the primary's with `primary`, AND with `any`. `rev` is the primary's iff `ack: 'primary'`, else false. `sync`, `binary`, `caseSensitive`, `mtime`: AND. `changes`, `transactional`: false. Limits: minimum.

### 9.3 `vfs.route(rules)`

```js
vfs.route([
  { match: '/img/**',     use: 'idb:/' },
  { match: '/private/**', use: 'php-guard:/' },
  { default: 'local:/' }
])
```

- Rules are plain data. Evaluation is in declaration order, first match wins. `default` is required and last.
- `use` is `'mount:/prefix'` or a backend. The target path is the prefix plus the original path, with no stripping.
- `list(dir)` queries every target that can hold descendants of `dir` and keeps an entry only if routing its path selects that target. This hides stale copies left by a rule change. A rule change never migrates data.
- `copy` and `move` across targets use the core path.
- Targets may be remote. A route that reaches its own mount is rejected at mount with `EINVAL`.
- caps: static caps are the AND over targets. `vfs.caps('work:/img/')` resolves the target for that path.

### 9.4 `mirror`

Section 14.

## 10. Receipts and integrity

```js
WriteReceipt = {
  ok: true, opId, appId, mount, path,
  bytes,                  // length of the stored encoding
  alg: 'crc32', checksum, // 8 lowercase hex characters
  rev,                    // when caps.rev
  layer, acked,           // first layer that confirmed, and every layer that did
  durable,                // true iff an acked layer has caps.persistent
  ts                      // ms epoch of confirmation
}
```

Modes per mount: `off` (default for `ui` and `prefs`), `on`, `strict`.

Checks, before `write` resolves:

1. `reply.opId === req.opId` and `reply.appId === req.appId` (backends that echo them, such as remote).
2. `reply.path === req.path` and `reply.bytes === req.bytes`.
3. `reply.checksum === req.checksum` when the backend returns one.
4. `receipt.durable === true` when the mount or the `open({ need: { persistent: true } })` handle requires persistence.
5. `strict` only: read back and compare `bytes` and `crc32`. For remote mounts, re-`stat` and compare `rev` and `size`.

Failure: `EINTEGRITY` for bytes, checksum, strict or durability mismatches. `EPROTOCOL` for missing fields or wrong `opId`, `appId` or `path`. An app never shows "Saved" without a receipt that passed. For `kv` mounts with receipts on, verification is internal and a failure returns `false` with `storage-error` `EINTEGRITY`.

`opId`:

- Format `<appId>-<mount>-<ts>-<rand>`. `ts` is a 48-bit ms epoch as 8 base64url characters. `rand` is 8 base64url characters from `crypto.getRandomValues`.
- It is opaque, never parsed, and identifies an operation. Order comes from the journal `seq`, never from `ts`.
- `appId` matches `[a-z0-9-]{1,32}` and comes from `vfs.configure`. The remote server uses `opId` as the idempotency key.

`crc32`:

- IEEE 802.3, reflected polynomial `0xedb88320`, init and final xor `0xffffffff`, over the encoded bytes (UTF-8 for text), output as unsigned 32-bit and 8 lowercase hex characters.
- `vfs.hash.crc32(bytes, prev = 0)` returns a uint32 and chains. `vfs.hash.crc32Blob(blob)` is async and chunked over `blob.stream()`. Strings and typed arrays are synchronous so `kv` can use it.
- Vectors: `crc32('123456789')` is `cbf43926`, empty input is `00000000`.
- PHP: `hash('crc32b', $bytes)` only. `hash('crc32', ...)` is the BZIP2 variant and does not match JS or ZIP.
- Source: port `crc32` from `ipax-backdrop/examples/js/editor/0020-editor-zip.js`. The original is private to that file and does not chain. Adding `prev` is compatible: the init value becomes `(prev ^ 0xffffffff) >>> 0`, which is `0xffffffff` for `prev = 0`.

Scope: receipts detect bugs, truncation and server errors. They do not defend against hostile code in the same realm. TLS covers transit.

## 11. Events

Static strings. Payload schemas are registered with `j0.bus.schema`.

With `j0.QA` on, `j0.bus.emit` checks `typeof payload[key]` against the schema and throws on a mismatch. So every schema field is always present, using `''`, `0` or `false` when it does not apply (for example `path` on a mount-level error, `currentRev` when the remote node is absent). Optional fields never enter a schema.

| Event | Payload | Stage |
|---|---|---|
| `j0:vfs:mounted`, `j0:vfs:unmounted` | `{ mount }` | E1 |
| `j0:vfs:changed` | `{ mount, path, op, origin }`. `op`: `write` `remove` `move`. `origin`: `local` `external` `sync` | E1 |
| `j0:vfs:storage-error` | `{ mount, path, op, code, reason }` | E1 |
| `j0:vfs:quota-exceeded` | `{ mount, path }`, emitted together with `storage-error` `EQUOTA` | E1 |
| `j0:vfs:degraded` | `{ mount, layer, op, code, recovered }` | E1 |
| `j0:vfs:conflict` | `{ mount, path, expectedRev, currentRev }` | E1 |
| `j0:vfs:offline`, `j0:vfs:online` | `{ mount }` | E1 |
| `j0:vfs:auth-required` | `{ mount }` | E1 |
| `j0:vfs:sync-state` | `{ mount, path, state }` | E3 |
| `j0:vfs:syncing` | `{ mount, pending }` | E3 |
| `j0:vfs:synced` | `{ mount, count }` | E3 |
| `j0:vfs:sync-error` | `{ mount, code, message }` | E3 |
| `j0:vfs:intake-unhandled` | `{ zone, name, kind }` | E2 |

- Removed: `driver-registered`, `mode-changed`. Changed shape: `changed`, `storage-error`, `conflict`, `syncing`, `synced`, `sync-error` (`collection` becomes `mount`).
- `changed` fires after success. A recursive removal emits one event for the removed root. Repair writes emit none.
- Multi-tab: `idb` and `webStorage` announce writes on `BroadcastChannel('j0-vfs:' + name)`. `webStorage` also listens to the `storage` event. Receivers emit `changed` with `origin: 'external'`. `cookie` has no cross-tab events.

## 12. Core backends (E1)

| Backend | caps | Notes |
|---|---|---|
| `memory()` | `sync` `binary` `rev` `mtime` `transactional`. Not persistent | Explicit use only |
| `cookie({ name = 'j0_ui', map, path, maxAge = 31536000 })` | `sync` `persistent` `ssr`. `maxTotalBytes` about 3800 | Closed key set |
| `webStorage(kind, { prefix })` | `sync` `mtime`. `persistent` iff `local` | No `rev`, no `binary` |
| `idb({ db })` | `binary` `rev` `mtime` `persistent` `transactional` | One database per mount |

- `cookie`: `map` is `{ '/theme': { short: 't', encode, decode } }`. Paths outside `map` throw `EINVAL`. The wire format stays `j0_ui=<encodeURIComponent('t:d|l:es')>`, so `p0010-vfs-ssr.php` is unchanged. `SameSite=Lax`, plus `Secure` on https. Each write re-reads `document.cookie`. A blocked cookie throws `EIO`.
- `webStorage`: `kind` is `'local'` or `'session'`. Key `<prefix><path>` (default prefix `j0v:`). Mounts sharing a medium need distinct prefixes. Value is one JSON envelope per key: `{ "v": string, "mime": string, "mtime": number, "meta": object }`. One atomic write per key, no shared index, no shadow keys. The layout is frozen because server-rendered inline snippets read it. `list` scans keys by prefix.
- `idb`: object store `nodes` (keyPath `path`, index `by_dir`), store `sys` holding the rev counter, incremented in the same transaction as the write. `list` uses `by_dir`. Recursive operations use a key range on the path prefix. Binary is stored as Blob. IDB missing means state `unavailable` with reason `idb-unavailable`. The previous database `j0_vfs_store_v1` is abandoned.
- Error mapping for all backends: `QuotaExceededError` and code 22 become `EQUOTA`, `SecurityError` becomes `EPERM`, any other DOMException becomes `EIO` with `cause`.

Boot profiles:

```js
vfs.configure({ appId: 'ai0' });

// SSR profile: cookie first, localStorage as backup
vfs.mount('ui', vfs.tee(
  [vfs.backends.cookie({ map: uiMap }), vfs.backends.webStorage('local', { prefix: 'j0v:ui:' })],
  { ack: 'primary', readOrder: 'first', repair: true }
));
vfs.mount('prefs', vfs.backends.webStorage('local', { prefix: 'j0v:prefs:' }));
vfs.mount('work',  vfs.backends.idb({ db: 'j0-vfs-work' }), { receipts: 'on' });

// No-cookie profile: ui is webStorage only, plus a ~5 line inline snippet in <head>
// that reads localStorage['j0v:ui:/theme'], parses the envelope and applies `v`.
vfs.mount('ui', vfs.backends.webStorage('local', { prefix: 'j0v:ui:' }));
```

`ui:` is a dedicated mount with a closed key set (`theme`, `lang`). It never receives general preferences, so the cookie budget is structural.

## 13. `0100-vfs--remote`

### 13.1 Transport contract

```js
transport = { call(op, args, body) }   // Promise<{ data, body? }>, throws VfsError
```

- Ops: `stat`, `read`, `write`, `remove`, `list`, `move`, `copy`, `discover`.
- Envelope: `{ ok: true, data } | { ok: false, error: { code, message, current? } }`, identical to the `j0.host.invoke` envelope.
- `body` is bytes or a Blob on `write` requests and on `read` replies.
- When `j0.host` is built (Milestone 2), `invoke(op, payload)` must carry a binary `body` in both directions. Until then the HTTP transport is the default. `OPEN`: confirm the final `j0.host.invoke` signature.

### 13.2 Default HTTP binding

Works on shared hosting: no `PUT` or `DELETE`, no `If-Match`, no dependency on the `Authorization` header.

- `GET <endpoint>?op=<op>&a=<urlencoded JSON args>` for `stat`, `read`, `list`, `discover`. Args over 1.5 KiB use `POST`.
- `POST <endpoint>?op=<op>` for every other op, `Content-Type: application/x-j0-frame`.
- Frame: `u32` big-endian header length, the header (UTF-8 JSON), then raw bytes. Requests with a body and `read` replies use frames. Every other reply is `application/json`.
- Write args: `mount, path, ifRev, mime, meta, opId, appId, alg, checksum`. The reply is the Stat plus the echo fields of section 10.
- HTTP status is advisory (401 and 403 map to `EPERM`, 409 to `ECONFLICT`). The envelope decides. A reply without a valid envelope (HTML error page, empty body, non-JSON) throws `EPROTOCOL` with `status`. Network failure or timeout (default 30 s, `AbortController`) throws `EOFFLINE`.
- `credentials: 'same-origin'`. `navigator.onLine` is not consulted: the call is attempted and the failure classified.

### 13.3 Auth

`vfs.remote({ endpoint, transport, auth })` with `auth(): { headers?, args? } | null`.

- `headers` merge into the request. `args` merge into every args object. The CSRF token travels in `args.csrf` so header stripping cannot drop it.
- `null` means no session: operations throw `EPERM` and `auth-required` is emitted.
- Default model: same-origin session cookie plus `args.csrf`. `j0auth` binds later through a bus glue, outside the backend.
- Tokens, headers and CSRF values are never logged, snapshotted or put in events.

### 13.4 Remote backend

`vfs.remote(...)` returns a `backend`. Its caps are the channel manifest intersected with transport support. Mounted directly: `vfs.mount('disk', vfs.remote({ ... }))`.

- Rejected inside `stack` and `tee` (`EINVAL` at mount). Allowed as a `route` target. Allowed as `far` of `mirror` (E3).
- Offline: operations throw `EOFFLINE`. Nothing is queued before E3.

### 13.5 `vfs.discover(endpoint, { transport, auth, receipts })`

Mounts every channel in the manifest and returns the mounted names. Manifest, frozen:

```json
{
  "version": 1,
  "channels": [
    {
      "name": "project",
      "kind": "fs",
      "access": "rw",
      "caps": { "rev": true, "binary": true, "changes": false, "emptyDirs": true },
      "limits": { "maxValueBytes": 16777216 },
      "semantic": null
    }
  ]
}
```

`kind` is informational. `access` is advisory and the server enforces it. A name collision throws `EEXIST`. Each mounted channel emits `mounted`.

### 13.6 Server (`p0100-vfs-remote.php`)

- `defined('J0_EXEC') or exit` guard. The dispatcher takes a channel table: name to `{ store, access, allow: [globs], maxBytes }`.
- A Store exposes `stat`, `read`, `write`, `remove`, `list`, `caps`, and optionally `move` and `copy`. Paths pass the grammar of section 3 and the channel ACL before reaching a Store. No match means `EPERM`.
- Hardening: reject `..`, NUL and `\`. Jail with `realpath` on the target's parent. Reject symlinks that leave the root. Writes go to a temp file in the same directory and `rename`. Session and CSRF are checked before any op. `maxBytes` is enforced while reading the body.
- `FsStore(root)`: `rev` is sha1 of the content. Files above `maxBytes` (default 16 MiB) throw `EUNSUPPORTED`. Directories are real (`emptyDirs`).
- `JsonFileStore(file, { name })`: exposes one file at `/<name>` (default the basename). A write that does not parse as JSON throws `EINVAL`. Bytes are stored as received. `rev` is sha1.
- `PhpReturnStore(file, { name })`: JSON in, PHP out. File content is `<?php`, `defined('J0_EXEC') or exit;`, `return ` plus `var_export(json_decode($json), true)` plus `;`.
  - `json_decode` without `assoc`, so `{}` stays `stdClass` and `[]` stays `array`. `var_export` of `stdClass` emits `(object) array(...)` (PHP 7.3 and later, the project requires 8.2).
  - Read verifies the exact header prefix, runs `include` inside the Store, and returns `json_encode` of the result. Read is semantic JSON, not the written bytes. `rev` is sha1 of that canonical JSON. The write receipt verifies the payload as received, not the stored form.
  - After the atomic write: `opcache_invalidate($f, true)` when `function_exists('opcache_invalidate')`. Without it a read-after-write can return stale config.
  - The Store trusts its own files because it uses `include`. Never point it at a user-writable path.
- `SqliteStore`: E3. Host plugins (`0100-vfs--wp`: `WpOptionsStore`, `WpMediaStore`, `WpTableStore`) implement the same Store with `wp_verify_nonce` and `current_user_can` on every op: E3.

## 14. `mirror` (RESERVED, E3)

`vfs.mirror({ near, far, onConflict = 'ask', seed, maxBytes })`.

- `near` needs `caps.transactional`, else `EUNSUPPORTED`. `far` is a remote backend with `caps.rev` and `caps.changes`. caps of the mirror are `near`'s, and `durable` refers to `near`.
- Commit: data and its journal entry go through one `near.batch`. Journal entry at `near:/.j0/outbox/<seq>`: `{ seq, op, path, baseRev, opId, clientId, ts }`. The payload stays in `near`. Entries coalesce per path keeping the first `baseRev`. Order is `seq`.
- Deletes are journal tombstones, hidden at once from local `list`. A recursive remove expands to one tombstone per file, so a delete never wipes files another device added.
- Pull: `far.list('/', { since })` incrementally, tombstones applied locally, checkpoint stored at `near:/.j0/checkpoint`. `ESTALE` triggers a full resync.
- Push: `far.write(path, data, { ifRev: baseRev })` with `opId` as the idempotency key. Blobs referenced by a doc push before the doc.
- Conflict (`ECONFLICT` with `current`): `onConflict` is `'ask'` (default, keeps both: the local copy is saved as `name (conflict <yyyy-mm-dd> <clientId>).ext`, `conflict` is emitted, node state `conflict`), `'remote'`, `'local'`, `'lww'` (opt-in, server mtime), or `fn(local, remote)` returning merged data or `null`.
- Node state: `synced | pending | conflict | error`, read with `vfs.sync.state(spec)`.
- Flush triggers: `online`, `visibilitychange`, auth restored, backoff timer. One leader tab via `navigator.locks`. A 401 suspends the outbox and emits `auth-required`. Nothing is dropped. `EQUOTA` on `near` blocks new writes and the journal is never trimmed.
- `seed`: an idempotent pass on first mount that enqueues every `near` file missing from the journal and from `far`, with a checkpoint and a `maxBytes` cap. Without it, data written before the mirror existed never uploads.
- Opt-in per mount with a byte cap. Never implicit on `discover`.

## 15. `0100-vfs--io` (E1 base, E2 full)

- Capture: every `DataTransferItem` (`getAsFile`, `webkitGetAsEntry`, `getAsFileSystemHandle`) is captured synchronously, before the first `await`. Sniffing runs after, on `slice(0, 16)`.
- `dragover` sees only `kind` and `type`. Hover feedback uses type. The real sniff happens on `drop`.
- Intake pipeline unifies Drop, Open and Paste. Item: `IntakeItem = { file, name, path?, kind, mime, magic, source, handle? }`. Dispatch is grouped by (zone, kind) and handlers receive `IntakeItem[]`.
- Zones: `[data-j0-dropzone]` bubbling to `root`. A handler returns `'handled'`, `'pass'` or `{ transform: nextItem }`. Transform depth is capped at 4 (`EINTAKE_LOOP`). `--io` never calls the network. A handler that does so owns that decision. Unhandled items emit `intake-unhandled`.
- `root` must cancel `dragover` and `drop` for Files. Otherwise an unowned drop navigates the page to the file.
- `isZip(blobOrBuffer)`: `PK\x03\x04` or `PK\x05\x06`. Office and package formats share the signature, so extension and MIME rank above the container sniff.
- `io.save(source, { name, types })` returns `{ via: 'picker' | 'download' | 'share', handle?, bytes }`:
  - A `Blob` in hand opens the picker directly.
  - An async producer runs first. The picker opens only if `navigator.userActivation.isActive`. Otherwise it falls back to `download`.
  - Cancel or producer failure writes nothing. With `createWritable`, failure calls `abort()` and the original file stays intact.
  - `via: 'download'` is not a confirmation. The app must not say "saved".
- `io.pack(spec, { format: 'zip' })` returns a store-only ZIP Blob. `io.unpack(blob, spec, { maxBytes, maxEntries, onExists })`:
  - Every entry name passes `vfs.path`. `..`, absolute paths, backslashes and drive letters are rejected (zip-slip).
  - Defaults: `maxBytes` 256 MiB of output (counted while inflating), `maxEntries` 10000. `onExists`: `'error'` (default), `'rename'`, `'skip'`, `'overwrite'`.
  - ZIP64 and encryption throw `EUNSUPPORTED`. Method 8 uses `DecompressionStream('deflate-raw')`.
- Codec: promote `createZip`, `isZipBuffer` and `readZip` from `ipax-backdrop/examples/js/editor/0020-editor-zip.js`, reusing `vfs.hash.crc32`. Changes on promotion: reject only `..` segments (the original rejects any name containing `..`, such as `a..b`), count inflated bytes against `maxBytes` while `DecompressionStream` runs (the original has no output cap), and add the limits and the `PK\x05\x06` signature. Split writer and reader to respect the file ceiling.

## 16. `0100-vfs--fs` (RESERVED, E2)

- `fs.dir(handle)` gives full access (the `ai0` case). `fs.file(handle, { name })` exposes one file at `/<name>` (default the handle name), for the single-JSON case.
- Handles persist in IndexedDB. Permission states `granted | prompt | denied`. `ensurePermission()` needs a user gesture. A mount without permission reports `EPERM` and emits `auth-required`.
- Chromium only. Other browsers use the `io` ladder (L0). `rev` is `<lastModified>-<size>`, a weak token: concurrent writers within the same millisecond and size go undetected. The backend adds `caps.revWeak: true`.

## 17. Snapshots

Contract frozen at E1, implemented together with `j0.panic()` (kernel, outside this module).

- `vfs.snapshot.register(name, { capture(), restore(data) })`. `vfs.snapshot.capture()` returns `{ version, ts, appId, modules, vfs: { mounts: [{ name, state, caps }], pending } }`. `restore(json)` is its inverse.
- Excluded: auth headers, tokens, CSRF values, file contents. Included: paths, sizes, revs, states. Total size is capped at 1 MiB, with a `truncated` flag.
- The snapshot is plain JSON that users download or copy, so it leaves the browser by design.
- The VFS never calls `j0.panic()`. It raises `EINTEGRITY` and `EPROTOCOL` and the app decides.

## 18. Verification matrix

Conformance tests run against every backend, gated by caps. Scenario tests run against the router.

Tests live outside `src/`: `j0/tests/0100-vfs/` (`node:test`, `fake-indexeddb` as a devDependency), `j0/tests/php/` (CLI scripts with asserts) and `j0/tests/html/` (manual harnesses for `j0.panic()` and real browser quota). The Node harness loads the kernel and VFS files in `SORT_NATURAL` order into one context. Two contexts sharing one fake IndexedDB and `BroadcastChannel` cover R06.

| ID | Scenario | Expected |
|---|---|---|
| C01 | Roundtrip text, json, bytes (binary gated) | Equal values, `stat.size` correct |
| C02 | Missing path | `read` and `stat` return `null`, `remove` returns `0` |
| C03 | `ifRev: null` on existing path | `ECONFLICT` with `current` |
| C04 | Stale `ifRev` | `ECONFLICT`, data untouched |
| C05 | File and directory conflicts | `ENOTDIR`, `EISDIR` |
| C06 | `list` pagination, `recursive`, `hidden` | No duplicates, `size` on recursive entries, `/.j0` hidden |
| C07 | Non-empty directory remove, `recursive`, `recursive` with `ifRev` | `ENOTEMPTY`, count, `EINVAL` |
| C08 | Invalid paths (`..`, `//`, NUL, `\`, over length) | `EINVAL` |
| C09 | Invalid JSON, invalid UTF-8 | `ECORRUPT`, never `null` |
| C10 | Quota exhausted | `EQUOTA`, no partial write, `storage-error` emitted |
| C11 | Blob into `cookie` or `webStorage` | `EUNSUPPORTED` |
| C12 | `*Sync` parity (`caps.sync`) | Same results and errors as async |
| C13 | Tombstones (`caps.changes`) | `list({ since })` returns `deleted: true` |
| R01 | `localStorage` blocked at boot | `kv.set` returns `false`, `storage-error`, `caps().persistent` false, no RAM fallback |
| R02 | `stack` layer fails then recovers | `degraded` once, then once with `recovered: true` |
| R03 | `tee` ack matrix, partial failure, `repair` | caps rule holds, `EIO` with `layers`, no `changed` on repair |
| R04 | `route` order, missing default, stale shadow in `list`, cycle | First match, rejected at mount, filtered, `EINVAL` |
| R05 | `remote` inside `stack` or `tee` | `EINVAL` at mount |
| R06 | Two tabs, concurrent `idb` writes | `origin: 'external'` events, CAS detects the second writer |
| R07 | Tampered reply: opId, appId, path, bytes, checksum, durable false, strict read-back | `EPROTOCOL` or `EINTEGRITY`, never a receipt |
| R08 | crc32 vectors, chunked equals one-shot, JS equals PHP | `cbf43926`, `00000000` |
| R09 | 100000 generated `opId` | No collisions, grammar holds |
| N01 | Stale rev against `FsStore` (the `201-sprite-editor` flow) | `ECONFLICT`, `conflict` event, explicit keep-local or accept-remote |
| N02 | HTTP 500, HTML body, non-JSON, timeout | `EPROTOCOL` or `EOFFLINE`, never reported saved |
| N03 | No session or 401 | `EPERM`, `auth-required` |
| N04 | Offline write on a directly mounted remote | `EOFFLINE`, nothing reported saved |
| N05 | Traversal, symlink escape, read-only channel | `EINVAL` or `EPERM`, nothing written |
| N06 | `PhpReturnStore` roundtrip table: `{}`, `[]`, `{"a":{}}`, `{"a":[]}`, `[{}]`, `{"0":"x"}`, `null`, floats, unicode, quotes and backslashes. Immediate read after write with `opcache_invalidate($f, true)` | `{}` stays `{}` and `[]` stays `[]`. The read returns the new content |
| N07 | `FsStore` atomic write and rev | Temp file plus `rename`, `rev` equals sha1 |
| S01 | `semantic` fixtures against PHP parse results. `prefer` ordering. Manifest index equals scan | Identical results |
| I01 | `pack` then `unpack` roundtrip, entry bytes and CRC32 | Identical bytes, valid central directory |
| I02 | Entry names `../x`, `/x`, `a\..\b`, `C:/x`, and the legitimate `a..b` | The first four are rejected with nothing written (zip-slip), `a..b` is accepted |
| I03 | `maxBytes` exceeded while inflating, `maxEntries` exceeded | `VfsError` with `EINVAL`, no partial output |
| I04 | `isZip` on `PK\x03\x04`, `PK\x05\x06`, a short buffer, plain text | `true`, `true`, `false`, `false` |
| I05 | `save` with a producer that throws, and a cancelled picker (HTML harness) | Nothing written, original untouched, `via` reported, never "saved" |
| I06 | `drop` capture and root cancel (HTML harness) | Items captured before the first `await`, an unowned file drop does not navigate the page |
| M01 | (E3) Offline edit, reconnect, delete tombstone sync, `seed` idempotent, leader election, conflict copy | Journal drains, no resurrection |

E1 runs C01 to C13 on each shipped backend (gated by caps), R01, R03, R05 (`remote` inside `tee`), R06, R08 (JS vectors only), N01 to N05, N07 and I01 to I06. The other IDs run with their stage.

## 19. E1 cascade (delete this section when E1 closes)

| Area | Change |
|---|---|
| `0100-vfs/*` | Rewrite per this contract. Remove `j0._vfsCookie` and `j0._vfsIdbBase` (cookie and IDB become backends) |
| `0100-vfs--remote/j0100-vfs-remote.js` | Replace. Split into transport and remote backend (`discover` is E2) |
| `ai0/ui/modules/**` (about 20 files using `j0.vfs.get/set/remove`) | `j0.vfs.get(` becomes `j0.vfs.kv().get(`, same for `set` and `remove`. Guards test `typeof j0.vfs.kv` |
| `ui-sync` callers (`0015-theme-switch`, `0018-omnibar` helpers, `examples/004`) | Drop `registerUiSync` and `{ profile: 'ui-sync' }`. Use `vfs.kv('ui')`. The `ui:` map is declared at boot |
| `j0:vfs:changed` listener in `0015-theme-switch` | `payload.scope === 'kv' && payload.key === K` becomes `payload.mount === 'ui' && payload.path === '/theme'` |
| `201-sprite-editor` (`js/j0010-store.js`, `js/j0035-ui-authoring.js`, `php/save-sequences.php`, `index.php`, README) | Draft on a local mount. Disk write-back on `disk:` (`JsonFileStore`, CAS through `ifRev`). `storage-error` and `conflict` payloads change. `vfs.isPersistent()` becomes `vfs.caps(spec).persistent`. Clears the three line-ceiling warnings |
| `examples/002-project-bootstrap` | `j0.vfs.set('example02_ping', v)` becomes `j0.vfs.kv().set(...)` |
| `p0010-vfs-ssr.php` | Unchanged (cookie wire format preserved). Verify only |
| Boot (`ai0/core/ai0-boot.php`, `ai0/ui/ui-layout.php`) | Declare the `ui:` and `prefs:` mounts (`configure` arrives with receipts in E2). `ui-layout.php` lines 88 and 89 name `j0005-vfs-cookie.js` and `j0010-vfs-core.js` through `j0_asset_path`. Replace both with `j0_asset_dir('vfs')`, since the core is now several files. Batches are applied from a separate worktree, so the `ai0` in use keeps booting until B5 |
| `docs/0020-ai-reference/0020-j0-primitives-api.md` (VFS section) | Rewrite (modes, drivers, `blobs`, events) |
| Product and platform docs that mention `hybrid-sync` | `hybrid-sync` becomes "mount swap to `mirror` at login" (E3) |
| Release blockers item "Kernel and VFS hygiene" | Closed by removing `_vfsCookie` and `_vfsIdbBase` |

## 20. Open items

1. Closed (B0): shared internals live in `j0.ns('vfs.internal')`, a persistent null-prototype object. The public surface is `j0.vfs`, registered with `j0.register('vfs', vfs)`. Files load in `SORT_NATURAL` order, so a dependency needs a lower file prefix.
2. `j0.host.invoke` signature for binary `body` (Milestone 2).
3. `semantic`: map the output of `j0_locate_parse_module` (`sem_id`, `tier`, `tags`) to the JS fields. Needs `j0/core/j0-parse-entry.php`.
4. Closed (B0): the original `crc32` does not chain. Section 10 specifies the compatible `prev` form.
5. Closed (B0): tests use `node:test` with `fake-indexeddb` as a devDependency, PHP CLI scripts with asserts, and HTML harnesses for `j0.panic()` and real quota. No `phpunit`. See section 18.
6. Where the `ui:` map is declared (`ai0-boot.php` or `ui-layout.php`), since modules no longer register their own keys.
7. Source of `appId` for non-`ai0` apps (boot config assumed).
8. PHP style for Stores (class, or array of closures) per `j0` PHP conventions.
9. Top-level `vfs.get`, `vfs.set` and `vfs.remove` are removed (section 7). If an alias to `kv('prefs')` is preferred, it must be declared here as contract, not as a shim.
10. `AUDIT` scope: exclude `j0/tests/` from scanning, or from `js-iife` only, because the tests are ESM and must not be forced into IIFEs. The same config work covers the `inline-style` waiver for `j0.panic()` in K1. Needs the real `AUDIT` config path (`GREP "waive"`).