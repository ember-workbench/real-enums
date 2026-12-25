// `add` and `list`: copy the source of this library into an app, as shadcn's `add` does, with
// its flags. Updating is `add` again: --dry-run, --diff and --view look before anything is
// written, and --overwrite takes the files of this version. The registry (lib/build-registry.mjs)
// says what each item is, and names the command, the record file and the default folder.
//
// This file is the same in each Ember Workbench library. Change the copy in each repo together.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { createInterface } from 'node:readline/promises'
import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const REGISTRY = join(dirname(fileURLToPath(import.meta.url)), '../registry')
const SHOWN = 5 // --diff and --view without a path show this many files, as shadcn's do

const usage = ({ command, noun, config, path }) => `Usage: ${command} add [${noun}s...] [options]
       ${command} list
       ${command} --version

Options for add:
  -y, --yes            skip the confirmation prompt (changed files are kept)
  -o, --overwrite      overwrite existing files
  -c, --cwd <cwd>      the app's folder (default: the current folder)
  -a, --all            add every ${noun}
  -p, --path <path>    where the files go (default: ${config}'s path, or ${path})
  -s, --silent         mute output
      --dry-run        show what would change, and write nothing
      --diff [path]    show diffs: the first ${SHOWN} changed files, or that file (implies --dry-run)
      --view [path]    show this version's files: the first ${SHOWN}, or that one (implies --dry-run)
`

const FLAGS = {
  '-y': 'yes',
  '--yes': 'yes',
  '-o': 'overwrite',
  '--overwrite': 'overwrite',
  '-a': 'all',
  '--all': 'all',
  '-s': 'silent',
  '--silent': 'silent',
  '--dry-run': 'dryRun',
  '-h': 'help',
  '--help': 'help',
}
const VALUES = { '-c': 'cwd', '--cwd': 'cwd', '-p': 'path', '--path': 'path' }

const PREVIEWS = { '--diff': 'diff', '--view': 'view' }

/** The value of a flag: the next argument, which it takes from `rest`. */
function valueOf(flag, rest) {
  if (rest[0] === undefined) throw new Error(`${flag} needs a value`)
  return rest.shift()
}

/**
 * The optional path of `--diff` and `--view`: the next argument, when it is a file name (it has a
 * dot, which no item name has), else true.
 */
function optionalFile(rest) {
  const next = rest[0]
  const isFile = next !== undefined && next.includes('.') && !next.startsWith('-')
  return isFile ? rest.shift() : true
}

/** Reads one argument into `options`, and takes the value of a flag from `rest`. */
function readArgument(options, arg, rest) {
  if (Object.hasOwn(FLAGS, arg)) options[FLAGS[arg]] = true
  else if (Object.hasOwn(VALUES, arg)) options[VALUES[arg]] = valueOf(arg, rest)
  else if (Object.hasOwn(PREVIEWS, arg)) options[PREVIEWS[arg]] = optionalFile(rest)
  else if (arg.startsWith('-')) throw new Error(`Unknown option ${arg}`)
  else options.names.push(arg)
}

/** The options of a command line, with shadcn's flags. */
function parse(argv) {
  const options = { names: [] }
  const rest = [...argv]
  while (rest.length > 0) readArgument(options, rest.shift(), rest)
  return options
}

/** Levenshtein distance, for "did you mean". */
function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const current = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1))
      previous = current
    }
  }
  return row[b.length]
}

/**
 * The version of `^1.2.3`, `~1.2.3` or `1.2.3-beta.1`, as the parts that semver compares in order:
 * [1, 2, 3, 'beta', '1']. A release ends in `~`, which is after the text of each prerelease.
 * Undefined for a range with no order: `workspace:`, `file:`, a tag, or a snapshot (0.0.0-<tag>).
 */
function versionParts(range) {
  const match = range.match(/^[\^~]?(?!0\.0\.0-)(\d+)\.(\d+)\.(\d+)(?:-([\da-z.-]+))?$/i)
  if (!match) return undefined
  const [, major, minor, patch, prerelease = '~'] = match
  return [...[major, minor, patch].map(Number), ...prerelease.split('.')]
}

