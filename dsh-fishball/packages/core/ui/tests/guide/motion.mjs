/**
 * How the guide's real fish moves (./fish.mjs, no browser): on the last page, once the setup is done, it turns once about the screen's upright
 * axis, like a coin, once it rests there; a coding agent that becomes a friend makes it swim a round. Techniques: ST (at rest, on its way, waiting, turning,
 * turned × time, another place, another step, home, a friend), BVA (the wait and the turn at their ends, the way from 0 px on), EP (each thing
 * the fish is drawn with), DT (reduced motion: from when on, whether and when off again).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { createFish, isDeep, within } from './fish.mjs'
import { MOTION } from './constants.mjs'

const { waitMs, turnMs, slackMs, frameMs } = MOTION
/** For a fish that is at its place: in the middle of the wait, of the turn, just after the turn began, and after both. */
const WAITING = waitMs / 2
const TURNING = waitMs + turnMs / 2
const BEGUN = waitMs + 6 * frameMs
const TURNED = waitMs + turnMs + slackMs
/** About 400 px from its place, as on the guide's own way to the last page: there it still swims when the wait is over. */
const START = Object.freeze([200, 400])
const SWIMMING = waitMs + 10 * frameMs
const HOME = Object.freeze({ left: 20, top: 120, width: 18, height: 18 })
/** A friend's picture, as the guide's steps give it: a path on the 24 grid and its tile's colour. */
const FRIEND = Object.freeze(['M0 0h24v24z', '#009579'])

const away = ({ x, y }, [toX, toY] = MOTION.at) => Math.hypot(x - toX, y - toY)
const assertFlat = (frames, when) => { for (const { at, transform, deep } of frames) assert.equal(deep.length, 0, `${when}, at ${at}: ${transform}`) }
const assertStill = (frames) => { for (const frame of frames) assert.ok(away(frame) <= MOTION.stillPx, `it leaves its place: ${frame.transform}`) }
/**
 * In `frames`, which begin `since`, is one turn: from 0 up to 360 degrees about the upright axis, never back, without a jump, as long as it
 * must be. It begins when the wait is over and the fish rests, which it does `restsMs` after `since` at the latest.
 */
function assertOneTurn(frames, since, restsMs = 0) {
  const turning = frames.filter(({ deep }) => deep.length > 0)
  assert.ok(turning.length > 0, 'it does not turn: ' + frames.at(-1)?.transform)
  const [first, last] = [turning[0], turning.at(-1)]
  assert.equal(turning.length, frames.indexOf(last) - frames.indexOf(first) + 1, 'it is flat in between')
  for (const { transform, yaw, functions } of turning) {
    assert.ok(Number.isFinite(yaw), 'no rotateY: ' + transform)
    // After any other rotation the axis would not be the screen's.
    const before = functions.slice(0, functions.findIndex(([name]) => name === 'rotateY')).map(([name]) => name)
    assert.deepEqual(before.filter((name) => !/^(?:translate|perspective)/.test(name)), [], transform)
    assert.deepEqual(functions.filter(([name]) => name !== 'rotateY' && /^(?:rotate[XZ3]|matrix)/.test(name)), [], transform)
  }
  const angles = [0, ...turning.map(({ yaw }) => yaw), MOTION.full]
  for (let n = 1; n < angles.length; n += 1) assert.ok(angles[n] >= angles[n - 1] && angles[n] - angles[n - 1] <= MOTION.stepDeg, `from ${angles[n - 1]} to ${angles[n]} degrees in one frame`)
  const [began, lasted] = [first.at - since, last.at - first.at]
  assert.ok(began >= waitMs && began <= Math.max(waitMs, restsMs) + slackMs, `it begins after ${began} ms, and rests after ${restsMs}`)
  assert.ok(Math.abs(lasted - turnMs) <= slackMs, `it lasts ${lasted} ms`)
  return turning
}
/**
 * The setup is done and the fish is told its place in the same moment, as the guide does, `from` somewhere; then `moves`, each [ms since then,
 * what happens]. `frames` of the fish, and the ones of a fish that goes the same way with nothing to celebrate.
 */
