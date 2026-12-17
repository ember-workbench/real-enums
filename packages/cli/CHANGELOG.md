# @real-enums/cli

## 2.4.0

### Minor Changes

- 7150fef: The new `@real-enums/cli` package copies the source of a data-layer adapter into your app, as
  the `add` command of shadcn/ui does: `npx @real-enums/cli add warp-drive`. `list` shows the
  adapters. `add` again updates a copy that you did not change, and `--dry-run`, `--diff` and
  `--view` show the changes first.
