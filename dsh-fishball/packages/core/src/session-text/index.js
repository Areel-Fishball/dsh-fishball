/**
 * The one text of a Fishball session (DESIGN §51.7): Fishball's own part of the system prompt, then the presets. A session on a DSH model has
 * it in DSH's system prompt, and nobody asks here. For a session that a coding agent runs, whose system prompt is the agent's own, the caller
 * puts it in front of a message at the model layer, never into DSH's log: whole at a new agent session and after each compaction, and
 * afterwards only the parts that changed.
 */
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import { PRESETS } from '../presets/constants.js'

export const SESSION_TEXT = Object.freeze({
  kind: Object.freeze({ full: 'full', changed: 'changed', none: 'none' }),
  /** The parts in order; a section of none of the presets' is Fishball's. */
  parts: Object.freeze([
    Object.freeze({ name: 'fishball' }),
    Object.freeze({ name: 'preset:general', sections: Object.freeze([PRESETS.general.name]) }),
    Object.freeze({ name: 'preset:kind', sections: Object.freeze([PRESETS.list.name, PRESETS.kind.name]) }),
  ]),
  replaced: (name) => `Part "${name}" of your instructions changed. This replaces the earlier text of that part:`,
  gone: (name) => `Part "${name}" of your instructions no longer holds.`,
  directory: Object.freeze(['fishball', 'session-text']), suffix: '.json', fileMode: 0o600, directoryMode: 0o700,
  services: Object.freeze({ agents: 'agents', prompt: 'systemPrompt', profile: 'profileContext' }),
  versionChars: 16,
  unknown: (sessionId) => `No Fishball session ${sessionId} is open.`,
})
const SPACE = '\n\n'
const versionOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, SESSION_TEXT.versionChars)

/** @param isOwn - whether a session id is main's, a Project session's or a task session's */
export function createSessionText(ctx, { isOwn }) {
  const directory = path.join(ctx.get(SESSION_TEXT.services.profile).home, ...SESSION_TEXT.directory)
  const fileOf = (sessionId) => path.join(directory, createHash('sha256').update(sessionId).digest('hex') + SESSION_TEXT.suffix)
  let serial = Promise.resolve()
  function queued(work) {
    const result = serial.then(work)
    serial = result.catch(() => {})
    return result
  }
  /** `{agentSession, parts: {name: version}}` of the last delivery; undefined for none, or one that cannot be read: the text then goes whole. */
  const read = async (sessionId) => { try { return JSON.parse(await readFile(fileOf(sessionId), 'utf8')) } catch { return undefined } }
  async function write(sessionId, kept) {
    await mkdir(directory, { recursive: true, mode: SESSION_TEXT.directoryMode })
    const temp = `${fileOf(sessionId)}.${randomUUID()}`
    await writeFile(temp, JSON.stringify(kept), { mode: SESSION_TEXT.fileMode })
    await rename(temp, fileOf(sessionId))
  }
  const forgetFile = (sessionId) => rm(fileOf(sessionId), { force: true })

  async function of(sessionId) {
    const agent = isOwn(sessionId) ? ctx.get(SESSION_TEXT.services.agents)?.get(sessionId) : undefined
    if (agent === undefined) throw new Error(SESSION_TEXT.unknown(sessionId))
    const assembly = await agent.ctx.get(SESSION_TEXT.services.prompt).assemble({ agent, session: agent.session, scope: agent })
    const named = SESSION_TEXT.parts.flatMap(({ sections = [] }) => sections)
    const parts = SESSION_TEXT.parts.map(({ name, sections }) => {
      const text = renderPrompt({ ...assembly, sections: assembly.sections.filter((section) => (sections === undefined ? !named.includes(section.name) : sections.includes(section.name))) })
      return Object.freeze({ name, text, version: versionOf(text) })
    }).filter(({ text }) => text !== '')
    const text = parts.map((part) => part.text).join(SPACE)
    return Object.freeze({ text, version: versionOf(text), parts: Object.freeze(parts) })
  }

  return Object.freeze({
    /** Whether `of` has a text for this session id. */
    knows: isOwn,
    of,
    /** What `agentSession` still has to get in front of its next message: `{kind, text, mark}`. Changes nothing. */
    async pending(sessionId, { agentSession }) {
      const { text, parts } = await of(sessionId)
      const mark = Object.fromEntries(parts.map(({ name, version }) => [name, version]))
      await serial
      const last = await read(sessionId)
      if (last?.agentSession !== agentSession) return { kind: SESSION_TEXT.kind.full, text, mark }
      const changes = [
        ...parts.filter(({ name, version }) => last.parts[name] !== version).map((part) => `${SESSION_TEXT.replaced(part.name)}${SPACE}${part.text}`),
        ...Object.keys(last.parts).filter((name) => mark[name] === undefined).map(SESSION_TEXT.gone),
      ]
      return { kind: changes.length === 0 ? SESSION_TEXT.kind.none : SESSION_TEXT.kind.changed, text: changes.join(SPACE), mark }
    },
    /** The agent took the message that carried `mark`'s text. */
    delivered: (sessionId, { agentSession, mark }) => queued(() => write(sessionId, { agentSession, parts: mark })),
    /** The agent compacted its context: the next text goes whole. */
    compacted: (sessionId, { agentSession }) => queued(async () => { if ((await read(sessionId))?.agentSession === agentSession) await forgetFile(sessionId) }),
    forget: (sessionId) => queued(() => forgetFile(sessionId)),
  })
}
