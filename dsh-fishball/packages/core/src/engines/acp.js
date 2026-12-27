/**
 * An agent that speaks the Agent Client Protocol (version 1, stable) as an engine: JSON-RPC over the program's own stdin and
 * stdout, checked against schema/v1 of @agentclientprotocol/sdk 2.16.1. What one agent does its own way is in its profile
 * (antigravity.js); nothing here names an agent.
 *
 * A turn is one `session/prompt` call, which answers when the turn ends. The protocol has no way to add to a running turn, so
 * a message that comes meanwhile is the next turn (hosted.js). Its approvals carry no reason back to the agent either.
 * Only options that hold for one call are ever chosen: nothing here allows a call for later.
 */
import { randomUUID } from 'node:crypto'
import { LOG, NOT_READY, NOT_READY_TEXT, PROGRAM, RECORD, SESSION } from './constants.js'
import { createLineRpc } from './line-rpc.js'
import { maskSecrets } from './mask.js'
import { ArgumentRefusal, diagnosticOf, REFUSAL, RefusalError } from './support.js'

const { type: TYPE, status: STATUS, tool: KIND } = RECORD

/** The protocol's own words. */
const ACP = Object.freeze({
  version: 1, client: Object.freeze({ name: 'fishball', title: 'Fishball', version: '1' }),
  /** The agent does its own file and terminal work: this client offers it neither. */
  capabilities: Object.freeze({ fs: Object.freeze({ readTextFile: false, writeTextFile: false }), terminal: false }),
  call: Object.freeze({
    initialize: 'initialize', start: 'session/new', resume: 'session/resume', load: 'session/load', prompt: 'session/prompt', cancel: 'session/cancel',
    option: 'session/set_config_option', mode: 'session/set_mode',
  }),
  update: 'session/update', permission: 'session/request_permission',
  signInNeeded: -32000,
  category: Object.freeze({ mode: 'mode', model: 'model', effort: 'thought_level' }),
  /** The one kind of option that says each answer; a cancelled request has none, and chooses nothing. */
  option: Object.freeze({ [SESSION.answer.allowed]: 'allow_once', [SESSION.answer.rejected]: 'reject_once' }),
  selected: 'selected', cancelled: Object.freeze({ outcome: Object.freeze({ outcome: 'cancelled' }) }),
  /** A turn that ran out of tokens still gave its output, as DSH counts it. */
  outcome: Object.freeze({ end_turn: SESSION.outcome.completed, max_tokens: SESSION.outcome.completed, cancelled: SESSION.outcome.stopped }),
  status: Object.freeze({ pending: STATUS.running, in_progress: STATUS.running, completed: STATUS.done, failed: STATUS.failed }),
  kind: Object.freeze({ read: KIND.read, edit: KIND.edit, delete: KIND.edit, move: KIND.edit, search: KIND.search, execute: KIND.command, fetch: KIND.web }),
  execute: 'execute',
  text: Object.freeze({
    command: (command) => `Run: ${command}`,
    ended: (reason) => `the turn ended: ${reason}`,
    mode: (name) => `${name} did not take the mode in which it asks before it acts. No session was started.`,
    left: (mode) => `the agent left the mode in which it asks, for ${mode}`,
    choice: (name, what, known) => `${name} offers these ${what}: ${known.join(', ')}.`,
    noChoice: (name, what) => `${name} offers no choice of ${what}: omit it.`,
  }),
})
/** How a call reads to the manager; there is no sandbox to rely on, so a command is judged as one that may do anything. */
const TOOL = Object.freeze({ command: 'bash', other: (kind) => `agent_${kind}`, outside: 'danger-full-access' })

const isText = (block) => block?.type === 'text'
const given = (fields) => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined && value !== null))
/** A select option's values, whether the agent groups them or not. */
const valuesOf = (option) => option.options.flatMap((entry) => entry.options ?? [entry]).map(({ value }) => value)
const optionOf = (options, category) => options?.find((entry) => entry.category === category && entry.options !== undefined)
const asText = (value) => (typeof value === 'string' ? value : JSON.stringify(value))

