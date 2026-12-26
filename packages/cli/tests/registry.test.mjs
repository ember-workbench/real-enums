// The registry of this repo: copy.config.json gives each data-layer adapter of real-enums as
// one item, and a copy of each one has every file that it imports. @real-enums/core is not an
// item: the copies import it from npm, so the app keeps one Enum class.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRegistry } from '../lib/build-registry.mjs'
import { run } from '../lib/copy.mjs'

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..')
const version = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')).version
const coreVersion = JSON.parse(
  readFileSync(join(pkg, '../real-enums/package.json'), 'utf8'),
).version
const outDir = mkdtempSync(join(tmpdir(), 'real-enums-registry-'))
const manifest = buildRegistry({ configFile: join(pkg, 'copy.config.json'), outDir })

const ADAPTERS = ['apollo', 'rtk-query', 'swr', 'tanstack-query', 'urql', 'warp-drive']

/** Runs the CLI in `cwd` with no terminal, and keeps what it would install. */
async function cli(argv, cwd) {
  const installs = []
  const out = []
  const code = await run(argv, {
    cwd,
    registryDir: outDir,
    isTTY: false,
    stdout: text => out.push(text),
    stderr: text => out.push(text),
    install: (pm, specs) => installs.push({ pm, specs }),
  })
  return { code, installs, out: out.join('') }
}

function app(pkgJson) {
  const cwd = mkdtempSync(join(tmpdir(), 'real-enums-app-'))
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'my-app', ...pkgJson }))
  return cwd
}

test('the registry has one item for each adapter, and no item for core', () => {
  assert.deepEqual(Object.keys(manifest.items).sort(), ADAPTERS)
  assert.equal(manifest.command, 'real-enums')
  assert.equal(manifest.config, 'real-enums.json')
  assert.equal(manifest.path, 'app/real-enums')
  assert.equal(manifest.noun, 'adapter')
  assert.equal(manifest.version, version)
})

test('each file of each item is in the registry, in the folder of its adapter', () => {
  for (const [name, item] of Object.entries(manifest.items)) {
    assert.equal(item.package, `@real-enums/${name}`)
    assert.deepEqual(item.registryDependencies, [], name)
    for (const file of item.files) {
      assert.ok(file.startsWith(`${name}/`), `${name}: ${file}`)
      assert.ok(existsSync(join(outDir, 'files', file)), `${name}: ${file}`)
    }
    for (const dependency of item.dependencies) {
      assert.ok(manifest.dependencies[dependency], `${name}: ${dependency}`)
    }
  }
  assert.deepEqual([...manifest.items['warp-drive'].files].sort(), [
    'warp-drive/codec.ts',
    'warp-drive/index.ts',
    'warp-drive/legacy.ts',
  ])
})

test('each adapter installs @real-enums/core of this release, and the library that it adapts', () => {
  // The packages release together (the fixed group of .changeset/config.json).
  assert.equal(coreVersion, version)
  assert.equal(manifest.dependencies['@real-enums/core'], `^${version}`)
  for (const [name, item] of Object.entries(manifest.items)) {
    assert.ok(item.dependencies.includes('@real-enums/core'), name)
  }
  assert.deepEqual(manifest.items.apollo.dependencies, ['@apollo/client', '@real-enums/core'])
  assert.deepEqual(manifest.items['rtk-query'].dependencies, [
    '@real-enums/core',
    '@reduxjs/toolkit',
  ])
  assert.deepEqual(manifest.items.urql.dependencies, [
    '@real-enums/core',
    '@urql/exchange-graphcache',
  ])
  assert.deepEqual(manifest.items['warp-drive'].dependencies, [
    '@real-enums/core',
    '@warp-drive/core',
  ])
})

test('add warp-drive copies the adapter into app/real-enums and installs what it imports', async () => {
  const cwd = app({ devDependencies: { typescript: '^5.9.0' } })
  const { code, installs, out } = await cli(['add', 'warp-drive'], cwd)
  assert.equal(code, 0, out)
  for (const file of manifest.items['warp-drive'].files) {
    assert.equal(
      readFileSync(join(cwd, 'app/real-enums', file), 'utf8'),
      readFileSync(join(outDir, 'files', file), 'utf8'),
      file,
    )
  }
  const record = JSON.parse(readFileSync(join(cwd, 'real-enums.json'), 'utf8'))
  assert.equal(record.path, 'app/real-enums')
  assert.deepEqual(installs, [
    { pm: 'npm', specs: [`@real-enums/core@^${version}`, '@warp-drive/core@^5.8.0'] },
  ])
  // Without @real-enums/warp-drive, the app has no `enum` transform.
  assert.match(out, /app\/transforms\/enum\.js/)
})

test('add tanstack-query --path src/real-enums copies into a React app', async () => {
  const cwd = app({
    dependencies: { '@real-enums/core': `^${version}`, react: '^19.0.0' },
    devDependencies: { typescript: '^5.9.0' },
  })
  const { code, installs, out } = await cli(
    ['add', 'tanstack-query', '--path', 'src/real-enums'],
    cwd,
  )
  assert.equal(code, 0, out)
  assert.ok(existsSync(join(cwd, 'src/real-enums/tanstack-query/index.ts')))
  assert.deepEqual(installs, [])
})

test('list shows the adapters', async () => {
  const { code, out } = await cli(['list'], app({}))
  assert.equal(code, 0)
  assert.deepEqual(out.trim().split('\n'), ADAPTERS)
})

/** Runs bin/real-enums.mjs as its own process, from a copy of the package with its registry. */
function bin(argv, cwd) {
  const copy = mkdtempSync(join(tmpdir(), 'real-enums-bin-'))
  for (const dir of ['bin', 'lib']) cpSync(join(pkg, dir), join(copy, dir), { recursive: true })
  cpSync(outDir, join(copy, 'registry'), { recursive: true })
  const { command } = manifest
  return spawnSync(process.execPath, [join(copy, `bin/${command}.mjs`), ...argv], {
    cwd,
    encoding: 'utf8',
  })
}

test('the bin gives its arguments to the CLI, and exits with its code', () => {
  const list = bin(['list'], app({}))
  assert.equal(list.status, 0, list.stderr)
  assert.deepEqual(list.stdout.trim().split('\n'), ADAPTERS)

  const unknown = bin(['add', 'nope'], app({}))
  assert.equal(unknown.status, 1)
  assert.match(unknown.stderr, /Unknown adapter "nope"/)
})

test('the bin shows the message of an error with no stack, and exits with 1', () => {
  const cwd = app({})
  writeFileSync(join(cwd, 'real-enums.json'), '{')
  const { status, stdout, stderr } = bin(['add', 'swr'], cwd)
  assert.equal(status, 1)
  assert.equal(stdout, '')
  assert.match(stderr, /JSON/)
  assert.doesNotMatch(stderr, /\n\s+at /)
})
