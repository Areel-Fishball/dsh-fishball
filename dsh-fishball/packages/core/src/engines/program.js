/**
 * An outside engine's program, run through DSH's subprocess service, which owns the whole process tree and hides windows.
 * Fishball looks only at the path in its settings, then at PATH; it downloads nothing. A program sees a short list of this
 * DSH's environment (PROGRAM.environment) plus the names its engine adds, and nothing else.
 *
 * An app opened from the Finder or a desktop has a bare PATH, without the folders the owner's shell adds. So a program that is
 * not on this DSH's PATH is looked for on the login shell's, asked for once; the programs then run with that PATH too.
 *
 * A Fishball run by an instance has a home of its own (its HOME is a private folder). The programs are the owner's and keep their
 * sign-in in the owner's home, so there they get the account's own home, name and shell instead.
 */
import { stat } from 'node:fs/promises'
import { homedir, userInfo } from 'node:os'
import { delimiter, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { MISUSE, NOT_READY, PROGRAM, RECORD } from './constants.js'
import { cutToBytes } from './support.js'

/** `process.env` with everything not on the list taken away: DSH removes a name whose value is undefined. Windows writes a name in any case (`Path`, `SYSTEMROOT`). */
export function environmentFor(names, env = process.env, platform = process.platform) {
  const written = (name) => (platform === 'win32' ? name.toUpperCase() : name)
  const allowed = new Set([...PROGRAM.environment, ...names].map(written))
  return Object.fromEntries(Object.entries(env).map(([name, value]) => [name, allowed.has(written(name)) ? value : undefined]))
}

/** `env` with the account's own home, name and shell in place of a private home's; as it is where the system does not tell them. */
export function ownersEnvironment(env = process.env) {
  let account
  try { account = userInfo() } catch { return env }
  const { homedir: home, username, shell } = account
  const { owner } = PROGRAM
  const own = { ...env, ...Object.fromEntries(owner.home.map((name) => [name, home])), ...Object.fromEntries(owner.name.map((name) => [name, username])), ...(shell ? { SHELL: shell } : {}) }
  for (const name of owner.dropped) delete own[name]
  return process.platform === 'win32' ? { ...own, ...Object.fromEntries(Object.entries(owner.windows).map(([name, folder]) => [name, join(home, folder)])) } : own
}

const numbers = (version) => PROGRAM.versionPattern.exec(version)?.slice(1).map(Number)
/** Whether `version` is at least `minimum`, by its three numbers. */
function isAtLeast(version, minimum) {
  const [have, need] = [numbers(version), numbers(minimum)]
  const at = need.findIndex((part, index) => part !== have[index])
  return at < 0 || have[at] > need[at]
}
/** The oldest version of `engine` that is used on this system: where versions are tried, the lowest one tried here, or undefined when none was. */
export const minimumOf = ({ minimum, tested }) => (tested === undefined ? minimum : tested[process.platform]?.toSorted((a, b) => (isAtLeast(a, b) ? 1 : -1))[0])

/**
 * @param ctx - the row's context (DSH's `subprocess` service)
 * @param options.isHosted - `() => boolean`: whether an instance runs this Fishball, with a home of its own
 * @returns `{environment, home, find, spawn, output, endLeftover}`
 */
export function createPrograms(ctx, { isHosted = () => false } = {}) {
  /** The environment the programs are the owner's in. */
  const base = () => (isHosted() ? ownersEnvironment() : process.env)
  const environment = (names) => {
    const own = base()
    // A name of this process that is not the owner's has to be named to be taken away.
    return { ...environmentFor([], Object.fromEntries(Object.keys(process.env).filter((name) => !Object.hasOwn(own, name)).map((name) => [name, undefined]))), ...environmentFor(names, own) }
  }
  const home = () => (isHosted() ? base().HOME ?? homedir() : homedir())

  /** path → `{stamp, version}`: a program is asked for its version again only when its file changed. */
  const versions = new Map()
  const service = () => ctx.get(PROGRAM.service)
  /** The wider PATH once it was needed, and the one asking for it. */
  let path
  let asking

  const withPath = (seen) => (path === undefined ? seen : { ...seen, PATH: path })

  /** What a short-lived program writes, whatever its exit code. */
  async function output(argv, { environment: seen, waitMs, maxBytes }) {
    const run = service().spawn({
      argv, cwd: home(), env: withPath(seen), graceMs: PROGRAM.graceMs, signal: AbortSignal.timeout(waitMs),
      stdio: { stdin: 'ignore', stdout: { maxBytes }, stderr: { maxBytes: PROGRAM.stderrBytes } },
    })
    await run.done
    return run.collected.stdout?.readFrom(0).text ?? ''
  }

  async function widerPath() {
    const { shell } = PROGRAM
    const name = base().SHELL || (process.platform === 'darwin' ? shell.mac : shell.other)
    const told = await output([name, ...shell.arguments, shell.command], { environment: environment([]), waitMs: shell.waitMs, maxBytes: shell.maxBytes }).catch(() => '')
    const parts = [process.env.PATH, shell.answer.exec(told)?.[1], ...shell.folders.home.map((folder) => join(home(), folder)), ...shell.folders.system]
    path = [...new Set(parts.filter(Boolean).flatMap((part) => part.split(delimiter)))].join(delimiter)
  }

  /** The program's own path: from this DSH's PATH, or else from the login shell's. */
  async function resolve(name) {
    try { return await service().resolveExecutable(name, path === undefined ? undefined : { ...process.env, PATH: path }) } catch (error) {
      if (path !== undefined || process.platform === 'win32') throw error
      await (asking ??= widerPath())
      return service().resolveExecutable(name, { ...process.env, PATH: path })
    }
  }

  async function versionOf(program, seen) {
    const file = await stat(program)
    const stamp = `${file.mtimeMs}:${file.size}`
    const known = versions.get(program)
    if (known?.stamp === stamp) return known.version
    const version = numbers(await output([program, PROGRAM.versionArgument], { environment: seen, waitMs: PROGRAM.versionWaitMs, maxBytes: PROGRAM.versionBytes }))?.join('.')
    if (version !== undefined) versions.set(program, { stamp, version })
    return version
  }

  /** `[{pid, group}]` of the processes whose command line holds every one of `marks`. */
  async function processesWith(marks) {
    const { list } = PROGRAM
    const listed = await output(list.command[process.platform] ?? list.command.other, { environment: environment([]), waitMs: list.waitMs, maxBytes: list.maxBytes })
    // This process itself is always among them: an empty answer is no answer.
    if (listed.trim() === '') throw new Error(MISUSE.notListed)
    return listed.split('\n').filter((line) => marks.every((mark) => line.includes(mark))).map((line) => list.line.exec(line)).filter(Boolean)
      .map(([, pid, group]) => ({ pid: Number(pid), group: Number(group) }))
  }

  return Object.freeze({
    /** What a program sees: PROGRAM.environment and `names`, of the owner's. */
    environment,
    /** The owner's home. */
    home,
    output,
    /** Ends the programs that an earlier DSH left behind, found by the words of their command line that are theirs alone. @returns whether none is left */
    async endLeftover(marks) {
      const left = await processesWith(marks)
      if (left.length === 0) return true
      if (process.platform === 'win32') {
        for (const { pid } of left) await output(PROGRAM.list.end(pid), { environment: environment([]), waitMs: PROGRAM.list.waitMs, maxBytes: PROGRAM.versionBytes })
        return (await processesWith(marks)).length === 0
      }
      // DSH starts each program at the head of its own process group.
      const send = (signal) => {
        for (const { pid, group } of left) try { process.kill(pid === group ? -group : pid, signal) } catch { /* Gone. */ }
      }
      const gone = async () => {
        for (const until = Date.now() + PROGRAM.graceMs; ;) {
          if ((await processesWith(marks)).length === 0) return true
          if (Date.now() >= until) return false
          await delay(PROGRAM.list.everyMs)
        }
      }
      send('SIGTERM')
      if (await gone()) return true
      send('SIGKILL')
      return gone()
    },
    /**
     * @param engine - `{command, minimum | tested, environment}`: the program's bare name, its oldest version, or the versions tried by system, the names it adds
     * @param own - the owner's own path, if set
     * @param fullAccess - whether it is to run without asking: then nothing it does rests on how a version asks, and a newer one than those tried may be used
     * @returns `{program, version, newer?}`, or `{reason, version?}` (NOT_READY) when it is not there, too old, never tried on this system, or newer and to be asked
     */
    async find(engine, own, fullAccess) {
      const { command, tested, environment: names } = engine
      const minimum = minimumOf(engine)
      let program
      let version
      try {
        program = await resolve(own === undefined || own.trim() === '' ? command : own.trim())
        version = await versionOf(program, environment(names))
      } catch { return { reason: NOT_READY.notInstalled } }
      if (minimum === undefined) return { reason: NOT_READY.untested, version }
      if (version === undefined || !isAtLeast(version, minimum)) return { reason: NOT_READY.tooOld, version }
      if (tested === undefined || tested[process.platform].includes(version)) return { program, version }
      return fullAccess ? { program, version, newer: true } : { reason: NOT_READY.newer, version }
    },
    /** @returns `{stdin, stdout, stderrTail(), done, end()}`; `end()` ends the whole tree and resolves once it is gone. */
    spawn(argv, { cwd, environment: seen }) {
      const run = service().spawn({ argv, cwd, env: withPath(seen), graceMs: PROGRAM.graceMs, stdio: { stdin: 'pipe', stdout: 'pipe', stderr: { maxBytes: PROGRAM.stderrBytes } } })
      return Object.freeze({
        stdin: run.stdin, stdout: run.stdout, done: run.done,
        stderrTail: () => cutToBytes(run.collected.stderr?.readFrom(0).text ?? '', PROGRAM.stderrBytes, RECORD.ellipsis),
        async end() {
          run.terminate()
          await run.waitForExit()
        },
      })
    },
  })
}
