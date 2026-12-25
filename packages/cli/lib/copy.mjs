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

/**
 * Runs the CLI. Everything it touches outside the app's folder comes in through `io`, so the
 * tests can drive it: where the registry is, the terminal, the prompt and the installer.
 * Resolves to the exit code.
 */
export async function run(argv, io = {}) {
  const {
    registryDir = REGISTRY,
    isTTY = Boolean(process.stdin.isTTY && process.stdout.isTTY),
    stdout = text => process.stdout.write(text),
    stderr = text => process.stderr.write(text),
    confirm = defaultConfirm,
    install = defaultInstall,
  } = io
  const [command, ...rest] = argv
  const manifest = readManifest(registryDir)
  const { noun } = manifest
  const USAGE = usage(manifest)
  if (['--help', '-h', 'help'].includes(command)) {
    stdout(USAGE)
    return 0
  }
  if (['--version', '-v'].includes(command)) {
    stdout(`${manifest.version}\n`)
    return 0
  }

  let options
  try {
    options = parse(rest)
  } catch (error) {
    stderr(`${error.message}\n\n${USAGE}`)
    return 1
  }
  if (!command || options.help) {
    stdout(USAGE)
    return command ? 0 : 1
  }

  const names = Object.keys(manifest.items)

  if (command === 'list') {
    stdout(`${names.join('\n')}\n`)
    return 0
  }
  if (command !== 'add') {
    stderr(`Unknown command "${command}".\n\n${USAGE}`)
    return 1
  }

  const log = options.silent ? () => {} : stdout
  const cwd = resolve(io.cwd ?? process.cwd(), options.cwd ?? '.')
  const preview = options.dryRun || options.diff || options.view

  if (!options.all && options.names.length === 0) {
    stderr(`Name a ${noun} to add, or pass --all.\n\n${USAGE}`)
    return 1
  }
  for (const name of options.names) {
    if (Object.hasOwn(manifest.items, name)) continue
    const near = names.filter(n => distance(n, name) <= 2 || n.includes(name)).slice(0, 5)
    stderr(`Unknown ${noun} "${name}".${near.length ? ` Did you mean: ${near.join(', ')}?` : ''}\n`)
    stderr(`Run \`${manifest.command} list\` to see them all.\n`)
    return 1
  }

  // The items asked for and every item they import, in a stable order.
  const wanted = new Set()
  const visit = name => {
    if (wanted.has(name)) return
    wanted.add(name)
    manifest.items[name].registryDependencies.forEach(visit)
  }
  ;(options.all ? names : options.names).forEach(visit)
  const items = [...wanted]

  if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) {
    stderr(`${cwd} is not a folder. Give the folder of the app with --cwd.\n`)
    return 1
  }
  const configFile = join(cwd, manifest.config)
  const config = existsSync(configFile) ? readJson(configFile) : null
  // A record with no path, such as `{}`, does not say where the copies are.
  const kept = typeof config?.path === 'string' ? config.path : undefined
  if (
    kept !== undefined &&
    options.path &&
    posix.normalize(options.path) !== posix.normalize(kept)
  ) {
    stderr(
      `${manifest.config} keeps the copies in ${kept}. To move them, move the files and edit its "path".\n`,
    )
    return 1
  }
  const path = options.path ?? kept ?? manifest.path
  const recorded = config?.files ?? {}
  if (isAbsolute(path) || isOutside(relative(cwd, resolve(cwd, path)))) {
    stderr(`The copies' path must be inside the app, relative to it: "${path}" isn't.\n`)
    return 1
  }

  const files = [...new Set(items.flatMap(name => manifest.items[name].files))].map(file => {
    const target = join(cwd, path, file)
    const theirs = readFileSync(join(registryDir, 'files', file), 'utf8')
    const yours = existsSync(target) ? readFileSync(target, 'utf8') : null
    // `update`: the copy is what an earlier add wrote, untouched. `overwrite`: it was edited.
    const status =
      yours === null
        ? 'create'
        : normalize(yours) === normalize(theirs)
          ? 'unchanged'
          : recorded[file] === hash(yours)
            ? 'update'
            : 'overwrite'
    return { file, shown: posix.join(path, file), target, theirs, yours, status }
  })

  // npm packages: the missing ones, and a package of this repo when the app's range is older.
  const packageFile = join(cwd, 'package.json')
  const app = existsSync(packageFile) ? readJson(packageFile) : {}
  const declared = { ...app.devDependencies, ...app.dependencies }
  const workspace = new Set(manifest.workspace ?? [])
  const needed = new Set(items.flatMap(name => manifest.items[name].dependencies))
  const specs = [...needed].sort().flatMap(name => {
    const range = manifest.dependencies[name]
    const have = declared[name]
    if (have === undefined) return [`${name}@${range}`]
    const ours = versionParts(range)
    const theirs = versionParts(have)
    return workspace.has(name) && ours && theirs && older(theirs, ours) ? [`${name}@${range}`] : []
  })

  // A path picks one file, by its path or its name, as shadcn's `--diff button.tsx` does.
  const picked = arg => {
    if (arg === true) return files
    const want = arg.replace(/\\/g, '/').replace(/^\.\//, '')
    return files.filter(f => f.file === want || f.shown === want || basename(f.file) === want)
  }
  for (const arg of [options.diff, options.view]) {
    if (arg && arg !== true && picked(arg).length === 0) {
      stderr(
        `${arg} isn't one of the files this adds:\n${files.map(f => `  ${f.shown}\n`).join('')}`,
      )
      return 1
    }
  }

  if (options.view) {
    const chosen = picked(options.view)
    for (const f of chosen.slice(0, SHOWN)) log(`// ${f.shown}\n${f.theirs}\n`)
    if (options.view === true && chosen.length > SHOWN)
      log(`… and ${chosen.length - SHOWN} more files.\n`)
    return 0
  }
  if (options.diff) {
    const chosen = picked(options.diff).filter(f => f.status !== 'unchanged')
    for (const f of chosen.slice(0, options.diff === true ? SHOWN : chosen.length)) {
      log(unifiedDiff(f.shown, f.yours ?? '', f.theirs, manifest.version))
    }
    if (options.diff === true && chosen.length > SHOWN) {
      log(`… and ${chosen.length - SHOWN} more changed files. Name one: --diff <file>.\n`)
    }
    if (chosen.length === 0) log('No changes.\n')
    return 0
  }
  if (preview) {
    log(`${manifest.command} ${manifest.version}: add ${items.join(', ')}\n\n`)
    for (const f of files) log(`  ${f.status.padEnd(9)}  ${f.shown}\n`)
    if (!config) log(`  ${'create'.padEnd(9)}  ${manifest.config}\n`)
    log(specs.length ? `\nWould install: ${specs.join(' ')}\n` : '\nNo npm packages to install.\n')
    return 0
  }

  const written = []
  const skipped = []
  for (const f of files) {
    if (f.status === 'unchanged') continue
    if (f.status === 'overwrite' && !options.overwrite) {
      const yes =
        isTTY &&
        !options.yes &&
        (await confirm(`${f.shown} already exists and differs. Overwrite it?`))
      if (!yes) {
        skipped.push(f)
        continue
      }
    }
    mkdirSync(dirname(f.target), { recursive: true })
    writeFileSync(f.target, f.theirs)
    written.push(f)
  }
  // A skipped file keeps its old record, so it still counts as edited next time.
  const record = { ...recorded }
  for (const f of files)
    if (f.status === 'unchanged' || written.includes(f)) record[f.file] = hash(f.theirs)
  const sorted = Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(configFile, `${JSON.stringify({ path, files: sorted }, null, 2)}\n`)

  for (const f of written) log(`${f.status === 'create' ? 'Created' : 'Updated'} ${f.shown}\n`)
  if (skipped.length) {
    log(
      `\nSkipped ${skipped.length} changed file${skipped.length === 1 ? '' : 's'} (yours are kept):\n`,
    )
    for (const f of skipped) log(`  ${f.shown}\n`)
    log('Compare with --diff <file>, then take this version with --overwrite.\n')
  }
  if (written.length === 0 && skipped.length === 0) log('Everything is up to date.\n')

  if (specs.length) {
    const pm = packageManager(cwd)
    log(`\nInstalling ${specs.join(' ')} with ${pm}…\n`)
    install(pm, specs, cwd)
  }
  for (const note of manifest.notes ?? []) {
    if (note.unless !== undefined && declared[note.unless]) continue
    if (note.items !== undefined && !note.items.some(name => wanted.has(name))) continue
    log(`\n${note.text}\n`)
  }
  if (!declared.typescript && files.some(f => TYPESCRIPT.test(f.file))) {
    log(
      '\nThe copies are TypeScript. Your app needs TypeScript to build them. An Ember app also ' +
        'needs @babel/plugin-transform-typescript in its Babel config.\n',
    )
  }
  return 0
}
