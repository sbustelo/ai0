# Local `j0` Runtime Slot (Portable Drop-In)

Inside the `j0` repository, `j0_boot()` traverses upward and resolves `j0/api.php` automatically from the ancestor `j0/` root.

If you copy or deploy `200-shlemiel-painter/` outside this repository as a standalone project, copy the following items from `j0/` into this folder:

- `j0/api.php`
- `j0/core/`
- `j0/src/`

No code changes are required: `j0_boot()` checks this local `j0/api.php` at level 0 first.