/** Semver's order of two parts that differ: a number is before text, and is compared by value. */
function partBefore(a, b) {
  const [aIsNumber, bIsNumber] = [a, b].map(part => /^\d+$/.test(part))
  if (aIsNumber && bIsNumber) return Number(a) < Number(b)
  return aIsNumber === bIsNumber ? a < b : aIsNumber
}

/** Whether version `a` is before `b`. */
function older(a, b) {
  const at = a.findIndex((part, i) => part !== b[i])
  if (at === -1) return a.length < b.length
  return at < b.length && partBefore(a[at], b[at])
}

/** The lockfiles, in the order that a folder with two of them is read, and their package manager. */
const LOCKFILES = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
]
const PACKAGE_MANAGERS = ['pnpm', 'yarn', 'bun', 'npm']

/** The home folder, or null for a user that has none. */
function homeFolder() {
  try {
    return realpathSync(homedir())
  } catch {
    return null
  }
}

/**
 * The folders that can name the package manager: the app's folder, then each folder above it up to
 * the root of the Git repo. With no Git repo below the home folder, only the app's folder: a
 * lockfile higher up is not the app's.
 */
function foldersToRepoRoot(cwd) {
  const home = homeFolder()
  const folders = []
  for (let dir = realpathSync(cwd); dir !== home; dir = dirname(dir)) {
    folders.push(dir)
    if (existsSync(join(dir, '.git'))) return folders
    if (dirname(dir) === dir) break
  }
  return [cwd]
}

/** `packageManager` of the package.json in a folder, or '' when there is none that is valid. */
function packageManagerField(folder) {
  try {
    return String(JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).packageManager)
  } catch {
    return ''
  }
}

/** The package manager that a folder names: with its lockfile, else in its package.json. */
function packageManagerOf(folder) {
  const lockfile = LOCKFILES.find(([file]) => existsSync(join(folder, file)))
  if (lockfile) return lockfile[1]
  const field = packageManagerField(folder)
  return PACKAGE_MANAGERS.find(name => field.startsWith(`${name}@`))
}

/** The package manager of the app: the nearest one that a folder of its repo names, else npm. */
function packageManager(cwd) {
  for (const folder of foldersToRepoRoot(cwd)) {
    const name = packageManagerOf(folder)
    if (name) return name
  }
  return 'npm'
}

/**
 * How to run the install. Windows needs a shell to run `pnpm.cmd` and the like, and cmd.exe
 * treats a bare `^` as an escape, so `lucide@^0.474.0` would install exactly 0.474.0: quoted,
 * it stays a range.
 */
export function installCommand(pm, specs, platform = process.platform) {
  const windows = platform === 'win32'
  return {
    command: pm,
    args: [pm === 'npm' ? 'install' : 'add', ...(windows ? specs.map(spec => `"${spec}"`) : specs)],
    shell: windows,
  }
}

function defaultInstall(pm, specs, cwd) {
  const { command, args, shell } = installCommand(pm, specs)
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell })
  if (result.status !== 0) throw new Error(`${pm} could not install ${specs.join(' ')}`)
}

async function defaultConfirm(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return /^y(es)?$/i.test((await rl.question(`${question} (y/N) `)).trim())
  } finally {
    rl.close()
  }
}

/** A file's text with LF endings and one final newline, so neither counts as a change. */
const normalize = text => text.replace(/\r\n/g, '\n').replace(/\n*$/, '\n')

/** What the record file keeps of a copy: the hash of the text the CLI wrote. */
const hash = text => createHash('sha256').update(normalize(text)).digest('hex')

const TYPESCRIPT = /\.(?:[cm]?ts|tsx|gts)$/

/** The lines of a normalized text. */
const linesOf = text => normalize(text).split('\n').slice(0, -1)

