/**
 * The page's one snapshot stream (client.js `eventStore`): transport observations at the browser's EventSource, plus
 * what the mounted marks show. One stream per visible page, shared by every subscriber; none while the page is hidden
 * or nothing follows it; a stale stream, a dropped connection and a pending reconnect change nothing they should not.
 *
 * Techniques: state transitions over mount / unmount, hide / show, and a lost connection; EP over the browser's Page
 * Visibility API (visible, hidden, absent).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { caseName } from 'dsh-connector-test-helpers/cases'
import { fakeTimers } from '../oauth-web/fakes.mjs'
import { ATTR, EXPECT, FIXTURE, WAIT } from './constants.mjs'
import { handOverButtons, mountHeader, mountOverlay, mountRowMark, online, openPage, routePathOf, textIn, withAttr, world } from './world.mjs'

const S1 = FIXTURE.sessions.s1
const row = (sdk, id, part, title, fn) => test(caseName(sdk, id, part, title), { timeout: WAIT.testMs }, fn)
const path = routePathOf('events')
const sources = (page) => page.streams.filter((s) => new URL(s.url).pathname === path)
const live = (page) => sources(page).filter((s) => !s.closed)
const requests = (page) => page.requests.filter((r) => r.stream && r.path === path).length
const manage = (w, p = FIXTURE.navigator) => w.handover.set({ managed: p === null ? [] : [{ sessionId: S1, principal: p }] })
const has = (view, attr) => withAttr(view.tree(), attr).length > 0
const managedBy = (view) => withAttr(view.tree(), ATTR.managedBy).map(textIn).join()
async function open(page) {
  assert.ok(await page.waitFor(() => live(page).some((s) => s.readyState === 1)), 'no open connector event stream')
  assert.equal(live(page).length, 1, 'subscribers own more than one connector event stream')
}
// Advance all currently scheduled delays, including browser-native SSE and any app-owned backoff.
async function passDeadlines(clock, page) {
  for (const ms of new Set(clock.delays())) clock.fire(ms)
  await page.settle()
}

export function registerStreamCases(sdk) {
  sharing(sdk)
  visibility(sdk)
}

function sharing(sdk) {
  const id = 'UDRAW-STREAM'
  row(sdk, id, 'sharing', 'row mark, overlay and header share one connection; a remaining subscriber still follows changes', async (t) => {
    const { w, page } = await world(t, sdk, { principals: [online(FIXTURE.navigator)] })
    const mark = await mountRowMark(page)
    const overlay = await mountOverlay(page)
    const header = await mountHeader(page)
    await open(page)
    assert.equal(requests(page), 1, 'extra event GETs while mounting subscribers')
    await mark.unmount()
    await overlay.unmount()
    manage(w)
    assert.ok(await page.waitFor(() => has(header, ATTR.takeBack)), 'remaining header stopped receiving snapshots')
    assert.equal(requests(page), 1, 'removing sibling subscribers replaced the shared stream')
  })

  row(sdk, id, 'last unmount', 'the last unmount closes the stream and nothing reopens it; a remount opens exactly one, with the current state', async (t) => {
    const clock = fakeTimers()
    const { w, page } = await world(t, sdk, { principals: [online(FIXTURE.navigator)], page: { timers: clock } })
    const header = await mountHeader(page)
    await open(page)
    const before = requests(page)
    await header.unmount()
    manage(w)
    await passDeadlines(clock, page)
    assert.equal(live(page).length, 0, 'a stream nobody follows stayed open')
    assert.equal(requests(page), before, 'unmounting opened a stream')
    const again = await mountHeader(page)
    await open(page)
    assert.ok(await page.waitFor(() => has(again, ATTR.takeBack)), 'the remounted header never got the current state')
    assert.equal(requests(page), before + 1, 'a remount opened more than one stream')
  })

  row(sdk, id, 'hidden mount', 'an initially hidden page with mounted subscribers waits until visible', async (t) => {
    const { page } = await world(t, sdk, { page: { hidden: true } })
    await mountHeader(page)
    await mountOverlay(page)
    assert.equal(requests(page), 0, 'opened the connector stream while initially hidden')
    page.setHidden(false)
    await open(page)
    assert.equal(requests(page), 1)
  })

  row(sdk, id, 'two pages', 'each visible page owns its stream; hiding one releases only its stream and showing it catches up', async (t) => {
    const { w, page } = await world(t, sdk, { principals: [online(FIXTURE.navigator)] })
    const other = await openPage(t, w)
    const header = await mountHeader(page)
    const peer = await mountHeader(other)
    await open(page); await open(other)
    assert.ok(await page.waitFor(() => has(header, ATTR.handOver) && has(peer, ATTR.handOver)), 'missing initial snapshot')
    page.setHidden(true)
    await page.settle()
    assert.equal(live(page).length, 0, 'hidden document retained its connector stream')
    const peerGets = requests(other)
    manage(w)
    assert.ok(await other.waitFor(() => has(peer, ATTR.takeBack)), 'hiding the first page interrupted the visible peer')
    assert.equal(requests(other), peerGets, 'hiding one page replaced the other page’s stream')
    const before = requests(page)
    page.setHidden(false)
    await open(page)
    assert.ok(await page.waitFor(() => has(header, ATTR.takeBack) && !has(header, ATTR.handOver)), 'resumed header never picked up the change made while hidden')
    assert.equal(requests(page), before + 1, 'restoring visibility opened redundant streams')
  })

  row(sdk, id, 'pending retry', 'network drops → reconnect pending → hidden: no GET at retry deadline; visible again restores current state', async (t) => {
    const clock = fakeTimers()
    const { w, page } = await world(t, sdk, { principals: [online(FIXTURE.navigator)], page: { timers: clock } })
    const header = await mountHeader(page)
    await open(page)
    assert.ok(await page.waitFor(() => has(header, ATTR.handOver)), 'missing initial snapshot')
    await live(page)[0].loseConnection()
    await page.settle()
    const before = requests(page)
    page.setHidden(true)
    manage(w)
    await passDeadlines(clock, page)
    assert.equal(requests(page), before, 'a reconnect GET fired while hidden')
    assert.equal(live(page).length, 0, 'hidden page retained an EventSource during backoff')
    page.setHidden(false)
    await open(page)
    assert.ok(await page.waitFor(() => has(header, ATTR.takeBack)), 'failed to recover snapshot after interrupted reconnect')
    await passDeadlines(clock, page)
    assert.equal(requests(page), before + 1, 'stale reconnect duplicated the restored stream')
  })
}

/** A page with a header and a row mark mounted: `manage(p)` changes the backend, `expect(p)` waits until the header says so. */
async function browser(t, sdk, { managed, ...page } = {}) {
  const made = await world(t, sdk, { principals: [online(FIXTURE.navigator), online(FIXTURE.indexer)], managed, page })
  const header = await mountHeader(made.page)
  const mark = await mountRowMark(made.page)
  const sees = (p) => managedBy(header).includes(p.name)
  return {
    ...made, header, mark, sees,
    state: async () => (await made.w.request('GET', routePathOf('state'))).json,
    async hide(hidden) { made.page.setHidden(hidden); await made.page.settle() },
    async expect(p) { assert.ok(await made.page.waitFor(() => sees(p)), 'the header never said Managed by ' + p.name) },
  }
}
// Let the browser's pending timeouts come due once without prescribing the retry interval.
async function runPending(t, page) {
  t.mock.timers.runAll()
  await page.settle()
  t.mock.timers.reset()
}
function terminalError(t, page) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const [source] = live(page)
  source.close()
  source.deliver('error', {})
}

