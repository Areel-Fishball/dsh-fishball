/**
 * Codex as an engine: `codex app-server`, JSON-RPC over the program's own stdin and stdout, checked against the schema that
 * Codex 0.180.0 writes itself (`codex app-server generate-json-schema`). The program is the owner's own, signed in by the owner
 * in Codex: `account/read` tells whether there is a sign-in, and nothing of it is read or kept here.
 *
 * Every call that leaves Codex's sandbox must reach the approval path of Fishball, whatever the owner's own Codex settings
 * say. So a conversation is started, resumed and each turn run with:
 * - approvals asked when needed and sent to this client (Codex may otherwise review them itself), its sandbox on the session's
 *   folder alone, without network;
 * - nothing trusted for Codex: it then loads no settings, hooks or rules of the repository. Codex looks for trust from the
 *   folder up and in a worktree's main repository, so every folder above this one is untrusted here, and every one the owner
 *   trusts. It also keeps Codex from writing the folder into the owner's settings as trusted, which `thread/start` does
 *   otherwise (seen on 0.180.0);
 * - the owner's hooks, plugins, apps and MCP servers off, since they run outside the sandbox and some without asking;
 * - no subagents and no goals: with them Codex goes on after a turn has ended, or starts one by itself.
 * Codex itself runs `git status` in the folder at each turn, outside its sandbox, and git runs what a folder's own configuration
 * names (filters, a submodule's too). So Codex's own git is told of a repository that is none (`GIT_DIR`), and finds nothing to run;
 * the variable is kept from the commands of the session, whose git works as ever inside the sandbox. That Codex hands its environment
 * to its own git, and takes the variable from its commands, was seen on the versions of `tested` alone, so where Codex
 * is to ask no other is let in.
 * What Codex answers is checked against that. Its command rules (`rules/*.rules`) cannot be switched off for an app-server, and
 * a rule can let a command run outside the sandbox unasked: while one that allows is there, no session starts.
 * On Windows only Codex's sandbox for administrators held all of that (its other one leaves the network of this computer open), and the
 * owner sets it up in Codex: without it no session starts.
 * With the owner's full access there is no sandbox and nothing asks, by Codex's own words for it, so its rules decide nothing; the rest of
 * the owner's and the repository's settings stays unread as before, as far as a newer version than those tried still takes the same words for it.
 *
 * What Codex asks counts for the conversation and the turn that runs here, and for no other: anything else is cancelled, never shown.
 */
import { readFile, readdir, realpath } from 'node:fs/promises'
import { devNull } from 'node:os'
import { dirname, join, win32 } from 'node:path'
import { ENGINE, LOG, NOT_READY, NOT_READY_TEXT, PROGRAM, RECORD, SESSION } from './constants.js'
import { createLineRpc } from './line-rpc.js'
import { maskSecrets } from './mask.js'
import { ArgumentRefusal, diagnosticOf, REFUSAL, RefusalError } from './support.js'

const { type: TYPE, status: STATUS, tool: KIND } = RECORD

