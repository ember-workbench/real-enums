// Copies the Scribe palette into the site: the bundle (palette.js and palette.css) into
// SITE/vendor/scribe-palette/, and `buildIndex` (build-index.mjs) next to this script.
//
//   node scripts/scribe-palette/sync.mjs <folder>
//
// <folder> is `packages/palette/dist/standalone` of a Scribe checkout. The files now come
// from the build of Scribe PR #16. After the Scribe release, give
// `node_modules/@scribe-ts/palette/dist/standalone` of a pinned version.
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SITE = 'docs/site'

const from = process.argv[2]
if (!from) throw new Error('Usage: node scripts/scribe-palette/sync.mjs <dist/standalone folder>')
const here = dirname(fileURLToPath(import.meta.url))
const vendor = join(here, '../..', SITE, 'vendor/scribe-palette')
mkdirSync(vendor, { recursive: true })
for (const file of ['palette.js', 'palette.css']) copyFileSync(join(from, file), join(vendor, file))
copyFileSync(join(from, 'build-index.mjs'), join(here, 'build-index.mjs'))
console.log(`Copied the Scribe palette from ${from}`)
