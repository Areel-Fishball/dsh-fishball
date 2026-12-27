/**
 * A fake `codex app-server` (agent.mjs says what a fake is), after the real 0.180.0: the shapes and the order of its messages were
 * taken from a run of the real program without a sign-in (initialize to interrupt and resume), and every line is checked against the
 * schema that program writes (vendor/codex-app-server.schema.json).
 *
 * `config.json`: {version, account, requiresOpenaiAuth, models, mcpServers, policy}: `policy` replaces fields of what
 * thread/start and thread/resume answer, as an owner's or administrator's own settings would.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { DEFAULT_TEXT, openAgent, openWire, ran, runTurn, schemaChecks, sleep } from './agent.mjs'

const INVALID_REQUEST = -32600
const refuse = (message) => { throw Object.assign(new Error(message), { code: INVALID_REQUEST }) }
const seconds = () => Math.floor(Date.now() / 1000)

export async function main(dir) {
  const agent = openAgent(dir)
  const argv = process.argv.slice(2)
  if (argv[0] === '--version') { process.stdout.write(`${agent.config().versionLine ?? 'codex-cli ' + agent.config().version}\n`); return }
  if (argv[0] !== 'app-server') { agent.journal('invalid', { where: 'argv', problems: ['not app-server'], message: argv }); process.exit(2) }

  const checks = schemaChecks(agent.config().schema, agent.config().ajv)
  const { methods, experimental } = checks.vendor
  const threadsFile = path.join(dir, 'threads.json')
  const threads = () => (existsSync(threadsFile) ? JSON.parse(readFileSync(threadsFile, 'utf8')) : {})
  const saveThread = (thread) => writeFileSync(threadsFile, JSON.stringify({ ...threads(), [thread.id]: thread }))
  let initialized = false
  let experimentalApi = false
  let turn
  let settings
  const threadOf = ({ id, cwd, model }) => ({
    id, sessionId: id, preview: '', ephemeral: false, historyMode: 'paginated', modelProvider: 'openai', model, createdAt: seconds(), updatedAt: seconds(),
    status: { type: 'idle' }, path: null, cwd, cliVersion: agent.config().version, originator: 'fishball', source: 'vscode', turns: [], environments: [], canAcceptDirectInput: true, projectId: null,
  })
  /** What Codex says it will hold a thread to: what it was told, unless its owner's own settings decide otherwise (`policy`). */
  const answerOf = (thread, params) => ({
    thread: threadOf(thread), model: thread.model, modelProvider: 'openai', cwd: thread.cwd, instructionSources: [], runtimeWorkspaceRoots: [thread.cwd], disabledPluginIds: [], multiAgentMode: 'explicitRequestOnly',
    approvalPolicy: params.approvalPolicy ?? 'on-request', approvalsReviewer: params.approvalsReviewer ?? 'user',
    sandbox: sandboxOf(params), reasoningEffort: null, serviceTier: null, ...(agent.config().policy ?? {}),
  })
  function sandboxOf({ sandbox = 'workspace-write', config = {} }) {
    if (sandbox === 'danger-full-access') return { type: 'dangerFullAccess' }
    if (sandbox === 'read-only') return { type: 'readOnly', networkAccess: false }
    const own = config?.sandbox_workspace_write ?? {}
    return { type: 'workspaceWrite', writableRoots: own.writable_roots ?? [], networkAccess: own.network_access ?? false, excludeTmpdirEnvVar: false, excludeSlashTmp: false }
  }

  const turnOf = (of, status, error = null) => ({
    id: of.id, clientTurnId: null, rootTurnId: of.id, items: [], itemsView: 'notLoaded', status, error, startedAt: of.startedAt, completedAt: status === 'inProgress' ? null : seconds(), durationMs: status === 'inProgress' ? null : 1,
  })
  const at = (of) => ({ threadId: settings.threadId, turnId: of.id })
  const itemStarted = (of, item) => wire.tell('item/started', { ...at(of), item, startedAtMs: Date.now() })
  const itemCompleted = (of, item) => wire.tell('item/completed', { ...at(of), item, completedAtMs: Date.now() })
  function end(of, status, error) {
    if (of.over) return
    of.over = true
    if (turn === of) turn = undefined
    wire.tell('turn/completed', { threadId: settings.threadId, turn: turnOf(of, status, error) })
  }

  /** One request of the agent's own: it stops waiting when the turn is interrupted, as Codex does (`serverRequest/resolved`). */
  async function asks(of, method, params, options) {
    const answer = wire.ask(method, params, options)
    let settled = false
    void answer.then(() => { settled = true })
    while (!settled && !of.over) await Promise.race([answer, sleep(20)])
    return settled ? answer : undefined
  }

  const ASKS = {
    async command(of, step) {
      const item = { type: 'commandExecution', id: step.itemId ?? `call_${step.id}`, command: step.command, cwd: step.cwd ?? settings.cwd, commandActions: [{ type: 'unknown', command: step.command }], source: 'agent', status: 'inProgress', processId: null, aggregatedOutput: null, exitCode: null, durationMs: null }
      if (step.noItem !== true) itemStarted(of, item)
      const answer = await asks(of, 'item/commandExecution/requestApproval', {
        ...at(of), itemId: item.id, startedAtMs: Date.now(), ...(step.host === undefined ? { command: step.command, cwd: item.cwd, commandActions: item.commandActions } : { networkApprovalContext: { host: step.host, protocol: 'https' } }),
        reason: step.reason ?? null, proposedExecpolicyAmendment: step.amendment ?? null, availableDecisions: ['accept', 'acceptForSession', 'cancel'], ...(step.more ?? {}),
      })
      return [answer?.result?.decision, (allowed) => itemCompleted(of, { ...item, status: allowed ? 'completed' : 'declined', aggregatedOutput: allowed ? 'fbtest output' : null, exitCode: allowed ? 0 : null })]
    },
    async files(of, step) {
      const item = { type: 'fileChange', id: `call_${step.id}`, changes: step.changes, status: 'inProgress' }
      if (step.noItem !== true) itemStarted(of, item)
      // It may tell another list after it named the item: before it asks (`updated`), or while it waits (`later`, once its gate opens).
      const updated = (changes, itemId = item.id, more = {}) => { wire.tell('item/fileChange/patchUpdated', { ...at(of), itemId, changes, ...more }); if (itemId === item.id && more.turnId === undefined) item.changes = changes }
      if (step.updated !== undefined) updated(step.updated)
      if (step.elsewhere !== undefined) updated(step.elsewhere, item.id, { turnId: 'fbtest-other-turn' })
      if (step.later !== undefined) void (async () => { for (const { gate, changes } of step.later) { await agent.gate(gate, () => of.over); if (!of.over) updated(changes) } })()
      const answer = await asks(of, 'item/fileChange/requestApproval', { ...at(of), itemId: item.id, startedAtMs: Date.now(), reason: step.reason ?? null, grantRoot: step.grantRoot ?? null })
      return [answer?.result?.decision, (allowed) => itemCompleted(of, { ...item, status: allowed ? 'completed' : 'declined' })]
    },
    /** More of the machine for the rest of the turn: `permissions` that hold anything are a grant. */
    async permissions(of, step) {
      const answer = await asks(of, 'item/permissions/requestApproval', { ...at(of), itemId: `call_${step.id}`, startedAtMs: Date.now(), cwd: settings.cwd, reason: null, permissions: step.permissions })
      const granted = Object.values(answer?.result?.permissions ?? {}).some((value) => value !== null && Object.keys(value ?? {}).length > 0)
      return [granted ? 'accept' : 'decline', () => {}]
    },
    async elicitation(of, step) {
      const answer = await asks(of, 'mcpServer/elicitation/request', { threadId: settings.threadId, turnId: of.id, serverName: 'fbtest-server', mode: 'form', message: 'fbtest asks', requestedSchema: { type: 'object', properties: {} }, _meta: null })
      return [answer?.result?.action === 'accept' ? 'accept' : 'decline', () => {}]
    },
    /** The two requests of the older protocol, still in the schema. */
    async exec(of, step) {
      const answer = await asks(of, 'execCommandApproval', { conversationId: settings.threadId, callId: `call_${step.id}`, command: ['bash', '-lc', step.command], cwd: settings.cwd, parsedCmd: [], reason: null })
      return [String(answer?.result?.decision).startsWith('approved') || typeof answer?.result?.decision?.approved_execpolicy_amendment === 'object' ? 'accept' : 'decline', () => {}]
    },
    async patch(of, step) {
      const answer = await asks(of, 'applyPatchApproval', { conversationId: settings.threadId, callId: `call_${step.id}`, fileChanges: { '/etc/fbtest': { type: 'add', content: 'x' } }, reason: null, grantRoot: null })
      return [String(answer?.result?.decision).startsWith('approved') ? 'accept' : 'decline', () => {}]
    },
  }

  const face = {
    async step(of, step) {
      if ('say' in step) {
        const id = 'msg_' + randomUUID()
        const item = { type: 'agentMessage', id, text: '', phase: step.phase ?? null, memoryCitation: null }
        itemStarted(of, item)
        for (const delta of step.say.match(/[\s\S]{1,2000}/g) ?? []) wire.tell('item/agentMessage/delta', { ...at(of), itemId: id, delta })
        if (step.unfinished !== true) itemCompleted(of, { ...item, text: step.say })
      } else if ('think' in step) itemCompleted(of, { type: 'reasoning', id: 'rs_' + randomUUID(), summary: [step.think], content: [] })
      else if ('run' in step) {
        const item = { type: 'commandExecution', id: 'call_' + randomUUID(), command: step.run.command, cwd: settings.cwd, commandActions: [], source: 'agent', status: 'inProgress', processId: null, aggregatedOutput: null, exitCode: null, durationMs: null }
        itemStarted(of, item)
        itemCompleted(of, { ...item, status: 'completed', aggregatedOutput: step.run.output ?? '', exitCode: step.run.exitCode ?? 0, durationMs: 1 })
      } else if ('ask' in step) {
        const { ask } = step
        const [decision, finish] = await ASKS[ask.kind ?? 'command'](of, ask)
        agent.journal('decision', { id: ask.id, decision: decision ?? null })
        // Only these words let a call run; anything else, an answer Codex would not understand included, does not.
        const allowed = ['accept', 'acceptForSession'].includes(decision) || (decision !== null && typeof decision === 'object')
        if (allowed) ran(agent, ask.id, ask.command)
        if (!of.over) finish(allowed)
        if (decision === 'cancel') end(of, 'interrupted')
      } else if ('question' in step) {
        const { id, questions } = step.question
        const answer = await asks(of, 'item/tool/requestUserInput', { ...at(of), itemId: `call_${id}`, isBlocking: true, questions })
        agent.journal('answers', { id, answers: answer?.result?.answers ?? null, error: answer?.error ?? null })
      } else if ('plan' in step) wire.tell('turn/plan/updated', { ...at(of), explanation: null, plan: step.plan })
      else if ('retrying' in step) wire.tell('error', { ...at(of), willRetry: true, error: { message: step.retrying, codexErrorInfo: null, additionalDetails: null } })
      else if ('tell' in step) wire.tell(step.tell.method, { ...at(of), ...step.tell.params }, { raw: true })
      else if ('request' in step) {
        const answer = await asks(of, step.request.method, { ...at(of), ...step.request.params }, { raw: true })
        agent.journal('answered', { method: step.request.method, answer: answer ?? null })
      } else if ('endTwice' in step) {
        end(of, 'completed')
        wire.tell('turn/completed', { threadId: settings.threadId, turn: turnOf(of, 'failed', { message: 'fbtest second end' }) })
      } else if ('endThenRefuseSteer' in step) of.refusesSteer = true
      else throw new Error('fake codex: unknown step ' + JSON.stringify(step))
    },
    finished: (of) => end(of, 'completed'),
    failed(of, message) {
      const error = { message, codexErrorInfo: null, additionalDetails: null }
      wire.tell('error', { ...at(of), willRetry: false, error })
      end(of, 'failed', error)
    },
  }

  const textOf = (input) => input.filter(({ type }) => type === 'text').map(({ text }) => text).join('\n')
  function userMessage(of, input) {
    const item = { type: 'userMessage', id: 'item_' + randomUUID(), clientId: null, content: input }
    itemStarted(of, item)
    itemCompleted(of, item)
  }
  const REQUESTS = {
    initialize({ clientInfo, capabilities }) {
      if (initialized) refuse('Already initialized')
      initialized = true
      experimentalApi = capabilities?.experimentalApi === true
      return { userAgent: `${clientInfo.name}/${agent.config().version} (fbtest)`, codexHome: process.env.CODEX_HOME ?? path.join(process.env.HOME, '.codex'), platformFamily: 'unix', platformOs: 'linux' }
    },
    'account/read': () => ({ account: agent.config().account, requiresOpenaiAuth: agent.config().requiresOpenaiAuth !== false, userId: null, workspaceRouting: null }),
    'config/read': () => ({ config: { mcp_servers: Object.fromEntries((agent.config().mcpServers ?? []).map((name) => [name, { command: 'fbtest-mcp', enabled: true }])), ...(agent.config().ownerConfig ?? {}) }, origins: {} }),
    'model/list': () => ({ data: agent.config().models.map(({ model, efforts }, index) => ({
      id: model, model, displayName: model.toUpperCase(), description: 'fbtest', hidden: false, isDefault: index === 0, defaultReasoningEffort: efforts[0],
      supportedReasoningEfforts: efforts.map((reasoningEffort) => ({ reasoningEffort, description: '' })), inputModalities: ['text'],
    })), nextCursor: null }),
    'thread/start'(params) {
      const thread = { id: randomUUID(), cwd: params.cwd ?? process.cwd(), model: params.model ?? agent.config().models[0].model }
      saveThread(thread)
      settings = { threadId: thread.id, cwd: thread.cwd }
      setImmediate(() => wire.tell('thread/started', { thread: threadOf(thread) }))
      return answerOf(thread, params)
    },
    'thread/resume'(params) {
      const thread = threads()[params.threadId]
      if (thread === undefined || agent.config().forgets === true) refuse('no rollout found for thread id ' + params.threadId)
      settings = { threadId: thread.id, cwd: params.cwd ?? thread.cwd }
      return answerOf(thread, params)
    },
    'turn/start'({ threadId, input }) {
      if (threadId !== settings?.threadId) refuse('thread not found: ' + threadId)
      if (turn !== undefined) agent.journal('invalid', { where: 'client asks turn/start', problems: ['a second turn while one runs'] })
      const refused = agent.config().refusesTurn
      if (refused !== undefined) refuse(refused)
      const of = { id: randomUUID(), startedAt: seconds(), over: false }
      turn = of
      const steps = agent.stepsOf(textOf(input))
      agent.journal('turn', { turn: of.id, text: textOf(input) })
      setImmediate(() => {
        wire.tell('turn/started', { threadId, turn: turnOf(of, 'inProgress') })
        userMessage(of, input)
        void runTurn(agent, face, of, steps.length > 0 ? steps : [{ say: DEFAULT_TEXT }])
      })
      return { turn: turnOf(of, 'inProgress') }
    },
    'turn/steer'({ expectedTurnId, input }) {
      if (turn?.refusesSteer === true) end(turn, 'completed')
      if (turn === undefined) refuse('no active turn to steer')
      if (turn.id !== expectedTurnId) refuse(`expected active turn id ${expectedTurnId} but found ${turn.id}`)
      agent.journal('steer', { turn: turn.id, text: textOf(input) })
      const of = turn
      of.steps?.push(...agent.stepsOf(textOf(input)))
      setImmediate(() => userMessage(of, input))
      return { turnId: of.id }
    },
    'turn/interrupt'({ turnId }) {
      agent.journal('interrupt', { turn: turnId })
      if (turn?.id !== turnId) refuse('no active turn to interrupt')
      const of = turn
      if (of.deaf !== true && agent.config().ignoresInterrupt !== true) setImmediate(() => end(of, 'interrupted'))
      return {}
    },
  }
  const lookup = {
    client: (method) => methods.client[method], server: (method) => methods.server[method], told: (method) => methods.told[method],
    // The one notification a client sends; it has no parameters.
    sent: (method) => (method === 'initialized' ? null : undefined),
    refuses(definition, params) {
      const problems = initialized || definition === 'InitializeParams' ? [] : ['asked before initialize']
      if (!experimentalApi) problems.push(...(experimental[definition] ?? []).filter((field) => params?.[field] !== undefined && params[field] !== null).map((field) => `${definition}.${field} requires experimentalApi capability`))
      return problems
    },
  }
  const wire = openWire(agent, { checks, lookup, versioned: false, on: { request: (method, params) => REQUESTS[method](params), notification: () => {} } })
}
