# 201 · Shlemiel Sprite Editor

This tool is an ad-hoc sprite rig and sequence editor built to author animations for `200-shlemiel-painter`. It calibrates pixel pivots, brush attachments, frame deltas, collision boxes, and state transitions directly in the browser.

It is not a general-purpose sprite editor or pixel-art drawing application. You cannot paint pixels, slice sprite sheets, or export formats such as Aseprite JSON or Spine skeletons. Instead, it demonstrates how to build a disposable, domain-specific authoring tool on top of `j0` and IPAX tokens in a few small files.

## Quick Start

1. Serve `j0/examples/201-sprite-editor/index.php` through PHP (for example, Laravel Valet or `php -S`).
2. Confirm that the 34 PNG assets exist inside `assets/sprites/`.
3. Open `index.php` in a browser.
4. Click **Play** in the sidebar to verify that the `walk_e` sequence animates on the checkerboard stage.

Append `?debug=1` to `index.php` while editing source CSS or JS files to bypass the static `index.html` cache and minified bundles in `dist/`.

## Operating Modes

The top segmented control switches between three coordinate behaviors:

1. **1. Taller (Rigging):** Pins the actor world origin to `(0, 0)` and ignores per-frame `delta` offsets. Use this mode to align body pivots (`PX, PY`), brush offsets (`BX, BY`), global shadows, and prop pivots (`tank`, `ladder`).
2. **2. Coreo (Choreography):** Displays stage axes and renders all frames of the active sequence as translucent onion-skin ghosts. Drag the actor or any ghost frame to adjust per-frame movement (`DX, DY`), sequence `stride`, or prop world positions.
3. **3. Play (State Machine Sandbox):** Runs a playable arcade loop against a 12-segment wall strip. Press **Left Arrow** or **Right Arrow** to walk, **Up Arrow** or **Down Arrow** to climb, and **Space** to paint wall segments. Walk near the tank when paint drops below 100% to trigger `refill_left`.

### Keyboard and Mouse Controls

All keyboard shortcuts apply when focus is outside `input`, `select`, and the JSON code editor:

- **Comma (`,`):** Steps backward by one frame in all modes.
- **Period (`.`):** Steps forward by one frame in all modes.
- **Arrow keys in Modes 1 and 2 (`ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`):** Nudges the active `Drag Target` by 1 sprite pixel per keypress, or pans the camera by `2 * zoom` pixels when `Camera Pan` is selected.
- **Left and Right Arrows in Mode 3 (`ArrowLeft`, `ArrowRight`):** Walks West (`walk_w`) or East (`walk_e`) along the floor strip. Walking near the tank when paint drops below 100% triggers `refill_left`.
- **Up and Down Arrows in Mode 3 (`ArrowUp`, `ArrowDown`):** Climbs up or down the ladder (`climb_left`), returning to `idle_se` at ground elevation (`z = 0`).
- **Spacebar in Mode 3 (`Space`):** Paints the current wall segment (`work_n`), consuming 15% paint per stroke.
- **Tab inside the JSON Code Editor:** Inserts two spaces without moving focus away from the editor.
- **Click an entity on the stage:** Selects its matching `Drag Target`, highlights the active layer, and scrolls the JSON editor to that exact block.
- **Drag on the stage:** Moves the active `Drag Target` snapped to integer sprite pixels (`1px * --sandbox-zoom`).

## Architecture and Data Contract

The editor separates rendering, state, input, and persistence into small `j0` modules:

- **CSS Sprite Atlas (`css/c0010-sprites.css`):** Maps each `.pintor-sprite-<id>` class to a single PNG file with exact pixel dimensions and `image-rendering: pixelated`.
- **CSS Transform Pipeline (`css/c0030-stage-canvas.css`, `css/c0035-stage-entities.css`):** Positions entities with CSS custom properties (`--tx`, `--ty`, `--px`, `--py`, `--sx`, `--rot`, `--ent-z`, and `--sandbox-zoom`) rather than recalculating inline geometry in JavaScript.
- **Sequence Data (`data/sequences.json`):** Stores `global_config` (shared shadows, prop pivots, collision boxes, and sockets) alongside `sequences` (`meta` and ordered `frames` arrays).
- **Scoped JSON Code Editor (`js/j0037-json-range.js`, `js/j0038-json-editor.js`):** Displays only the active sequence block (or `global_config` via **Seq / Global**) with line numbers, syntax highlighting, breadcrumb path indicator, and automatic scroll-to-frame during playback or stage clicks. Invalid JSON highlights the editor border, displays the parse error, and disables **Save JSON** until valid syntax is restored.
- **State and VFS Draft (`js/j0010-store.js`):** Broadcasts state changes over `j0.bus` (`pintor:state-update`), verifies durable browser storage via `j0.vfs.isPersistent()`, and saves unsaved edits to `j0.vfs` under `pintor_sequences_draft` wrapped with `{ baseHash, updatedAt, data }`.
- **Disk Persistence (`php/save-sequences.php`):** Validates incoming JSON payloads, enforces optimistic concurrency against the current `sha1` of `data/sequences.json` (`HTTP 409 Conflict` on mismatch unless `force: true`), and writes formatted output atomically via temp file + `rename()`.

