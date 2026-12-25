---
'@real-enums/cli': patch
---

`add` finds the package manager of a monorepo: it looks for the lockfile, or for `packageManager`
in `package.json`, from the folder of your app up to the root of your Git repo. Before, it ran
`npm install` in an app of a pnpm, yarn or bun monorepo.

It also stops when the folder of `--cwd` does not exist, accepts `--path` when `real-enums.json`
has no path, accepts a folder such as `..foo`, names the JSON file that is not valid, and updates
`@real-enums/core` when your app has it at an older prerelease.
