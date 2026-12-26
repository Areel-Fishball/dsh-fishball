/**
 * An outside engine's program, run through DSH's subprocess service, which owns the whole process tree and hides windows.
 * Fishball looks only at the path in its settings, then at PATH; it downloads nothing. A program sees a short list of this
 * DSH's environment (PROGRAM.environment) plus the names its engine adds, and nothing else.
 *
 * An app opened from the Finder or a desktop has a bare PATH, without the folders the owner's shell adds. So a program that is
 * not on this DSH's PATH is looked for on the login shell's, asked for once; the programs then run with that PATH too.
 */
import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { MISUSE, NOT_READY, PROGRAM, RECORD } from './constants.js'
import { cutToBytes } from './support.js'

/** `process.env` with everything not on the list taken away: DSH removes a name whose value is undefined. */
export function environmentFor(names, env = process.env) {
  const allowed = new Set([...PROGRAM.environment, ...names])
  return Object.fromEntries(Object.entries(env).map(([name, value]) => [name, allowed.has(name) ? value : undefined]))
}

const numbers = (version) => PROGRAM.versionPattern.exec(version)?.slice(1).map(Number)
/** Whether `version` is at least `minimum`, by its three numbers. */
function isAtLeast(version, minimum) {
  const [have, need] = [numbers(version), numbers(minimum)]
  const at = need.findIndex((part, index) => part !== have[index])
  return at < 0 || have[at] > need[at]
}

/**
 * @param ctx - the row's context (DSH's `subprocess` service)
 * @returns `{find, spawn, output, gitSettings, endLeftover}`
 */
export function createPrograms(ctx) {
  /** path → `{stamp, version}`: a program is asked for its version again only when its file changed. */
  const versions = new Map()
  const service = () => ctx.get(PROGRAM.service)
  /** The wider PATH once it was needed, and the one asking for it. */
  let path
  let asking

  const withPath = (environment) => (path === undefined ? environment : { ...environment, PATH: path })

  /** What a short-lived program writes, whatever its exit code. */
  async function output(argv, { environment, waitMs, maxBytes }) {
    const run = service().spawn({
      argv, cwd: homedir(), env: withPath(environment), graceMs: PROGRAM.graceMs, signal: AbortSignal.timeout(waitMs),
      stdio: { stdin: 'ignore', stdout: { maxBytes }, stderr: { maxBytes: PROGRAM.stderrBytes } },
    })
    await run.done
    return run.collected.stdout?.readFrom(0).text ?? ''
  }

  async function widerPath() {
    const { shell } = PROGRAM
    const name = process.env.SHELL || (process.platform === 'darwin' ? shell.mac : shell.other)
    const told = await output([name, ...shell.arguments, shell.command], { environment: environmentFor([]), waitMs: shell.waitMs, maxBytes: shell.maxBytes }).catch(() => '')
    const parts = [process.env.PATH, shell.answer.exec(told)?.[1], ...shell.folders.home.map((folder) => join(homedir(), folder)), ...shell.folders.system]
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

  async function versionOf(program, environment) {
    const file = await stat(program)
    const stamp = `${file.mtimeMs}:${file.size}`
    const known = versions.get(program)
    if (known?.stamp === stamp) return known.version
    const version = numbers(await output([program, PROGRAM.versionArgument], { environment, waitMs: PROGRAM.versionWaitMs, maxBytes: PROGRAM.versionBytes }))?.join('.')
    if (version !== undefined) versions.set(program, { stamp, version })
    return version
  }

  /** `[{pid, group}]` of the processes whose command line holds every one of `marks`. */
  async function processesWith(marks) {
    const { list } = PROGRAM
    const listed = await output(list.command[process.platform] ?? list.command.other, { environment: environmentFor([]), waitMs: list.waitMs, maxBytes: list.maxBytes })
    return listed.split('\n').filter((line) => marks.every((mark) => line.includes(mark))).map((line) => list.line.exec(line)).filter(Boolean)
      .map(([, pid, group]) => ({ pid: Number(pid), group: Number(group) }))
  }

  return Object.freeze({
    output,
    /** `[{key, value}]` of what the folder's own git configuration sets, included files too, by listing it, which runs nothing; none without git. */
    async gitSettings(cwd) {
      const { git } = PROGRAM
      let program
      try { program = await resolve(git.command) } catch { return [] }
      const listed = await output([program, '-C', cwd, ...git.arguments], { environment: environmentFor([]), waitMs: git.waitMs, maxBytes: git.maxBytes })
      if (Buffer.byteLength(listed) >= git.maxBytes) throw new Error(MISUSE.gitTooLong)
      const fields = listed.split('\0')
      return fields.flatMap((scope, at) => {
        if (at % 2 !== 0 || !git.scopes.includes(scope)) return []
        const [key, ...value] = fields[at + 1].split('\n')
        return [{ key, value: value.join('\n') }]
      })
    },
    /** Ends the programs that an earlier DSH left behind, found by the words of their command line that are theirs alone. */
    async endLeftover(marks) {
      const left = await processesWith(marks)
      if (process.platform === 'win32') {
        for (const { pid } of left) await output(PROGRAM.list.end(pid), { environment: environmentFor([]), waitMs: PROGRAM.list.waitMs, maxBytes: PROGRAM.versionBytes })
        return
      }
      // DSH starts each program at the head of its own process group.
      const send = (signal) => {
        for (const { pid, group } of left) try { process.kill(pid === group ? -group : pid, signal) } catch { /* Gone. */ }
      }
      if (left.length === 0) return
      send('SIGTERM')
      const until = Date.now() + PROGRAM.graceMs
      while (Date.now() < until && (await processesWith(marks)).length > 0) await delay(PROGRAM.list.everyMs)
      send('SIGKILL')
    },
    /**
     * @param engine - `{command, minimum, environment}`: the program's bare name, its oldest version, the names it adds
     * @param own - the owner's own path, if set
     * @returns `{program}`, or `{reason}` (NOT_READY) when it is not there or too old
     */
    async find({ command, minimum, environment }, own) {
      let program
      let version
      try {
        program = await resolve(own === undefined || own.trim() === '' ? command : own.trim())
        version = await versionOf(program, environmentFor(environment))
      } catch { return { reason: NOT_READY.notInstalled } }
      return version !== undefined && isAtLeast(version, minimum) ? { program } : { reason: NOT_READY.tooOld }
    },
    /** @returns `{stdin, stdout, stderrTail(), done, end()}`; `end()` ends the whole tree and resolves once it is gone. */
    spawn(argv, { cwd, environment }) {
      const run = service().spawn({ argv, cwd, env: withPath(environment), graceMs: PROGRAM.graceMs, stdio: { stdin: 'pipe', stdout: 'pipe', stderr: { maxBytes: PROGRAM.stderrBytes } } })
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