function visibility(sdk) {
  const id = 'UDRAW-VIS'
  const { navigator: A, indexer: B } = FIXTURE
  for (const [state, page] of [['visible', {}], ['unsupported', { visibility: false }]]) {
    row(sdk, id, state, 'header and row mark share a live backend feed', async (t) => {
      const v = await browser(t, sdk, page)
      manage(v.w)
      await v.expect(A)
      assert.ok(has(v.mark, ATTR.managedRow), 'the row mark did not follow')
      assert.equal(live(v.page).length, EXPECT.once)
      assert.equal(sources(v.page).length, EXPECT.once, 'mounting two consumers duplicated the feed')
    })
  }
  row(sdk, id, 'initially hidden', 'no snapshot socket before first reveal; then current state', async (t) => {
    const v = await browser(t, sdk, { hidden: true })
    assert.equal(sources(v.page).length, EXPECT.none, 'a background document opened a snapshot source')
    manage(v.w)
    await v.hide(false)
    await v.expect(A)
    assert.equal(live(v.page).length, EXPECT.once)
  })
  row(sdk, id, 'hide / show', 'each reveal restores hidden changes; stale frames and errors do not disturb the new source', async (t) => {
    const v = await browser(t, sdk)
    for (const p of [A, B]) {
      const [old] = live(v.page)
      const before = sources(v.page).length
      // Use an authentic older backend snapshot as the late SSE message payload.
      const stale = JSON.stringify((await v.state()).state)
      await v.hide(true)
      assert.equal(live(v.page).length, EXPECT.none, 'hide left a snapshot socket open')
      manage(v.w, p)
      await v.hide(false)
      await v.expect(p)
      t.mock.timers.enable({ apis: ['setTimeout'] })
      old.deliver('message', { data: stale })
      old.deliver('error', {})
      await v.page.settle()
      await runPending(t, v.page) // A stale error might queue a duplicate rather than open it immediately.
      assert.ok(v.sees(p), 'a retired source replaced newer backend state')
      assert.equal(live(v.page).length, EXPECT.once, 'a retired source disturbed the current connection')
      assert.equal(sources(v.page).length, before + EXPECT.once, 'one reveal created extra sources')
    }
  })
  row(sdk, id, 'delayed first frame', 'stale ownership actions are unavailable until the resumed state is authoritative', async (t) => {
    let paused = false, held = false
    const gate = Promise.withResolvers()
    const v = await browser(t, sdk, { managed: [[S1, A]], beforeFrame(url) { if (paused && new URL(url).pathname === path) { held = true; return gate.promise } } })
    const actionable = (nodes) => nodes.some((node) => node.props.onClick && !node.props.disabled)
    const takeBack = () => actionable(withAttr(v.header.tree(), ATTR.takeBack))
    await v.expect(A)
    assert.equal(takeBack(), true)
    await v.hide(true)
    assert.equal((await v.w.request('POST', routePathOf('takeBack'), { sessionId: S1 })).json.ok, true)
    v.w.handover.set({ principals: v.w.handover.principals().filter((p) => p.key === A.key) })
    paused = true
    try {
      await v.hide(false)
      assert.ok(await v.page.waitFor(() => held), 'replacement stream did not receive its backend frame')
      assert.equal(takeBack(), false, 'a pre-hide action is still enabled while the replacement frame is held')
    } finally { paused = false; gate.resolve() }
    assert.ok(await v.page.waitFor(() => actionable(handOverButtons(v.header))), 'Hand over unavailable after authoritative frame')
  })
  row(sdk, id, 'visible retry', 'a terminally closed source is replaced and subsequent changes are live', async (t) => {
    const v = await browser(t, sdk)
    terminalError(t, v.page)
    await v.page.settle()
    await runPending(t, v.page)
    assert.equal(live(v.page).length, EXPECT.once, 'no single live replacement after terminal error')
    assert.equal(sources(v.page).length, EXPECT.twice)
    manage(v.w)
    await v.expect(A)
  })
  row(sdk, id, 'error before hide', 'a pending reconnect does not reopen the hidden page', async (t) => {
    const v = await browser(t, sdk)
    terminalError(t, v.page)
    await v.hide(true)
    const before = sources(v.page).length
    await runPending(t, v.page)
    assert.equal(sources(v.page).length, before, 'a reconnect opened a background snapshot source')
    assert.equal(live(v.page).length, EXPECT.none)
    manage(v.w)
    await v.hide(false)
    await v.expect(A)
    assert.equal(live(v.page).length, EXPECT.once)
  })
}
