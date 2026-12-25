/** The session records over scripted ports: DSH's logs, who manages what, the hint sink and the timers. */
import { RECORD, RESOURCE } from '../../mcp-schema/index.js'
import { FOLDER, Log, SENDER, recordModules } from './fixtures.mjs'

export const ME = 'principal-me'
export const OTHER = 'principal-other'
export const ROOT = 'session-root'
export const EVENTS = Object.freeze({ session: 'session/event', status: 'agent/status' })
export const uriOf = (sessionId, query = '') => new URL(RESOURCE.record.subscription(sessionId) + query)

/** Timers that fire only when the case advances them. */
function manualTimers() {
  let now = 0
  let next = 0
  const timers = new Map()
  return {
    setTimeout: (fn, ms) => { timers.set(++next, { at: now + ms, fn }); return next },
    clearTimeout: (id) => timers.delete(id),
    advance(ms) {
      const end = now + ms
      for (;;) {
        const due = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (due === undefined) break
        now = due[1].at
        timers.delete(due[0])
        due[1].fn()
      }
      now = end
    },
  }
}

/**
 * `log` is ROOT's, managed by ME. `sessions` adds others: id → {log, parent, attached, summary}.
 * `managers` replaces who manages what. `whileReading` runs once, while a stored log is being read.
 */
export async function recordWorld(t, sdk, { log = new Log(), sessions = {}, managers = { [ROOT]: ME }, summary = {}, whileReading } = {}) {
  const { createSessionRecords } = await recordModules(sdk)
  const all = new Map(Object.entries({ [ROOT]: { log, summary }, ...sessions }))
  const managing = new Map(Object.entries(managers))
  const listeners = new Map()
  const changes = new Set()
  const hints = []
  const timers = manualTimers()
  const live = (id) => all.get(id)?.attached !== false && whileReading === undefined && all.has(id)
  const rootOf = (id) => all.get(id)?.parent ?? id
  const headerOf = (id) => ({ id, cwd: FOLDER, ...(all.get(id).parent ? { origin: 'subagent', parentSession: all.get(id).parent } : {}) })
  const ctx = {
    sessions: { get: (id) => (live(id) ? { id, header: headerOf(id), snapshotEvents: () => [...all.get(id).log.events] } : undefined) },
    sessionQuery: {
      async readSession(id) {
        await whileReading?.()
        return { events: [...all.get(id).log.events], session: headerOf(id) }
      },
    },
    on(name, fn) { listeners.set(name, fn); return () => listeners.delete(name) },
  }
  const records = createSessionRecords(ctx, {
    managed: {
      managerOf: (id) => managing.get(id),
      managed: () => [...managing].map(([sessionId, principalKey]) => ({ sessionId, principalKey })),
      onChange(fn) { changes.add(fn); return () => changes.delete(fn) },
    },
    sessions: {
      rootOf: (id) => (live(id) ? rootOf(id) : id),
      storedRootOf: async (id) => (all.has(id) ? rootOf(id) : undefined),
      describe: async (id) => (all.has(id) ? { sessionId: id, title: `Title of ${id}`, running: false, runningSubagents: 0, pendingInteraction: false, ...all.get(id).summary } : undefined),
    },
    hints: { resourceUpdated: (principalKey, uri) => hints.push([principalKey, uri]) },
    senderId: SENDER, events: EVENTS, timers, logger: { warn() {} },
  })
  t.after(() => records.close())
  return {
    records, hints, timers,
    tick: () => timers.advance(RECORD.hintIntervalMs),
    async read(query = '', { sessionId = ROOT, as = ME, view = RESOURCE.record.view } = {}) {
      const answer = await records.resource(as, uriOf(sessionId, query), { sessionId, view: view + query })
      return JSON.parse(answer.contents[0].text)
    },
    /** DSH emits `event` of a session. */
    emit: (event, sessionId = ROOT) => listeners.get(EVENTS.session)?.({ id: sessionId }, event),
    manage(sessionId, principalKey) {
      if (principalKey === undefined) managing.delete(sessionId)
      else managing.set(sessionId, principalKey)
      for (const fn of [...changes]) fn()
    },
  }
}