/** The length of the longest common subsequence of a[i…] and b[j…], for each i and j. */
function commonLengths(a, b) {
  const lcs = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
  return lcs
}

/** Every line of a and b as [' ' | '-' | '+', text, line in a, line in b]. */
function editsOf(a, b) {
  const lcs = commonLengths(a, b)
  const isRemoval = (i, j) => i < a.length && (j === b.length || lcs[i + 1][j] >= lcs[i][j + 1])
  const edits = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (a[i] === b[j]) edits.push([' ', a[i], i++, j++])
    // Removals before additions, as diff(1) prints them.
    else if (isRemoval(i, j)) edits.push(['-', a[i], i++, j])
    else edits.push(['+', b[j], i, j++])
  }
  return edits
}

/** The edits in groups: each change with three lines of context, and near changes together. */
function hunksOf(edits) {
  const context = 3
  const changed = edits.flatMap(([op], k) => (op === ' ' ? [] : [k]))
  const hunks = []
  for (let k = 0; k < changed.length;) {
    const start = Math.max(0, changed[k] - context)
    let end = changed[k]
    while (k < changed.length && changed[k] <= end + 2 * context) end = changed[k++]
    hunks.push(edits.slice(start, end + context + 1))
  }
  return hunks
}

/** A hunk as diff(1) writes it. */
function hunkText(hunk) {
  const [[, , aIndex, bIndex]] = hunk
  const aCount = hunk.filter(([op]) => op !== '+').length
  const bCount = hunk.filter(([op]) => op !== '-').length
  // An empty side starts at the line before it (`-0,0` for a new file).
  const aStart = aIndex + (aCount ? 1 : 0)
  const bStart = bIndex + (bCount ? 1 : 0)
  const lines = hunk.map(([op, text]) => `${op}${text}\n`).join('')
  return `@@ -${aStart},${aCount} +${bStart},${bCount} @@\n${lines}`
}

/**
 * A unified diff of `yours` against `theirs`, with three lines of context, or '' when they are
 * the same. A plain LCS over lines: source files are a few hundred lines at most.
 */
export function unifiedDiff(name, yours, theirs, label = 'new') {
  if (normalize(yours) === normalize(theirs)) return ''
  const edits = editsOf(yours === '' ? [] : linesOf(yours), linesOf(theirs))
  const hunks = hunksOf(edits).map(hunkText).join('')
  return `--- ${name} (yours)\n+++ ${name} (${label})\n${hunks}`
}

/** The registry's manifest, or an error that says how to build it. */
function readManifest(registryDir) {
  const file = join(registryDir, 'manifest.json')
  if (!existsSync(file)) {
    throw new Error(
      `The registry is not built (${file}). Run the "build" script of the CLI package.`,
    )
  }
  return JSON.parse(readFileSync(file, 'utf8'))
}

/** Whether a relative path leaves its folder. `..foo` is the name of a folder, so it does not. */
const isOutside = path => path === '..' || path.startsWith(`..${sep}`)

/** The JSON of a file of the app. The error names the file, because the user can correct it. */
function readJson(file) {
  const text = readFileSync(file, 'utf8')
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new SyntaxError(`${file} is not valid JSON: ${error.message}`, { cause: error })
  }
}

/** Stops the command: the message goes to stderr, and the exit code is 1. */
class Refusal extends Error {}

/** The names that a wrong name can mean: at most five. */
const namesNear = (name, known) =>
  known.filter(other => distance(other, name) <= 2 || other.includes(name)).slice(0, 5)

/** Stops on the first name that is not an item. */
function checkNames(names, { items, noun, command }) {
  for (const name of names) {
    if (Object.hasOwn(items, name)) continue
    const near = namesNear(name, Object.keys(items))
    const hint = near.length ? ` Did you mean: ${near.join(', ')}?` : ''
    throw new Refusal(
      `Unknown ${noun} "${name}".${hint}\nRun \`${command} list\` to see them all.\n`,
    )
  }
}

