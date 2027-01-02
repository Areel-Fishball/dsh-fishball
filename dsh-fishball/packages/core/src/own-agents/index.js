/**
 * Fishball's own sessions run by a coding agent (docs/design/own-sessions-on-agents). To DSH an agent is one more model: the session keeps
 * its preset, its tools, its gates and its cards, and this row turns DSH's request into a prompt for the agent and the agent's tool calls
 * into DSH's. The agents and the line to them are the plugin DSH-NTR's; without it this row offers only its installation (plugin.js).
 */
import { createHash } from 'node:crypto'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { profileLanguage } from 'fishball-shared/profile-language'
import { HOSTED_IMPORT } from '../../contracts/constants.js'
import { CHECK_SESSION } from '../manager/check-constants.js'
import { fishballDirectoryOf } from '../manager/session.js'
import { PLUGINS } from '../plugins/constants.js'
import { instanceOf } from '../targets/index.js'
import { createAdapter } from './adapter.js'
import { OWN_AGENTS, TEXT } from './constants.js'
import { createNtr } from './ntr.js'
import { ownersEnvironment } from './owner.js'
import { watchPermissions } from './permissions.js'
import { createPlugin, registerPluginRoutes } from './plugin.js'
import { createSessions } from './sessions.js'
import { openOwnAgentSessions } from './store.js'
import { createAgentText } from './text.js'
import { openToolsServer } from './tools-server.js'

export const name = OWN_AGENTS.name
export const inject = OWN_AGENTS.inject

/** Sessions of one question each: nobody opens them again, so their agent goes with them. */
const ONE_SHOT = Object.freeze([CHECK_SESSION.sessionPrefix, PLUGINS.finder?.sessionPrefix].filter(Boolean))
const isOneShot = (sessionId) => ONE_SHOT.some((prefix) => sessionId.startsWith(prefix))

export function apply(ctx) {
  const logger = ctx.logger(OWN_AGENTS.name)
  /** The line to DSH-NTR while it runs. */
  let ntr
  ctx.inject(OWN_AGENTS.page, (inner) => inner.effect(() => registerPluginRoutes(inner, createPlugin(inner, { ntr: () => ntr, logger }), logger)))
  ctx.inject([...OWN_AGENTS.inject, ...OWN_AGENTS.beside], (inner) => {
    const account = ownersEnvironment()
    // After a start the instance's settings appear only seconds later, so whether it runs this DSH is read each time, and again when they do.
    const line = ntr = createNtr(inner, { owner: () => (instanceOf(inner).hosted ? account : undefined), logger })
    inner.on(OWN_AGENTS.settingsUpdated, (ns) => { if (ns === HOSTED_IMPORT.targetSetting.row) line.ownerChanged() })
    inner.effect(() => () => { line.close(); if (ntr === line) ntr = undefined })
    return start(inner, line).catch((error) => { logger.error(error) })
  })
}

async function start(inner, ntr) {
  const logger = inner.logger(OWN_AGENTS.name)
  const { table, close } = await openOwnAgentSessions(inner, { defineDomain, domainTable })
  /** Only what an earlier start left is tidied up: a session that begins while DSH's lists are read is in none of them. */
  const earlier = new Set([...table.entries()].map(([sessionId]) => sessionId))
  const language = profileLanguage(inner)
  let sessions
  const server = await openToolsServer((token) => sessions?.conversationOf(token))
  const text = createAgentText(inner, { get: (...args) => sessions.records.get(...args), change: (...args) => sessions.records.change(...args) })
  /** An image of a tool's result: DSH keeps only a reference, MCP wants the bytes. */
  async function image({ attachment }) {
    const { width, height, bytes } = attachment
    try {
      const { data, mediaType } = await inner.get('attachments').readImageRequest(attachment, { width, height, maxImageBytes: bytes, imageTargetBytes: bytes })
      return { type: 'image', data: Buffer.from(data).toString('base64'), mimeType: mediaType }
    } catch { return { type: 'text', text: TEXT.tooBig } }
  }
  sessions = createSessions({
    table, ntr, text, image, logger,
    stream: (request) => inner.llm.stream(request),
    folderOf: (sessionId) => inner.get('agents')?.get(sessionId)?.session?.header?.cwd,
    home: createHash('sha256').update(fishballDirectoryOf(inner) ?? '').digest('hex').slice(0, 8),
    url: () => server.url,
    language: language.read,
  })
  inner.effect(() => watchPermissions({ ntr, running: sessions.running, logger }))
  /** A session that no agent runs any more leaves nothing in DSH-NTR's list. */
  const forget = (id) => { if (sessions.has(id)) void sessions.forget(id).catch((error) => logger.warn('a session was not forgotten: %s', error.message)) }
  // DSH may end a turn between two steps, where no request of ours is open: the agent's prompt ends with it.
  inner.on('session/event', ({ id }, { type, data }) => {
    // Another model has answered: what the agent knows of the conversation is old now, and it would begin anew in any case (sessions.js `goesOn`).
    if (type === 'assistant/message' && data.message.source?.provider !== OWN_AGENTS.provider) return forget(id)
    if (type !== 'turn/end') return
    sessions.stop(id)
    if (isOneShot(id)) forget(id)
  }, { global: true })
  inner.effect(() => async () => { sessions.close(); server.close(); await close() })
  inner.llm.registerAdapter([OWN_AGENTS.provider], createAdapter({ ntr, sessions, language: language.read, llm: inner.llm, oneShot: inner.ntrLlm }))
  // Only once DSH's list of sessions is there: the archived ones are not known before.
  inner.inject(OWN_AGENTS.lists, (ready) => {
    ready.on('workspace/session-archived', ({ sessionId }) => forget(sessionId))
    ready.on('workspace/session-deleted', ({ sessionIds }) => { for (const id of sessionIds) forget(id) })
    void tidy(ready).catch((error) => logger.warn('old agents were not tidied up: %s', error.message))
  })
  async function tidy({ workspaceRegistry, sessionPersistence }) {
    const stored = new Set((await sessionPersistence.list()).map(({ header }) => header.id))
    const archived = new Set(workspaceRegistry.archivedSessionIds)
    return sessions.tidy((sessionId) => earlier.has(sessionId) && (isOneShot(sessionId) || archived.has(sessionId) || !stored.has(sessionId)))
  }
}
