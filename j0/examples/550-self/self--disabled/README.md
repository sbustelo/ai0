# `self` Base Slot (Example 550)

To test the overlay cascade locally:

1. Duplicate or symlink a base app folder into this directory.
2. Rename `self--disabled` to `self` (removing `--disabled`).
3. Reload `550-self/index.php` to inspect the active `j0_self_chain()` and resolved template precedence.