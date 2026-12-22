# AI Coding Failure Modes and Mechanical Brakes

Large language models fail in predictable structural ways once a repository grows past a single context window. Prompt reminders alone do not stop these regressions because attention decays across turns.

`ai0` and `j0` pair each recurring failure mode with a mechanical brake enforced on disk or at runtime.

---

## Failure-Mode Matrix

| Failure Mode | Trigger Pattern | Mechanical Brake in `ai0` & `j0` |
| :--- | :--- | :--- |
| **Tree-Bound Cache Leak** | Persisting absolute paths inside a project cache validated only by file existence, so cloned folders resolve files from the original directory. | `.j0route.php` checks strict `__j0_origin__` directory equality, wipes the map on mismatch, writes atomically, and invalidates OPcache. |
| **Abductive Tunnel Vision** | Treating an exploratory hint as a closed specification or ignoring established platform primitives and standards. | Require a Two-Step Architectural Gate (paraphrase + Decision Table) and pre-coding inspection before writing implementation code. |
| **Single-Consumer Myopia** | Designing shared modules around one happy-path caller, silent RAM fallbacks, or single-item heuristics. | Define normative contracts (`docs/0030-modules/`) first, fail closed on persistence errors (zero silent RAM fallback), and run multi-backend conformance tests. |
| **Strangler-Fig Rot** | Leaving half-migrated CSS out of deterministic file order, legacy alias bridges, or direct Level 0/1/2 token reads in components. | Enforce pure cuts in deterministic `c0000`..`c0120` file order (`B <= 2`, zero `@layer`), read only the closed 34-token `--ipax-this-*` list in components, and audit Light/Dark pairs. |
| **SPA Runtime Bloat** | Adding global `MutationObserver` loops, client discovery waterfalls, HTML-in-JS, or eager page-load scans. | Resolve templates and assets ahead of time in PHP, bind UI behavior via delegated `data-j0-*` attributes, and load heavy scans lazily. |
| **Copy-Paste SSOT Drift** | Reimplementing overlay positioning, action handlers, or config tables across sibling files instead of sharing one primitive. | Run `=== GREP` and `=== MAP` before adding helpers and bind every consumer to one module or declarative config. |
| **Gate Bypass and False Green** | Adding side paths that skip validation, rollback, or PHP guards, or accepting non-blocking checks on boundary codecs. | Route mutations through one blocking gate pipeline (`php -l`, `node --check`, `AUDIT` ratchet, `MAP` regression check, `TEST` rollback), require `J0_EXEC`, and test adversarial inputs. |
| **Zombie Contract Drift** | Leaving stale stubs, wrong scan roots, dead helpers, or outdated rule IDs on disk after moves or renames. | Run reverse reachability checks (`=== MAP`, `=== GREP`), delete dead paths immediately, and validate stub targets. |
| **Attention Decay and Silent Defeat** | Losing closing delimiters in long batches, re-dumping loaded files, hallucinating anchors, or weakening guardrails during edits. | Keep batches compact, deduplicate session dumps by `sha1`, enforce strict `=== END` block closures, and isolate changes to one concern per batch. |
| **Bleeding-Edge Drift** | Emitting recent CSS, JS, HTML, or PHP syntax (`@layer`, `@container style()`, runtime `color-mix()`, `popover`, ES2023+) without checking target browsers. | Enforce `compat-universal.json` in `AUDIT` across universal paths; allow bleeding-edge sources only under explicit `--bleed` tags excluded by `0190-bundler`. |
| **Placeholder Smuggling** | Inserting `REPLACE_WITH_*`, `YOUR_*`, or `<path>` placeholders inside executable `_ai0` pragmas or code when data is missing. | Halt with `UNKNOWN DATA` and zero `_ai0` output; reject nonexistent or placeholder `=== ROOT` paths in `patcher`. |
| **Optimistic Metric Hallucination** | Claiming a file will stay under 150 lines before emitting a 250-line monolithic parser or multi-rule engine. | Decompose parsers, codecs, and engines upfront into 80 to 120 line sibling modules and block new `fix_needed` ceilings in the ratchet. |