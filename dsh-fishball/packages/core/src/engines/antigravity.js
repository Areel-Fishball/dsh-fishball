/**
 * Antigravity as an engine: the owner's own `agy acp`, signed in by the owner. `agy acp` documents no settings for one run, and the
 * owner's rules hold in it too (antigravity.google/docs/ide/extensions/acp), so they are read here before each start and each turn,
 * and nothing else of Antigravity's is: a session is refused while they would let a call run without asking.
 *
 * - Rules: in the CLI's own settings.json, in the settings it shares with the app, and for each project it knows
 *   (/docs/settings: "combines them with the rules in the Project and Shared scopes"). Which project a folder belongs to is not
 *   documented, so every project's count.
 * - Hooks are commands that run beside any approval and may approve a call themselves; plugins bring hooks; a folder's own agents,
 *   workflows and MCP servers start programs (/docs/hooks, /docs/customization-discovery, /docs/workspace-trust). None can be
 *   switched off for one run, so a session is refused while a place they come from holds anything.
 *
 * What this rests on was seen with the real program of the versions in `tested`, against a stand-in for its model: in `accept-edits` it
 * edits the session's folder (and the system's temporary one) unasked, as the other agents do, and asks before every command, also
 * one that only reads, before a workflow script, and for its subagents under this conversation's own id; hooks, plugins and servers
 * that a turn writes take effect only from the next turn on, for its subagents too, so a look before each turn is enough; its own git
 * runs nothing that a folder's configuration names; rules count from all three places; its commands end with it.
 * With the owner's full access it runs with its own flag for that, and its rules decide nothing; the places above are still
 * looked at, as the versions tried have them.
 */
import { readdir, readFile, realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createAcpEngine } from './acp.js'
import { ENGINE, REQUEST } from './constants.js'
import { ArgumentRefusal, REFUSAL } from './support.js'

const ANTIGRAVITY = Object.freeze({
  /** The arguments that say what a command or a read does, and those beside them that change nothing of it (its own tool descriptions, 1.6.4). */
  plain: Object.freeze({ command: 'CommandLine', file: 'Path', notes: Object.freeze(['toolSummary', 'WaitMsBeforeAsync', 'NotificationTimeoutSeconds']) }),
  encoding: 'utf8', missing: 'ENOENT', mark: /^\uFEFF/,
  /** The CLI's own settings, those it shares with the app, and the folder of its projects' settings, in the owner's home. */
  settings: Object.freeze(['.gemini', 'antigravity-cli', 'settings.json']), shared: Object.freeze(['.gemini', 'config', 'config.json']),
  projects: Object.freeze(['.gemini', 'config', 'projects']), extension: '.json', allowList: 'allow',
  /** What acts beside the approvals: in the owner's folder, and in the session's folder and each above it, by every name such a folder may have. */
  own: Object.freeze({ folder: Object.freeze(['.gemini', 'config']), names: Object.freeze(['hooks.json', 'plugins', 'plugins.json']) }),
  project: Object.freeze({
    folders: Object.freeze(['.agents', '.agent', '_agents', '_agent']),
    names: Object.freeze(['hooks.json', 'plugins', 'plugins.json', 'mcp_config.json', 'agents', 'agents.json', 'workflows', 'workflows.json']),
    /** A repository's own configuration may name one more such folder, and variables for the programs. */
    config: Object.freeze(['.gemini', 'config.json']),
  }),
  /** The values of `toolPermission` in which every command asks; unset is the first. */
  asks: Object.freeze(['request-review', 'strict']),
  status: Object.freeze({ arguments: Object.freeze(['login', '--status']), yes: /^Signed in/, waitMs: 20_000, maxBytes: 64 * 1024 }),
  text: Object.freeze({
    unreadable: (file) => `Antigravity's settings (${file}) could not be read, so it cannot be told whether it would act without asking. No session was started.`,
    permission: (value) => `Antigravity's own setting toolPermission is ${JSON.stringify(value)}, with which commands may run without asking. The owner sets it to request-review, or uses another coding agent.`,
    acts: (path) => `${path} can make Antigravity run something without asking (hooks, plugins, agents, workflows or MCP servers), which no session here may do. The owner removes it, or uses another coding agent.`,
    rules: (file) => `Antigravity's own allow rules (in ${file}) let calls run without asking, which no session here may do. The owner removes them, or uses another coding agent.`,
  }),
})
const refuse = (text) => { throw new ArgumentRefusal(REFUSAL.forbidden, text) }

/** Whether there is anything at `path`: a file, or a folder that is not empty. What cannot be read counts. */
async function holdsAny(path) {
  try { return (await readdir(path)).length > 0 } catch (error) { return error?.code !== ANTIGRAVITY.missing }
}

