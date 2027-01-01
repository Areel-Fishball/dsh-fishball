/**
 * What a session's agent still has to be told of Fishball's instructions, with the functions of the one text module of the presets
 * (release notes of 1.6.0, `src/session-text/`): this file goes when that module is there. Until then the text is what DSH's system
 * prompt of the session holds, taken from each request (`see`).
 */
import { createHash } from 'node:crypto'

const versionOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12)

/** @param records - `{get(sessionId), change(sessionId, patch)}` over the session records */
export function createRequestText(records) {
  const texts = new Map()
  const of = async (sessionId) => {
    const text = texts.get(sessionId) ?? ''
    return { text, version: versionOf(text), parts: [{ name: 'fishball', text, version: versionOf(text) }] }
  }
  return Object.freeze({
    see: (sessionId, text) => { texts.set(sessionId, text) },
    of,
    async pending(sessionId, { agentSession }) {
      const { text, version } = await of(sessionId)
      const told = records.get(sessionId)?.told
      if (told?.agentSession !== agentSession) return { kind: 'full', text, mark: version }
      return told.mark === version ? { kind: 'none', text: '', mark: version } : { kind: 'changed', text, mark: version }
    },
    delivered: (sessionId, { agentSession, mark }) => records.change(sessionId, { told: { agentSession, mark } }),
    compacted: (sessionId) => records.change(sessionId, { told: undefined }),
    async forget(sessionId) { texts.delete(sessionId) },
  })
}
