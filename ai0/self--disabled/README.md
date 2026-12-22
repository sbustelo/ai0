# `ai0/self` (Vendorized Base Cascade)

Place or symlink a base `ai0` distribution here to extend or override modules cleanly without editing upstream files.

1. Rename `self--disabled` to `self` (or `0010-self`, `0020-self` for multiple base layers).
2. Point it to the vendorized `ai0/` directory (symlink in dev, full replaceable copy in production).
3. Put your own modules, overrides, or assets in `ai0/ui/modules/`, `ai0/ai0src/`, or `ai0/ai0config/`.

`ai0` resolves layers from lowest precedence (deepest `self`) to highest precedence (this directory) using `SORT_NATURAL`. To keep a placeholder or disable a layer in Git without deleting it, use the `--disabled` tag.