/** Codex's own words (app-server schema of 0.180.0). */
const CODEX = Object.freeze({
  name: 'Codex', command: 'codex', arguments: Object.freeze(['app-server']),
  /** Where Codex keeps its settings and its sign-in, when the owner moved it. */
  environment: Object.freeze(['CODEX_HOME']),
  /** The versions this driver was run with for real, by system: with approvals no other is used, for the reasons in the module comment. */
  tested: Object.freeze({ linux: Object.freeze(['0.180.0']), darwin: Object.freeze(['0.180.0']), win32: Object.freeze(['0.180.0']) }),
  /** For Codex itself and its own git; `shell_environment_policy` keeps it from the commands. */
  fixed: Object.freeze({ GIT_DIR: devNull }),
  client: Object.freeze({ name: 'fishball', title: 'Fishball', version: '1' }),
  call: Object.freeze({
    initialize: 'initialize', initialized: 'initialized', account: 'account/read', config: 'config/read', models: 'model/list',
    start: 'thread/start', resume: 'thread/resume', turn: 'turn/start', steer: 'turn/steer', interrupt: 'turn/interrupt',
  }),
  told: Object.freeze({
    started: 'item/started', completed: 'item/completed', files: 'item/fileChange/patchUpdated', text: 'item/agentMessage/delta', plan: 'turn/plan/updated', turnCompleted: 'turn/completed',
    error: 'error', warning: 'warning', configWarning: 'configWarning',
  }),
  asked: Object.freeze({
    command: 'item/commandExecution/requestApproval', files: 'item/fileChange/requestApproval', permissions: 'item/permissions/requestApproval',
    question: 'item/tool/requestUserInput', elicitation: 'mcpServer/elicitation/request',
  }),
  /** How a conversation runs: asking before it leaves the sandbox, or, with the owner's full access, with neither. */
  access: Object.freeze({
    asking: Object.freeze({ policy: Object.freeze({ approvalPolicy: 'on-request', approvalsReviewer: 'user' }), sandbox: 'workspace-write', type: 'workspaceWrite' }),
    full: Object.freeze({ policy: Object.freeze({ approvalPolicy: 'never', approvalsReviewer: 'user' }), sandbox: 'danger-full-access', type: 'dangerFullAccess' }),
  }),
  untrusted: 'untrusted',
  /** What Codex could otherwise run outside its sandbox by the owner's own settings, or beside a session's turns. */
  featuresOff: Object.freeze(['hooks', 'plugins', 'remote_plugin', 'apps', 'browser_use', 'browser_use_external', 'computer_use', 'in_app_browser', 'multi_agent', 'multi_agent_v2', 'goals']),
  decision: Object.freeze({ allowed: 'accept', rejected: 'decline', cancelled: 'cancel' }),
  /** An empty grant: none of what was asked for. */
  noPermissions: Object.freeze({ permissions: Object.freeze({}), scope: 'turn' }),
  declined: Object.freeze({ action: 'decline', content: null, _meta: null }),
  turnStatus: Object.freeze({ completed: SESSION.outcome.completed, interrupted: SESSION.outcome.stopped, failed: SESSION.outcome.failed }),
  itemStatus: Object.freeze({ inProgress: STATUS.running, completed: STATUS.done, failed: STATUS.failed, declined: STATUS.stopped }),
  change: Object.freeze({ add: 'add', delete: 'delete', update: 'edit' }),
  hunk: /^@@.*$/m,
  actionKind: Object.freeze({ read: KIND.read, listFiles: KIND.search, search: KIND.search }),
  /** How a request reads to the manager. A command runs outside the sandbox once it is accepted, so it is judged in that mode. */
  tool: Object.freeze({ command: 'bash', files: 'codex_file_change', other: 'codex_request' }),
  outside: 'danger-full-access',
  /** A command as Codex words it, one of this machine's own shells around the session's text. Any other wording is not read, so it stays high risk. */
  inShell: /^(?:\/usr\/local|\/opt\/homebrew|\/usr)?\/bin\/(?:ba|z)?sh -l?c (?:'(?<single>[^']*)'|"(?<double>(?:[^"\\$`!]|\\["\\$`])*)"|(?<word>[\w./:@%+=,-]+))$/,
  /** What a backslash stands before between double quotes, where it is not itself part of the text. */
  escaped: /\\(["\\$`])/g,
  /** The machine Codex itself runs on, as its requests name it. */
  here: 'local',
  /** Where the machine's own settings are, beside the owner's. */
  machine: Object.freeze({ other: '/etc/codex', win32: Object.freeze({ variable: 'ProgramData', data: 'C:\\ProgramData', folder: Object.freeze(['OpenAI', 'Codex']) }) }),
  /** Windows alone has no sandbox of its own to run a command in: Codex has some, and this one kept what the others promise. */
  windowsSandbox: 'elevated',
  rules: Object.freeze({
    folder: 'rules', extension: '.rules', encoding: 'utf8',
    /** A string or a comment: a rule's own words say nothing of what it decides. */
    words: /(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|#.*/g,
    rule: /\b(?:prefix_rule|network_rule)\b/, open: /^\s*\(/, deciding: /\bdecision\s*=\s*$/, asks: /\bdecision\s*=\s*["'](?:prompt|forbidden|deny)["']/,
  }),
  text: Object.freeze({
    command: (command) => `Run outside Codex's sandbox: ${command}`,
    network: (host) => `Reach ${host} from Codex's sandbox`,
    files: (paths) => `Change files outside Codex's sandbox: ${paths}`,
    rejected: (reason) => `The managing agent refused that request${reason === undefined || reason === '' ? '.' : `: ${reason}`}`,
    rules: (file) => `Codex's own rules file ${file} lets commands run without asking, which no session here may do. The owner removes its allow rules, or uses another engine.`,
    policy: 'Codex did not accept this session\'s limits (ask before leaving the sandbox, no network, this folder only): its own or its administrator\'s settings decide otherwise. No session was started.',
    windows: 'On Windows, Codex keeps a session in its folder and off the network only with its own sandbox for that. The owner sets it up in Codex once, which needs an administrator (sandbox = "elevated" under [windows] in Codex\'s config.toml), or uses another engine. No session was started.',
    fullAccess: 'Codex did not accept full access: its own or its administrator\'s settings decide otherwise. No session was started.',
    model: (known) => `This Codex offers these models: ${known.join(', ')}.`,
  }),
})

/** An item's name is its own in its turn only. */
const itemKey = ({ threadId, turnId, itemId }) => JSON.stringify([threadId, turnId, itemId])
const text = (value) => Object.freeze([{ type: 'text', text: value, text_elements: [] }])

/** The text from its first `(` through the `)` that closes it, or all of it when none does. */
function callOf(written) {
  let depth = 0
  for (const [at, char] of [...written].entries()) {
    if (char === '(') depth++
    else if (char === ')' && --depth === 0) return [...written].slice(0, at + 1).join('')
  }
  return written
}

/**
 * Whether a rules file may let something run unasked: one of its rules has no decision that asks or refuses, written out in the
 * rule's own call. A rule used in any other way than a plain call counts as one, since what it decides cannot be read here.
 */
function allows(written) {
  const { words, rule, open, deciding, asks } = CODEX.rules
  const bare = written.replace(words, (text, at) => (text.startsWith('#') ? '' : deciding.test(written.slice(0, at)) ? text : "''"))
  return bare.split(rule).slice(1).some((after) => !open.test(after) || !asks.test(callOf(after)))
}

/** The folders of the machine's own Codex settings. */
export function machineFolders(platform = process.platform, env = process.env) {
  const { other, win32: { variable, data, folder } } = CODEX.machine
  return platform === 'win32' ? [...new Set([env[variable] || data, data])].map((place) => win32.join(place, ...folder)) : [other]
}

/** The first `.rules` file of the owner or the machine with a rule that allows, or undefined. */
async function allowingRules(codexHome) {
  for (const folder of [codexHome, ...machineFolders()].map((place) => join(place, CODEX.rules.folder))) {
    let names
    try { names = await readdir(folder) } catch { continue }
    for (const name of names) {
      if (!name.endsWith(CODEX.rules.extension)) continue
      const file = join(folder, name)
      if (allows(await readFile(file, CODEX.rules.encoding))) return file
    }
  }
  return undefined
}

const withParents = (folder) => (dirname(folder) === folder ? [folder] : [folder, ...withParents(dirname(folder))])

/** The conversation's own settings, over the owner's `config` (module comment). `places`: the session's folder by each of its paths. */
const limitsFor = (places, config, servers = Object.keys(config.mcp_servers ?? {})) => ({
  projects: Object.fromEntries([...places.flatMap(withParents), ...Object.keys(config.projects ?? {})].map((folder) => [folder, { trust_level: CODEX.untrusted }])),
  shell_environment_policy: { exclude: [...(config.shell_environment_policy?.exclude ?? []), ...Object.keys(CODEX.fixed)] },
  sandbox_workspace_write: { network_access: false, writable_roots: [] },
  features: Object.fromEntries(CODEX.featuresOff.map((name) => [name, false])),
  // The features alone do not do it: a model whose own description has subagents gets them all the same (seen on 0.180.0).
  agents: { enabled: false },
  mcp_servers: Object.fromEntries(servers.map((name) => [name, { enabled: false }])),
})

const holds = ({ approvalPolicy, approvalsReviewer, sandbox }, access) => approvalPolicy === access.policy.approvalPolicy && approvalsReviewer === access.policy.approvalsReviewer
  && sandbox?.type === access.type && (access === CODEX.access.full || (sandbox.networkAccess === false && Array.isArray(sandbox.writableRoots) && sandbox.writableRoots.length === 0))

/** One file change as the record's diffs: old and new text, a changed file hunk by hunk. */
function diffsOf({ path, kind, diff }) {
  const change = CODEX.change[kind.type] ?? CODEX.change.update
  if (kind.type === 'add') return [{ path, change, old: '', new: diff }]
  if (kind.type === 'delete') return [{ path, change, old: diff, new: '' }]
  const side = (hunk, other) => hunk.split('\n').filter((line) => line !== '' && !line.startsWith(other) && !line.startsWith('\\')).map((line) => line.slice(1)).join('\n')
  const moved = kind.move_path === undefined || kind.move_path === null ? {} : { change: 'move', to: kind.move_path }
  return diff.split(CODEX.hunk).slice(1).map((hunk) => ({ path, change, ...moved, old: side(hunk, '+'), new: side(hunk, '-') }))
}

/** A Codex item as a record entry, or undefined for one this session wrote itself. */
function entryOf(item, done) {
  const status = CODEX.itemStatus[item.status] ?? (done ? STATUS.done : STATUS.running)
  const base = { id: item.id, status }
  const tool = (fields) => ({ ...base, type: TYPE.tool, ...fields })
  const lasted = item.durationMs ?? undefined
  switch (item.type) {
    case 'userMessage': return undefined
    case 'agentMessage': return { ...base, type: TYPE.message, role: RECORD.role.assistant, text: item.text }
    case 'reasoning': return { ...base, type: TYPE.reasoning, text: [...(item.summary ?? []), ...(item.content ?? [])].join('\n\n') }
    case 'commandExecution': {
      const kinds = new Set(item.commandActions.map((action) => CODEX.actionKind[action.type] ?? KIND.command))
      return tool({
        name: item.type, kind: kinds.size === 1 ? [...kinds][0] : KIND.command, title: item.command, input: item.command, cwd: item.cwd,
        output: item.aggregatedOutput ?? undefined, exitCode: item.exitCode ?? undefined, durationMs: lasted,
      })
    }
    case 'fileChange': return tool({ name: item.type, kind: KIND.edit, title: item.changes.map(({ path }) => path).join(', '), diffs: item.changes.flatMap(diffsOf) })
    case 'mcpToolCall': return tool({
      name: `${item.server}/${item.tool}`, kind: KIND.other, title: item.tool, input: JSON.stringify(item.arguments), durationMs: lasted,
      output: item.error?.message ?? (item.result ? JSON.stringify(item.result.content) : undefined),
    })
    case 'webSearch': return tool({ name: item.type, kind: KIND.web, title: item.query })
    case 'imageView': return tool({ name: item.type, kind: KIND.read, title: item.path })
    case 'collabAgentToolCall': return tool({ name: item.tool, kind: KIND.agent, title: item.prompt ?? item.tool })
    default: return { ...base, type: TYPE.note, level: 'info', code: item.type, text: '', status: STATUS.done }
  }
}

/** A connected app-server and what it told of itself, its process ended when anything on the way fails. */
async function connect({ programs, program, cwd, handlers, onBroken, onExit, logger }) {
  const run = programs.spawn([program, ...CODEX.arguments], { cwd, environment: { ...programs.environment(CODEX.environment), ...CODEX.fixed } })
  const end = async () => {
    rpc.close()
    await run.end()
  }
  const broken = (error) => {
    onBroken(error)
    void end().catch(() => {})
  }
  const rpc = createLineRpc({ input: run.stdin, output: run.stdout, versioned: false }, { ...handlers, broken }, logger)
  // Both ends of `done` are the same to a session: the program is gone.
  const gone = run.done.then(() => {}, () => {}).then(() => {
    rpc.close()
    onExit()
  })
  try {
    const call = (method, params) => rpc.request(method, params, { timeoutMs: PROGRAM.openWaitMs })
    const { codexHome } = await call(CODEX.call.initialize, { clientInfo: CODEX.client, capabilities: null })
    rpc.notify(CODEX.call.initialized)
    const { account = null, requiresOpenaiAuth } = await call(CODEX.call.account, {})
    return { rpc, call, codexHome, signedIn: account !== null || !requiresOpenaiAuth, end, gone }
  } catch (error) {
    logger.warn(LOG.format, LOG.openFailed, diagnosticOf(error))
    await end().catch(() => {})
    throw new ArgumentRefusal(REFUSAL.operationFailed, NOT_READY_TEXT[NOT_READY.failed](CODEX.name))
  }
}

const modelsOf = async (call) => (await call(CODEX.call.models, {})).data.map((model) => ({
  model: model.model, name: model.displayName, reasoningEfforts: model.supportedReasoningEfforts.map(({ reasoningEffort }) => reasoningEffort),
  defaultReasoningEffort: model.defaultReasoningEffort,
}))

/** What a request gets that is not of the running turn: the answer that lets nothing happen. */
const NOT_CURRENT = Object.freeze({
  [CODEX.asked.command]: Object.freeze({ decision: CODEX.decision.cancelled }), [CODEX.asked.files]: Object.freeze({ decision: CODEX.decision.cancelled }),
  [CODEX.asked.permissions]: CODEX.noPermissions, [CODEX.asked.elicitation]: CODEX.declined, [CODEX.asked.question]: Object.freeze({ answers: Object.freeze({}) }),
})

const UNHEARD = Object.freeze({ request: async () => undefined, notification() {} })

/** One conversation (hosted.js says what a driver answers). */
async function open({ programs, program, cwd, nativeId, model, effort, fullAccess, instructions, host, logger }) {
  const access = fullAccess ? CODEX.access.full : CODEX.access.asking
  let threadId = nativeId
  /** The running turn's id at Codex, told by the answer to `turn/start`. */
  let turn
  /** Changed files by conversation, turn and item, for the approval that names only the item. */
  const changes = new Map()
  /** What withdraws the card of a file change, by the same key, while one is shown. */
  const shown = new Map()
  const growing = new Map()
  let over = false

  async function approve(call, options) {
    const answer = await host.approve(call, options)
    // Codex's answer carries no reason: it is told in the turn, so the model does not try the same again.
    if (answer.outcome === SESSION.answer.rejected && turn !== undefined) void steer(CODEX.text.rejected(answer.reason)).catch(() => {})
    return { decision: CODEX.decision[answer.outcome] }
  }
  const cancelled = async () => ({ decision: CODEX.decision.cancelled })

  const requests = {
    [CODEX.asked.command](asked) {
      const { itemId: callId, command, networkApprovalContext: network, additionalPermissions, environmentId: environment } = asked
      const reason = asked.reason ?? ''
      // The folder is shown as Codex names it; one it does not name is not known, the session's own included.
      const about = { callId, reason, mode: CODEX.outside, ...(asked.cwd ? { workdir: asked.cwd } : {}) }
      const more = { ...(additionalPermissions ? { additionalPermissions } : {}), ...(environment ? { environment } : {}) }
      if (typeof command === 'string' && !network) {
        const { single, double, word } = CODEX.inShell.exec(command)?.groups ?? {}
        const own = single ?? double?.replace(CODEX.escaped, '$1') ?? word
        const isPlain = own !== undefined && asked.cwd && !additionalPermissions && [undefined, null, CODEX.here].includes(environment)
        return approve({ ...about, toolName: CODEX.tool.command, args: { command, ...more }, summary: CODEX.text.command(command), ...(isPlain ? { plain: { toolName: CODEX.tool.command, args: { command: own } } } : {}) })
      }
      return approve({ ...about, toolName: CODEX.tool.other, args: { kind: asked.kind, ...(network ? { network } : {}), ...(command ? { command } : {}), ...more }, summary: network ? CODEX.text.network(network.host) : reason })
    },
    async [CODEX.asked.files](asked) {
      const key = itemKey(asked)
      // Codex may tell another list while the owner reads the card: that card then counts for nothing, and the newer list is asked for.
      for (;;) {
        const changed = changes.get(key)
        // Where the files go is what the owner decides on: a change Codex did not tell before is not shown as an empty one.
        if (!Array.isArray(changed) || changed.length === 0) return cancelled()
        const files = changed.map(({ path, kind, diff }) => ({ path, change: kind.type, ...(kind.move_path ? { moveTo: kind.move_path } : {}), diff }))
        const outdated = new AbortController()
        shown.set(key, outdated)
        const answer = await approve({
          callId: asked.itemId, toolName: CODEX.tool.files, args: { files, ...(asked.grantRoot ? { grantRoot: asked.grantRoot } : {}) }, reason: asked.reason ?? '', mode: CODEX.outside,
          summary: CODEX.text.files(files.map(({ path, moveTo }) => (moveTo === undefined ? path : `${path} → ${moveTo}`)).join(', ')),
        }, { signal: outdated.signal })
        if (!outdated.signal.aborted) {
          shown.delete(key)
          return answer
        }
      }
    },
    [CODEX.asked.permissions]: async () => CODEX.noPermissions,
    [CODEX.asked.elicitation]: async () => CODEX.declined,
    async [CODEX.asked.question]({ itemId, questions }) {
      // A secret is the owner's to type at its own place: a question that asks for one gets no answer, and is not passed on.
      const asked = questions.filter(({ isSecret }) => !isSecret)
      const answers = asked.length === 0 ? undefined : await host.ask({
        callId: itemId, questions: asked.map(({ id, header, question, options }) => ({ id, header, question, ...(options ? { options } : {}) })),
      })
      return { answers: Object.fromEntries((answers ?? []).map(({ id, selected, custom }) => [id, { answers: [...selected, ...(custom === undefined ? [] : [custom])] }])) }
    },
  }

  /** The files of a change as Codex last told them. A card that shows others is withdrawn. */
  function changed(key, files) {
    const same = JSON.stringify(changes.get(key)) === JSON.stringify(files)
    changes.set(key, files)
    if (!same) shown.get(key)?.abort()
  }

  function onItem(told, done) {
    const { item } = told
    if (item.type === 'fileChange') changed(itemKey({ ...told, itemId: item.id }), item.changes)
    if (done) growing.delete(item.id)
    const entry = entryOf(item, done)
    if (entry !== undefined) host.put(entry)
  }

  const told = {
    [CODEX.told.started]: (item) => onItem(item, false),
    [CODEX.told.completed]: (item) => onItem(item, true),
    [CODEX.told.files]({ changes: files, ...told }) {
      changed(itemKey(told), files)
      host.put(entryOf({ type: 'fileChange', id: told.itemId, status: 'inProgress', changes: files }, false))
    },
    [CODEX.told.text]({ itemId, delta }) {
      const written = (growing.get(itemId) ?? '') + delta
      growing.set(itemId, written)
      host.put({ id: itemId, type: TYPE.message, role: RECORD.role.assistant, text: written, status: STATUS.running }, { growing: true })
    },
    [CODEX.told.plan]: ({ turnId, plan }) => host.put({
      id: `${TYPE.plan}-${turnId}`, type: TYPE.plan, status: STATUS.running, steps: plan.map(({ step, status }) => ({ text: step, status: { inProgress: STATUS.running, completed: STATUS.done }[status] ?? status })),
    }),
    [CODEX.told.error]: ({ turnId, error, willRetry }) => host.put({
      id: `${TYPE.note}-${turnId}`, type: TYPE.note, level: willRetry ? 'warning' : 'error', code: CODEX.told.error, text: error.message, status: STATUS.done,
    }),
    [CODEX.told.warning]: ({ message }) => host.put({ id: `${TYPE.note}-${CODEX.told.warning}`, type: TYPE.note, level: 'warning', code: CODEX.told.warning, text: message, status: STATUS.done }),
    [CODEX.told.turnCompleted]({ turn: { id, status, error } }) {
      // The end of an earlier turn is no end of this one, whose id comes with the answer to `turn/start`.
      const running = turn
      void running?.catch(() => {}).then((current) => {
        if (id !== current || running !== turn) return
        turn = undefined
        changes.clear()
        shown.clear()
        growing.clear()
        host.turnEnded({ outcome: CODEX.turnStatus[status] ?? SESSION.outcome.failed, ...(error ? { message: error.message } : {}) })
      })
    },
  }

  const { rpc, call, codexHome, signedIn, end, gone } = await connect({
    programs, program, cwd, logger,
    handlers: {
      async request(method, params) {
        if (requests[method] === undefined) return undefined
        const current = params.threadId === threadId && turn !== undefined && params.turnId === await turn.catch(() => {})
        if (current) return requests[method](params)
        return NOT_CURRENT[method]
      },
      notification(method, params) {
        if (params.threadId === undefined || params.threadId === null || params.threadId === threadId) return told[method]?.(params)
        return undefined
      },
    },
    onBroken: (error) => host.broken(error),
    onExit() { if (!over) host.exited() },
  })
  const close = async () => {
    over = true
    await end()
    await gone
  }

  try {
    if (!signedIn) throw new ArgumentRefusal(REFUSAL.featureOff, NOT_READY_TEXT[NOT_READY.notSignedIn](CODEX.name))
    const allowing = fullAccess ? undefined : await allowingRules(codexHome)
    if (allowing !== undefined) throw new ArgumentRefusal(REFUSAL.forbidden, CODEX.text.rules(allowing))
    if (model !== undefined && nativeId === undefined) {
      const known = (await modelsOf(call)).map((offered) => offered.model)
      if (known.length > 0 && !known.includes(model)) throw new ArgumentRefusal(REFUSAL.invalidDecision, CODEX.text.model(known))
    }
    // Without the folder: with it the answer also names the repository's MCP servers, and switching off one that is not loaded is an error.
    const { config } = await call(CODEX.call.config, {})
    if (process.platform === 'win32' && !fullAccess && config.windows?.sandbox !== CODEX.windowsSandbox) throw new ArgumentRefusal(REFUSAL.forbidden, CODEX.text.windows)
    const opened = await call(nativeId === undefined ? CODEX.call.start : CODEX.call.resume, {
      ...(nativeId === undefined ? {} : { threadId: nativeId, excludeTurns: true }),
      ...(model === undefined ? {} : { model }), cwd, ...access.policy, sandbox: access.sandbox, developerInstructions: instructions,
      config: limitsFor([cwd, await realpath(cwd)], config),
    })
    if (!holds(opened, access)) throw new ArgumentRefusal(REFUSAL.forbidden, fullAccess ? CODEX.text.fullAccess : CODEX.text.policy)
    threadId = opened.thread.id
  } catch (error) {
    await close().catch(() => {})
    if (error instanceof RefusalError) throw error
    logger.warn(LOG.format, LOG.openFailed, diagnosticOf(error))
    throw new ArgumentRefusal(REFUSAL.operationFailed, error?.answer?.message === undefined ? NOT_READY_TEXT[NOT_READY.failed](CODEX.name) : maskSecrets(String(error.answer.message)))
  }

  const steer = async (message) => call(CODEX.call.steer, { threadId, input: text(message), expectedTurnId: await turn })
  return Object.freeze({
    nativeId: threadId,
    async prompt(message) {
      // Kept as the promise, so a stop that comes before the answer waits for the id it needs.
      turn = call(CODEX.call.turn, { threadId, input: text(message), ...access.policy, ...(effort === undefined ? {} : { effort }) }).then((answer) => answer.turn.id)
      const started = turn
      try { await started } catch (error) {
        if (turn === started) turn = undefined
        throw error
      }
    },
    steer,
    async interrupt() {
      if (turn !== undefined) await call(CODEX.call.interrupt, { threadId, turnId: await turn })
    },
    close,
  })
}

/** What this Codex offers now, without a conversation: whether it has a sign-in, and its models. */
async function offers({ programs, program, logger }) {
  const { call, signedIn, end } = await connect({ programs, program, cwd: programs.home(), handlers: UNHEARD, onBroken() {}, onExit() {}, logger })
  try {
    return signedIn ? { models: await modelsOf(call) } : { reason: NOT_READY.notSignedIn, models: [] }
  } finally { await end().catch(() => {}) }
}

export const codex = Object.freeze({
  id: ENGINE.codex, name: CODEX.name, command: CODEX.command, tested: CODEX.tested, environment: CODEX.environment, offers, open,
})