## Persistence Model (VFS Draft + Atomic Disk Write-Back)

`201-sprite-editor` demonstrates a **local-first disposable authoring tool** pattern: browser storage (`j0.vfs.kv`) acts as a durable scratchpad across reloads, while the flat file on disk (`data/sequences.json`) remains the Git-tracked source of truth.

### Lifecycle

1. **Bootstrap (`index.php` -> `js/j0010-store.js`):** PHP embeds `data/sequences.json` alongside its `sha1` hash (`data-pintor-seed-hash`). On load, the store probes `j0.vfs.isPersistent()`. If browser storage is unavailable, the status bar turns red (`RAM only`) immediately.
2. **Drafting (`j0.vfs.kv`):** Every stage drag, keyboard nudge, or valid JSON edit writes `{ baseHash, updatedAt, data }` to `pintor_sequences_draft`. If `j0.vfs.set()` fails, it returns `false` and emits `j0:vfs:storage-error` instead of degrading silently to memory.
3. **Reload Reconciliation:**
   - No local draft -> loads cleanly from disk.
   - `draft.baseHash === diskHash` -> restores the local draft and notifies you to click **Save JSON** when ready.
   - `draft.baseHash !== diskHash` -> enters `CONFLICT` state without discarding or overwriting anything. Click **Save JSON** (and confirm overwrite) to push your draft, or **Reset** to discard the draft and load disk.
4. **Atomic Write-Back (`php/save-sequences.php`):** Clicking **Save JSON** posts `{ baseHash, force, data }`. If `baseHash` matches `sha1_file('data/sequences.json')` (or `force: true`), PHP writes atomically and returns the new `hash`; the client updates `baseHash` and clears the local VFS draft. Otherwise PHP returns `409 Conflict` and leaves disk untouched.

### Scope Boundary (When NOT to Use This Pattern)

This direct `vfs.kv` + unauthenticated PHP write-back pattern is valid **only for single-user local development tools** (`localhost` / Valet / `php -S`) editing small static project files:

- **Do not deploy `php/save-sequences.php` publicly:** It has no authentication or authorization.
- **Do not use `vfs.kv` for large payloads or binaries:** `localStorage` is capped at ~5 MB; use `j0.vfs.docs` and `j0.vfs.blobs` (IndexedDB) instead.
- **Do not use binary overwrite/discard for multi-user apps:** Multi-device or authenticated cloud persistence belongs in `0100-vfs--remote` (`hybrid-sync` + `j0auth`).

## Sequence Schema (`data/sequences.json`)

Each entry in `sequences` separates loop and chaining rules (`meta`) from frame-by-frame poses (`frames`).

### Sequence Metadata (`meta`)

- **`auto_next`:** Controls playback at the end of the final frame in **Mode 3 (Play)**.
  - Setting `auto_next` to the current sequence name or `true` restarts at frame `0` and adds `stride` to actor world coordinates (`gx`, `gy`).
  - Setting `auto_next` to another sequence name jumps to frame `0` of that target sequence without applying loop `stride`.
  - Setting `auto_next` to `false` or `""` stops playback on the final frame.
  - In **Modes 1 and 2**, playback ignores `auto_next` jumps and `stride` movement so you can inspect the active sequence in a closed loop.