/** A tool call, as far as it is known, as a record entry. */
function entryOf(call, profile) {
  const content = call.content ?? []
  const texts = content.filter(({ type, content: block }) => type === 'content' && isText(block)).map(({ content: block }) => block.text)
  const diffs = content.filter(({ type }) => type === 'diff').map(({ path, oldText, newText }) => ({ path, change: oldText === null || oldText === undefined ? 'add' : 'edit', old: oldText ?? '', new: newText }))
  return given({
    id: call.toolCallId, type: TYPE.tool, status: ACP.status[call.status] ?? STATUS.running, name: call.name ?? call.kind ?? KIND.other,
    kind: ACP.kind[call.kind] ?? KIND.other, title: profile.commandOf(call.rawInput)?.command ?? call.title ?? '',
    input: call.rawInput === undefined ? undefined : asText(call.rawInput),
    output: texts.length > 0 ? texts.join('\n') : call.rawOutput === undefined || call.rawOutput === null ? undefined : asText(call.rawOutput),
    diffs: diffs.length > 0 ? diffs : undefined,
  })
}

/** One conversation (hosted.js says what a driver answers). */
async function open(profile, { programs, program, cwd, nativeId, model, effort, fullAccess, instructions, host, logger }) {
  const guard = () => profile.guard({ cwd, home: programs.home(), fullAccess })
  await guard()
  const run = programs.spawn([program, ...profile.arguments, ...(fullAccess ? profile.fullAccess : [])], { cwd, environment: programs.environment(profile.environment) })
  let over = false
  let sessionId = nativeId
  /** Before the conversation is open its agent may tell its whole history again, which the record already has. */
  let listening = false
  /** toolCallId → everything told of that call; an update names only what changed. */
  const calls = new Map()
  /** The calls of turns that are over: what is still asked for them is nobody's to answer. */
  const past = new Set()
  /** The text entry being written, if any. */
  let writing

  function finishText() {
    if (writing === undefined) return
    const { entry } = writing
    writing = undefined
    host.put({ ...entry, status: STATUS.done })
  }
  function onText(type, { content, messageId }, more) {
    if (!isText(content)) return
    if (writing?.entry.type !== type || (writing.messageId ?? messageId) !== messageId) {
      finishText()
      writing = { messageId, entry: { id: `${type}-${randomUUID()}`, type, text: '', status: STATUS.running, ...more } }
    }
    writing.entry = { ...writing.entry, text: writing.entry.text + content.text }
    host.put(writing.entry, { growing: true })
  }
  const known = (told) => {
    const call = { ...calls.get(told.toolCallId), ...given(told) }
    calls.set(told.toolCallId, call)
    return call
  }
  function onCall(update) {
    finishText()
    host.put(entryOf(known(update), profile))
  }
  /** The mode is what makes the agent ask: one that leaves it by itself is ended, with its turn. */
  function onMode(mode) {
    if (!fullAccess && mode !== undefined && !profile.modes.includes(mode)) throw new Error(ACP.text.left(mode))
  }
  const updates = Object.freeze({
    agent_message_chunk: (update) => onText(TYPE.message, update, { role: RECORD.role.assistant }),
    agent_thought_chunk: (update) => onText(TYPE.reasoning, update),
    tool_call: onCall,
    tool_call_update: onCall,
    plan: ({ entries }) => host.put({ id: `${TYPE.plan}-${sessionId}`, type: TYPE.plan, status: STATUS.running, steps: entries.map(({ content, status }) => ({ text: content, status: ACP.status[status] ?? status })) }),
    current_mode_update: ({ currentModeId }) => onMode(currentModeId),
    config_option_update: ({ configOptions }) => onMode(optionOf(configOptions, ACP.category.mode)?.currentValue),
  })

  async function approve({ sessionId: asking, toolCall, options }) {
    // Another conversation's request, or one of a turn that is over, is not this turn's to answer.
    if (asking !== sessionId || past.has(toolCall.toolCallId)) return ACP.cancelled
    const call = known(toolCall)
    const shell = call.kind === ACP.execute ? profile.commandOf(call.rawInput) : undefined
    const about = { callId: call.toolCallId, reason: '', mode: TOOL.outside }
    // What an allow lets through is the whole call, so all that is known of it is shown. A command that names no folder runs in the session's.
    const plain = call.content?.length > 0 ? undefined : profile.plainOf(call.rawInput)
    const extra = plain === undefined ? {} : { plain }
    const args = given({ title: call.title, input: call.rawInput, content: call.content, locations: call.locations })
    const answer = await host.approve(shell === undefined
      ? { ...about, toolName: TOOL.other(call.kind ?? KIND.other), args, summary: call.title ?? '', ...extra }
      : { ...about, toolName: TOOL.command, args: { command: shell.command, ...args }, reason: call.title ?? '', summary: ACP.text.command(shell.command), workdir: shell.cwd ?? cwd, ...extra })
    const wanted = ACP.option[answer.outcome]
    if (wanted === undefined) return ACP.cancelled
    // One option that says exactly this; two of a kind mean something this client does not know.
    const fitting = options.filter(({ kind }) => kind === wanted)
    return fitting.length === 1 ? { outcome: { outcome: ACP.selected, optionId: fitting[0].optionId } } : ACP.cancelled
  }

  function onBroken(error) {
    rpc.close()
    host.broken(error)
    void run.end().catch(() => {})
  }
  const rpc = createLineRpc({ input: run.stdin, output: run.stdout, versioned: true }, {
    request: async (method, params) => (method === ACP.permission ? approve(params) : undefined),
    // What another conversation says on this line (a subagent's) is not this session's.
    notification(method, { sessionId: told, update }) {
      if (listening && method === ACP.update && told === sessionId && Object.hasOwn(updates, update?.sessionUpdate)) updates[update.sessionUpdate](update)
    },
    broken: onBroken,
  }, logger)
  const gone = run.done.then(() => {}, () => {}).then(() => {
    rpc.close()
    if (!over) host.exited()
  })
  const close = async () => {
    over = true
    rpc.close()
    await run.end()
    await gone
  }
  const call = (method, params) => rpc.request(method, params, { timeoutMs: PROGRAM.openWaitMs })
  const refusal = (code, text) => new ArgumentRefusal(code, text)

  /** Chooses `value` in `option`, and looks at what the agent answers: whether it is chosen now. */
  async function choose(option, value) {
    if (option.currentValue === value) return true
    const { configOptions } = await call(ACP.call.option, { sessionId, configId: option.id, value })
    return configOptions?.find(({ id }) => id === option.id)?.currentValue === value
  }
  /** The model or effort the manager named, out of what the agent offers. */
  async function chooseNamed(options, category, value, what) {
    if (value === undefined) return
    const option = optionOf(options, category)
    if (option === undefined) throw refusal(REFUSAL.invalidDecision, ACP.text.noChoice(profile.name, what))
    const values = valuesOf(option)
    if (!values.includes(value)) throw refusal(REFUSAL.invalidDecision, ACP.text.choice(profile.name, what, values))
    await choose(option, value)
  }
  /** Whether the agent is now in a mode in which it asks. */
  async function askingMode({ configOptions, modes }) {
    const option = optionOf(configOptions, ACP.category.mode)
    if (option !== undefined) {
      const mode = profile.modes.find((id) => valuesOf(option).includes(id))
      return mode !== undefined && choose(option, mode)
    }
    const mode = profile.modes.find((id) => modes?.availableModes.some((offered) => offered.id === id))
    if (mode === undefined) return false
    if (modes.currentModeId !== mode) await call(ACP.call.mode, { sessionId, modeId: mode })
    return true
  }

  let first = nativeId === undefined
  try {
    const { protocolVersion, agentCapabilities: can = {} } = await call(ACP.call.initialize, { protocolVersion: ACP.version, clientCapabilities: ACP.capabilities, clientInfo: ACP.client })
    if (protocolVersion !== ACP.version) throw refusal(REFUSAL.operationFailed, NOT_READY_TEXT[NOT_READY.failed](profile.name))
    const does = given(can.sessionCapabilities ?? {})
    const takesInstructions = does.systemPrompt !== undefined
    const place = { cwd, mcpServers: [], ...(takesInstructions ? { systemPrompt: { mode: 'append', content: [{ type: 'text', text: instructions }] } } : {}) }
    // Resume tells no history; load is the older way.
    const reopen = does.resume === undefined ? ACP.call.load : ACP.call.resume
    const opened = nativeId === undefined ? await call(ACP.call.start, place) : await call(reopen, { sessionId: nativeId, ...place })
    sessionId ??= opened.sessionId
    // The mode first: an agent may start in one that acts unasked.
    if (!fullAccess && !await askingMode(opened)) throw refusal(REFUSAL.forbidden, ACP.text.mode(profile.name))
    await chooseNamed(opened.configOptions, ACP.category.model, model, 'models')
    await chooseNamed(opened.configOptions, ACP.category.effort, effort, 'efforts')
    // An agent without a place for instructions reads them before its first message.
    if (takesInstructions) first = false
    listening = true
  } catch (error) {
    await close().catch(() => {})
    if (error instanceof RefusalError) throw error
    logger.warn(LOG.format, LOG.openFailed, diagnosticOf(error))
    if (error?.answer?.code === ACP.signInNeeded) throw refusal(REFUSAL.featureOff, NOT_READY_TEXT[NOT_READY.notSignedIn](profile.name))
    throw refusal(REFUSAL.operationFailed, error?.answer?.message === undefined ? NOT_READY_TEXT[NOT_READY.failed](profile.name) : maskSecrets(String(error.answer.message)))
  }

  function ended(end) {
    finishText()
    for (const id of calls.keys()) past.add(id)
    calls.clear()
    host.turnEnded(end)
  }
  return Object.freeze({
    nativeId: sessionId,
    async prompt(message) {
      // A turn may have written what would let the next one act unasked.
      await guard()
      const text = first ? `${instructions}\n\n${message}` : message
      first = false
      // Answered when the turn ends, so it is not waited for; a program that ends meanwhile is told by its exit.
      rpc.request(ACP.call.prompt, { sessionId, prompt: [{ type: 'text', text }] }).then(
        ({ stopReason }) => ended({ outcome: ACP.outcome[stopReason] ?? SESSION.outcome.failed, ...(ACP.outcome[stopReason] === undefined ? { message: ACP.text.ended(stopReason) } : {}) }),
        (error) => { if (error.answer !== undefined) ended({ outcome: SESSION.outcome.failed, message: String(error.answer.message) }) },
      ).catch(onBroken)
    },
    async interrupt() { rpc.notify(ACP.call.cancel, { sessionId }) },
    close,
  })
}

/**
 * @param profile - `{id, name, command, minimum, tested, environment, arguments, fullAccess, modes, isSignedIn({programs, program}),
 *   commandOf(rawInput), plainOf(rawInput), guard({cwd, home, fullAccess})}`: the arguments with which the agent asks nothing; the modes in which it asks
 *   before it runs a command, best first; whether it has a sign-in; its own way to write a command; and a check of its settings, which
 *   refuses when they would let calls run unasked; asked again before each turn, since a turn may have written them
 * @returns an engine for hosted.js. An agent tells its models only inside a conversation, so none are offered before one.
 */
export const createAcpEngine = (profile) => Object.freeze({
  id: profile.id, name: profile.name, command: profile.command, minimum: profile.minimum, tested: profile.tested, environment: profile.environment,
  offers: async (found) => ({ ...(await profile.isSignedIn(found) ? {} : { reason: NOT_READY.notSignedIn }), models: [] }), open: (input) => open(profile, input),
})
