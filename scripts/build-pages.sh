#!/usr/bin/env bash
set -eo pipefail

# The API reference uses release sources in a disposable checkout.
if [[ "${GITHUB_ACTIONS:-}" != true ]]; then
  echo "Run this build in GitHub Actions. It replaces tracked files with release sources." >&2
  exit 1
fi

tag=$(git describe --tags --abbrev=0 --match 'v*')
# Remove src first: a file that is new since the release does not match the old files.
for src in packages/*/src; do
  git cat-file -e "$tag:$src" 2>/dev/null || continue
  rm -rf "$src"
  git checkout "$tag" -- "$src"
done
# "Defined in" links point at the release's lines (packages mode only reads
# gitRevision from packageOptions). CI gates the docs on main; this renders what
# shipped, so a warning doesn't block a deploy.
node -e '
  const fs = require("node:fs"), c = JSON.parse(fs.readFileSync("typedoc.json"))
  c.packageOptions.gitRevision = process.argv[1]
  c.treatWarningsAsErrors = false
  fs.writeFileSync("typedoc.json", JSON.stringify(c))
' "$tag"
pnpm build
pnpm docs:api
node scripts/scribe-palette/index.mjs
cp -R docs/site _site
cp -R docs/api _site/api
