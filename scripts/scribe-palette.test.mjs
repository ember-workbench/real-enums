// The Scribe palette of the site: the search index, and the palette on each page.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { SITE, indexOf, pagesOf } from './scribe-palette/index.mjs'

test('the search index has the headings of the guide', () => {
  const guide = indexOf().filter(entry => entry.url.startsWith('guide/'))
  const titles = guide.map(entry => entry.title)
  for (const heading of ['Install', 'Exhaustive matching', 'What the compiler catches', 'API'])
    assert.ok(titles.includes(heading), `no entry for "${heading}"`)
  assert.equal(guide.find(entry => entry.title === 'Install').url, 'guide/#install')
})

test('the landing page is the URL of the site folder, not index.html', () => {
  const urls = pagesOf().map(page => page.url)
  assert.deepEqual(urls, ['guide/', './'])
})

test('each page loads the palette and has one target in its header', () => {
  for (const file of ['palette.js', 'palette.css'])
    assert.ok(existsSync(join(SITE, 'vendor/scribe-palette', file)), `no vendor/${file}`)
  for (const { url, html } of pagesOf()) {
    assert.equal(html.match(/data-scribe-palette\b/g)?.length, 1, url)
    assert.match(html, /data-label="Search the guide"/, url)
    assert.match(html, /href="(\.\.\/)?vendor\/scribe-palette\/palette\.css"/, url)
    assert.match(
      html,
      /<script type="module" src="(\.\.\/)?vendor\/scribe-palette\/palette\.js">/,
      url,
    )
  }
})