- **`stride`:** Vector `{ "x", "y", "z" }` in sprite pixels added to actor coordinates when a looping sequence restarts at frame `0` in Mode 3.
- **`transitions`:** Dictionary mapping destination states to ordered bridge sequence arrays, such as `["turn_e_to_se", "step_s", "turn_se_to_sw", "walk_w"]`. The full `200-shlemiel-painter` state machine reads this routing table, while the Mode 3 sandbox switches directly on arrow input.
- **`props`:** Stores `null` for uncoupled sequences or `{ "x", "y", "flipX" }` coordinates for `tank` and `ladder` in coupled sequences (`step_up_left`, `climb_left`, `refill_left`).

### Frame Entries (`frames`)

Each item inside `frames` defines one animation step:

- **`sprite`:** Suffix mapped to `.pintor-sprite-<sprite>` in `css/c0010-sprites.css`, such as `walk-e-1`.
- **`body.transform`:** Local `{ "x", "y", "flipX" }` pivot offsets (plus optional `rot` or `x_flip`) relative to the actor floor origin.
- **`brush`:** Tool sprite `id` (or `"none"`), z-order `bz` (`1` in front of the body, `-1` behind), and local `transform` (`x`, `y`, `rot`).
- **`delta`:** Cumulative `{ "dx", "dy", "dz" }` pixel offset of that frame from the sequence origin `(0, 0, 0)`.

### How Mode 2 (Coreo) Displays Sequences

In **Mode 2 (Coreo)**, `j0025-render-actor.js` renders every entry in the active `frames` array simultaneously as a grayscale translucent ghost (`.pintor-ghost`). Each ghost sits at its own `delta.dx`, `delta.dy`, and `delta.dz` offset so you can inspect the full trajectory at once. Dragging any ghost updates the `delta` values for that frame index.

Onion-skin ghosts render only internal frames of the selected sequence and do not preview chained `auto_next` or `transitions` sequences. To change loop displacement or chaining, pick **Sequence Stride (X, Y)** in **Drag Target** or edit `meta` in the JSON panel.

## How to Add a New Sprite

To add one sprite frame to the existing library, complete these steps:

1. Place the PNG file inside `assets/sprites/` (for example, `assets/sprites/jump-e-1.png`).
2. Add a matching CSS class in `css/c0010-sprites.css` with its exact pixel `width` and `height`:
   ```css
   .pintor-sprite-jump-e-1 { width: 18px; height: 36px; background-image: url('../assets/sprites/jump-e-1.png'); }
   ```
3. Add `'jump-e-1'` to the `SPRITE_IDS` array in `js/j0010-store.js` so it appears in the **Sprite** dropdown.
4. Reload `index.php?debug=1`, select a sequence, click **+ Frame**, and choose `jump-e-1`.

## How to Adapt This Tool for Another Sprite Set

You can repurpose this codebase for another 2D game or interactive diagram with minimal changes:

1. Replace the PNG files in `assets/sprites/` with your own sprites.
2. Rewrite `css/c0010-sprites.css` so every `.pintor-sprite-<id>` rule matches your new filenames and pixel sizes.
3. Update `SPRITE_IDS` in `js/j0010-store.js` to list your new actor sprite IDs.
4. Replace `data/sequences.json` with your own `global_config` and `sequences` dictionary.
5. Update `js/j0050-play-machine.js` and `TARGET_HOOK_MAP` in `js/j0020-render-stage.js` if your game uses different props or input actions.

## Limitations

- **Individual PNG files only:** The renderer expects one PNG per sprite state and does not read texture atlases or UV coordinates.
- **Fixed 90-degree rotations:** The UI rotation selector supports `0`, `90`, `180`, `270`, and `-90` degrees. Arbitrary angles require editing `sequences.json` directly.
- **Hardcoded prop slots:** The stage template (`includes/editor-canvas.php`) defines two prop slots (`tank` and `ladder`). Additional props require new DOM hooks in `editor-canvas.php` and `j0020-render-stage.js`.
- **Single-user local persistence:** `php/save-sequences.php` overwrites `data/sequences.json` directly without authentication or revision history. Do not expose this endpoint on a public server.

## Takeaways for `j0` Applications

- **Throwaway tools stay cheap when data drives the runtime:** Both this editor and the target game consume the exact same `data/sequences.json` contract.
- **CSS variables simplify zoomed pixel viewports:** Multiplying integer grid coordinates by `--sandbox-zoom` in CSS keeps drag snapping deterministic at any zoom level.
- **Client VFS plus atomic PHP saves prevent lost work:** Unsaved drags persist automatically in `j0.vfs`, while explicit saves write clean JSON back to disk.