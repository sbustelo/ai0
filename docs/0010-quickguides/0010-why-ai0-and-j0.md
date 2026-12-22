# Why `ai0` and `j0`: What an Architect Can Expect

Most AI-assisted projects start fast and stall within weeks. Because LLMs are trained heavily on over-engineered enterprise repositories and utility-class markup, they default to rigid import graphs, inline styles inside JS-generated HTML, and monolithic state stores. Once structural coupling exceeds human working memory (and the model's attention window), every edit breaks two unrelated features.

`ai0` and `j0` exist to cut that failure mode at the root.

## 1. Three Integrated Pieces

`ai0` ships as one distribution made of three coordinated parts:

- **`ai0` (the tooling):** A local control panel that turns any AI chat (free plans included) into a project-aware agent that cannot smuggle slop anymore. It exports clean context slices, runs static quality gates (`AUDIT`, `MAP`, `TEST`), and applies multi-file patches atomically with `_📦` backups and rollback.
- **`j0` (the library):** A 2 KB kernel and zero-dependency PHP 8.2+ / Vanilla ES2020+ utilities. You can drop a single file into an existing codebase or use the full stack as the backbone to eliminate 11 toxic enterprise patterns, with zero Node/npm build chains and flat USD 2/month shared PHP or static hosting.
- **The Skills (`skills/`):** Directives, rules, and policies raised from the ashes of projects that AI crashed and burned, tested and refined ever since.

## 2. Structural Guarantees

- **HTML** stays inside isomorphic `.html` templates (`0140-templates`), rendered on PHP SSR (`T()`) or mounted on the client (`[data-h]`).
- **JS** runs in isolated IIFE files (under 150 code lines) over `globalThis.j0.bus` and `j0.provide()` without relative `import` trees or DOM `id` hooks.
- **CSS** uses a flat deterministic file-order cascade (`c0000`..`c0120` in `0500-ipax`, specificity `B <= 2`, zero `@layer`, zero runtime `color-mix()`) and a closed 34-token `--ipax-this-*` dictionary so themes swap without rewriting HTML.

## 3. How Much You Need to Adopt

You can adopt one piece at a time:

1. **Tooling only:** Symlink or copy `_ai0` and `_j0` into an existing PHP, JS, CSS, or HTML repository to inspect debt, export clean dumps, and apply multi-file AI patches with rollback.
2. **Single `j0` pieces:** Drop `j0010-kernel.js` (EventBus) or the PHP directory bundler (`0190-bundler`) into an existing project without changing your folder layout.
3. **Full `j0` app:** Follow [0030-j0-building-an-app.md](0030-j0-building-an-app.md) to build an application in `src/` with no build pipeline.