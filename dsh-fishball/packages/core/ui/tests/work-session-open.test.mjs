/**
 * Opening a relayed work session (DESIGN §45.2), fishball-ui's half: a press on a running session in the sidebar has core make it a
 * session of this DSH, waits until DSH lists it and has fishball-page show it; core is told while it shows and when it is left.
 * fishball-ui's real client in the scripted page (support/b-sidebar.mjs), its timers on a virtual clock; core's route, DSH's session
 * list and fishball-page's view service are the case's. The page's half is work-session-page.test.mjs. Expected values are the requirements'.
 * Techniques: UC (open), ST (listed late, left, two at once), BVA (when it is kept, how long DSH may take), DT (way out; refusal × words).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred, snapshotStore, textOf } from 'fishball-test-helpers/react-shim'
import { sidebarPage } from './support/b-sidebar.mjs'
import { SEAM_TARGETS, frameOf, targetView } from './support/b-targets.mjs'
import { virtualClock } from './support/brand-motion.mjs'
import { SEAM_WORK_SESSION } from './support/seam.mjs'

const { route: ROUTE, action: ACTION, idPrefix: PREFIX, refusal: REFUSAL, renewMs: RENEW_MS } = SEAM_WORK_SESSION
const PAGE_VIEW = 'fishballPageView'
const TOAST = Object.freeze({ slot: 'shell.overlay', id: 'fishball-work-session' })
const HOOK = Object.freeze({ item: 'data-fishball-target-session' })
/** How long an opening goes on before the page says so, and how long DSH may take to list what core made. */
const SLOW_MS = 1_000
const LISTED_MS = 10_000
const TASK = 't_fbtest'
const [BUILD, LOGS] = [{ sessionId: 'work-build', title: 'Fix the build' }, { sessionId: 'work-logs', title: 'Read the logs' }]
const relayOf = ({ sessionId }) => PREFIX + sessionId
const TARGET = targetView(0, { runningSessions: [BUILD, LOGS] })
const WORDS = Object.freeze({
  en: Object.freeze({ opening: 'Reading the session…', unopened: 'The session did not open. Try again', unanswered: 'Fishball did not answer. Try again' }),
  zh: Object.freeze({ opening: '正在读取会话…', unopened: '没有打开，请再试一次', unanswered: '鱼丸没有回应，请再试一次' }),
})

/**
 * fishball-ui's page with one connected target and its two running sessions. `answer(body)` is core's to a request (an opening makes
 * the session, and DSH lists it at once unless `unlisted`); `shows` whether fishball-page shows what it is asked to.
 */
async function openingPage(t, { lang = 'en', answer, unlisted = false, shows = true } = {}) {
  const clock = virtualClock()
  const list = snapshotStore({ byId: {} })
  const requests = []
  const asked = []
  let shown = null
  /** fishball-page's view service: what takes the place of a shown session tells that one first. */
  const view = { async openWorkSession(target) {
    asked.push(target)
    if (!shows) return false
    shown?.onLeave()
    shown = target
    return true
  } }
  const p = await sidebarPage(t, {
    lang, services: { sessions: { list }, [PAGE_VIEW]: view },
    prepareWorld(world) {
      world.onSandbox = (sandbox) => {
        clock.install(sandbox)
        const own = sandbox.fetch
        sandbox.fetch = (input, init) => { if (new URL(String(input), world.base).pathname === ROUTE) requests.push({ ...JSON.parse(init.body), kept: init.keepalive === true }); return own(input, init) }
      }
      world.route(ROUTE, async (call) => {
        const body = call.json()
        const given = await answer?.(body)
        if (given !== undefined) return given
        if (body.action === ACTION.open && !unlisted) handle.lists(body)
        return { status: SEAM_TARGETS.http.ok, json: { ok: true, ...(body.action === ACTION.open && { relayId: relayOf(body), taskId: TASK }) } }
      })
    },
  })
  const handle = {
    p, clock, asked,
    requests: (action) => requests.filter((one) => action === undefined || one.action === action),
    lists(session) { list.set({ byId: { ...list.getSnapshot().byId, [relayOf(session)]: { id: relayOf(session) } } }) },
    row: ({ sessionId }) => p.sidebarNodes().find((n) => n.props[HOOK.item] === sessionId).children[0],
    async open(session) { await p.press(handle.row(session)); await p.settle() },
    current: () => [BUILD, LOGS].filter((session) => handle.row(session).props['aria-current'] === 'true'),
    async tick(ms) { clock.tick(ms); await p.settle() },
    /** The page shows something else. */
    async close() { shown.onLeave(); shown = null; await p.settle() },
    async hide() { p.world.dispatchWindow('pagehide', { persisted: false }); await p.settle() },
  }
  await p.deliver(await frameOf([TARGET], lang))
  await p.open(TARGET.name)
  const toast = await p.mount('toast', TOAST.slot, (entries) => entries.find(({ options }) => options.id === TOAST.id))
  /** What the page says at its top, or null. */
  handle.said = () => { const [node] = toast(); return node === undefined ? null : node.props.text ?? textOf(node) }
  return handle
}

