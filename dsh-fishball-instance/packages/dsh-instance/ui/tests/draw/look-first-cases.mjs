/**
 * The mark before the page's first snapshot (the owner, 2026-12-23: refreshing the DSH page must not flash the default
 * icon on the Fishball entry or its window header). From the requirement, for marks that stand for Fishball:
 * - until the first snapshot an empty seat of the icon's size: no svg or path, no look or drawing hook; on the sidebar it
 *   keeps the mark hook and the row its label;
 * - the first snapshot's look (or an older Fishball's icon) is the first icon ever rendered; without one the
 *   plain fish;
 * - a stream closed for good before any frame → the plain fish at once, and a later frame still replaces it; an automatic
 *   retry or a malformed frame is still waiting;
 * - the empty seat lasts at most 5000 ms of visible time (lead, 2026-12-23): a stream that hangs or keeps failing then
 *   leaves the plain fish, which a later first snapshot still replaces; hidden time does not count, and nothing acts after
 *   the first snapshot or the unmount;
 * - a page loaded in a hidden tab waits without a stream and shows the look when shown;
 * - the no-instance view is the generic fish at once; a shell whose chunk arrives late
 *   shows the look first.
 * Techniques: a decision table (seat x the first snapshot) and state transitions of the stream before its first frame.
 * Time is a manual clock (the page's timers, Date and performance.now), so a row waits as long as it says and no longer.
 * Every React commit of the page is recorded, so a mark drawn for one render only fails a row. Level: world.mjs; the
 * frames are the host half's own, held at the transport. The seat's size and the refresh itself, in a browser:
 * ../layout/look-layout.test.mjs LOOK-LAYOUT-ST-02.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { caseName } from '@dsh-instance/test-helpers/cases'
import { FISH } from '../support/fish.mjs'
import { LOOK, lookOf, preset } from '../support/looks.mjs'
import { useManualClock } from '../support/clocks.mjs'
import { hostedRows, labelOf, openThenLoseInstance } from './cases.mjs'
import { ATTR, ROUTE, TAG, WAIT } from './constants.mjs'
import { SEATS, hasFish, iconOf, json, mountSeat, seatNodes, setIdentity } from './drawn-icon-support.mjs'
import { HOOK, drawnLook, shows } from './look-support.mjs'
import { attrOf, byTag, hostWorld, openPage, subtreeOf, withAttr } from './world.mjs'

const draw = (sdk, id, part, title, fn) => test(caseName(sdk, id, part, title), { timeout: WAIT.testMs }, fn)
/** The empty seat's limit, one step before it, a moment within it, and far more than it. */
const LIMIT = Object.freeze({ ms: 5000, before: 4999, step: 1, within: 3000, long: 60_000 })
const EMPTY = 'empty', FISH_MARK = 'fish', LEGACY = 'older drawing'
const lookMark = (look) => 'look ' + look.icon

/** What the seat's nodes draw, in one word; null when the seat is not there. */
function markOf(nodes) {
  if (nodes.length === 0) return null
  const look = nodes.find((n) => n.props?.[HOOK.look] !== undefined)
  if (look) return lookMark({ icon: attrOf(look, HOOK.look) })
  if (nodes.some((n) => n.props?.[HOOK.legacy] !== undefined)) return LEGACY
  if (hasFish(nodes)) return FISH_MARK
  return nodes.some((n) => n.tag === TAG.svg || n.tag === 'path') ? 'another svg' : EMPTY
}
/** The seat within one committed tree: the sidebar mark's root, or the window's header. */
const seatIn = { fish: (tree) => (withAttr(tree, ATTR.fishMark).length ? tree.flatMap(subtreeOf) : []), header: (tree) => byTag(tree, 'header').flatMap(subtreeOf) }
/** Records each distinct mark the page commits in `seat`, in order: `onCommit` for openPage. */
function recorder(seat) {
  const marks = []
  const history = { marks, commits: 0 }
  return Object.assign(history, { onCommit(tree) { history.commits++; const mark = markOf(seatIn[seat](tree)); if (mark !== null && marks.at(-1) !== mark) marks.push(mark) } })
}

/**
 * The page's snapshot stream before its first frame, on a manual clock: `mode` decides each connection ('hold', 'retry',
 * 'closed', 'live'). `clock: false` leaves the page real time.
 */
