# `j0/self` (Vendorized Base Cascade)

Place or symlink a base `j0` distribution here to extend it without modifying upstream files.

1. Rename `self--disabled` to `self` (or `0010-self`, `0020-self` for multiple base layers).
2. Point it to the vendorized `j0/` directory (symlink in dev, full replaceable copy in production).
3. Put your own modules or overrides in `j0/src/`.

`j0` resolves layers from lowest precedence (deepest `self`) to highest precedence (this directory) using `SORT_NATURAL`. To disable a layer without removing it from Git, keep or re-add the `--disabled` tag.