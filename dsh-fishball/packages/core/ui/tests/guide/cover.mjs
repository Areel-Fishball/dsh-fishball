/**
 * The guide in the desktop app's window, whose own page lies over this one at first (`#cover=1`). Techniques: ST (covered, uncovered by the
 * event or by frames that are drawn, each before and after a guide is opened), EP (the event's detail; what the fish is told), BVA (how long frames are drawn),
 * DT (the address's fragment). Frames and time are the case's: Chromium draws no frame of a page that is covered whole.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { COVER, FRAME, HOOK, SETTING, STATE, WINDOW } from './constants.mjs'
import { guidePage } from './page.mjs'

const NOT_DONE = Object.freeze({ [SETTING.done]: false })
const LONG_MS = 60_000
/** Just short of the shortest drawing that may uncover the guide, and, after it, enough for the longest. */
const EARLY_MS = FRAME.leastMs - 100
const REST_MS = FRAME.mostMs - EARLY_MS + 2 * FRAME.everyMs
const EVENTS = Object.freeze([
  ['a place', () => new CustomEvent(COVER.event, { detail: COVER.place }), COVER.place],
  ['detail null', () => new CustomEvent(COVER.event, { detail: null }), undefined],
  ['no detail', () => new Event(COVER.event), undefined],
])
const uncovers = EVENTS[0][1]

const load = (t, hash = COVER.hash, options = {}) => guidePage(t, { saved: NOT_DONE, virtual: true, hash, ...options })
/** A guide that is open and waits under the app's page. */
async function waiting(t) {
  const guide = await load(t)
  await guide.open()
  assert.deepEqual([guide.state(), guide.appeared], [STATE.cover, []], 'it does not wait')
  return guide
}
const opens = (guide) => guide.reaches(() => guide.state() === STATE.open)
/** The guide opened once, with the fish at `place`, or in the middle of the window. */
async function opened(guide, place) {
  assert.ok(await opens(guide), `the guide stays "${guide.state()}"; its listeners threw: ${guide.failures.map(({ message }) => message).join('; ') || 'nothing'}`)
  assert.deepEqual(guide.failures, [])
  assert.equal(guide.appeared.length, 1, 'how often the fish was put into place')
  const [{ x, y, size }] = guide.appeared
  if (place) assert.deepEqual({ x, y, size }, place)
  else {
    assert.deepEqual([x, y], [WINDOW.width / 2, WINDOW.height / 2], 'the fish is not in the middle')
    assert.ok(size > 0, 'size ' + size)
  }
}
function waits(guide, when) { assert.deepEqual([guide.state(), guide.appeared], [STATE.cover, []], 'started ' + when) }

