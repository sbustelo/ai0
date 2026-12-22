# `ai0` Quickstart and Agentic Workflow

This guide shows how to link `ai0` and `j0` into any local project and run one complete AI development loop: capturing context in **Files**, applying multi-file patches in **patcher**, verifying changes, and cleaning up in **Purge**.

---

## 1. Link `ai0` and `j0` in Your Project

Symlink or copy `ai0/` and `j0/` into your project root as `_ai0` and `_j0` (or place `j0/` inside `_ai0/`).

```text
my-project/
├── _ai0/                  # Symlink or copy of ai0/ai0
├── _j0/                   # Symlink or copy of ai0/j0
├── _ai0view.php           # Optional portable stub copied from _ai0/stubs/
├── src/
└── index.php
```

A leading underscore (`_`) marks files and directories as private or tooling-only. Both `j0` scanners and `ai0` **Files** ignore leading underscores by default, so `_ai0/`, `_j0/`, and `_ai0view.php` never leak into AI dumps or production bundles.

### Launch `ai0` in Your Local PHP Server

Choose one of two entry patterns:

1. **Direct access:** Open `http://localhost/my-project/_ai0/` in your browser. Use the topbar **Omnibar** to switch paths, search files, or paste `_ai0` commands.
2. **Portable stub (scoped to a subfolder):** Copy a stub from `_ai0/stubs/` (`ai0view.php`, `ai0patch.php`, or `ai0build.php`) into your project root or any subdirectory and rename it with a leading underscore (for example `_ai0view.php`). Opening that URL locates `_ai0/` up to 12 levels upward, caches the route in `.j0route.php`, and opens `ai0` scoped to that folder.

---

## 2. Run the Agentic Development Loop

1. **Load the Skills into your AI chat:** Attach or load `skills/ai0-perkele-architect-5.1.0.en.md` together with `skills/noslop.md` and `skills/noslop-docs.md` so the model keeps files under 150 code lines, follows `j0` rules, and replies with deterministic `_ai0` blocks.
2. **Capture context in `Files` (`Dump` tab):** Review the tree on the left. Excluded categories (`.git/`, `node_modules/`, backups, compiled bundles) start unchecked. Click **Generate Dump**, then **Copy Dump** or **Download .txt**.
3. **Prompt the AI:** Paste the dump with your task. The AI replies with a single `_ai0` block using commands such as `=== ROOT /abs/path`, `=== CREATE path`, `=== PATCH path`, `=== MOVE src dst`, `=== DISABLE path`, `=== DISCARD path`, `=== AUDIT`, and `=== TEST`.
4. **Apply changes in `patcher`:** Paste the block into **patcher** (or into the topbar **Omnibar** and press `Enter`).
   - Click **Dry-Run Preview** to check anchors and run `php -l` before writing to disk.
   - Click **Run / Apply**. Before modifying any existing file, **patcher** creates a timestamped `_📦` backup next to the original file.
   - If a single hunk fails, **patcher** stages the valid changes and prints a compact error report so the AI only emits `=== RETRY_HUNK` or `=== RESOLVE`.
5. **Verify, roll back if needed, and sweep in `Purge`:**
   - If a test fails or you want to revert, click **Rollback batch** in **patcher** or open the **Restore** tab in **Files**.
   - Once verified, open the **Purge** tab in **Files**. Discarded items (`_🗑️`, `__`), backups (`_📦`), and OS junk are preselected while human-disabled (`_*`) files stay unchecked. Click **Delete selected items** to reclaim space.

---

## 3. Parallel Chats and On-Demand Reads

Because modules stay small and independent, you can run separate AI chats against different directories (for example `src/1100-auth/` and `src/1200-billing/`) and apply each returned `_ai0` block sequentially in **patcher**.

If an AI asks to inspect extra files mid-session, paste its read-only block (`=== DUMP path/to/file.php`, `=== TREE`, `=== GREP symbol`, or `=== MAP`) into **patcher**, run it, and copy the output back to the chat.