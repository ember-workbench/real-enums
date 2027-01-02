# @real-enums/cli

## 2.4.0

### Minor Changes

- 7150fef: The new `@real-enums/cli` package copies the source of a data-layer adapter into your app, as
  the `add` command of shadcn/ui does: `npx @real-enums/cli add warp-drive`. `list` shows the
  adapters. `add` again updates a copy that you did not change, and `--dry-run`, `--diff` and
  `--view` show the changes first.

### Patch Changes

- 4a086c0: `add` finds the package manager of a monorepo: it looks for the lockfile, or for `packageManager`
  in `package.json`, from the folder of your app up to the root of your Git repo. Before, it ran
  `npm install` in an app of a pnpm, yarn or bun monorepo.

  It also stops when the folder of `--cwd` does not exist, accepts `--path` when `real-enums.json`
  has no path, accepts a folder such as `..foo`, names the JSON file that is not valid, and updates
  `@real-enums/core` when your app has it at an older prerelease.
