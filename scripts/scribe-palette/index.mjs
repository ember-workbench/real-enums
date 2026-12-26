// Writes SITE/search-index.json, the index of the Scribe palette: one entry for each page and
// one for each h2 and h3. The Pages workflow runs it before the upload.
//
//   node scripts/scribe-palette/index.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { buildIndex } from './build-index.mjs'

export const SITE = join(dirname(fileURLToPath(import.meta.url)), '../..', 'docs/site')

/** The folders that are not guide pages: the vendored bundle and the app builds. */
const SKIP = ['vendor/']

/** Each HTML page of the site. The URL of `guide/index.html` is `guide/`, as the links are. */
export function pagesOf(root = SITE) {
  return readdirSync(root, { recursive: true })
    .map(file => file.split(sep).join('/'))
    .filter(file => file.endsWith('.html') && !SKIP.some(folder => file.startsWith(folder)))
    .sort()
    .map(file => ({
      url: file.replace(/(^|\/)index\.html$/, '$1') || './',
      html: readFileSync(join(root, file), 'utf8'),
    }))
}

export const indexOf = (root = SITE) => buildIndex(pagesOf(root))

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const index = indexOf()
  const json = JSON.stringify(index)
  writeFileSync(join(SITE, 'search-index.json'), json)
  console.log(`search-index.json: ${index.length} entries, ${json.length} bytes`)
}
