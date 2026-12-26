# Contributing

## Setup

```bash
pnpm install
pnpm build    # tsc writes the declarations, tsup the JS
```

Node ≥ 22.12 and pnpm. Packages resolve to each other through the workspace, but they import
each other's **built** output, so run `pnpm build` after changing `@real-enums/core` before testing
an adapter or an example.

## The gate

```bash
pnpm lint
pnpm format:check
pnpm build
pnpm typecheck       # every package, then tests and tooling
pnpm test            # every package's unit tests, then the release-script tests
pnpm test:examples   # all six example apps; the Ember ones need Chrome
```

CI runs the same jobs (`.github/workflows/ci.yml`).

## How this is tested

Each adapter is tested against the real library it adapts, not a mock of it: a real
`QueryClient`, a real Redux store with RTK Query's middleware, a real `InMemoryCache`, a real
Graphcache. The tests pin down the behaviour the README promises (structural sharing keeps
references, the serializable check stays quiet, Apollo's cache holds raw strings), so a
library upgrade that changes it fails here first.

`@real-enums/warp-drive`'s unit tests stand in for `@embroider/macros`, which an Ember app's
build compiles away. The two Ember example apps are where it meets a real store, a real
Embroider/Vite build and Ember's legacy decorators.

`packages/real-enums/tests/readme.test.ts` runs the README's claims. If one changes, the README
changes with it. The `OrderState` class shown in the README and on the site is
`packages/real-enums/tests/fixtures/order-state.ts`, verbatim: `docs.test.ts` fails if either
copy drifts, so edit the fixture first and paste it into both.

## Examples

`examples/*` are standalone npm projects that StackBlitz opens from GitHub. Their
dependencies are the published ranges (`real-enums: ^2.0.0`); `pnpm-workspace.yaml`
overrides those to `workspace:*`, so inside the repo they run against local code. After a
major release, bump the ranges in every example.

The four React apps share `src/Orders.tsx`, `src/order-state.ts`, `src/api.ts`, `src/styles.css`
and `src/App.test.tsx`; only `App.tsx` (the data wiring) differs. Keep the shared files
identical. The two Ember apps share the `OrderState` enum and the component's markup the same
way.

## The website

[ember-workbench.dev/real-enums](https://ember-workbench.dev/real-enums/) is built from `docs/site/`:
hand-written pages in the shared look of the Ember Workbench, no build step. `index.html` is the
landing page, `guide/index.html` the guide, and `llms.txt` the rules AI coding agents read.
`.github/workflows/pages.yml` deploys it on every push to `main` that touches `docs/site/`.

The header, the footer and each `workbench-*.css` file come from the Ember Workbench kit in
`scripts/workbench-footer/`. Do not edit them by hand. Change `workbench-footer.json`, then run
`node scripts/workbench-footer/footer.mjs`. After an update of the kit, also copy its `guide.css`
to `docs/site/workbench-guide.css`. `pnpm test` fails when a file is not current. `site.css` and
`guide.css` have only the rules that this site adds. The site is dark. Its colours are `--a`
(`#14a294`) and `--at` (`#7eccc4`) on the landing page, and `--wb-tool` (`#7eccc4`) in the guide.

The search opens the palette of the Workbench on ember-workbench.dev. In other places `site.js`
opens the Scribe command palette of this site. The bundle is a copy in
`docs/site/vendor/scribe-palette/`, and the search index is the one generated file:
`pages.yml` runs `node scripts/scribe-palette/index.mjs` before the upload. Run it before a
local preview, or the search finds nothing. `scripts/scribe-palette/README.md` tells how to
update the bundle.

Nothing generates it from the code, so **a PR that changes anything the site shows updates the
site in the same PR**:

- **An adapter is added, removed or renamed:** its code in the Ember or the React section of the
  landing page, and the install table of the guide.
- **A public API used in a snippet changes** (`Enum`, `of`, `match`, `is`, `codec`, `mapFields`,
  `realEnum`, an adapter's function): every snippet that uses it, on the landing page, in the
  guide and in `llms.txt`. Search `docs/site/` for the name.
- **A public API is added:** a row in both API tables (landing page and guide), a guide
  section if it changes how people write code, and a rule in `llms.txt` if agents should use
  it a particular way.
- **An example app is added, removed or renamed:** its "Open in StackBlitz" link.
- **The headline or the adapter list changes:** the link-preview card too. Edit
  `docs/social-card.html` and re-render `docs/site/social-card.png` with the command in its
  header comment; `docs.test.ts` checks the meta tags and the image size.

The **API reference** at `/real-enums/api/` is the one generated part: TypeDoc builds it from
the packages' TSDoc (`pnpm docs:api`, after `pnpm build`) into `docs/api/`, styled by
`docs/api.css` and `scripts/typedoc-site.mjs` (which adds the shared header and footer), with `docs/api/llms-full.txt` beside it. Pages
deploys it from the latest release tag's sources, after each release. Every warning fails
`pnpm test`: an exported declaration without a doc comment, a broken `{@link}`, or an exported
signature that names a type the package doesn't export. If that type is meant to stay private,
list it in the package's `typedoc.json` `intentionallyNotExported`.

To preview:

```bash
python3 -m http.server 8766 --directory docs/site
# With the API reference, assembled the way Pages deploys it:
pnpm build && pnpm docs:api && rm -rf _site && cp -R docs/site _site && cp -R docs/api _site/api
python3 -m http.server 8766 --directory _site
```

## Releasing

A release is cut by pushing a tag. Nothing publishes on merge.

1. PRs that change a published package carry a changeset (`pnpm changeset`). While any are
   pending on `main`, CI keeps a "chore: version packages" PR open with the next version and
   the changelogs.
2. Merge that PR.
3. Tag the merge commit with the new version and push the tag:

   ```bash
   git switch main && git pull
   git tag -a v1.2.3 -m v1.2.3
   git push origin v1.2.3
   ```

`release.yml` checks that the tag is on `main` and matches every public package's version,
publishes whatever is not already on npm through `scripts/release-kit/publish.mjs` (OIDC trusted
publishing with provenance; an optional `NPM_TOKEN` secret publishes a package that has no trust setting yet), then creates the GitHub release. If a run
fails, re-run it: it skips what is already published.

`release.yml` and `scripts/release-kit/` come from the Ember Workbench release kit. Do not edit
them. Change `release-kit.json`, then run `node scripts/release-kit/release-kit.mjs`. The test
`scripts/release-kit.test.mjs` fails when they are not current. `scripts/release-kit/README.md`
has the details.

**A new package** cannot publish through OIDC until its name is on npm: npm sets a trusted
publisher only for a name that exists. Before the version PR that adds the package merges, claim
the name from your laptop with `node scripts/release-kit/claim.mjs <name> --yes`. It publishes a
deprecated 0.0.0 stub with 2FA, and sets `ember-workbench/real-enums` / `release.yml` as the trusted
publisher. The tag release then publishes the first real version through OIDC.

The version PR is opened by a GitHub App, not `GITHUB_TOKEN`: GitHub runs no workflows for
pushes made with `GITHUB_TOKEN`, so the PR would never get its required checks. One App serves
every repository that uses this workflow. Until the App is set up, the version job is skipped,
and the release script opens the version PR as the person releasing. To set the App up:

1. Create a GitHub App (Settings → Developer settings → GitHub Apps → New) with webhooks off and
   repository permissions **Contents: read and write** and **Pull requests: read and write**.
2. Install it on this repository.
3. Generate a private key, then in this repository (Settings → Secrets and variables → Actions)
   add the variable `RELEASE_APP_CLIENT_ID` (the App's client ID) and the secret
   `RELEASE_APP_PRIVATE_KEY` (the whole `.pem` file).

## Changesets

Every change that affects a published package needs one:

```bash
npx changeset
```

The packages version in lockstep (a fixed group), so pick the same bump for all of them.

## Style

Prettier and ESLint, both gated.
