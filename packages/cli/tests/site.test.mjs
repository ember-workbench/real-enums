// The site, the guide and the READMEs show the CLI as it is: each copy command names an adapter
// that the CLI has, the guide's install table has a copy command for each adapter, and the
// output on the landing page is the output of the CLI.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRegistry } from '../lib/build-registry.mjs'
import { run } from '../lib/copy.mjs'

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(pkg, '../..')
const read = path => readFileSync(join(root, path), 'utf8')
const outDir = mkdtempSync(join(tmpdir(), 'real-enums-site-'))
const manifest = buildRegistry({ configFile: join(pkg, 'copy.config.json'), outDir })
const adapters = Object.keys(manifest.items).sort()

const site = read('docs/site/index.html')
const guide = read('docs/site/guide/index.html')
const DOCS = {
  'docs/site/index.html': site,
  'docs/site/guide/index.html': guide,
  'docs/site/llms.txt': read('docs/site/llms.txt'),
  'README.md': read('README.md'),
  'packages/cli/README.md': read('packages/cli/README.md'),
}

/** The names in each `npx @real-enums/cli add …` command, without options, files or comments. */
const copyCommands = text =>
  [...text.matchAll(/npx @real-enums\/cli(?:@[\w.]+)? add ([^\n<`#]*)/g)].map(match =>
    match[1].split(/\s+/).filter(arg => /^[a-z][a-z-]*$/.test(arg)),
  )

/** The HTML of the element with this id, up to its closing tag. */
const section = (html, id) =>
  html.match(new RegExp(`<section id="${id}">([\\s\\S]*?)</section>`))?.[1] ?? ''

test('each copy command names adapters that the CLI has', () => {
  let commands = 0
  for (const [path, text] of Object.entries(DOCS)) {
    for (const names of copyCommands(text)) {
      commands++
      assert.ok(names.length > 0, `${path}: a command with no adapter`)
      for (const name of names) assert.ok(adapters.includes(name), `${path}: ${name}`)
    }
  }
  assert.ok(commands >= 10, `found ${commands} commands`)
})

test("the guide's install table has a copy command for each adapter", () => {
  const rows = section(guide, 'install').match(/<tr>[\s\S]*?<\/tr>/g) ?? []
  const listed = []
  for (const row of rows) {
    const name = row.match(/@real-enums\/([a-z-]+)/)?.[1]
    if (!name || name === 'core') continue
    listed.push(name)
    assert.ok(row.includes(`npx @real-enums/cli add ${name}`), `the row of ${name}`)
  }
  assert.deepEqual(listed.sort(), adapters)
})

test('the guide has a "Copy the source" section in its contents', () => {
  assert.match(guide, /<li><a href="#copy">Copy the source<\/a><\/li>/)
  assert.match(section(guide, 'copy'), /real-enums\.json/)
})

test('the landing page has the copy command in the hero, and "Or copy the source in"', () => {
  assert.match(site, /<code>npx @real-enums\/cli add warp-drive<\/code>/)
  assert.match(site, /<h3>Or copy the source in<\/h3>/)
  assert.match(site, /href="guide\/#copy"/)
})

test('the landing page shows the output of `add warp-drive`', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'real-enums-app-'))
  const version = `^${manifest.version}`
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({
      name: 'my-app',
      dependencies: {
        '@real-enums/core': version,
        '@real-enums/warp-drive': version,
        '@warp-drive/core': '^5.8.0',
      },
      devDependencies: { typescript: '^5.9.0' },
    }),
  )
  const out = []
  const code = await run(['add', 'warp-drive'], {
    cwd,
    registryDir: outDir,
    isTTY: false,
    stdout: text => out.push(text),
    stderr: text => out.push(text),
    install: () => assert.fail('nothing to install'),
  })
  assert.equal(code, 0)
  const shown = site.match(/\$ npx @real-enums\/cli add warp-drive\n([\s\S]*?)<\/code>/)?.[1]
  assert.equal(shown, out.join('').trim())
})
