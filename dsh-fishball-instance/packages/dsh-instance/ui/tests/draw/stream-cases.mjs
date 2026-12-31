/** Page ownership of the snapshot SSE: transport observations plus rendered subscriber state. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { caseName } from '@dsh-instance/test-helpers/cases'
import { fakeTimers } from '../support/clocks.mjs'
import { mountHostedFish, mountOverlay, noticeNode, world } from './cases.mjs'
import { FIXTURE, ROUTE, TOOL, WAIT } from './constants.mjs'
import { openPage, textIn } from './world.mjs'

const row = (sdk, part, title, fn) => test(caseName(sdk, 'UDRAW-STREAM', part, title), { timeout: WAIT.testMs }, fn)
const path = ROUTE.events
const sources = (page) => page.streams.filter((s) => new URL(s.url).pathname === path)
const live = (page) => sources(page).filter((s) => !s.closed)
const requests = (page) => page.requests.filter((r) => r.stream && r.path === path).length
const notify = (w, message = FIXTURE.message) => w.call(TOOL.notify, { message })
const shows = (page, message = FIXTURE.message) => textIn(noticeNode(page) ?? '').includes(message)
async function open(page) {
  assert.ok(await page.waitFor(() => live(page).some((s) => s.readyState === 1)), 'no open event stream')
  assert.equal(live(page).length, 1, 'subscribers own more than one event stream')
}
// Advance all currently scheduled delays, including browser-native SSE and any app-owned backoff.
async function passDeadlines(clock, page) {
  for (const ms of new Set(clock.delays())) clock.fire(ms)
  await page.settle()
}

export function registerStreamCases(sdk) {
  row(sdk, 'sharing', 'the sidebar row and the notice share one connection; a remaining subscriber still follows changes', async (t) => {
    const { w, page } = await world(t, sdk)
    const fish = await mountHostedFish(page)
    await mountOverlay(page)
    await open(page)
    assert.equal(requests(page), 1, 'extra event GETs while mounting subscribers')
    await fish.unmount()
    notify(w)
    assert.ok(await page.waitFor(() => shows(page)), 'the remaining overlay stopped receiving snapshots')
    assert.equal(requests(page), 1, 'removing a sibling subscriber replaced the shared stream')
  })

  // The sidebar row follows the snapshot live even with no Fishball view mounted, so a visible page holds exactly one
  // stream (shared, never two), none while hidden, and one again when shown.
  row(sdk, 'last unmount', 'last unmount keeps the one shared stream on a visible page; hidden → none; shown → exactly one again; a remount adds none', async (t) => {
    const clock = fakeTimers()
    const { page } = await world(t, sdk, { page: { timers: clock } })
    const fish = await mountHostedFish(page)
    await open(page)
    const before = requests(page)
    await fish.unmount()
    await passDeadlines(clock, page)
    assert.equal(live(page).length, 1, 'a visible page dropped the stream its sidebar row follows')
    assert.equal(requests(page), before, 'unmounting replaced the stream')
    page.setHidden(true)
    await page.settle()
    assert.equal(live(page).length, 0, 'a hidden page kept its stream')
    page.setHidden(false)
    await open(page)
    assert.equal(requests(page), before + 1, 'showing the page did not reopen exactly one stream')
    await mountHostedFish(page)
    await passDeadlines(clock, page)
    assert.equal(live(page).length, 1, 'a remount opened another stream')
    assert.equal(requests(page), before + 1, 'a remount opened another stream')
  })

  row(sdk, 'hidden mount', 'an initially hidden page with mounted subscribers waits until visible', async (t) => {
    const { page } = await world(t, sdk, { page: { hidden: true } })
    await mountHostedFish(page)
    await mountOverlay(page)
    assert.equal(requests(page), 0, 'opened the stream while initially hidden')
    page.setHidden(false)
    await open(page)
    assert.equal(requests(page), 1)
  })

  row(sdk, 'two pages', 'each visible page owns its stream; hiding one releases only its stream and showing it catches up', async (t) => {
    const { w, page } = await world(t, sdk)
    const other = await openPage(t, w)
    await mountOverlay(page); await mountOverlay(other)
    await open(page); await open(other)
    page.setHidden(true)
    await page.settle()
    assert.equal(live(page).length, 0, 'hidden document retained its event stream')
    const peerGets = requests(other)
    notify(w)
    assert.ok(await other.waitFor(() => shows(other)), 'hiding the first page interrupted the visible peer')
    assert.equal(requests(other), peerGets, 'hiding one page replaced the other page’s stream')
    const before = requests(page)
    page.setHidden(false)
    await open(page)
    assert.ok(await page.waitFor(() => shows(page)), 'the resumed page never picked up the notice sent while hidden')
    assert.equal(requests(page), before + 1, 'restoring visibility opened redundant streams')
  })

  row(sdk, 'pending retry', 'network drops → reconnect pending → hidden: no GET at retry deadline; visible again restores current state', async (t) => {
    const clock = fakeTimers()
    const { w, page } = await world(t, sdk, { page: { timers: clock } })
    await mountOverlay(page)
    await open(page)
    await live(page)[0].loseConnection()
    await page.settle()
    const before = requests(page)
    page.setHidden(true)
    notify(w)
    await passDeadlines(clock, page)
    assert.equal(requests(page), before, 'a reconnect GET fired while hidden')
    assert.equal(live(page).length, 0, 'hidden page retained an EventSource during backoff')
    page.setHidden(false)
    await open(page)
    assert.ok(await page.waitFor(() => shows(page)), 'failed to recover snapshot after interrupted reconnect')
    await passDeadlines(clock, page)
    assert.equal(requests(page), before + 1, 'stale reconnect duplicated the restored stream')
  })
}
