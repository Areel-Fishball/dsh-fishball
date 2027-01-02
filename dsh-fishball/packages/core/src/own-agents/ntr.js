/**
 * DSH-NTR as Fishball's own sessions use it. Its browser interface has no in-process entry, so it is called over DSH's own listener on
 * this computer, with a key that lives in this process only.
 */
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { DEFINITION, NTR, OWN_AGENTS, TEXT } from './constants.js'
import { asOwner, keepOwner } from './owner.js'

const HEADER = 'x-fishball-own-agents'

/** Whether a definition is the owner's, not one of Fishball's copies. */
const isOwners = ({ id }) => !id.startsWith(DEFINITION.prefix)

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
      // A connection of its own: this process may stand still for seconds, and its listener then closes a kept one that a call was just sent on.
      method: 'POST', headers: { 'content-type': 'application/json', connection: 'close', [HEADER]: key },
      body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method, payload }),
    }).catch((error) => { throw new Error(`${method}: ${error.cause?.code ?? error.message}`, { cause: error }) })
    const { result } = await answer.json()
    if (result?.ok !== true) throw new Error(result?.error?.message ?? `${method}: ${answer.status}`)
    return result.value
  }

  const file = path.join(process.env[NTR.state.variable] || path.join(os.homedir(), ...NTR.state.folder), NTR.state.file)
  /**
   * All definitions whole: the list of the RPC leaves out their environment and their MCP servers. Read in one step: DSH-NTR runs in this process and
   * writes the file in place in one step too, so nothing comes between, while a read beside it can find the file half written.
   */
  async function stored() {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')).agents ?? [] } catch (error) {
      if (error.code === 'ENOENT') return []
      throw error
    }
  }
  const definitions = async () => (await stored()).filter(isOwners)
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

  const catalog = (agentId) => rpc(NTR.rpc.catalog, { agentId })
  /** Starts the agent once to learn its models; DSH-NTR keeps the answer. */
  async function ask(agentId) {
    let over = false
    const answer = rpc(NTR.rpc.probe, { agentId }).finally(() => { over = true })
    answer.catch(() => {})
    while (!over && !takesTools.has(agentId)) { await all(); await pause(NTR.reportEveryMs) }
    return answer
  }

  return Object.freeze({
    all,
    /** The owner's agents that can run a session, as far as they have told. */
    agents: async () => (await all()).filter((agent) => isOwners(agent) && takesTools.get(agent.id) !== false),
    /** Why an agent cannot run a session, or `undefined`. */
    async refusal(id) {
      if (!(await all()).some((agent) => agent.id === id && isOwners(agent))) return TEXT.noAgent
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
    /**
     * Every agent DSH-NTR has (`added`) or knows, with the definition it would begin with; `missing`: its program is not on this computer.
     * That is DSH-NTR's own look: an agent it starts with npx is there as soon as npx is.
     */
    async found() {
      const { agents } = await rpc(NTR.rpc.found)
      return agents.filter(isOwners)
        .map(({ id, name, detected, defaultCommand: command, defaultArgs: args, defaultEnv: env, currentConfig }) => ({
          id, name: currentConfig?.title ?? name, added: currentConfig !== undefined, missing: !detected && currentConfig === undefined, definition: { id, title: name, command, args, ...(env === undefined ? {} : { env }) },
        }))
    },
    /**
     * Adds an agent of `found` to DSH-NTR's list, with the owner's variables from the start. One that is there is saved as it stands: that ends
     * its program, which would go on with the sign-in it began with, and starts a new one.
     */
    async add({ id, definition }) {
      return save(asOwner((await definitions()).find((agent) => agent.id === id) ?? definition, owner()))
    },
    catalog,
    ask,
    /**
     * Waits until the agent has told its models, and throws what it said when it cannot. DSH-NTR starts an agent that was just added (`fresh`)
     * by itself, so `ask` is its second start: the first one's models are enough.
     */
    async toldModels(agentId, { fresh }) {
      const asked = ask(agentId).then(() => true)
      asked.catch(() => {})
      while (!await Promise.race([asked, pause(NTR.reportEveryMs)])) if (fresh && (await catalog(agentId)).variants.length > 0) return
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
    /** The agent's own session behind a conversation, as DSH-NTR knows it, and the values its settings have now. */
    async session(conversation) {
      const found = (await rpc(NTR.rpc.sessions)).sessions.find(({ dshSessionId, closed }) => dshSessionId === conversation && !closed)
      return found && { id: found.acpSessionId, values: (found.configOptions ?? []).map(({ currentValue }) => currentValue) }
    },
    /** DSH-NTR keeps a conversation on the model it began with, whatever a later request names, until it is told. */
    async choose(conversation, { model, effort }) {
      await rpc(NTR.rpc.model, { dshSessionId: conversation, modelId: model })
      if (effort !== undefined) await rpc(NTR.rpc.effort, { dshSessionId: conversation, effort, agentId: splitModel(model).agent })
    },
    pending: () => rpc(NTR.rpc.pending),
    /** How the agent announced a call it may now ask leave for with its id alone. */
    async announced(sessionId, toolCallId) {
      const { entries } = await rpc(NTR.rpc.transcript, { sessionId })
      return entries.findLast(({ update }) => update.toolCallId === toolCallId && update.title)?.update.title
    },
    answer: (requestId, optionId) => rpc(NTR.rpc.permission, { requestId, ...(optionId === undefined ? {} : { optionId }) }),
    decline: (requestId, action) => rpc(NTR.rpc.elicitation, { requestId, action }),
  })
}