caseTest('WORK-OPEN-UC-01', 'from the sidebar', 'a press on a running session asks core once to make it a session here, under an id of this one opening, and has the page show it with its task; its row is the current one', async (t) => {
  const w = await openingPage(t)
  assert.deepEqual([w.requests(), w.current()], [[], []], 'precondition')
  await w.open(BUILD)
  const [{ reader, ...request }, ...more] = w.requests()
  assert.deepEqual([request, more], [{ action: ACTION.open, targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch, ...BUILD, kept: false }, []])
  assert.ok(typeof reader === 'string' && reader !== '')
  assert.deepEqual(w.asked.map(({ sessionId, taskId }) => [sessionId, taskId]), [[relayOf(BUILD), TASK]])
  assert.deepEqual([w.current(), w.said()], [[BUILD], null])
})
caseTest('WORK-OPEN-ST-01', 'another one, and the first again', 'opening another leaves the first, whose row is no longer current; the same one opened again is a new opening with an id of its own', async (t) => {
  const w = await openingPage(t)
  await w.open(BUILD)
  await w.open(LOGS)
  assert.deepEqual(w.current(), [LOGS])
  await w.open(BUILD)
  const readers = w.requests(ACTION.open).map(({ reader }) => reader)
  assert.equal(new Set(readers).size, 3, 'an id twice: ' + readers)
  assert.deepEqual(w.requests(ACTION.leave).map(({ reader }) => reader), readers.slice(0, 2))
})
caseTest('WORK-OPEN-BVA-01', 'kept', `while it shows core is told every ${RENEW_MS} ms, under the same id: not a moment before, and not after it is left`, async (t) => {
  const w = await openingPage(t)
  await w.tick(RENEW_MS)
  assert.deepEqual(w.requests(), [], 'nothing shown')
  await w.open(BUILD)
  const [{ reader }] = w.requests()
  const kept = () => w.requests(ACTION.keep).map((one) => one.reader)
  await w.tick(RENEW_MS - 1)
  assert.deepEqual(kept(), [])
  await w.tick(1)
  await w.tick(RENEW_MS)
  assert.deepEqual(kept(), [reader, reader])
  await w.close()
  await w.tick(RENEW_MS)
  assert.equal(kept().length, 2, 'kept after it was left')
})
for (const [row, leave] of [
  ['the page shows something else', (w) => w.close()],
  ['the browser page goes away', (w) => w.hide()],
]) {
  caseTest('WORK-OPEN-DT-01', row, `${row} → core is told once that it is left, by a request that outlives the page, and no row is current`, async (t) => {
    const w = await openingPage(t)
    await w.open(BUILD)
    const [{ reader }] = w.requests()
    await leave(w)
    assert.deepEqual([w.requests(ACTION.leave), w.current()], [[{ action: ACTION.leave, reader, kept: true }], []])
    await w.hide()
    assert.equal(w.requests(ACTION.leave).length, 1, 'told again')
  })
}
caseTest('WORK-OPEN-DT-01', 'fishball-ui stops', 'its plugin is taken down while a session shows → core is told that it is left', async (t) => {
  const w = await openingPage(t)
  await w.open(BUILD)
  for (const { fiber } of w.p.world.plugins) await fiber.dispose()
  await w.p.settle()
  assert.deepEqual(w.requests(ACTION.leave).map(({ reader }) => reader), [w.requests(ACTION.open)[0].reader])
})
caseTest('WORK-OPEN-DT-01', 'nothing open', 'without an opened session the browser page going away tells core nothing', async (t) => {
  const w = await openingPage(t)
  await w.hide()
  assert.deepEqual(w.requests(), [])
})

