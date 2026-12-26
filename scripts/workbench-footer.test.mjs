// Checks that the Workbench header and footer of each site page are current. They come from the kit
// in scripts/workbench-footer/ and the settings in workbench-footer.json. To fix a failure, run
// `node scripts/workbench-footer/footer.mjs`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { check } from './workbench-footer/footer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

test('the Workbench header and footer of each site page are current', () => {
  assert.deepEqual(check(root), [])
})

// The kit writes workbench-landing.css for an html target, but not the CSS of a guide.
test('workbench-guide.css is the guide.css of the kit', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  assert.equal(read('../docs/site/workbench-guide.css'), read('./workbench-footer/guide.css'))
})