export function registerCoverCases() {
  for (const [part, event] of EVENTS) {
    caseTest('GUIDE-COVER-ST-01', part, `the app's page goes (${part}) while no guide is open, then one is opened → it opens by itself, as in a browser`, async (t) => {
      const guide = await load(t)
      await guide.tells(event())
      await guide.pass(LONG_MS)
      await guide.open()
      await opened(guide)
    })
  }
  caseTest('GUIDE-COVER-ST-02', 'setting read late', 'the app\'s page goes while the step still waits for the stored setting, then it is read → the guide opens by itself', async (t) => {
    const guide = await load(t, COVER.hash, { saved: undefined })
    await guide.open()
    assert.equal(guide.drawn(), false)
    await guide.tells(uncovers())
    guide.saves(NOT_DONE)
    await guide.settle()
    await opened(guide)
  })
  for (const [part, event, place] of EVENTS) {
    caseTest('GUIDE-COVER-ST-03', part, `a guide waits, however long no frame is drawn; the event with ${part} → it opens, the fish ${place ? 'at that place' : 'in the middle of the window'}`, async (t) => {
      const guide = await waiting(t)
      await guide.pass(LONG_MS)
      waits(guide, 'by itself without a frame')
      await guide.tells(event())
      await opened(guide, place)
    })
  }

  for (const [part, everyMs] of [['usual frames', FRAME.everyMs], ...FRAME.rates.map((rate) => [`a frame each ${rate} ms`, rate])]) {
    caseTest('GUIDE-COVER-BVA-04', 'waiting, ' + part, `no event, ${part}: a guide that waits opens by itself, not before ${FRAME.leastMs} ms of frames and at the latest after ${FRAME.mostMs}`, async (t) => {
      const guide = await waiting(t)
      await guide.frames(EARLY_MS, everyMs)
      waits(guide, 'too early')
      await guide.frames(REST_MS + 2 * everyMs, everyMs)
      await opened(guide)
    })
  }
  caseTest('GUIDE-COVER-BVA-05', 'opened after enough frames', 'no event: the page has drawn frames for long enough before a guide is opened → it opens by itself', async (t) => {
    const guide = await load(t)
    await guide.frames(EARLY_MS + REST_MS)
    await guide.open()
    await opened(guide)
  })
  caseTest('GUIDE-COVER-BVA-05', 'opened amid the frames', 'no event: frames before and after the guide was opened count together', async (t) => {
    const guide = await load(t)
    await guide.frames(EARLY_MS)
    await guide.open()
    waits(guide, 'too early')
    await guide.frames(REST_MS)
    await opened(guide)
  })
  for (const [part, uncover, place] of [['a place', uncovers, COVER.place], ['drawn frames', undefined, undefined]]) {
    caseTest('GUIDE-COVER-ST-09', part, `the cover goes (${part}) → until then the page cannot be used and the fish is not touched; then it smiles at the place where it stands and is let go once, and the page can be used`, async (t) => {
      const guide = await waiting(t)
      const page = () => guide.one(HOOK.phase)
      assert.deepEqual([page().props.inert, guide.moves], [true, []])
      if (uncover === undefined) await guide.frames(EARLY_MS + REST_MS)
      else await guide.tells(uncover())
      await opened(guide, place)
      assert.deepEqual([page().props.inert, page().props[HOOK.phase], guide.moves.map(([name]) => name)], [false, STATE.open, ['smile', 'go']])
      await guide.pass(LONG_MS)
      assert.deepEqual(guide.moves.map(([name]) => name), ['smile', 'go'])
    })
  }
  caseTest('GUIDE-COVER-ST-10', 'taken away', 'a guide that waits is taken away, and then the cover goes → nothing happens, and the page is as before the guide', async (t) => {
    const guide = await waiting(t)
    await guide.close()
    await guide.tells(uncovers())
    await guide.pass(LONG_MS)
    assert.deepEqual([guide.drawn(), guide.state(), guide.appeared, guide.failures, guide.moves.map(([name]) => name)], [false, null, [], [], ['close']])
  })
  caseTest('GUIDE-COVER-ST-06', 'time without frames', 'the frames stop for a long time and go on → only the time with frames counts', async (t) => {
    const guide = await waiting(t)
    const part = EARLY_MS / 2
    await guide.frames(part)
    await guide.pass(LONG_MS)
    waits(guide, 'without frames')
    await guide.frames(part)
    waits(guide, 'too early: the gap was counted')
    await guide.frames(REST_MS)
    await opened(guide)
  })
  caseTest('GUIDE-COVER-ST-06', 'single frames', `single frames, ${FRAME.gapMs} ms apart, are no drawing page → the guide goes on waiting`, async (t) => {
    const guide = await waiting(t)
    for (let gone = 0; gone < LONG_MS; gone += FRAME.gapMs) { await guide.pass(FRAME.gapMs - FRAME.everyMs); await guide.frames(FRAME.everyMs) }
    waits(guide, 'by single frames')
    await guide.tells(uncovers())
    await opened(guide, COVER.place)
  })
  caseTest('GUIDE-COVER-ST-07', 'waiting guide', 'the event comes after the frames have opened the guide → nothing changes', async (t) => {
    const guide = await waiting(t)
    await guide.frames(EARLY_MS + REST_MS)
    await opened(guide)
    await guide.tells(uncovers())
    await guide.pass(LONG_MS)
    await opened(guide)
  })
  caseTest('GUIDE-COVER-ST-07', 'guide opened later', 'enough frames, then the event, then a guide is opened → it opens once, as in a browser', async (t) => {
    const guide = await load(t)
    await guide.frames(EARLY_MS + REST_MS)
    await guide.tells(uncovers())
    await guide.open()
    await opened(guide)
  })

  for (const [hash, covered, left] of [
    ['', false, ''], ['#view=settings', false, '#view=settings'], ['#cover=10', false, '#cover=10'],
    [COVER.hash, true, ''], ['#view=settings&cover=1', true, '#view=settings'], ['#cover=1&view=settings', true, '#view=settings'],
  ]) {
    caseTest('GUIDE-COVER-DT-08', hash || 'no fragment', `the address ends with "${hash}" → the guide ${covered ? 'waits' : 'opens by itself and asks for no frame'}; "${left}" stays in the address`, async (t) => {
      const guide = await load(t, hash)
      assert.equal(guide.hash(), left)
      await guide.open()
      if (covered) return waits(guide, 'by itself')
      await opened(guide)
      assert.equal(guide.asked(), 0, 'frames asked for')
    })
  }
}
