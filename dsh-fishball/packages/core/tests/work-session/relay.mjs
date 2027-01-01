/**
 * Core's relayed work sessions (src/work-session/index.js) in this process, over whatever targets a case gives: the page stream,
 * DSH's route registry, the task board and the place the sessions are kept are stand-ins, and time is the case's.
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { SEAM_PAGE_STREAM, SEAM_WORK_SESSION } from 'fishball-shared/ui-seam'
import { importBound } from 'fishball-test-helpers/bind'
import { defer } from '../link/link-driver.mjs'
import { LogBook } from './dsh-log.mjs'

const { registerWorkSessions } = await importBound(path.join(import.meta.dirname, '..', '..', 'src', 'work-session', 'index.js'))

/** What the page posts, and the relay's own refusals. */
export const { action: ACTION, refusal: REFUSAL } = SEAM_WORK_SESSION
/** Main's session: the parent of a work session no task holds. */
export const MAIN = 'session-fbtest-main'
/** What the keeper did, in order. */
export const STEP = Object.freeze({ sweep: 'sweep', create: 'create', delete: 'delete' })

/** Time under the case's hand: `now` and timers that run when `pass(ms)` reaches them, those they set included. */
function clock() {
  let now = 0
  let id = 0
  const due = new Map()
  return {
    now: () => now,
    setTimeout: (fn, ms) => { due.set(++id, { fn, at: now + ms }); return id },
    clearTimeout: (handle) => { due.delete(handle) },
    pass(ms) {
      const end = now + ms
      for (;;) {
        const [handle, next] = [...due].filter(([, { at }]) => at <= end).sort(([, a], [, b]) => a.at - b.at)[0] ?? []
        if (next === undefined) break
        now = Math.max(now, next.at)
        due.delete(handle)
        next.fn()
      }
      now = end
    },
  }
}

/**
 * Where the relayed sessions are kept, in memory, with the members core's own keeper has (src/work-session/relay-store.js; the
 * real one on a real DSH is ../work-session-system.test.mjs): `here` holds those there are, `made` every one there ever was,
 * `steps` what happened. `hold`, a promise, delays each deletion; `refuse`, an error, is why DSH takes no session.
 */
function keeper() {
  const store = {
    here: new Map(), made: [], steps: [], hold: undefined, refuse: undefined,
    async create({ id, title, parentSession, write }) {
      if (store.refuse !== undefined) throw store.refuse
      assert.ok(!store.here.has(id), 'made while one of its id is there: ' + id)
      const session = { id, parentSession, titles: [title], log: new LogBook(), gone: false }
      write((...event) => { assert.ok(!session.gone, 'written to after it was deleted'); return session.log.append(...event) })
      store.here.set(id, session)
      store.made.push(session)
      store.steps.push(STEP.create)
      return {
        rename: (next) => { session.titles.push(next) },
        async close() { await store.hold; session.gone = true; store.here.delete(id); store.steps.push(STEP.delete) },
      }
    },
    async sweep() { store.steps.push(STEP.sweep) },
  }
  return store
}

/** @param {{targets: object, port?: object}} ports core's targets as the relay reads them, and the task board's port (`board.port` changes it) */
export function relayOver(t, { targets, port }) {
  const routes = new Map()
  const topics = new Map()
  const logs = []
  const log = new Proxy({}, { get: () => (...args) => { logs.push(args.map((a) => a?.stack ?? (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')) } })
  const timers = clock()
  const store = keeper()
  /** The topic's frame at each time it said that it changed; the last one is what a page has. */
  const told = []
  const withdraw = registerWorkSessions({
    logger: () => log,
    connection: { fetch: { register(route) { routes.set(route.path, route); return async () => { routes.delete(route.path) } } } },
  }, {
    timers, now: timers.now, store, targets, port: () => port, mainSessionId: () => MAIN,
    page: { register(topic, provider) { topics.set(topic, provider); const off = provider.onChange(() => { told.push(structuredClone(provider.frame())) }); return () => { off?.(); topics.delete(topic) } } },
  })
  let stopped
  const stop = () => (stopped ??= withdraw())
  defer(t, stop)
  /** One request of the page: `body` posted as JSON (a string as it is); answers `{status, body}`. */
  async function request(body) {
    const response = await routes.get(SEAM_WORK_SESSION.route).fetch(new Request('http://localhost' + SEAM_WORK_SESSION.route, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }))
    assert.match(response.headers.get('cache-control') ?? '', /no-store/, 'every answer is no-store')
    return { status: response.status, body: await response.json() }
  }
  /** The topic's frame now, which is the one the pages were last told. */
  function frame() {
    const now = topics.get(SEAM_PAGE_STREAM.topic.workSession).frame()
    assert.deepEqual(now, told.at(-1) ?? {}, 'the topic changed and no page was told')
    return now
  }
  return {
    routes, topics, logs, timers, store, stop, request, frame,
    /** How often the topic said that it changed. */
    frames: () => told.length,
    /** Every text of the owner's that a page was told of for a relay, once per frame, since the topic had said `since` times that it changed. */
    listedSince: (relayId, since = 0) => told.slice(since).flatMap((past) => past[relayId]?.pending ?? []),
    ask: async (action, body = {}) => (await request({ action, ...body })).body,
    /** The stored session of a relay, or undefined. */
    session: (relayId) => store.here.get(relayId),
    /** The work sessions relayed now, by the topic. */
    relayed: () => Object.values(frame()).map(({ sessionId }) => sessionId).sort(),
  }
}
