/** Fishball's sessions on coding agents: one record, one copy of the agent's definition and one conversation each. */
import { randomBytes, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import { DEFINITION, NTR, OWN_AGENTS, TEXT, TOOLS } from './constants.js'
import { createConversation } from './conversation.js'
import { splitModel } from './ntr.js'
import { earlierBlocks, instructionBlocks, messageBlocks, textOf } from './prompt.js'
import { mayBeSilent } from './silence.js'

/**
 * @param {object} deps
 * @param deps.table - the session records (store.js)
 * @param deps.ntr - ntr.js
 * @param deps.text - Fishball's instructions (text.js)
 * @param {(request: object) => AsyncIterable<object>} deps.stream - DSH's `llm.stream`
 * @param {(sessionId: string) => string|undefined} deps.folderOf - a session's own folder
 * @param {(block: object) => Promise<object>} deps.image - an image block of DSH as MCP content
 * @param {string} deps.home - a mark of this Fishball in the ids of its definitions
 * @param {() => string} deps.url - where the tools are served
 * @param {() => string} deps.language - of what the owner reads
 */
export function createSessions({ table, ntr, text, stream, folderOf, image, home, url, language, logger }) {
  const prefix = `${DEFINITION.prefix}${home}-`
  /** session id -> `{definition, token, conversation, saved, answered}` of this process */
  const live = new Map()
  const byToken = new Map()

  const records = Object.freeze({
    get: (sessionId) => table.get(sessionId),
    async change(sessionId, patch) {
      const record = table.get(sessionId)
      if (record === undefined) return
      await table.put(sessionId, Object.fromEntries(Object.entries({ ...record, ...patch }).filter(([, value]) => value !== undefined)))
    },
  })

  const drop = (definition) => ntr.remove(definition).catch((error) => logger.warn('a session\'s agent was not removed: %s', error.message))
  async function discard(sessionId) {
    const held = live.get(sessionId)
    held?.conversation.stop()
    if (held !== undefined) byToken.delete(held.token)
    live.delete(sessionId)
    const record = table.get(sessionId)
    if (record === undefined) return
    await table.delete(sessionId)
    await drop(record.definition)
  }
  async function forget(sessionId) {
    await discard(sessionId)
    await text.forget(sessionId)
  }

  const modelOf = ({ definition, choice }) => (choice === undefined ? definition : definition + OWN_AGENTS.choice + choice)
  function hold(sessionId, { definition }) {
    const held = { definition, token: randomBytes(32).toString('hex') }
    held.conversation = createConversation({
      async * prompt({ blocks, signal }) {
        const model = modelOf(held)
        const user = { id: randomUUID(), role: 'user', content: blocks ?? [], source: { kind: 'user' } }
        // Without new words DSH-NTR has to see a tool's result last: then it goes on with the prompt that runs.
        const messages = blocks !== undefined ? [user] : [{ ...user, content: [{ type: 'text', text: '' }] },
          { id: randomUUID(), role: 'assistant', content: [], source: { kind: 'model', provider: NTR.provider, model } },
          { id: randomUUID(), role: 'tool', toolCallId: 'fishball', content: [], source: { kind: 'tool', callId: 'fishball' } }]
        // Without the effort, which `ntr.choose` has told DSH-NTR: DSH refuses one that it does not know of this copy's model yet.
        yield * stream({ provider: NTR.provider, model, sessionId: definition, messages, signal })
      },
      instructions: async () => (await text.of(sessionId)).text,
      async taken() {
        held.answered = true
        await records.change(sessionId, { started: true })
        if (held.mark !== undefined) await text.delivered(sessionId, { agentSession: records.get(sessionId).agentSession, mark: held.mark })
      },
      language,
      compacted: () => text.compacted(sessionId, { agentSession: records.get(sessionId).agentSession }),
    })
    live.set(sessionId, held)
    byToken.set(held.token, held)
    return held
  }

  /** The agent's definition for this session alone: its program, Fishball's tools, the session's folder. */
  async function save(sessionId, held, agent, signal) {
    const own = await ntr.definition(agent)
    const refusal = own === undefined ? TEXT.noAgent : await ntr.refusal(agent)
    if (refusal !== undefined) throw new Error(refusal)
    const folder = folderOf(sessionId)
    if (folder !== undefined) await fs.mkdir(folder, { recursive: true })
    await ntr.save({
      ...Object.fromEntries(DEFINITION.kept.filter((field) => own[field] !== undefined).map((field) => [field, own[field]])),
      id: held.definition, title: DEFINITION.title, idleTimeoutMs: DEFINITION.idleTimeoutMs, skillsMcpEnabled: false, sharedMcpEnabled: false,
      ...(folder === undefined ? {} : { cwd: folder, allowedCwdRoots: [folder] }),
      mcpServers: [{ name: TOOLS.server, transport: 'http', url: url(), headers: { Authorization: `Bearer ${held.token}` } }],
    })
    const unfit = await ntr.copyRefusal(held.definition, agent, signal)
    if (unfit !== undefined) throw new Error(unfit)
    held.saved = true
  }

  /** Whether the agent that spoke last in DSH's log is this one, so that its own session still knows the conversation. */
  function goesOn(record, held, { agent, choice }, messages) {
    // No model named any more: only a new session of the agent is on its own default again.
    if (record?.agent !== agent || (record.choice !== undefined && choice === undefined)) return false
    // It has answered nothing and does nothing: no session is worth keeping, and a new copy has what the owner has repaired since, a sign-in or the agent's setting.
    if (!record.started && !held?.conversation.running()) return false
    const last = messages.findLast(({ role }) => role === 'assistant')
    return last === undefined || (last.source?.provider === OWN_AGENTS.provider && splitModel(last.source.model).agent === agent)
  }
  async function renew(sessionId, agent) {
    await discard(sessionId)
    const record = { sessionId, agent, definition: prefix + randomBytes(8).toString('hex'), agentSession: randomUUID() }
    await table.put(sessionId, record)
    return hold(sessionId, record)
  }

  const resultOf = async ({ toolCallId, isError, content = [] }) => ({
    id: toolCallId, ...(isError ? { isError } : {}),
    content: await Promise.all(content.map((block) => (block.type === 'image' ? image(block) : { type: 'text', text: textOf([block]) }))),
  })

  async function * turn({ sessionId, model, messages, tools = [], reasoningEffort, signal }, again = false) {
    const { agent, choice } = splitModel(model)
    text.see?.(sessionId, messages.filter(({ role }) => role === 'system').map(({ content }) => textOf(content)).join('\n\n'))
    const known = table.get(sessionId)
    // After a restart DSH-NTR may have lost the agent's session; it would begin a new one without a word.
    const lost = !live.has(sessionId) && known?.acpSession !== undefined && (await ntr.session(known.definition))?.id !== known.acpSession
    const record = lost ? undefined : known
    const held = goesOn(record, live.get(sessionId), { agent, choice }, messages) ? live.get(sessionId) ?? hold(sessionId, record) : await renew(sessionId, agent)
    const { conversation } = held
    Object.assign(held, { choice, effort: reasoningEffort })
    conversation.offer(tools)

    const { agentSession, started, heard } = table.get(sessionId)
    // DSH leaves an empty answer out of its requests: what the agent has heard in silence is not told again.
    const last = messages.findLastIndex(({ role, id }) => role === 'assistant' || (id !== undefined && id === heard))
    const tail = messages.slice(last + 1).filter(({ role }) => role !== 'system')
    let pending
    try { pending = await text.pending(sessionId, { agentSession }) } catch (error) {
      // A preset that cannot be read: no agent starts or goes on without its instructions.
      conversation.stop()
      yield failed(`${TEXT.noText} ${error.message}`, OWN_AGENTS.textFailed)
      return
    }
    const said = tail.filter(({ role }) => role === 'user')
    const results = tail.filter(({ role, toolCallId }) => role === 'tool' && conversation.waitsFor(toolCallId))
    if (results.length > 0) {
      const answers = await Promise.all(results.map(resultOf))
      answers[0].content.push(...await asContent([...instructionBlocks(pending), ...said.flatMap(messageBlocks)]))
      if (pending.kind !== 'none') await text.delivered(sessionId, { agentSession, mark: pending.mark })
      yield * recorded(sessionId, conversation, conversation.resume(answers, signal), tail)
      return
    }

    try {
      if (!held.saved) await save(sessionId, held, agent, signal)
      const chosen = JSON.stringify([choice, reasoningEffort])
      if (held.chosen !== chosen) {
        await ntr.choose(held.definition, { model: modelOf(held), effort: reasoningEffort })
        await records.change(sessionId, { choice })
        held.chosen = chosen
      }
    } catch (error) {
      logger.warn('the agent of a session could not be started: %s', error.message)
      yield failed(`${TEXT.save} ${error.message}`, NTR.initFailed)
      return
    }
    held.mark = pending.kind === 'none' ? undefined : pending.mark
    const blocks = [...instructionBlocks(pending), ...(started || last < 0 ? [] : earlierBlocks(messages.slice(0, last + 1))), ...said.flatMap(messageBlocks)]
    let silent = true
    for await (const chunk of recorded(sessionId, conversation, conversation.start(blocks, signal, mayBeSilent(sessionId, said)), tail)) {
      // The agent lost the session it had before a restart: a new one gets the conversation from DSH's log, once.
      if (silent && !again && started && !held.answered && chunk.type === 'finish' && chunk.reason.failure?.code === NTR.initFailed) {
        await renew(sessionId, agent)
        yield * turn({ sessionId, model, messages, tools, reasoningEffort, signal }, true)
        return
      }
      silent = false
      yield chunk
    }
  }
  const asContent = (blocks) => Promise.all(blocks.map((block) => (block.type === 'image' ? image(block) : { type: 'text', text: textOf([block]) })))

  /** Once the prompt is over, and before DSH hears so: it reads no further than the end. */
  async function * recorded(sessionId, conversation, chunks, tail) {
    for await (const chunk of chunks) {
      if (chunk.type === 'finish' && chunk.reason.kind === 'stop') await records.change(sessionId, { heard: tail.at(-1)?.id })
      if (chunk.type === 'finish' && !conversation.running()) await settled(sessionId)
      yield chunk
    }
  }

  /** What became of the agent's session: whether it is on the chosen effort, and whether it is still the same. */
  async function settled(sessionId) {
    const record = table.get(sessionId)
    if (record === undefined) return
    let now
    try { now = await ntr.session(record.definition) } catch { return }
    // DSH-NTR drops a session whose first prompt brought nothing, as a silence that was asked for: the next message begins a new one and tells it everything.
    if (now === undefined) return void await records.change(sessionId, { started: undefined })
    const held = live.get(sessionId)
    if (held?.effort !== undefined && !now.values.includes(held.effort)) {
      logger.warn('the agent %s did not take the reasoning effort "%s"; it is told again at the next message', record.agent, held.effort)
      held.chosen = undefined
    }
    // An agent that quietly began a new session of its own knows nothing of the old one: it is told everything again at the next message.
    if (now.id === record.acpSession) return
    await records.change(sessionId, { acpSession: now.id, ...(record.acpSession === undefined ? {} : { agentSession: randomUUID(), started: undefined }) })
  }

  return Object.freeze({
    records, turn, forget,
    conversationOf: (token) => byToken.get(token)?.conversation,
    stop: (sessionId) => live.get(sessionId)?.conversation.stop(),
    running: () => new Map([...live.values()].filter(({ conversation }) => conversation.running()).map(({ definition, conversation }) => [definition, [...conversation.tools().map(({ name }) => name), ...Object.values(TOOLS.own)]])),
    /** Whether a coding agent has a copy for this session. */
    has: (sessionId) => table.get(sessionId) !== undefined,
    /** At the start: copies without a record, and records of sessions nobody opens again. */
    async tidy(over) {
      for (const [sessionId] of [...table.entries()]) if (over(sessionId)) await forget(sessionId)
      const all = await ntr.all()
      // Read after DSH-NTR's list: a copy that came meanwhile has its record first.
      const kept = new Set([...table.entries()].map(([, { definition }]) => definition))
      for (const { id } of all) if (id.startsWith(prefix) && !kept.has(id)) await drop(id)
    },
    close() { for (const { conversation } of live.values()) conversation.stop() },
  })
}

export const failed = (message, code) => ({ type: 'finish', reason: { kind: 'error', failure: { message, code } } })
