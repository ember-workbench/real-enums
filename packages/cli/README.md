# @real-enums/cli

Copy the data-layer adapters of [real-enums](https://ember-workbench.dev/real-enums/) into your
app, and update them: the `add` command of shadcn/ui, for real-enums.

```bash
npx @real-enums/cli add warp-drive
```

This command writes the source of `@real-enums/warp-drive` into `app/real-enums/warp-drive/`.
Then it installs the npm packages that the copy imports: `@real-enums/core` and
`@warp-drive/core`. You own the copy. Change it as necessary.

The CLI uses the package manager of your lockfile, or of `packageManager` in `package.json`. It
looks in the folder of your app, then in each folder up to the root of your Git repo. It uses npm
if it finds neither. In a Yarn 4 repo, an app that is not one of the workspaces needs its own
`yarn.lock`.

The adapters are `warp-drive`, `tanstack-query`, `swr`, `rtk-query`, `apollo` and `urql`.
`list` shows them. Each adapter is a few lines over `@real-enums/core`.

- **The copies import `@real-enums/core` from npm.** The CLI does not copy the core. Your
  enums, the adapters and the other libraries that use real-enums must share one `Enum` class.
- **A React app keeps its source in `src/`.** Use `--path`:
  `npx @real-enums/cli add tanstack-query --path src/real-enums`.
- **The copies are TypeScript (`.ts`).** An Ember app needs TypeScript and
  `@babel/plugin-transform-typescript`.
- **A copy of `warp-drive` does not add the `enum` transform to your Ember app.** The npm
  package adds it. Without the npm package, add `app/transforms/enum.js`:

  ```js
  export { EnumTransform as default } from '../real-enums/warp-drive/legacy'
  ```

## Commands

```bash
real-enums add [adapters...] [options]
real-enums list
```

Run them with `npx @real-enums/cli`, or install the package (`npm i -D @real-enums/cli`) and run
`npx real-enums`.

| Option          | Short | What it does                                                                           |
| --------------- | ----- | -------------------------------------------------------------------------------------- |
| `--yes`         | `-y`  | Do not ask. Files that you changed stay as they are.                                   |
| `--overwrite`   | `-o`  | Overwrite the files that exist                                                         |
| `--cwd <cwd>`   | `-c`  | The folder of your app (default: the current folder)                                   |
| `--all`         | `-a`  | Add all the adapters                                                                   |
| `--path <path>` | `-p`  | The folder of the copies (default: the path in `real-enums.json`, or `app/real-enums`) |
| `--silent`      | `-s`  | Show no output                                                                         |
| `--dry-run`     |       | Show the changes, and write nothing                                                    |
| `--diff [path]` |       | Show the diffs: the first five changed files, or the named file. Writes nothing        |
| `--view [path]` |       | Show the files of this version: the first five, or the named file. Writes nothing      |

The first `add` writes `real-enums.json`: the path of the copies, and a hash of each file that
it wrote. Later commands read it. Commit it with the copies.

`real-enums --version` shows the version. `--help` shows the usage.

## Update the copies

Run `add` again with the version that you want. A copy that you did not change gets the new
version. The CLI never overwrites a copy that you changed without a question:

```bash
npx @real-enums/cli@latest add warp-drive --dry-run           # the files that change
npx @real-enums/cli@latest add warp-drive --diff legacy.ts    # the change to one file
npx @real-enums/cli@latest add warp-drive --overwrite         # use the new version
```

The guide section [Copy the source](https://ember-workbench.dev/real-enums/guide/#copy) has the
details.