for (const lang of ['en', 'zh']) {
  const words = WORDS[lang]
  caseTest('WORK-OPEN-ST-02', `slow, ${lang}`, `an opening that takes ${SLOW_MS} ms says so, not a moment earlier; once it shows nothing is said`, async (t) => {
    const w = await openingPage(t, { lang, unlisted: true })
    await w.open(BUILD)
    await w.tick(SLOW_MS - 1)
    assert.equal(w.said(), null)
    await w.tick(1)
    assert.deepEqual([w.said(), w.asked.length], [words.opening, 0])
    w.lists(BUILD)
    await w.p.settle()
    assert.deepEqual([w.said(), w.asked.map(({ sessionId }) => sessionId), w.current()], [null, [relayOf(BUILD)], [BUILD]])
  })
  caseTest('WORK-OPEN-BVA-02', `never listed, ${lang}`, `DSH has not listed the session after ${LISTED_MS} ms → the page says that it did not open, core may let go of it, and no row is current`, async (t) => {
    const w = await openingPage(t, { lang, unlisted: true })
    await w.open(BUILD)
    await w.tick(LISTED_MS - 1)
    assert.deepEqual([w.requests(ACTION.leave), w.current()], [[], [BUILD]])
    await w.tick(1)
    assert.deepEqual([w.said(), w.current(), w.asked], [words.unopened, [], []])
    assert.equal(w.requests(ACTION.leave).length, 1)
  })
  caseTest('WORK-OPEN-ST-03', `the page refuses, ${lang}`, 'fishball-page does not show it → the same words, and core is told that it is left', async (t) => {
    const w = await openingPage(t, { lang, shows: false })
    await w.open(BUILD)
    assert.deepEqual([w.asked.length, w.said(), w.current(), w.requests(ACTION.leave).length], [1, words.unopened, [], 1])
  })
  caseTest('WORK-REFUSED-DT-01', `no answer, ${lang}`, 'core does not answer → that is said, and nothing opens', async (t) => {
    const w = await openingPage(t, { lang, answer: () => 'reject' })
    await w.open(BUILD)
    assert.deepEqual([w.said(), w.asked, w.current()], [words.unanswered, [], []])
  })
}
/** Core's refusal → what the owner reads, in both languages; one the page has no words for is named by its code. */
for (const [code, en, zh] of [
  ['disconnected', 'This device is not connected', '这台设备没有连接'],
  [REFUSAL.unknownTarget, 'Fishball no longer manages this session', '鱼丸已不再管理这个会话'],
  ['unknown-session', 'Fishball no longer manages this session', '鱼丸已不再管理这个会话'],
  [REFUSAL.unsupported, 'Update the connector on this device first', '请先更新这台设备上的连接器'],
  [REFUSAL.closed, 'This page has ended. Open the session again from its task', '这个页面已经失效，请从任务里重新打开'],
  [REFUSAL.unsure, 'No answer came, so the message may have arrived. Look at the conversation before you send it again', '没有收到回应，消息可能已经送到，请先看看对话再决定要不要重发'],
  [REFUSAL.failed, `That did not go through. Try again (${REFUSAL.failed})`, `没有完成，请再试一次（${REFUSAL.failed}）`],
]) {
  for (const [lang, words] of [['en', en], ['zh', zh]]) {
    caseTest('WORK-REFUSED-DT-01', `${code}, ${lang}`, `core refuses with ${code} → "${words}", nothing opens and no row is current`, async (t) => {
      const w = await openingPage(t, { lang, answer: () => ({ status: SEAM_TARGETS.http.conflict, json: { ok: false, code } }) })
      await w.open(BUILD)
      assert.deepEqual([w.said(), w.asked, w.current()], [words, [], []])
    })
  }
}
caseTest('WORK-OPEN-ST-04', 'the last press wins', 'a second session is pressed while the first is still being read: the second shows; the first one\'s late answer shows nothing, says nothing, and core may let go of it', async (t) => {
  const first = deferred()
  const w = await openingPage(t, { answer: (body) => (body.action === ACTION.open && body.sessionId === BUILD.sessionId ? first.promise : undefined) })
  await w.open(BUILD)
  await w.open(LOGS)
  assert.deepEqual([w.asked.map(({ sessionId }) => sessionId), w.current()], [[relayOf(LOGS)], [LOGS]])
  w.lists(BUILD)
  first.resolve({ status: SEAM_TARGETS.http.ok, json: { ok: true, relayId: relayOf(BUILD), taskId: TASK } })
  await w.p.settle()
  const [{ reader }] = w.requests(ACTION.open)
  assert.deepEqual([w.asked.length, w.current(), w.said()], [1, [LOGS], null])
  assert.deepEqual(w.requests(ACTION.leave).map((one) => one.reader), [reader])
})
