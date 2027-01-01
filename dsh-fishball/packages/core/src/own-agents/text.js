/**
 * What a session's agent still has to be told of Fishball's instructions. For main, a Project session and a task session it is the one text
 * of Fishball and the presets (src/session-text/, DESIGN §51.7). The sessions of one question (a watch's check, the search for a plugin) have
 * no presets and are not known there: their text is the system prompt of each request (`see`).
 */
import { createHash } from 'node:crypto'
import { MAIN } from '../main/constants.js'

const versionOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12)

/** @param records - `{get(sessionId), change(sessionId, patch)}` over the session records */
function createRequestText(records) {
  const texts = new Map()
  const of = async (sessionId) => ({ text: texts.get(sessionId) ?? '' })
  return Object.freeze({
    see: (sessionId, text) => { texts.set(sessionId, text) },
    of,
    async pending(sessionId, { agentSession }) {
      const { text } = await of(sessionId)
      const mark = versionOf(text)
      const told = records.get(sessionId)?.told
      if (told?.agentSession !== agentSession) return { kind: 'full', text, mark }
      return told.mark === mark ? { kind: 'none', text: '', mark } : { kind: 'changed', text, mark }
    },
    delivered: (sessionId, { agentSession, mark }) => records.change(sessionId, { told: { agentSession, mark } }),
    compacted: (sessionId) => records.change(sessionId, { told: undefined }),
    async forget(sessionId) { texts.delete(sessionId) },
  })
}

/** @param ctx - the row's context, for the main row's `sessionText` */
export function createAgentText(ctx, records) {
  const request = createRequestText(records)
  const whole = () => ctx.get(MAIN.service)?.sessionText
  const textFor = (sessionId) => (whole()?.knows(sessionId) ? whole() : request)
  return Object.freeze({
    see: request.see,
    of: async (sessionId) => textFor(sessionId).of(sessionId),
    pending: async (sessionId, args) => textFor(sessionId).pending(sessionId, args),
    delivered: async (sessionId, args) => textFor(sessionId).delivered(sessionId, args),
    compacted: async (sessionId, args) => textFor(sessionId).compacted(sessionId, args),
    /** In both: a session that is gone may not be known any more. */
    forget: (sessionId) => Promise.all([request.forget(sessionId), whole()?.forget(sessionId)]),
  })
}