function gatedStream(mode, { clock: manual = true } = {}) {
  const gate = Promise.withResolvers()
  const isEvents = (url) => new URL(url).pathname === ROUTE.events
  const face = {
    mode, clock: undefined,
    /** `ms` of the page's time pass, each timer due on the way run and settled. */
    advance: (page, ms) => face.clock.advance(ms, page.settle),
    /** The held frame arrives. */
    release() { face.mode = 'live'; gate.resolve() },
    /** Later connections work; `ms` pass, in which the browser's retry (or a slower one of the page's own) comes due. */
    async recover(page, ms = WAIT.quietMs) { face.mode = 'live'; await face.advance(page, ms) },
    options: {
      beforeFrame: (url) => (isEvents(url) && face.mode === 'hold' ? gate.promise : undefined),
      prepare(sandbox) {
        if (manual) { face.clock = useManualClock(sandbox.sandbox, sandbox.window); face.clock.dates() }
        const Base = sandbox.sandbox.EventSource
        class Gated extends Base {
          async pump() {
            await null // a connection never fails inside the constructor
            if (!isEvents(this.url) || face.mode === 'live' || face.mode === 'hold') return super.pump()
            // As a browser does: no event stream in the answer closes the source for good; a network error retries it.
            this.readyState = face.mode === 'closed' ? Base.CLOSED : Base.CONNECTING
            if (face.mode === 'retry') sandbox.sandbox.setTimeout(() => { if (!this.closed) this.pump() }, WAIT.quietMs)
            this.emit('error', {})
          }
        }
        sandbox.sandbox.EventSource = sandbox.window.EventSource = Gated
      },
    },
  }
  return face
}

/** A world whose Fishball already sent `args`, and a page loaded then: one seat mounted, every commit recorded. */
async function loaded(t, sdk, seat, args, { mode = 'hold', page: options = {} } = {}) {
  const w = await hostWorld(t, sdk)
  if (args) setIdentity(w, args)
  const stream = gatedStream(mode)
  const history = recorder(seat)
  const page = await openPage(t, w, { ...stream.options, onCommit: history.onCommit, ...options })
  const view = await mountSeat(page, seat)
  const nodes = () => seatNodes(view, seat)
  return {
    w, page, view, stream, history, marks: history.marks, nodes,
    advance: (ms) => stream.advance(page, ms),
    async waiting(what) {
      await page.settle()
      assert.equal(markOf(nodes()), EMPTY, what + ': the seat is not empty')
      assert.deepEqual(history.marks, [EMPTY], what + ': drawn so far')
      if (seat !== 'fish') return
      const [mark, ...more] = withAttr(view.tree(), ATTR.fishMark)
      assert.ok(mark && !more.length, what + ': the mark hook')
      assert.equal(labelOf(hostedRows(page)[0]), 'Fishball', what + ': the row\'s label')
    },
    async drawn(mark, before = [EMPTY]) {
      assert.ok(await page.waitFor(() => markOf(nodes()) === mark), 'want ' + mark + ', got ' + markOf(nodes()))
      assert.deepEqual(history.marks, [...before, mark], 'every mark rendered')
      assert.deepEqual(page.errors, [])
    },
  }
}

