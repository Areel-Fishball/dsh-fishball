/**
 * One Git worktree per name and repository, for everything that works under that name (Fishball: a task's working sessions).
 * This file is the same, byte for byte, in dsh-agent-connector (src/domain/worktree.js) and fishball-core
 * (src/engines/worktree.js), whose test compares the two: change it here first. It uses Node and Git alone.
 *
 * Nothing is stored beside the repository. The worktree is found again by its place, `.agents/worktrees/<name>` in the
 * repository's main checkout (the pool DSH's own worktrees use), its work is on the branch `fishball/<name>`, and the branch it
 * goes back to is that branch's upstream, as Git writes it for `git branch --track`.
 *
 * Git runs no program that the repository itself names: no hook, no file monitor, no filter, merge or signing program, no clean-up.
 * Whoever works in a checkout can write its settings, and this runs outside any sandbox. So files of Git LFS stay pointers, and a change
 * to a file with a filter is never committed or brought back here.
 *
 * No work is lost: what is not committed is committed to the worktree's branch before its folder goes, and the branch goes only
 * once all of it is in the branch it came from. What Git ignores is in no commit, so a folder that holds more of it than an
 * install brings back (`WORKTREE.installed`) stays.
 */
import { execFile } from 'node:child_process'
import { lstat, mkdir, realpath, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

export const WORKTREE = Object.freeze({
  /** What a name may be: one folder and the end of a branch's name. */
  name: /^[A-Za-z0-9](?:[A-Za-z0-9_-]{0,79})$/,
  pool: Object.freeze(['.agents', 'worktrees']),
  branchPrefix: 'fishball/',
  /** Why work was not brought back: it is all on the branch then, but for `switched`, `unresolved`, `embedded` and `uncommitted`, where the folder stays too. */
  kept: Object.freeze({
    /** The worktree is on another branch, or in the middle of a rebase. */
    switched: 'switched',
    /** It holds a merge that was not resolved. */
    unresolved: 'unresolved',
    /** It holds a repository of its own, which a commit would not take in. */
    embedded: 'embedded',
    /** The commit failed: no name and address for commits, or a file with a filter. */
    uncommitted: 'uncommitted',
    /** It was made from no branch, or that branch is gone. */
    noBranch: 'no-branch',
    conflict: 'conflict',
    /** The checkout that has the branch open has changes of its own in the same files, or is in the middle of something. */
    checkout: 'checkout',
    /** A file with a filter (Git LFS) changed. */
    filter: 'filter',
    failed: 'failed',
  }),
  state: Object.freeze({ merged: 'merged', nothing: 'nothing', kept: 'kept', gone: 'gone' }),
  timeoutMs: 5 * 60_000,
  /** Another process may be at the same worktree: how often a step is tried again, and after how long. */
  retry: Object.freeze({ times: 20, afterMs: 250 }),
  outputBytes: 64 * 1024 * 1024,
  messageChars: 300,
  /** Ignored folders that an install or a run makes again: they alone keep no folder. */
  installed: Object.freeze(['node_modules', '.venv', 'venv', '__pycache__', '.DS_Store']),
  /** How many of the ignored files that keep a folder are named. */
  leftNames: 10,
  text: Object.freeze({
    name: 'not a name for a worktree',
    tooOld: 'this Git is older than 2.31',
    elsewhere: 'the repository keeps its files in another folder (core.worktree)',
    linked: (path) => `${path} is a link, so no worktree is made there`,
    failed: (reason) => `Git could not do it: ${reason}`,
  }),
})
const { kept: KEPT, state: STATE } = WORKTREE

/** Why no worktree could be made or closed; `message` may hold Git's own first line. */
export class WorktreeError extends Error {}

const HEADS = 'refs/heads/'
const FIXED = Object.freeze(['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'commit.gpgSign=false', '-c', 'merge.autoStash=false', '-c', 'merge.verifySignatures=false', '-c', 'submodule.recurse=false', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false'])
/** A program of the repository's settings, or its own options for a merge, by the key that names it, and what stands in its place. */
const NAMED = '^(filter|merge|hook|branch)\\.'
const PROGRAMS = Object.freeze([
  Object.freeze({ key: /^filter\.(.*)\.(?:clean|smudge|process|required)$/, as: (driver) => [[`filter.${driver}.clean`, ''], [`filter.${driver}.smudge`, ''], [`filter.${driver}.process`, ''], [`filter.${driver}.required`, 'false']] }),
  Object.freeze({ key: /^merge\.(.*)\.driver$/, as: (driver) => [[`merge.${driver}.driver`, 'false']] }),
  Object.freeze({ key: /^hook\.(.*)\.(?:command|event)$/, as: (hook) => [[`hook.${hook}.enabled`, 'false']] }),
  Object.freeze({ key: /^branch\.(.*)\.mergeoptions$/, as: (branch) => [[`branch.${branch}.mergeoptions`, '--quiet']] }),
])

/** Git in `cwd`: `{code, out, reason}`; it rejects only when Git could not run or did not end. */
function execute(cwd, args, environment, input = '') {
  // A variable of this process must not point Git at another repository or its settings.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_')))
  return new Promise((done, fail) => {
    const child = execFile('git', [...FIXED, ...args], {
      cwd, env: { ...env, GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_EDITOR: 'true', LC_ALL: 'C', ...environment },
      timeout: WORKTREE.timeoutMs, maxBuffer: WORKTREE.outputBytes, windowsHide: true,
    }, (error, out, err) => {
      if (error !== null && !Number.isInteger(error.code)) { fail(new WorktreeError(WORKTREE.text.failed(error.code ?? error.signal ?? error.message))); return }
      const lines = err.split('\n').map((line) => line.trim()).filter(Boolean)
      const reason = (lines.find((line) => /^(?:fatal|error):/.test(line)) ?? lines[0] ?? `exit ${error?.code}`).slice(0, WORKTREE.messageChars)
      done({ code: error?.code ?? 0, out, reason })
    })
    // A Git that reads none of it may end first.
    child.stdin?.on('error', () => {}).end(input)
  })
}

/**
 * Git in `cwd` without the repository's own programs. A setting can hold in one checkout or on one branch alone, so a command that
 * also works in another checkout names that in `others`. `ask` answers `{code, out, reason}`, `tell` its output or throws, `filters` whether one of the files has a filter.
 */
async function gitIn(cwd, ...others) {
  const names = []
  for (const place of [cwd, ...others]) names.push(...(await execute(place, ['config', '--null', '--name-only', '--get-regexp', NAMED])).out.split('\0'))
  const replaced = new Map(names.flatMap((name) => PROGRAMS.flatMap(({ key, as }) => { const found = key.exec(name); return found === null ? [] : as(found[1]) })))
  const environment = { GIT_CONFIG_COUNT: String(replaced.size) }
  ;[...replaced].forEach(([key, value], index) => { environment[`GIT_CONFIG_KEY_${index}`] = key; environment[`GIT_CONFIG_VALUE_${index}`] = value })
  const ask = (...args) => execute(cwd, args, environment)
  const [first] = replaced
  // An older Git does not read those variables, and would run the programs.
  if (first !== undefined && (await ask('config', '--get', first[0])).out.trim() !== first[1]) throw new WorktreeError(WORKTREE.text.tooOld)
  return Object.freeze({
    ask,
    async filters(paths) {
      const { code, out, reason } = await execute(cwd, ['check-attr', '-z', '--stdin', 'filter'], environment, paths.map((path) => path + '\0').join(''))
      if (code !== 0) throw new WorktreeError(WORKTREE.text.failed(reason))
      return out.split('\0').some((value, index) => index % 3 === 2 && !['unspecified', 'unset'].includes(value))
    },
    async tell(...args) {
      const { code, out, reason } = await ask(...args)
      if (code !== 0) throw new WorktreeError(WORKTREE.text.failed(reason))
      return out
    },
    is: async (...args) => (await ask(...args)).code === 0,
  })
}

const there = (path) => lstat(path).catch(() => undefined)
/** The checkout that holds `folder`: the nearest folder upwards with a `.git`. Git is not asked, so a computer without it can still work in any other folder. */
async function checkoutOf(folder) {
  if (await there(join(folder, '.git')) !== undefined) return folder
  return dirname(folder) === folder ? undefined : checkoutOf(dirname(folder))
}

/** The repository's checkouts, its main one first: `{path, branch?, bare}`. */
async function checkoutsOf(git) {
  const blocks = (await git.tell('worktree', 'list', '--porcelain')).split('\n\n').map((block) => block.split('\n')).filter(([first]) => first?.startsWith('worktree '))
  return blocks.map((lines) => ({
    path: resolve(lines[0].slice('worktree '.length)), bare: lines.includes('bare'),
    branch: lines.find((line) => line.startsWith('branch '))?.slice('branch '.length),
  }))
}
const isOwn = (name) => ({ path }) => basename(path) === name && WORKTREE.pool.every((folder, index, all) => path.split(sep).at(index - all.length - 1) === folder)
const isCheckout = async (path) => await there(join(path, '.git')) !== undefined
/** Git in the checkout `path`, whose files are there and not where a setting (core.worktree) says. */
async function gitAt(path) {
  const git = await gitIn(path)
  if (await realpath((await git.tell('rev-parse', '--show-toplevel')).trim()) !== await realpath(path)) throw new WorktreeError(WORKTREE.text.elsewhere)
  return git
}
/** `step`, again and again while it fails, for as long as another process may be at the same thing. */
async function patiently(step) {
  for (let left = WORKTREE.retry.times; ; left -= 1) {
    try { return await step() } catch (error) { if (left === 0) throw error }
    await pause(WORKTREE.retry.afterMs)
  }
}
/** Writes the files of a new worktree. It has no index until they are all there, so one that was broken off is finished here. */
async function fill(path) {
  const git = await gitAt(path)
  const isEmpty = async () => await there(resolve(path, (await git.tell('rev-parse', '--git-path', 'index')).trim())) === undefined
  if (await isEmpty()) await patiently(async () => { if (await isEmpty()) await git.tell('reset', '--quiet', '--hard') })
  return git
}

const lanes = new Map()
/** One after another for one repository: two sessions of a name that start at once get the one worktree. */
function alone(key, task) {
  const run = (lanes.get(key) ?? Promise.resolve()).then(task)
  const tail = run.then(() => {}, () => {})
  lanes.set(key, tail)
  void tail.then(() => { if (lanes.get(key) === tail) lanes.delete(key) })
  return run
}

async function poolIn(main) {
  let pool = main
  for (const folder of WORKTREE.pool) {
    pool = join(pool, folder)
    if ((await there(pool))?.isSymbolicLink()) throw new WorktreeError(WORKTREE.text.linked(pool))
    await mkdir(pool, { recursive: true })
  }
  // The pool hides itself from the checkout's `git status`.
  await writeFile(join(pool, '.gitignore'), '*\n', { flag: 'wx' }).catch((error) => { if (error.code !== 'EEXIST') throw error })
  return pool
}

/**
 * The worktree `name` of the repository that `folder` belongs to, made when it is not there.
 * @param {string} folder an existing directory
 * @returns {Promise<undefined | {repository: string, path: string, folder: string, branch: string, from: string | null, created: boolean, uncommitted: number}>}
 *   undefined where the repository holds nothing of `folder` (no repository, no commit yet, a folder it ignores or does not know): there is
 *   nothing to branch from. `folder`: the same folder in the worktree; `from`: the branch its work goes back to, null when it was made
 *   from none; `uncommitted`: changes in the named checkout that are in no commit, and so not in the worktree.
 * @throws {WorktreeError} a repository in which none can be made
 */
export async function openWorktree(folder, name) {
  if (!WORKTREE.name.test(name)) throw new WorktreeError(WORKTREE.text.name)
  const place = await realpath(folder)
  const checkout = await checkoutOf(place)
  if (checkout === undefined) return undefined
  const git = await gitIn(checkout)
  const [top, own, common] = (await git.tell('rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir')).split('\n').map((path) => resolve(checkout, path))
  const within = relative(await realpath(top), place)
  if (within.split(sep)[0] === '..') throw new WorktreeError(WORKTREE.text.elsewhere)
  if (!await git.is('rev-parse', '--quiet', '--verify', within === '' ? 'HEAD^{commit}' : `HEAD:${within.split(sep).join('/')}`)) return undefined
  return alone(await realpath(common), async () => {
    const uncommitted = (await git.tell('--no-optional-locks', 'status', '--porcelain', '-z', '--no-renames')).split('\0').filter(Boolean).length
    const branch = WORKTREE.branchPrefix + name
    const answer = async (path, repository, created) => {
      const inside = join(path, within)
      const upstream = (await git.ask('for-each-ref', '--format=%(upstream)', HEADS + branch)).out.trim()
      return Object.freeze({
        repository, path, folder: (await there(inside))?.isDirectory() ? inside : path, branch,
        from: upstream.startsWith(HEADS) ? upstream.slice(HEADS.length) : null, created, uncommitted,
      })
    }
    const all = await checkoutsOf(git)
    const found = all.find(isOwn(name))
    // The main checkout, where it is one: a pool in a linked checkout would go with it.
    const main = own === common || all[0].bare || !await isCheckout(all[0].path) ? top : all[0].path
    const path = found?.path ?? join(await poolIn(main), name)
    if ((await there(path))?.isSymbolicLink()) throw new WorktreeError(WORKTREE.text.linked(path))
    if (found !== undefined && await isCheckout(path)) { await fill(path); return answer(path, main, false) }
    const from = (await git.ask('symbolic-ref', '--quiet', 'HEAD')).out.trim()
    const isNew = !await git.is('show-ref', '--verify', '--quiet', HEADS + branch) && await git.is('branch', '--no-track', branch, 'HEAD')
    let created = false
    try {
      if (isNew && from.startsWith(HEADS)) {
        await patiently(() => git.tell('config', `branch.${branch}.remote`, '.'))
        await patiently(() => git.tell('config', `branch.${branch}.merge`, from))
      }
      await patiently(async () => {
        if (await isCheckout(path)) return
        // Its folder is gone but Git still lists it: only then is it taken over.
        await git.tell('worktree', 'add', '--no-checkout', ...(found === undefined ? [] : ['--force']), path, branch)
        created = true
      })
      await fill(path)
    } catch (error) {
      // Nobody has it yet, and the next start must begin at the commit that is then the checkout's.
      if (created) await git.ask('worktree', 'remove', '--force', path)
      if (isNew) await git.ask('branch', '-D', branch)
      throw error
    }
    return answer(path, main, created)
  })
}

/** Commits what the worktree holds beyond its branch: undefined when nothing is left uncommitted, else why (`KEPT`). */
async function commitRest(git, message) {
  if ((await git.tell('ls-files', '--unmerged', '-z')) !== '') return KEPT.unresolved
  const changes = (await git.tell('status', '--porcelain', '-z', '--no-renames', '--untracked-files=all')).split('\0').filter(Boolean)
  if (changes.length === 0) return undefined
  // Git lists an untracked folder by itself only when it is a repository.
  if (changes.some((line) => line.startsWith('??') && line.endsWith('/'))) return KEPT.embedded
  if (await git.filters(changes.map((line) => line.slice(3)))) return KEPT.uncommitted
  const done = await git.is('add', '--all') && await git.is('commit', '--quiet', '-m', message)
  return done ? undefined : KEPT.uncommitted
}

/** The repositories inside the worktree `path` that it commits as a link (submodules, or one added by `git add`): `{at, commit}`. */
async function linksIn(git, path) {
  const links = (await git.tell('ls-files', '--stage', '-z')).split('\0').filter((line) => line.startsWith('160000 ')).map((line) => ({ at: line.slice(line.indexOf('\t') + 1), commit: line.split(' ')[1] }))
  const held = await Promise.all(links.map(({ at }) => isCheckout(join(path, at))))
  return links.filter((_, index) => held[index])
}

/**
 * Brings `branch` into the branch `into` (both full names), on this computer only: undefined when it is there, else why not.
 * The merge itself is done in the worktree, so a conflict never touches a checkout of the owner's; theirs only moves forward.
 */
async function bringBack({ git, worktree, branch, into, all, message }) {
  const at = async (ref) => (await git.tell('rev-parse', '--verify', ref + '^{commit}')).trim()
  const before = await at(into)
  let after = await at(branch)
  if (!await git.is('merge-base', '--is-ancestor', before, after)) {
    await worktree.tell('checkout', '--quiet', '--detach', before)
    try {
      if (!await worktree.is('merge', '--quiet', '--no-ff', '-m', message, after)) {
        const isConflict = (await worktree.tell('ls-files', '--unmerged', '-z')) !== ''
        await worktree.ask('merge', '--abort')
        return isConflict ? KEPT.conflict : KEPT.failed
      }
      after = (await worktree.tell('rev-parse', 'HEAD')).trim()
    } finally { await worktree.ask('checkout', '--quiet', branch.slice(HEADS.length)) }
  }
  let open
  for (const checkout of all) if (checkout.branch === into && await isCheckout(checkout.path)) open = checkout
  if (open === undefined) return await git.is('update-ref', into, after, before) ? undefined : KEPT.failed
  const theirs = await gitAt(open.path)
  if (await theirs.filters((await git.tell('diff', '--name-only', '--no-renames', '-z', before, after)).split('\0').filter(Boolean))) return KEPT.filter
  return await theirs.is('merge', '--quiet', '--ff-only', '--no-squash', '--no-autostash', '--no-overwrite-ignore', after) ? undefined : KEPT.checkout
}

/** What the worktree holds that no commit does, because Git ignores it, beside what an install brings back; undefined when Git cannot tell. */
async function ignoredIn(worktree) {
  const { code, out } = await worktree.ask('status', '--porcelain', '-z', '--no-renames', '--ignored=matching')
  if (code !== 0) return undefined
  return out.split('\0').filter((line) => line.startsWith('!! ')).map((line) => line.slice(3)).filter((path) => !WORKTREE.installed.includes(path.replace(/\/$/, '').split('/').at(-1)))
}

/**
 * Removes the worktree's folder, whose changes are all committed; not while a repository or an ignored file of its own is in it.
 * `worktree`: Git there, undefined when the folder is gone. Answers `{removed, left?}`, `left` the ignored files that keep it.
 */
async function removeFolder(repository, path, { worktree, links }) {
  const ignored = worktree === undefined ? [] : await ignoredIn(worktree)
  if (ignored === undefined) return { removed: false }
  if (ignored.length > 0) return { removed: false, left: Object.freeze({ names: Object.freeze(ignored.slice(0, WORKTREE.leftNames)), more: Math.max(0, ignored.length - WORKTREE.leftNames) }) }
  if (links.length > 0) return { removed: false }
  const git = await gitIn(repository, ...(worktree === undefined ? [] : [path]))
  // Git takes none with a submodule without force, also when the submodule's folder is empty.
  return { removed: await git.is('worktree', 'remove', path) || (worktree !== undefined && (await worktree.ask('status', '--porcelain')).out === '' && await git.is('worktree', 'remove', '--force', path)) }
}

/**
 * Ends the worktree `name`: what is uncommitted is committed to its branch, its work goes into the branch it came from (only with
 * `merge`), its folder is removed, and so is its branch once all of it is in the other one. One ended without `merge` can be ended
 * again with it.
 * @param {{repository: string, name: string, merge: boolean, message: string}} close `repository`: as `openWorktree` answered it
 * @returns {Promise<{state: string, reason?: string, branch?: string, into?: string, path?: string, left?: {names: string[], more: number}}>} `state` (`WORKTREE.state`): `merged`; `nothing`, it
 *   held no work of its own; `kept`, its work is on `branch` and not in `into`, with the `reason` when a merge was asked for; `gone`, there
 *   is no such worktree. `branch` and `path` name what is still there; `left`: what keeps the folder, files that Git ignores
 *   (a folder ends with `/`), the first of them and how many more.
 * @throws {WorktreeError} the repository cannot be read
 */
export async function closeWorktree({ repository, name, merge, message }) {
  if (!WORKTREE.name.test(name)) throw new WorktreeError(WORKTREE.text.name)
  const git = await gitIn(repository).catch((error) => { throw error instanceof WorktreeError ? error : new WorktreeError(WORKTREE.text.failed(error.code)) })
  const common = resolve(repository, (await git.tell('rev-parse', '--git-common-dir')).trim())
  return alone(await realpath(common), async () => {
    const short = WORKTREE.branchPrefix + name
    const branch = HEADS + short
    const all = await checkoutsOf(git)
    const own = all.find(isOwn(name))
    let open = own !== undefined && await isCheckout(own.path)
    if (!await git.is('show-ref', '--verify', '--quiet', branch)) return Object.freeze(open ? { state: STATE.kept, reason: KEPT.switched, path: own.path } : { state: STATE.gone })
    const stays = (reason, more) => Object.freeze({ state: STATE.kept, ...(reason === undefined ? {} : { reason }), branch: short, ...more })
    const upstream = (await git.tell('for-each-ref', '--format=%(upstream)', branch)).trim()
    const into = upstream.startsWith(HEADS) && await git.is('show-ref', '--verify', '--quiet', upstream) ? upstream : undefined
    const isIn = () => git.is('merge-base', '--is-ancestor', branch, into ?? 'HEAD')
    let worktree
    let links = []
    let path = own?.path
    if (merge && !open && into !== undefined && !await isIn() && !await git.is('merge-base', '--is-ancestor', into, branch)) {
      // Ended before without a merge. Two branches are merged in the worktree, never in a checkout of the owner's, so it is made again.
      path ??= join(await poolIn(all[0].bare || !await isCheckout(all[0].path) ? repository : all[0].path), name)
      if ((await there(path))?.isSymbolicLink()) throw new WorktreeError(WORKTREE.text.linked(path))
      await git.tell('worktree', 'add', '--no-checkout', ...(own === undefined ? [] : ['--force']), path, short)
      open = true
    }
    if (open) {
      if (own !== undefined && own.branch !== branch) return stays(KEPT.switched, { path: own.path })
      worktree = await fill(path)
      const rest = await commitRest(worktree, message)
      if (rest !== undefined) return stays(rest, { path })
      links = await linksIn(worktree, path)
    }
    const had = !await isIn()
    /** A commit that only a repository inside the worktree holds: the other branch would point at nothing. */
    const isLoose = async ({ at, commit }) => (await git.ask('rev-parse', '--quiet', '--verify', `${into}:${at}`)).out.trim() !== commit
    let reason
    if (had && merge) {
      if (into === undefined) reason = KEPT.noBranch
      else if ((await Promise.all(links.map(isLoose))).includes(true)) reason = KEPT.embedded
      else reason = await bringBack({ git, worktree, branch, into, all, message: `Merge ${short}: ${message}` })
    }
    const { removed, left } = path === undefined ? { removed: true } : await removeFolder(repository, path, { worktree, links })
    const done = await isIn()
    if (done && removed) await git.ask('branch', '-D', short)
    const more = { ...(into === undefined ? {} : { into: into.slice(HEADS.length) }), ...(removed ? {} : { path }), ...(left === undefined ? {} : { left }) }
    if (!done) return stays(reason, more)
    return Object.freeze({ state: had ? STATE.merged : STATE.nothing, ...(removed ? {} : { branch: short }), ...more })
  })
}