/** The first place that may bring something which acts beside the approvals, or undefined. */
async function actingPlace({ cwd, home }) {
  const { own, project } = ANTIGRAVITY
  const withParents = (folder) => (dirname(folder) === folder ? [folder] : [folder, ...withParents(dirname(folder))])
  const folders = [...new Set([cwd, await realpath(cwd)].flatMap(withParents))]
  const places = [
    ...own.names.map((name) => join(home, ...own.folder, name)),
    ...folders.flatMap((folder) => [join(folder, ...project.config), ...project.folders.flatMap((kind) => project.names.map((name) => join(folder, kind, name)))]),
  ]
  for (const place of places) if (await holdsAny(place)) return place
  return undefined
}

/** One settings file's value; undefined when it is not there. One that cannot be read is refused. */
async function settingsOf(file) {
  let text
  try { text = await readFile(file, ANTIGRAVITY.encoding) } catch (error) {
    if (error?.code === ANTIGRAVITY.missing) return undefined
    return refuse(ANTIGRAVITY.text.unreadable(file))
  }
  try { return JSON.parse(text.replace(ANTIGRAVITY.mark, '')) } catch { return refuse(ANTIGRAVITY.text.unreadable(file)) }
}

/** Whether `value` holds an allow list with anything in it, wherever it stands: the three files write it at different places. */
function allows(value) {
  if (value === null || typeof value !== 'object') return false
  return Object.entries(value).some(([name, held]) => (name === ANTIGRAVITY.allowList && !(Array.isArray(held) && held.length === 0)) || allows(held))
}

async function projectFiles(home) {
  const folder = join(home, ...ANTIGRAVITY.projects)
  try { return (await readdir(folder)).filter((name) => name.endsWith(ANTIGRAVITY.extension)).map((name) => join(folder, name)) } catch (error) {
    return error?.code === ANTIGRAVITY.missing ? [] : refuse(ANTIGRAVITY.text.unreadable(folder))
  }
}

async function guard({ cwd, home, fullAccess }) {
  const acting = await actingPlace({ cwd, home })
  if (acting !== undefined) refuse(ANTIGRAVITY.text.acts(acting))
  if (fullAccess) return
  const own = join(home, ...ANTIGRAVITY.settings)
  const { toolPermission = ANTIGRAVITY.asks[0] } = await settingsOf(own) ?? {}
  if (!ANTIGRAVITY.asks.includes(toolPermission)) refuse(ANTIGRAVITY.text.permission(toolPermission))
  for (const file of [own, join(home, ...ANTIGRAVITY.shared), ...await projectFiles(home)]) if (allows(await settingsOf(file))) refuse(ANTIGRAVITY.text.rules(file))
}

/** Whether the owner is signed in, as the program itself says; which account is not looked at. */
async function isSignedIn({ programs, program }) {
  const { status } = ANTIGRAVITY
  return status.yes.test(await programs.output([program, ...status.arguments], { environment: programs.environment([]), waitMs: status.waitMs, maxBytes: status.maxBytes }))
}

/** `{command, cwd?}` of a command call; its keys differ between Antigravity's versions. */
function commandOf(input) {
  const command = input?.CommandLine ?? input?.commandLine ?? input?.command_line ?? input?.command
  if (typeof command !== 'string') return undefined
  const cwd = input.Cwd ?? input.WorkingDirectory ?? input.workingDir ?? input.working_dir ?? input.cwd
  return typeof cwd === 'string' ? { command, cwd } : { command }
}

/**
 * The call as DSH's own tool would take it, when it holds nothing more (requests.js `plain`): a command with how long to wait for it, or one
 * file to read. Each command starts anew in the session's folder, as the program's own words on that tool say.
 */
function plainOf(input) {
  const { command, file, notes } = ANTIGRAVITY.plain
  const holdsOnly = (name) => typeof input?.[name] === 'string' && Object.keys(input).every((key) => key === name || notes.includes(key))
  return holdsOnly(command) ? { toolName: REQUEST.shell, args: { command: input[command] } } : holdsOnly(file) ? { toolName: REQUEST.read, args: { file_path: input[file] } } : undefined
}

export const antigravity = createAcpEngine(Object.freeze({
  id: ENGINE.antigravity, name: 'Antigravity', command: 'agy', arguments: Object.freeze(['acp']), fullAccess: Object.freeze(['--dangerously-skip-permissions']),
  /** The versions this driver's module comment was seen on, by system: where it is to ask, no other is used. */
  tested: Object.freeze({ linux: Object.freeze(['1.6.4']), darwin: Object.freeze([]), win32: Object.freeze([]) }),
  environment: Object.freeze([]),
  modes: Object.freeze(['accept-edits', 'default']), isSignedIn, commandOf, plainOf, guard,
}))