export function registerLookFirstCases(sdk) {
  const ROCKET = preset('rocket', 'violet')
  /** [label, what Fishball sent before the page loaded, the first icon rendered]. */
  const FIRST = [
    ['a preset look', ROCKET, lookMark(ROCKET.appearance)],
    ['the fishball look', preset('fishball', LOOK.custom), lookMark(lookOf('fishball'))],
    ['a drawing look', drawnLook('coral'), lookMark(lookOf(LOOK.drawing))],
    ['an older Fishball\'s drawing', { icon: iconOf() }, LEGACY],
    ['no look and no icon', null, FISH_MARK],
  ]
  for (const seat of SEATS) {
    for (const [label, args, mark] of FIRST) {
      draw(sdk, 'LOOK-FIRST-DT-01', seat + ': ' + label, `the ${seat} of a page loading: an empty seat until the first snapshot, ${label} → ${mark}, and nothing else ever rendered`, async (t) => {
        const s = await loaded(t, sdk, seat, args)
        await s.waiting('no frame yet')
        s.stream.release()
        await s.drawn(mark)
      })
    }

    draw(sdk, 'LOOK-FIRST-ST-01', 'closed for good, ' + seat, `the ${seat}: the route answers no event stream → the plain fish without waiting for a retry; a later connection's frame → the look`, async (t) => {
      const s = await loaded(t, sdk, seat, ROCKET, { mode: 'closed' })
      assert.equal(markOf(s.nodes()), FISH_MARK)
      assert.ok(s.marks.every((mark) => [EMPTY, FISH_MARK].includes(mark)), json(s.marks))
      await s.stream.recover(s.page, LIMIT.long)
      assert.ok(await s.page.waitFor(() => markOf(s.nodes()) === lookMark(ROCKET.appearance)), 'after a later frame: ' + markOf(s.nodes()))
    })
    draw(sdk, 'LOOK-FIRST-ST-01', 'retrying, ' + seat, `the ${seat}: the first connections fail and the browser retries → still the empty seat, twice; then a frame → the look, no fish between`, async (t) => {
      const s = await loaded(t, sdk, seat, ROCKET, { mode: 'retry' })
      await s.waiting('the first failure')
      await s.advance(WAIT.quietMs)
      await s.waiting('the second failure')
      await s.stream.recover(s.page)
      await s.drawn(lookMark(ROCKET.appearance))
    })
    draw(sdk, 'LOOK-FIRST-ST-01', 'malformed, ' + seat, `the ${seat}: frames that are not JSON → still the empty seat; then a snapshot → the look`, async (t) => {
      const s = await loaded(t, sdk, seat, ROCKET)
      const source = s.page.streams.find((x) => new URL(x.url).pathname === ROUTE.events && !x.closed)
      for (const data of ['{not json', '', 'rocket']) {
        source.deliver('message', { data })
        await s.waiting('frame ' + json(data))
      }
      s.stream.release()
      await s.drawn(lookMark(ROCKET.appearance))
    })
    draw(sdk, 'LOOK-FIRST-ST-02', 'hidden tab, ' + seat, `the ${seat} of a page loaded in a hidden tab: no stream and the empty seat → shown: the look, no fish between → hidden again: the look stays`, async (t) => {
      const s = await loaded(t, sdk, seat, ROCKET, { mode: 'live', page: { hidden: true } })
      await s.waiting('hidden')
      assert.deepEqual(s.page.streams.filter((x) => new URL(x.url).pathname === ROUTE.events), [], 'a hidden page opened the stream')
      s.page.setHidden(false)
      await s.drawn(lookMark(ROCKET.appearance))
      s.page.setHidden(true)
      await s.page.settle()
      await s.drawn(lookMark(ROCKET.appearance))
    })
  }

  // ================================================================ the empty seat's limit
  for (const seat of SEATS) {
    for (const [mode, label] of [['hold', 'the stream hangs'], ['retry', 'every connection fails and is retried']]) {
      draw(sdk, 'LOOK-FIRST-BVA-01', mode + ', ' + seat, `the ${seat}: ${label}: ${LIMIT.before} ms → still the empty seat; ${LIMIT.ms} ms → the plain fish, and it stays; the first snapshot later → the look`, async (t) => {
        const s = await loaded(t, sdk, seat, ROCKET, { mode })
        await s.advance(LIMIT.before)
        await s.waiting(LIMIT.before + ' ms')
        await s.advance(LIMIT.step)
        await s.drawn(FISH_MARK)
        await s.advance(LIMIT.long)
        await s.drawn(FISH_MARK)
        if (mode === 'hold') s.stream.release()
        else await s.stream.recover(s.page, LIMIT.long)
        await s.drawn(lookMark(ROCKET.appearance), [EMPTY, FISH_MARK])
      })
    }
    draw(sdk, 'LOOK-FIRST-ST-06', 'opened hidden, ' + seat, `the ${seat} of a page opened hidden for ${LIMIT.long} ms, then shown with the stream hanging: a fresh ${LIMIT.ms} ms, then the fish`, async (t) => {
      const s = await loaded(t, sdk, seat, ROCKET, { page: { hidden: true } })
      await s.advance(LIMIT.long)
      await s.waiting('hidden')
      s.page.setHidden(false)
      await s.page.settle()
      await s.advance(LIMIT.before)
      await s.waiting('shown for ' + LIMIT.before + ' ms')
      await s.advance(LIMIT.step)
      await s.drawn(FISH_MARK)
    })
    // Whether the wait goes on or starts afresh after an interruption is not stated: neither ends it earlier, nor later, than these.
    draw(sdk, 'LOOK-FIRST-ST-06', 'hidden meanwhile, ' + seat, `the ${seat}: ${LIMIT.within} ms visible, ${LIMIT.long} ms hidden, shown → still the empty seat until the visible time reaches ${LIMIT.ms} ms; the fish within another ${LIMIT.ms} ms`, async (t) => {
      const s = await loaded(t, sdk, seat, ROCKET)
      await s.advance(LIMIT.within)
      s.page.setHidden(true)
      await s.page.settle()
      await s.advance(LIMIT.long)
      await s.waiting('hidden')
      s.page.setHidden(false)
      await s.page.settle()
      await s.advance(LIMIT.before - LIMIT.within)
      await s.waiting('shown again')
      await s.advance(LIMIT.within + LIMIT.step)
      await s.drawn(FISH_MARK)
    })
    draw(sdk, 'LOOK-FIRST-ST-07', 'in time, ' + seat, `the ${seat}: the first snapshot ${LIMIT.step} ms before the limit → the look; ${LIMIT.ms} ms more render nothing`, async (t) => {
      const s = await loaded(t, sdk, seat, ROCKET)
      await s.advance(LIMIT.before)
      s.stream.release()
      await s.drawn(lookMark(ROCKET.appearance))
      await s.page.settle()
      const { commits } = s.history
      // Not longer: the window's own frame has a later deadline, which renders by right.
      await s.advance(LIMIT.ms)
      await s.drawn(lookMark(ROCKET.appearance))
      assert.equal(s.history.commits, commits, 'a timer rendered after the first snapshot')
    })
    draw(sdk, 'LOOK-FIRST-ST-07', 'unmounted, ' + seat, `the ${seat} unmounted while waiting, then the plugin unloaded: ${LIMIT.long} ms more render nothing, set no state and log no error`, async (t) => {
      let stale = 0
      const s = await loaded(t, sdk, seat, ROCKET, { page: { onStale: () => { stale++ } } })
      await s.advance(LIMIT.within)
      await s.view.unmount()
      await s.advance(LIMIT.within)
      assert.deepEqual(s.marks, [EMPTY])
      for (const { fiber } of [...s.page.plugins].reverse()) await fiber.dispose()
      await s.page.settle()
      const { commits } = s.history
      await s.advance(LIMIT.long)
      assert.deepEqual([s.history.commits, stale, s.page.errors], [commits, 0, []])
    })
  }
  draw(sdk, 'LOOK-FIRST-ST-08', 'opened after the limit', 'the row waited the limit out and shows the fish → the window opened then has the fish in its header at once; the first snapshot → the look in both', async (t) => {
    const s = await loaded(t, sdk, 'fish', ROCKET)
    await s.advance(LIMIT.ms)
    await s.drawn(FISH_MARK)
    const view = await mountSeat(s.page, 'header')
    assert.equal(markOf(seatNodes(view, 'header')), FISH_MARK)
    s.stream.release()
    for (const nodes of [s.nodes, () => seatNodes(view, 'header')]) await shows(s.page, nodes, ROCKET.appearance, 'after the first snapshot')
  })

  draw(sdk, 'LOOK-FIRST-ST-03', 'no instance', 'the instance goes before the first snapshot: the hint view and its header are the generic fish at once, though the Fishball has a look', async (t) => {
    const w = await hostWorld(t, sdk)
    setIdentity(w, ROCKET)
    const page = await openPage(t, w, gatedStream('hold', { clock: false }).options)
    const view = await openThenLoseInstance(page, w)
    const header = seatNodes(view, 'header')
    assert.equal(markOf(header), FISH_MARK, 'the header')
    assert.equal(byTag(view.tree(), 'path').filter((n) => n.props.d === FISH.body).length, 2, 'the header\'s fish and the hint\'s')
  })
  draw(sdk, 'LOOK-FIRST-ST-04', 'a late shell', 'the shell\'s chunk arrives late → the row and the header render the look first; mounted again → the look at once', async (t) => {
    const w = await hostWorld(t, sdk)
    setIdentity(w, ROCKET)
    const chunk = 'client.shell.js'
    const seen = Object.fromEntries(SEATS.map((seat) => [seat, recorder(seat)]))
    const page = await openPage(t, w, { holdChunks: [chunk], onCommit: (tree) => { for (const seat of SEATS) seen[seat].onCommit(tree) } })
    assert.deepEqual(page.live(), [], 'harness: something registered without the shell')
    await page.releaseChunk(chunk)
    for (const seat of SEATS) {
      for (const what of ['first', 'again']) {
        const view = await mountSeat(page, seat)
        assert.deepEqual(seen[seat].marks, [lookMark(ROCKET.appearance)], seat + ', mounted ' + what)
        await view.unmount()
      }
    }
  })
}