/** The items asked for and every item they import, in a stable order. */
function itemsToCopy(options, { manifest, help }) {
  if (!options.all && options.names.length === 0) {
    throw new Refusal(`Name a ${manifest.noun} to add, or pass --all.\n\n${help}`)
  }
  checkNames(options.names, manifest)
  const wanted = new Set()
  const visit = name => {
    if (wanted.has(name)) return
    wanted.add(name)
    manifest.items[name].registryDependencies.forEach(visit)
  }
  const asked = options.all ? Object.keys(manifest.items) : options.names
  asked.forEach(visit)
  return [...wanted]
}

/** Stops when the folder of the app does not exist, or is a file. */
function checkFolder(cwd) {
  if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Refusal(`${cwd} is not a folder. Give the folder of the app with --cwd.\n`)
  }
}

/**
 * The record of the copies in the app: their path, and the hash of each one. A record with no
 * path, such as `{}`, does not say where the copies are.
 */
function readRecord(cwd, manifest) {
  const file = join(cwd, manifest.config)
  const config = existsSync(file) ? readJson(file) : null
  const path = typeof config?.path === 'string' ? config.path : undefined
  return { file, exists: Boolean(config), path, files: config?.files ?? {} }
}

/** Stops when --path is not the folder that the record has. */
function checkMove(path, kept, manifest) {
  if (kept !== undefined && path && posix.normalize(path) !== posix.normalize(kept)) {
    throw new Refusal(
      `${manifest.config} keeps the copies in ${kept}. To move them, move the files and edit its "path".\n`,
    )
  }
}

/** Stops when the folder of the copies is not in the app. */
function checkInside(cwd, path) {
  if (isAbsolute(path) || isOutside(relative(cwd, resolve(cwd, path)))) {
    throw new Refusal(`The copies' path must be inside the app, relative to it: "${path}" isn't.\n`)
  }
}

/**
 * What add does with a file. `update`: the copy is what an earlier add wrote, untouched.
 * `overwrite`: it was edited.
 */
function statusOf(yours, theirs, recorded) {
  if (yours === null) return 'create'
  if (normalize(yours) === normalize(theirs)) return 'unchanged'
  return recorded === hash(yours) ? 'update' : 'overwrite'
}

/** A file of the registry and its copy in the app. */
function readCopy(file, { cwd, path, record, registryDir }) {
  const target = join(cwd, path, file)
  const theirs = readFileSync(join(registryDir, 'files', file), 'utf8')
  const yours = existsSync(target) ? readFileSync(target, 'utf8') : null
  const status = statusOf(yours, theirs, record.files[file])
  return { file, shown: posix.join(path, file), target, theirs, yours, status }
}

/** The npm packages that the app declares, with their ranges. */
function declaredPackages(cwd) {
  const file = join(cwd, 'package.json')
  const app = existsSync(file) ? readJson(file) : {}
  return { ...app.devDependencies, ...app.dependencies }
}

/** The npm packages: the missing ones, and a package of this repo when the app's range is older. */
function specsToInstall(items, declared, manifest) {
  const workspace = new Set(manifest.workspace ?? [])
  const isNeeded = name => {
    const have = declared[name]
    if (have === undefined) return true
    const ours = versionParts(manifest.dependencies[name])
    const theirs = versionParts(have)
    return workspace.has(name) && ours && theirs && older(theirs, ours)
  }
  const needed = new Set(items.flatMap(name => manifest.items[name].dependencies))
  return [...needed]
    .sort()
    .filter(isNeeded)
    .map(name => `${name}@${manifest.dependencies[name]}`)
}

