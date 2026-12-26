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
 * Codex itself runs `git status` in the folder, outside its sandbox, at each turn. It leaves out git's hooks and file monitor but not
 * filters, so no session starts and no turn runs while the folder's own git configuration names a filter program, or one of Git
 * LFS's extensions; and git may fetch nothing by itself, which would run what a remote names (seen on 0.180.0).
 * What Codex answers is checked against that. Its command rules (`rules/*.rules`) cannot be switched off for an app-server, and
 * a rule can let a command run outside the sandbox unasked: while one that allows is there, no session starts.
 */
import { readFile, readdir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { ENGINE, LOG, NOT_READY, NOT_READY_TEXT, PROGRAM, RECORD, SESSION } from './constants.js'
import { createLineRpc } from './line-rpc.js'
import { environmentFor } from './program.js'
import { maskSecrets } from './mask.js'
import { ArgumentRefusal, diagnosticOf, REFUSAL, RefusalError } from './support.js'

const { type: TYPE, status: STATUS, tool: KIND } = RECORD

/** Codex's own words (app-server schema of 0.180.0). */
const CODEX = Object.freeze({
  name: 'Codex', command: 'codex', minimum: '0.180.0', arguments: Object.freeze(['app-server']),
  /** Where Codex keeps its settings and its sign-in, when the owner moved it. */
  environment: Object.freeze(['CODEX_HOME']),
  /** In a partial clone git fetches what is missing by itself, through a program that the folder's configuration may name. */
  fixed: Object.freeze({ GIT_NO_LAZY_FETCH: '1' }),
  client: Object.freeze({ name: 'fishball', title: 'Fishball', version: '1' }),
  call: Object.freeze({
    initialize: 'initialize', initialized: 'initialized', account: 'account/read', config: 'config/read', models: 'model/list',
    start: 'thread/start', resume: 'thread/resume', turn: 'turn/start', steer: 'turn/steer', interrupt: 'turn/interrupt',
  }),
  told: Object.freeze({
    started: 'item/started', completed: 'item/completed', text: 'item/agentMessage/delta', plan: 'turn/plan/updated', turnCompleted: 'turn/completed',
    error: 'error', warning: 'warning', configWarning: 'configWarning',
  }),
  asked: Object.freeze({
    command: 'item/commandExecution/requestApproval', files: 'item/fileChange/requestApproval', permissions: 'item/permissions/requestApproval',
    question: 'item/tool/requestUserInput', elicitation: 'mcpServer/elicitation/request',
  }),
  policy: Object.freeze({ approvalPolicy: 'on-request', approvalsReviewer: 'user' }),
  sandbox: 'workspace-write', sandboxType: 'workspaceWrite',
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
  filter: Object.freeze({
    /** Git's filters, and the extensions that Git LFS runs from within its own. */
    key: /^(?:filter\..*\.(?:clean|smudge|process)|lfs\.extension\..*\.(?:clean|smudge))$/is,
    /** What Git LFS writes into a folder's configuration, whole: git gives the value to a shell. */
    known: Object.freeze(['git-lfs clean -- %f', 'git-lfs smudge -- %f', 'git-lfs smudge --skip -- %f', 'git-lfs filter-process', 'git-lfs filter-process --skip']),
  }),
  rules: Object.freeze({
    folder: 'rules', system: '/etc/codex/rules', extension: '.rules', encoding: 'utf8',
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
    filter: (key) => `This folder's own git configuration names a program (${key}), which Codex would run outside its sandbox without asking. The owner removes that setting, or uses another folder or engine.`,
    unreadable: 'This folder\'s git configuration could not be read, so it cannot be told whether it makes Codex run a program without asking.',
    policy: 'Codex did not accept this session\'s limits (ask before leaving the sandbox, no network, this folder only): its own or its administrator\'s settings decide otherwise. No session was started.',
    model: (known) => `This Codex offers these models: ${known.join(', ')}.`,
  }),
})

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

/** The first `.rules` file of the owner or the machine with a rule that allows, or undefined. */
async function allowingRules(codexHome) {
  for (const folder of [join(codexHome, CODEX.rules.folder), CODEX.rules.system]) {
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

/** Refuses while the folder's own git configuration names a filter program other than Git LFS's. */
async function checkFilters(programs, cwd) {
  let settings
  try { settings = await programs.gitSettings(cwd) } catch { throw new ArgumentRefusal(REFUSAL.forbidden, CODEX.text.unreadable) }
  const found = settings.find(({ key, value }) => CODEX.filter.key.test(key) && !CODEX.filter.known.includes(value))
  if (found !== undefined) throw new ArgumentRefusal(REFUSAL.forbidden, CODEX.text.filter(found.key))
}

const withParents = (folder) => (dirname(folder) === folder ? [folder] : [folder, ...withParents(dirname(folder))])

/** The conversation's own settings, over the owner's `config` (module comment). `places`: the session's folder by each of its paths. */
const limitsFor = (places, config, servers = Object.keys(config.mcp_servers ?? {})) => ({
  projects: Object.fromEntries([...places.flatMap(withParents), ...Object.keys(config.projects ?? {})].map((folder) => [folder, { trust_level: CODEX.untrusted }])),
  sandbox_workspace_write: { network_access: false, writable_roots: [] },
  features: Object.fromEntries(CODEX.featuresOff.map((name) => [name, false])),
  mcp_servers: Object.fromEntries(servers.map((name) => [name, { enabled: false }])),
})

const holds = ({ approvalPolicy, approvalsReviewer, sandbox }) => approvalPolicy === CODEX.policy.approvalPolicy && approvalsReviewer === CODEX.policy.approvalsReviewer
  && sandbox?.type === CODEX.sandboxType && !sandbox.networkAccess && !sandbox.writableRoots?.length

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
  const run = programs.spawn([program, ...CODEX.arguments], { cwd, environment: { ...environmentFor(CODEX.environment), ...CODEX.fixed } })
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

const UNHEARD = Object.freeze({ request: async () => undefined, notification() {} })

/** One conversation (hosted.js says what a driver answers). */
async function open({ programs, program, cwd, nativeId, model, effort, instructions, host, logger }) {
  let threadId = nativeId
  /** The running turn's id at Codex, told by the answer to `turn/start`. */
  let turn
  /** Changed files by item, for the approval that names only the item. */
  const changes = new Map()
  const growing = new Map()
  let over = false

  async function approve(call) {
    const answer = await host.approve(call)
    // Codex's answer carries no reason: it is told in the turn, so the model does not try the same again.
    if (answer.outcome === SESSION.answer.rejected && turn !== undefined) void steer(CODEX.text.rejected(answer.reason)).catch(() => {})
    return { decision: CODEX.decision[answer.outcome] }
  }

  const requests = {
    [CODEX.asked.command](asked) {
      const { itemId: callId, command, reason, networkApprovalContext: network } = asked
      const about = reason ?? ''
      if (typeof command === 'string' && !network) {
        return approve({ callId, toolName: CODEX.tool.command, args: { command, workdir: asked.cwd ?? cwd, description: about }, reason: about, mode: CODEX.outside, summary: CODEX.text.command(command) })
      }
      const summary = network ? CODEX.text.network(network.host) : about
      return approve({ callId, toolName: CODEX.tool.other, args: { kind: asked.kind, ...(network ? { network } : {}), ...(command ? { command } : {}) }, reason: about, mode: CODEX.outside, summary })
    },
    [CODEX.asked.files](asked) {
      const files = (changes.get(asked.itemId) ?? []).map(({ path, kind, diff }) => ({ path, change: kind.type, diff }))
      return approve({
        callId: asked.itemId, toolName: CODEX.tool.files, args: { files, ...(asked.grantRoot ? { grantRoot: asked.grantRoot } : {}) }, reason: asked.reason ?? '', mode: CODEX.outside,
        summary: CODEX.text.files(files.map(({ path }) => path).join(', ')),
      })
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

  function onItem(item, done) {
    if (item.type === 'fileChange') changes.set(item.id, item.changes)
    if (done) growing.delete(item.id)
    const entry = entryOf(item, done)
    if (entry !== undefined) host.put(entry)
  }

  const told = {
    [CODEX.told.started]: ({ item }) => onItem(item, false),
    [CODEX.told.completed]: ({ item }) => onItem(item, true),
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
    [CODEX.told.turnCompleted]({ turn: ended }) {
      turn = undefined
      changes.clear()
      growing.clear()
      host.turnEnded({ outcome: CODEX.turnStatus[ended.status] ?? SESSION.outcome.failed, ...(ended.error ? { message: ended.error.message } : {}) })
    },
  }

  await checkFilters(programs, cwd)
  const { rpc, call, codexHome, signedIn, end, gone } = await connect({
    programs, program, cwd, logger,
    handlers: {
      // A subagent of this conversation has a thread of its own: what it asks is asked here, what it does is not shown.
      request: async (method, params) => requests[method]?.(params),
      notification(method, params) {
        if (params.threadId === undefined || params.threadId === null || params.threadId === threadId) told[method]?.(params)
        else if (params.item?.type === 'fileChange') changes.set(params.item.id, params.item.changes)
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
    const allowing = await allowingRules(codexHome)
    if (allowing !== undefined) throw new ArgumentRefusal(REFUSAL.forbidden, CODEX.text.rules(allowing))
    if (model !== undefined && nativeId === undefined) {
      const known = (await modelsOf(call)).map((offered) => offered.model)
      if (known.length > 0 && !known.includes(model)) throw new ArgumentRefusal(REFUSAL.invalidDecision, CODEX.text.model(known))
    }
    // Without the folder: with it the answer also names the repository's MCP servers, and switching off one that is not loaded is an error.
    const { config } = await call(CODEX.call.config, {})
    const opened = await call(nativeId === undefined ? CODEX.call.start : CODEX.call.resume, {
      ...(nativeId === undefined ? {} : { threadId: nativeId, excludeTurns: true }),
      ...(model === undefined ? {} : { model }), cwd, ...CODEX.policy, sandbox: CODEX.sandbox, developerInstructions: instructions,
      config: limitsFor([cwd, await realpath(cwd)], config),
    })
    if (!holds(opened)) throw new ArgumentRefusal(REFUSAL.forbidden, CODEX.text.policy)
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
      await checkFilters(programs, cwd)
      // Kept as the promise, so a stop that comes before the answer waits for the id it needs.
      turn = call(CODEX.call.turn, { threadId, input: text(message), ...CODEX.policy, ...(effort === undefined ? {} : { effort }) }).then((answer) => answer.turn.id)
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
  const { call, signedIn, end } = await connect({ programs, program, cwd: homedir(), handlers: UNHEARD, onBroken() {}, onExit() {}, logger })
  try {
    return signedIn ? { models: await modelsOf(call) } : { reason: NOT_READY.notSignedIn, models: [] }
  } finally { await end().catch(() => {}) }
}

export const codex = Object.freeze({
  id: ENGINE.codex, name: CODEX.name, command: CODEX.command, minimum: CODEX.minimum, environment: CODEX.environment, offers, open,
})
