/**
 * DSH-NTR as Fishball's own sessions use it. Its browser interface has no in-process entry, so it is called over DSH's own listener on
 * this computer, with a key that lives in this process only.
 */
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { ANTIGRAVITY, DEFINITION, NTR, OWN_AGENTS, TEXT } from './constants.js'
import { asOwner, keepOwner } from './owner.js'

const HEADER = 'x-fishball-own-agents'

/** The names a definition's program goes by: its command and the package an `npx` line starts. */
export const programsOf = ({ command = '', args = [] }) => [command, ...args].map(String)
const nameOf = (word) => word.split(/[\\/]/).at(-1).toLowerCase().replace(/\.(exe|cmd|bat)$/, '')
const eligible = (agent) => !agent.id.startsWith(DEFINITION.prefix) && !programsOf(agent).some((word) => ANTIGRAVITY.includes(nameOf(word)))

/** `agent@model` taken apart. */
export function splitModel(model) {
  const at = model.indexOf(OWN_AGENTS.choice)
  return at < 0 ? { agent: model } : { agent: model.slice(0, at), choice: model.slice(at + 1) }
}

/** @param {() => object | undefined} [options.owner] the owner's variables (owner.js) while this DSH's home is not the owner's */
export function createNtr(ctx, { owner = () => undefined, logger } = {}) {
  const key = randomBytes(32).toString('hex')
  const matches = (value) => typeof value === 'string' && value.length === key.length && timingSafeEqual(Buffer.from(value), Buffer.from(key))
  ctx['connection:authentication'].register({
    authenticate({ headers }) {
      return matches(typeof headers.get === 'function' ? headers.get(HEADER) : headers[HEADER]) ? ctx.connection.browserPeer : undefined
    },
  })

  async function rpc(method, payload = {}) {
    const answer = await fetch(`http://127.0.0.1:${ctx.webServer.port}${NTR.path}${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json', [HEADER]: key },
      body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method, payload }),
    })
    const { result } = await answer.json()
    if (result?.ok !== true) throw new Error(result?.error?.message ?? `${method}: ${answer.status}`)
    return result.value
  }

  const file = path.join(process.env[NTR.state.variable] || path.join(os.homedir(), ...NTR.state.folder), NTR.state.file)
  /** All definitions whole: the list of the RPC leaves out their environment and their MCP servers. */
  async function stored() {
    try { return JSON.parse(await fs.readFile(file, 'utf8')).agents ?? [] } catch (error) {
      if (error.code === 'ENOENT') return []
      throw error
    }
  }
  const definitions = async () => (await stored()).filter(({ id }) => !id.startsWith(DEFINITION.prefix))
  const save = (definition, saveMode = 'direct') => rpc(NTR.rpc.save, { ...definition, saveMode })
  const kept = keepOwner({ definitions, save: (definition) => save(definition, 'defer'), file, owner, logger })

  /**
   * Whether an agent takes MCP servers over HTTP, without which it has none of Fishball's tools: what it last reported to this process.
   * DSH-NTR's list tells it only while a program of the agent runs, so it is kept here; a new start of DSH begins with nothing known.
   */
  const takesTools = new Map()
  const all = async () => {
    await kept.settled()
    const { agents } = await rpc(NTR.rpc.agents)
    for (const { id, agentCapabilities } of agents) if (agentCapabilities !== undefined) takesTools.set(id, agentCapabilities.mcpCapabilities?.http === true)
    return agents
  }
  /** Learned from `copy`, a definition for one session that was just saved. Resolves with `undefined` where nothing was reported. */
  async function learn(copy, signal) {
    // DSH-NTR takes the servers out of the definition of a program that it knows to take none.
    if ((await stored()).some(({ id, mcpServers = [] }) => id === copy && mcpServers.length === 0)) return false
    // It starts a saved agent once, to learn its models.
    for (const end = Date.now() + NTR.reportMs; Date.now() < end && !signal?.aborted; await pause(NTR.reportEveryMs)) {
      const state = (await all()).find(({ id }) => id === copy)?.state
      if (takesTools.has(copy) || state !== NTR.starting) return takesTools.get(copy)
    }
  }

  return Object.freeze({
    all,
    /** The owner's agents that can run a session, as far as they have told. */
    agents: async () => (await all()).filter((agent) => eligible(agent) && takesTools.get(agent.id) !== false),
    /** Why an agent cannot run a session, or `undefined`. */
    async refusal(id) {
      if (!(await all()).some((agent) => agent.id === id && eligible(agent))) return TEXT.noAgent
      return takesTools.get(id) === false ? TEXT.noMcp : undefined
    },
    /** The same for the agent behind `copy`, a definition just saved for one session: an agent that has told nothing yet tells now. */
    async copyRefusal(copy, agent, signal) {
      if (!takesTools.has(agent)) {
        const answer = await learn(copy, signal)
        if (answer !== undefined) takesTools.set(agent, answer)
      }
      return takesTools.get(agent) === false ? TEXT.noMcp : undefined
    },
    catalog: (agentId) => rpc(NTR.rpc.catalog, { agentId }),
    /** Starts the agent once to learn its models; DSH-NTR keeps the answer. */
    async ask(agentId) {
      let over = false
      const answer = rpc(NTR.rpc.probe, { agentId }).finally(() => { over = true })
      answer.catch(() => {})
      while (!over && !takesTools.has(agentId)) { await all(); await pause(NTR.reportEveryMs) }
      return answer
    },
    async definition(id) {
      const found = (await definitions()).find((agent) => agent.id === id)
      return found && asOwner(found, owner())
    },
    save: (definition) => save(definition),
    /** To be called when `owner` may answer otherwise. */
    ownerChanged: () => void kept.look(),
    close: () => kept.close(),
    remove: (agentId) => { takesTools.delete(agentId); return rpc(NTR.rpc.delete, { agentId }) },
    /** The agent's own session behind a conversation, as DSH-NTR knows it. */
    agentSession: async (conversation) => (await rpc(NTR.rpc.sessions)).sessions.find((session) => session.dshSessionId === conversation && !session.closed)?.acpSessionId,
    /** DSH-NTR keeps a conversation on the model it began with, whatever a later request names, until it is told. */
    async choose(conversation, { model, effort }) {
      await rpc(NTR.rpc.model, { dshSessionId: conversation, modelId: model })
      if (effort !== undefined) await rpc(NTR.rpc.effort, { dshSessionId: conversation, effort, agentId: splitModel(model).agent })
    },
    pending: () => rpc(NTR.rpc.pending),
    answer: (requestId, optionId) => rpc(NTR.rpc.permission, { requestId, ...(optionId === undefined ? {} : { optionId }) }),
    decline: (requestId, action) => rpc(NTR.rpc.elicitation, { requestId, action }),
  })
}