/** A path picks one file, by its path or its name, as shadcn's `--diff button.tsx` does. */
function pick(files, arg) {
  if (arg === true) return files
  const want = arg.replace(/\\/g, '/').replace(/^\.\//, '')
  return files.filter(f => f.file === want || f.shown === want || basename(f.file) === want)
}

/** Stops when --diff or --view names a file that add does not copy. */
function checkPicked(files, { diff, view }) {
  for (const arg of [diff, view]) {
    if (!arg || arg === true || pick(files, arg).length > 0) continue
    const all = files.map(f => `  ${f.shown}\n`).join('')
    throw new Refusal(`${arg} isn't one of the files this adds:\n${all}`)
  }
}

/** Reads the app and the registry: everything that add does, before it does it. */
function planOf(options, context) {
  const { manifest, registryDir, stdout } = context
  const log = options.silent ? () => {} : stdout
  const cwd = resolve(context.cwd ?? process.cwd(), options.cwd ?? '.')
  const items = itemsToCopy(options, context)
  checkFolder(cwd)
  const record = readRecord(cwd, manifest)
  checkMove(options.path, record.path, manifest)
  const path = options.path ?? record.path ?? manifest.path
  checkInside(cwd, path)
  const names = new Set(items.flatMap(name => manifest.items[name].files))
  const files = [...names].map(file => readCopy(file, { cwd, path, record, registryDir }))
  const declared = declaredPackages(cwd)
  const specs = specsToInstall(items, declared, manifest)
  checkPicked(files, options)
  return { manifest, options, log, cwd, items, record, path, files, declared, specs }
}

function showFiles({ files, options, log }) {
  const chosen = pick(files, options.view)
  for (const f of chosen.slice(0, SHOWN)) log(`// ${f.shown}\n${f.theirs}\n`)
  if (options.view === true && chosen.length > SHOWN) {
    log(`… and ${chosen.length - SHOWN} more files.\n`)
  }
}

function showDiffs({ files, options, manifest, log }) {
  const chosen = pick(files, options.diff).filter(f => f.status !== 'unchanged')
  const shown = options.diff === true ? chosen.slice(0, SHOWN) : chosen
  for (const f of shown) log(unifiedDiff(f.shown, f.yours ?? '', f.theirs, manifest.version))
  if (shown.length < chosen.length) {
    log(`… and ${chosen.length - SHOWN} more changed files. Name one: --diff <file>.\n`)
  }
  if (chosen.length === 0) log('No changes.\n')
}

function showPlan({ manifest, items, files, record, specs, log }) {
  const line = (status, shown) => log(`  ${status.padEnd(9)}  ${shown}\n`)
  log(`${manifest.command} ${manifest.version}: add ${items.join(', ')}\n\n`)
  for (const f of files) line(f.status, f.shown)
  if (!record.exists) line('create', manifest.config)
  log(specs.length ? `\nWould install: ${specs.join(' ')}\n` : '\nNo npm packages to install.\n')
}

/** Whether add can write a file: it asks before it overwrites a copy that was edited. */
async function canWrite(f, options, { isTTY, confirm }) {
  if (f.status !== 'overwrite' || options.overwrite) return true
  if (!isTTY || options.yes) return false
  return confirm(`${f.shown} already exists and differs. Overwrite it?`)
}

/** Writes the files that are new or changed. Gives the files that it wrote, and those it kept. */
async function writeFiles({ files, options }, context) {
  const written = []
  const skipped = []
  for (const f of files) {
    if (f.status === 'unchanged') continue
    if (await canWrite(f, options, context)) {
      mkdirSync(dirname(f.target), { recursive: true })
      writeFileSync(f.target, f.theirs)
      written.push(f)
    } else skipped.push(f)
  }
  return { written, skipped }
}

/** Writes the record. A skipped file keeps its old one, so it still counts as edited next time. */
function writeRecord({ files, path, record }, skipped) {
  const hashes = { ...record.files }
  for (const f of files) if (!skipped.includes(f)) hashes[f.file] = hash(f.theirs)
  const sorted = Object.fromEntries(Object.entries(hashes).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(record.file, `${JSON.stringify({ path, files: sorted }, null, 2)}\n`)
}

function reportFiles(written, skipped, log) {
  for (const f of written) log(`${f.status === 'create' ? 'Created' : 'Updated'} ${f.shown}\n`)
  if (skipped.length) {
    const count = `${skipped.length} changed file${skipped.length === 1 ? '' : 's'}`
    log(`\nSkipped ${count} (yours are kept):\n`)
    for (const f of skipped) log(`  ${f.shown}\n`)
    log('Compare with --diff <file>, then take this version with --overwrite.\n')
  } else if (written.length === 0) log('Everything is up to date.\n')
}

/** The notes of the registry for these items, and the note on TypeScript. */
function showNotes({ manifest, items, files, declared, log }) {
  const applies = ({ unless, items: only }) =>
    !(unless !== undefined && declared[unless]) &&
    (only === undefined || only.some(name => items.includes(name)))
  for (const note of manifest.notes ?? []) if (applies(note)) log(`\n${note.text}\n`)
  if (!declared.typescript && files.some(f => TYPESCRIPT.test(f.file))) {
    log(
      '\nThe copies are TypeScript. Your app needs TypeScript to build them. An Ember app also ' +
        'needs @babel/plugin-transform-typescript in its Babel config.\n',
    )
  }
}

/** Copies the files, installs the packages, and says what it did. */
async function copyFiles(plan, context) {
  const { cwd, specs, log } = plan
  const { written, skipped } = await writeFiles(plan, context)
  writeRecord(plan, skipped)
  reportFiles(written, skipped, log)
  if (specs.length) {
    const { install } = context
    const pm = packageManager(cwd)
    log(`\nInstalling ${specs.join(' ')} with ${pm}…\n`)
    install(pm, specs, cwd)
  }
  showNotes(plan)
}

async function add(options, context) {
  const plan = planOf(options, context)
  if (options.view) showFiles(plan)
  else if (options.diff) showDiffs(plan)
  else if (options.dryRun) showPlan(plan)
  else await copyFiles(plan, context)
  return 0
}

/** The options of `add` and `list`. An error in them shows the usage. */
function readOptions(argv, help) {
  try {
    return parse(argv)
  } catch (error) {
    throw new Refusal(`${error.message}\n\n${help}`)
  }
}

/** Runs one command with its options, and resolves to the exit code. */
async function runCommand(command, options, context) {
  const { manifest, help, stdout } = context
  if (!command || options.help) {
    stdout(help)
    return command ? 0 : 1
  }
  if (command === 'add') return add(options, context)
  if (command !== 'list') throw new Refusal(`Unknown command "${command}".\n\n${help}`)
  stdout(`${Object.keys(manifest.items).join('\n')}\n`)
  return 0
}

/** Shows the usage or the version, or runs the command. Resolves to the exit code. */
async function start(command, rest, context) {
  const { manifest, help, stdout } = context
  if (['--help', '-h', 'help'].includes(command)) stdout(help)
  else if (['--version', '-v'].includes(command)) stdout(`${manifest.version}\n`)
  else return runCommand(command, readOptions(rest, help), context)
  return 0
}

/** The terminal: from `io`, or of this process. */
function terminalOf({
  isTTY = Boolean(process.stdin.isTTY && process.stdout.isTTY),
  stdout = text => process.stdout.write(text),
  stderr = text => process.stderr.write(text),
}) {
  return { isTTY, stdout, stderr }
}

/**
 * Runs the CLI. Everything it touches outside the app's folder comes in through `io`, so the
 * tests can drive it: where the registry is, the terminal, the prompt and the installer.
 * Resolves to the exit code.
 */
export async function run(argv, io = {}) {
  const { registryDir = REGISTRY, confirm = defaultConfirm, install = defaultInstall } = io
  const { isTTY, stdout, stderr } = terminalOf(io)
  const [command, ...rest] = argv
  const manifest = readManifest(registryDir)
  const help = usage(manifest)
  try {
    const context = { manifest, help, registryDir, cwd: io.cwd, isTTY, stdout, confirm, install }
    return await start(command, rest, context)
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    stderr(error.message)
    return 1
  }
}