function goThere({ from = MOTION.at, calm = false, moves = [], ms = MOTION.endMs } = {}) {
  const [page, other] = [true, false].map((arrives) => {
    const one = createFish({ at: from, calm })
    one.since = one.now()
    if (arrives) one.fish.arrive()
    one.fish.rest(MOTION.at, MOTION.size)
    for (const [at, then] of moves) {
      one.pass(at - (one.now() - one.since))
      then(one)
    }
    one.pass(ms)
    one.seen = one.frames.filter(({ at }) => at > one.since)
    return one
  })
  return { page, other }
}
/** When a fish on its own way has come to rest at `place`: from then on it is never farther from it than `stillPx`. */
function restsAfter({ seen, since }, place) {
  const last = seen.findLast((frame) => away(frame, place) > MOTION.stillPx)
  return last === undefined ? 0 : last.at - since
}

export function registerMotionCases() {
  caseTest('GUIDE-TURN-ST-01', 'at rest', `the setup is done → flat for ${waitMs} ms, then one turn about the upright axis, 0 to ${MOTION.full} degrees in about ${turnMs} ms, in its place; then flat, and nothing is drawn any more`, () => {
    const { fish, now, pass, look, asleep } = createFish()
    const since = now()
    fish.arrive()
    const frames = pass(TURNED + slackMs)
    assertOneTurn(frames, since)
    assertStill(frames)
    assertFlat([look()], 'after the turn')
    pass(MOTION.restMs)
    assert.ok(asleep(), 'the frame loop goes on')
    assertFlat([look()], 'at the end')
  })
  // From within reach of its place to across a large window; the guide's own way is about 400 px.
  for (const px of [0, 1, 5, 60, 400, 1200, 3000]) {
    caseTest('GUIDE-TURN-BVA-02', `${px} px to go`, `the setup is done and the fish is told its place, ${px} px away, in the same moment → it goes the way of a fish that does not turn, flat; once the wait is over and it rests it turns once, and stays within ${MOTION.turnPx} px; then flat, and nothing is drawn any more`, () => {
      const { page, other } = goThere({ from: [MOTION.at[0] - px, MOTION.at[1]] })
      for (const frame of assertOneTurn(page.seen, page.since, restsAfter(other, MOTION.at))) assert.ok(away(frame) <= MOTION.turnPx, `${away(frame)} px from its place while it turns`)
      const way = (frames, n) => frames[Math.min(n, frames.length - 1)] ?? { x: MOTION.at[0], y: MOTION.at[1] }
      for (const [n, frame] of page.seen.entries()) assert.ok(away(frame, [way(other.seen, n).x, way(other.seen, n).y]) <= MOTION.stillPx, 'another way: ' + frame.transform)
      assertFlat([page.look()], 'at the end')
      assert.ok(page.asleep(), 'the frame loop goes on')
    })
  }
  // `at`: when the place moves, `by`: how far.
  for (const [part, from, at, by] of [
    ['a little, before the wait is over', START, WAITING, [20, 10]], ['far, before the wait is over', START, WAITING, [0, 300]], ['far, on its way after the wait', START, SWIMMING, [300, -100]],
    ['far, from a fish that rests', MOTION.at, WAITING, [-300, 0]],
  ]) {
    caseTest('GUIDE-TURN-ST-08', part, `the window is resized and the place moves ${part}, before the turn → one turn all the same, only once it rests at the new place, and within ${MOTION.turnPx} px of it`, () => {
      const place = MOTION.at.map((value, axis) => value + by[axis])
      const { page, other } = goThere({ from, moves: [[at, ({ fish }) => fish.rest(place, MOTION.size)]] })
      for (const frame of assertOneTurn(page.seen, page.since, restsAfter(other, place))) assert.ok(away(frame, place) <= MOTION.turnPx, `${away(frame, place)} px from its place while it turns`)
      assertFlat([page.look()], 'at the end')
      assert.ok(page.asleep(), 'the frame loop goes on')
    })
  }
  caseTest('GUIDE-TURN-BVA-10', 'passing its place', `the window is resized and the place moves close ahead of the fish on its way, which swims past it and comes back → it does not turn as it passes, but once it rests there, within ${MOTION.turnPx} px`, () => {
    const wrong = []
    for (let at = 10 * frameMs; at <= 50 * frameMs; at += frameMs) {
      let place
      const { page, other } = goThere({ from: START, moves: [[at, (one) => { const { x, y } = one.look(); place = [x + MOTION.aheadPx, y]; one.fish.rest(place, MOTION.size) }]] })
      const off = Math.max(...assertOneTurn(page.seen, page.since, restsAfter(other, place)).map((frame) => away(frame, place)))
      if (off > MOTION.turnPx) wrong.push(`moved after ${at} ms: ${off.toFixed(1)} px`)
    }
    assert.deepEqual(wrong, [], 'it leaves its place while it turns')
  })
  for (const [part, from, at] of [['while it waits', MOTION.at, WAITING], ['on its way, before the wait is over', START, WAITING], ['on its way after the wait', START, SWIMMING]]) {
    caseTest('GUIDE-TURN-ST-09', part, `Back ${part} → no turn, neither there nor back on the last page`, () => {
      const { page } = goThere({ from, ms: MOTION.longMs, moves: [[at, ({ fish }) => fish.toStep(1)], [at + MOTION.restMs, ({ fish }) => fish.rest(MOTION.at, MOTION.size)]] })
      assertFlat(page.seen, 'after Back')
      assertStill([page.look()])
      assert.ok(page.asleep(), 'the frame loop goes on')
    })
  }
  for (const [part, then] of [
    ['nothing', () => {}], ['another place', ({ fish }) => fish.rest(START, MOTION.size)], ['Back and again', ({ fish, pass }) => { fish.toStep(1); pass(MOTION.restMs); fish.rest(MOTION.at, MOTION.size) }],
    ['a friend', ({ fish }) => fish.befriend(...FRIEND, START)],
    ['a friend with a mark of its own', ({ fish }) => fish.befriend('data:image/svg+xml,FBTEST', FRIEND[1], START)],
  ]) {
    caseTest('GUIDE-TURN-ST-03', part, `it has turned, then ${part} → it does not turn again`, () => {
      const page = createFish()
      page.fish.arrive()
      page.pass(TURNED)
      const from = page.now()
      then(page)
      page.pass(MOTION.longMs)
      assert.ok(page.now() - from >= MOTION.longMs - frameMs)
      assertFlat(page.frames.filter(({ at }) => at > from), 'after its turn')
      assert.ok(page.asleep(), 'the frame loop goes on')
    })
  }
  caseTest('GUIDE-TURN-EP-04', 'one drawing', 'in the middle of the turn → body, tail and eye are in the one element that turns, and nothing in it or beside it turns by itself', () => {
    const { fish, pass, look, layer, drawn } = createFish()
    fish.arrive()
    pass(TURNING)
    const shapes = within(layer).filter(({ tag }) => ['path', 'rect'].includes(tag))
    assert.deepEqual(shapes.map(({ tag }) => tag).sort(), ['path', 'rect', 'rect'], 'the body with its tail, and the two squares of the eye')
    assert.ok(shapes.every((node) => within(drawn).includes(node)), 'a part outside of the fish')
    assert.deepEqual(look().deep, [drawn])
    assert.ok(!isDeep(drawn.children[0].style.transform))
  })
  caseTest('GUIDE-TURN-EP-05', 'the light', 'in each frame of the turn the light starts where the turned tail is: as far across as the turned body is wide, on the other side behind, and as high as ever', () => {
    const { fish, pass, look } = createFish()
    const [across, down] = look().light
    assert.ok(Math.abs(across) > 10 && Math.abs(down) > 10, `no tail to start at: ${[across, down]}`)
    fish.arrive()
    for (const { light, size, yaw = 0 } of pass(TURNED)) {
      const wanted = [across * Math.cos(yaw * Math.PI / 180), down]
      for (const axis of [0, 1]) assert.ok(Math.abs(light[axis] / size - wanted[axis]) <= 1, `at ${yaw} degrees: ${light[axis] / size}, not ${wanted[axis]}`)
    }
  })
  // Off again within the wait, just after it, and when all is long over.
  for (const [when, from, on] of [['from the start', MOTION.at, 0], ['from the start, on its way', START, 0], ['while it waits', MOTION.at, WAITING], ['on its way after the wait', START, SWIMMING], ['as the turn has just begun', MOTION.at, BEGUN], ['in the middle of the turn', MOTION.at, TURNING]]) {
    for (const [then, off] of [['', undefined], [', off again after 0.1 s', on + 6 * frameMs], [', off again after 5 s', on + MOTION.endMs]]) {
      caseTest('GUIDE-TURN-DT-06', when + then, `reduced motion ${when}${then} → no turn from then on and no swelling of one; at its place in the end, and nothing is drawn any more`, () => {
        const { page } = goThere({ from, calm: on === 0, moves: [...(on === 0 ? [] : [[on, ({ calm }) => calm(true)]]), ...(off === undefined ? [] : [[off, ({ calm }) => calm(false)]])] })
        const [before, after] = [true, false].map((early) => page.seen.filter(({ at }) => at <= page.since + on === early))
        assert.equal(before.some(({ deep }) => deep.length > 0), from === MOTION.at && on >= BEGUN, 'turned before')
        assertFlat(after, 'reduced motion')
        const flat = page.frames[0].size
        for (const { at, size } of after) assert.ok(size <= flat * (1 + MOTION.swell), `${at - page.since - on} ms later it is ${size / flat} times as large as at rest`)
        if (from === MOTION.at) assertStill(after)
        assertFlat([page.look()], 'at the end')
        assertStill([page.look()])
        assert.ok(page.asleep(), 'the frame loop goes on')
      })
    }
  }
  for (const [part, from, at] of [['while it waits', MOTION.at, WAITING], ['on its way, before the wait is over', START, WAITING], ['on its way after the wait', START, SWIMMING], ['in the middle of the turn', MOTION.at, TURNING]]) {
    const turns = at === TURNING
    caseTest('GUIDE-TURN-ST-07', part, `the guide closes ${part} → no jump on the way to the sidebar, ${turns ? 'the turn goes on to its end' : 'no turn'}; flat there, then the fish is gone`, () => {
      const homes = new Map()
      const { page, other } = goThere({ from, moves: [[at, (one) => { const home = one.element('span', HOME); homes.set(one, home); one.fish.goHome(() => home, 'en') }]] })
      if (turns) assertOneTurn(page.seen, page.since)
      else assertFlat(page.seen, 'on its way home')
      // The way of a fish with nothing to celebrate has no jump.
      const most = ({ frames }) => Math.max(...frames.slice(1).map((frame, n) => away(frame, [frames[n].x, frames[n].y])))
      assert.ok(most(page) <= most(other) * 1.1, `${most(page)} px in one frame, without a turn ${most(other)}`)
      const end = page.seen.at(-1)
      assert.ok(away(end, [HOME.left + HOME.width / 2, HOME.top + HOME.height / 2]) <= 1, 'it is not at home: ' + end.transform)
      assertFlat([end], 'at home')
      assert.equal(homes.get(page).animations.length, 1, 'the picture in the sidebar answers')
      page.pass(MOTION.longMs)
      assert.deepEqual([page.onPage(), page.asleep()], [false, true], 'still there')
    })
  }
  caseTest('GUIDE-FRIEND-ST-01', 'a round', `an agent becomes a friend → the fish swims round its place, ${MOTION.radius.join(' to ')} px off, always the same way, at least once, flat; then it is back and nothing is drawn any more`, () => {
    const { fish, pass, look, asleep } = createFish()
    fish.befriend(...FRIEND, START)
    const frames = pass(MOTION.longMs)
    assertFlat(frames, 'with a friend')
    const angle = ({ x, y }) => Math.atan2(y - MOTION.at[1], x - MOTION.at[0])
    const round = frames.filter((frame) => away(frame) >= MOTION.radius[0])
    assert.ok(round.length > 0, 'it stays in its place')
    assert.ok(Math.max(...round.map((frame) => away(frame))) <= MOTION.radius[1], 'it leaves its circle')
    const steps = round.slice(1).map((frame, n) => { const by = angle(frame) - angle(round[n]); return Math.atan2(Math.sin(by), Math.cos(by)) })
    const whole = steps.reduce((sum, by) => sum + by, 0) / (2 * Math.PI)
    assert.ok(Math.abs(whole) >= 1 && Math.abs(whole) < 2, `${whole} rounds`)
    assert.ok(steps.every((by) => Math.sign(by) === Math.sign(whole)), 'it turns back')
    assertStill([look()])
    assert.ok(asleep(), 'the frame loop goes on')
  })
}
