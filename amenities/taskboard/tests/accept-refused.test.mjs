/**
 * A pause a session refused three times in a row is not asked of it a fourth time (DESIGN §46.4 "Three refusals in a row"), written
 * from that row and §46.5 alone. The world is accept/world.mjs; LEVELS are the sessions a request of `P.low` climbs through.
 *
 * ACX-ST-01 three at every level, then the owner. ACX-DT-01 what starts the count again. ACX-DT-02 what does not. ACX-DT-03 whose
 * refusals count. ACX-ST-02 a paused board and an archived Project. ACX-ST-03 a start of Fishball. ACX-DT-04 a step's pauses.
 * ACX-EP-01 the board's own words to the owner.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { askedOwner, passed, refusedByOwner, sentBack } from './accept/reviews.mjs'
import { about, acceptWorld, json, NAME, P, PAUSE, procedure, QUESTION, SPEC, STATUS } from './accept/world.mjs'

const HOUR = 3_600_000
const WHY = 'fbtest the design is there already'
const WORDS = 'fbtest take the second one'
const LEVELS = Object.freeze([P.low, P.mid, P.top, P.main])
const LANES = Object.freeze([...LEVELS, P.side])
const ok = (out, label = '') => { assert.equal(out?.ok, true, label + ': ' + json(out)); return out }
const refuse = (w, id, requestId, lane) => w.act(lane, 'refuse_block', { taskId: id, requestId, text: WHY })
/** Whether the task waits for anything: it is blocked, and what it waits for is not over. */
const isHeld = (w, id) => w.task(id).status === STATUS.blocked && w.task(id).block.unlockedAt === undefined
/** The task asks to pause; answers who is asked: how often each session was woken for that request, and who has it listed. */
async function asks(w, id, file = () => w.pause(id)) {
  const read = Object.fromEntries(LANES.map((lane) => [lane, w.reader(lane)]))
  const requestId = await file()
  const told = () => LANES.filter((lane) => about(read[lane](), requestId).length > 0)
  const listed = () => LANES.filter((lane) => w.snapshot(lane).includes(requestId))
  return { requestId, told, listed, text: (lane) => about(read[lane](), requestId)[0], times: (lane) => about(read[lane](), requestId).length }
}
/** The task asks `count` times, each time `lane` alone is asked, once, and refuses. */
async function refusals(w, id, lane, count, label = '', file) {
  for (let i = 1; i <= count; i += 1) {
    const { requestId, told, listed, times } = await asks(w, id, file)
    assert.deepEqual([told(), listed(), times(lane), w.questions().length], [[lane], [lane], 1, 0], label + ': pause ' + i + ' is asked of ' + NAME[lane])
    ok(await refuse(w, id, requestId, lane), label)
  }
}
/** The next pause is not asked of `lane` but at once, and once, of `above`. */
async function goesPast(w, id, lane, above, label, file) {
  const next = await asks(w, id, file)
  assert.deepEqual([next.told(), next.listed(), next.times(above), isHeld(w, id), w.questions().length], [[above], [above], 1, false, 0], label + ': not asked of ' + NAME[lane] + ' but of ' + NAME[above])
  return next
}

test('ACX-ST-01 three pauses in a row refused by a session: the next goes at once one level up with the reason, without waking it, and past every session that refused as often; from Everything it is the owner\'s question, and their answer goes to the task and starts the count again everywhere', async (t) => {
  for (const levels of [LEVELS, [P.main]]) for (const file of [(w, id) => w.pause(id), (w, id) => w.pause(id, PAUSE.time())]) {
    const w = await acceptWorld(t)
    const id = await w.add({ project: levels[0] })
    const beside = await w.add({ project: levels[0], title: 'fbtest beside' })
    const before = json(w.task(beside))
    const pause = () => file(w, id)
    for (const [i, level] of levels.entries()) {
      const label = 'from ' + NAME[levels[0]] + ', level ' + NAME[level]
      if (i > 0) {
        const next = await goesPast(w, id, levels[i - 1], level, label, pause)
        assert.ok(/refused/i.test(next.text(level)) && next.text(level).includes(NAME[levels[i - 1]]), label + ': with the reason, and from whom: ' + next.text(level))
        await w.turns(level, 1)
        assert.equal(next.times(level), 2, label + ': from there on it is a request like any other')
        ok(await refuse(w, id, next.requestId, level), label)
      }
      await refusals(w, id, level, SPEC.refusals - (i > 0 ? 1 : 0), label, pause)
    }
    const { requestId, told, listed } = await asks(w, id, pause)
    const label = 'from ' + NAME[levels[0]] + ', refused everywhere'
    assert.deepEqual([told(), listed(), w.questions().length, w.task(id).status, w.task(id).block.hook.kind], [[], [], 1, STATUS.blocked, 'userFeedback'], label)
    const own = w.reader(id)
    await w.answerOwner(id, WORDS)
    assert.ok(own().length === 1 && own()[0].includes(WORDS) && w.exchange(id, requestId).answer.by === 'owner', label + ': ' + json(own()))
    await refusals(w, id, levels[0], SPEC.refusals, label + ', after the owner\'s answer', pause)
    if (levels.length > 1) await goesPast(w, id, levels[0], levels[1], label + ', after the owner\'s answer', pause)
    assert.equal(json(w.task(beside)), before, label + ': the task beside it is as it was')
  }
})

/** A pause of the task until an hour from now, handed to `judge`, and that hour gone by. */
async function hourlong(w, id, judge) {
  ok(await judge(await w.pause(id, PAUSE.time(w.now() + HOUR))), 'precondition: judged')
  await w.tick(HOUR)
}
const approve = (w, id, lane) => (requestId) => w.act(lane, 'approve_block', { taskId: id, requestId })
const raise = (w, id, lane, requestId, more) => w.act(lane, 'escalate', { taskId: id, requestId, reason: 'fbtest outside my goal', ...more })
test('ACX-DT-01 the count starts again with a pause that was approved, by the session itself or above it, with one the owner answered, and with a result that was judged, passed or sent back: three more are asked of the session, and only the next goes past it', async (t) => {
  const restarts = {
    'a pause it approved': (w, id) => hourlong(w, id, approve(w, id, P.low)),
    'a pause the session above approved': (w, id) => hourlong(w, id, async (requestId) => { ok(await raise(w, id, P.low, requestId)); return approve(w, id, P.mid)(requestId) }),
    'a pause the owner answered': async (w, id) => {
      const requestId = await w.pause(id)
      for (const lane of LEVELS) ok(await raise(w, id, lane, requestId, lane === P.main ? { ownerQuestion: QUESTION } : {}))
      await w.answerOwner(id, WORDS)
    },
    'a result sent back by its Project session': async (w, id) => { await w.submit(id); ok(await sentBack(w, id, P.low)) },
    'a result its Project session asked the owner to accept, who sent it back': async (w, id) => { await w.submit(id); ok(await askedOwner(w, id, P.low)); ok(await refusedByOwner(w, id)) },
    'a pass that finished it, reopened': async (w, id) => { await w.submit(id); ok(await passed(w, id, P.low)); ok(await w.owner('reopen', { taskId: id, expectedVersion: w.task(id).version, instruction: 'fbtest go on' })) },
  }
  for (const [label, restart] of Object.entries(restarts)) for (const before of [1, SPEC.refusals - 1]) {
    const w = await acceptWorld(t)
    const id = await w.add({ project: P.low })
    await refusals(w, id, P.low, before, label)
    await restart(w, id)
    assert.equal(isHeld(w, id), false, 'precondition: it goes on: ' + label)
    await refusals(w, id, P.low, SPEC.refusals, label + ', after it')
    await goesPast(w, id, P.low, P.mid, label)
  }
  // Once it went past: the approval above starts it again below too.
  const w = await acceptWorld(t)
  const id = await w.add({ project: P.low })
  await refusals(w, id, P.low, SPEC.refusals)
  const past = await goesPast(w, id, P.low, P.mid, 'the fourth', () => w.pause(id, PAUSE.time(w.now() + HOUR)))
  ok(await approve(w, id, P.mid)(past.requestId))
  await w.tick(HOUR)
  await refusals(w, id, P.low, SPEC.refusals, 'after the approval above')
})

test('ACX-DT-02 the count goes on over everything else: a report, its manager\'s words or note, a question answered, a stillness, a request the task replaced or withdrew and one whose time came first', async (t) => {
  const others = {
    'a report': (w, id) => w.own(id, 'taskboard_report_own', { text: 'fbtest half done' }),
    'its manager\'s words': (w, id) => w.act(P.low, 'message', { taskId: id, text: WORDS }),
    'a note': (w, id) => w.lead(P.low, 'taskboard_update', { id, note: 'fbtest noted' }),
    'a question its manager answered': async (w, id) => w.act(P.low, 'answer', { taskId: id, requestId: await w.ask(id), text: WORDS }),
    'a stillness and words': async (w, id) => { await w.turn(id); assert.equal(w.open(id, 'still').length, 1); return w.act(P.low, 'message', { taskId: id, text: WORDS }) },
    'a request the next one replaced': async (w, id) => { await w.pause(id); return { ok: true } },
    'a request withdrawn by work': async (w, id) => { await w.pause(id); const worker = await w.work(id, 'running'); await w.see(worker, 'idle'); return { ok: w.open(id, 'block').length === 0 } },
    'a request whose time came first': async (w, id) => { await w.pause(id, PAUSE.time(w.now() + HOUR)); await w.tick(HOUR); return { ok: w.open(id, 'block').length === 0 } },
    'a result submitted and taken back by more work': async (w, id) => { await w.submit(id); const worker = await w.work(id, 'running'); await w.see(worker, 'idle'); return { ok: w.card(id).status === STATUS.inProgress } },
  }
  for (const [label, happens] of Object.entries(others)) for (const before of [1, SPEC.refusals]) {
    const w = await acceptWorld(t)
    const id = await w.add({ project: P.low })
    await refusals(w, id, P.low, before, label)
    if (before < SPEC.refusals || label !== 'a request the next one replaced') ok(await happens(w, id), label)
    await refusals(w, id, P.low, SPEC.refusals - before, label)
    await goesPast(w, id, P.low, P.mid, label)
  }
})

test('ACX-DT-03 whose refusals count: each session\'s own of that task alone; one a session handed up is refused by the one above and goes past that one next time, the task\'s new manager is asked after a move, and its own manager may still judge the one that went past it', async (t) => {
  const w = await acceptWorld(t)
  const [id, other] = [await w.add({ project: P.low }), await w.add({ project: P.low })]
  await refusals(w, other, P.low, SPEC.refusals, 'another task\'s')
  await refusals(w, id, P.low, 1, 'not touched by another task\'s')

  const raised = await w.add({ project: P.low })
  for (let i = 1; i <= SPEC.refusals; i += 1) {
    const { requestId, told } = await asks(w, raised)
    assert.deepEqual(told(), [P.low], 'handed up, pause ' + i)
    assert.equal(ok(await raise(w, raised, P.low, requestId)).raisedTo, P.mid)
    ok(await refuse(w, raised, requestId, P.mid))
  }
  const next = await asks(w, raised)
  assert.deepEqual(next.told(), [P.low], 'its own session refused none, so it is asked')
  ok(await raise(w, raised, P.low, next.requestId))
  assert.deepEqual([next.told(), next.listed()], [[P.low, P.top], [P.top]], 'past the one that refused three')

  ok(await w.lead(P.low, 'taskboard_update', { id: other, project_id: P.side }))
  await refusals(w, other, P.side, 1, 'moved')

  await refusals(w, id, P.low, SPEC.refusals - 1)
  const past = await goesPast(w, id, P.low, P.mid, 'the fourth', () => w.pause(id, PAUSE.time(w.now() + HOUR)))
  ok(await approve(w, id, P.low)(past.requestId), 'its own manager, after all')
  assert.ok(isHeld(w, id))
})

test('ACX-ST-02 while the board is paused, or the task\'s Project is archived, the request waits: nobody is asked, neither its Project nor the one above nor the owner; once that is over it goes past the session that refused three, once', async (t) => {
  const held = {
    'the board paused': async (w, _project, during) => {
      await w.turn(P.main, 'stopped')
      assert.ok(w.doc().paused, 'precondition: paused')
      await during()
      ok(await w.owner('settings', { resume: true }))
    },
    // Core hands an archived session nothing.
    'the Project archived': async (w, project, during) => { await w.hold(project); await w.archive(project); await during(); await w.archive(project, false); await w.hold(project, false) },
  }
  for (const [why, hold] of Object.entries(held)) for (const [project, above] of [[P.low, P.mid], [P.main, undefined]]) {
    if (project === P.main && why === 'the Project archived') continue
    const label = why + ', from ' + NAME[project]
    const w = await acceptWorld(t)
    const id = await w.add({ project })
    await refusals(w, id, project, SPEC.refusals, label)
    let next
    await hold(w, project, async () => {
      next = await asks(w, id)
      for (let i = 0; i < 48; i += 1) await w.tick(HOUR)
      for (const lane of LANES) if (lane !== P.main) await w.turn(lane)
      assert.deepEqual([next.told(), w.questions().length, w.open(id, 'block').length], [[], 0, 1], label + ': it waits')
    })
    await w.tick()
    if (above === undefined) assert.deepEqual([next.told(), w.questions().length, w.task(id).status], [[], 1, STATUS.blocked], label + ': over')
    else assert.deepEqual([next.told(), next.times(above), next.listed(), w.questions().length], [[above], 1, [above], 0], label + ': over')
  }
})

test('ACX-ST-03 a start of Fishball in between changes nothing: the refusals stand on the card, and the next pause goes past the session', async (t) => {
  for (const before of [1, SPEC.refusals]) {
    const w = await acceptWorld(t)
    const id = await w.add({ project: P.low })
    await refusals(w, id, P.low, before)
    const { next } = await w.restart()
    await refusals(next, id, P.low, SPEC.refusals - before, 'started again')
    await goesPast(next, id, P.low, P.mid, 'started again')
  }
})

test('ACX-DT-04 the pauses of a procedure\'s steps are the task\'s: three refused, of one step or of two, and the next goes past the session; from Everything it is the owner\'s question on the step that asks, and the one beside it goes on', async (t) => {
  for (const asking of [['a', 'a', 'a', 'a'], ['a', 'b', 'a', 'b']]) for (const [project, above] of [[P.top, P.main], [P.main, undefined]]) {
    const label = asking.join(' ') + ', from ' + NAME[project]
    const w = await acceptWorld(t)
    const id = await w.add({ project, procedure: procedure(['a', 'b'], ['c']) })
    const stepOf = (name) => w.stepsOf(id).find((step) => step.name === name)
    const pause = (name) => async () => ok(await w.own(id, 'taskboard_step', { stepId: stepOf(name).id, action: 'block', block: PAUSE.needs() }), label).requestId
    for (const name of asking.slice(0, SPEC.refusals)) await refusals(w, id, project, 1, label, pause(name))
    const last = asking[SPEC.refusals]
    if (above !== undefined) { await goesPast(w, id, project, above, label, pause(last)); continue }
    const { told } = await asks(w, id, pause(last))
    assert.deepEqual([told(), w.questions().length], [[], 1], label)
    for (const name of ['a', 'b']) assert.equal(stepOf(name).status, name === last ? STATUS.blocked : STATUS.inProgress, label + ': step ' + name)
  }
})

/** One sentence: on one line, and nothing ends one before its last character. */
const isOneSentence = (text) => text.trim() !== '' && !/[\n.!?。！？](?=.)/su.test(text)
test('ACX-EP-01 what the owner reads then (en, zh): a reason in one sentence without a full stop that says the pause was refused, and one question that names the task and what it asked', async (t) => {
  const TITLE = 'fbtest the export'
  const speaks = { en: [(text) => !/\p{Script=Han}/u.test(text), /refused/i], zh: [(text) => /\p{Script=Han}/u.test(text), /拒绝/u] }
  for (const [language, [spoken, refusedWord]] of Object.entries(speaks)) for (const block of [PAUSE.time(), PAUSE.needs(['fbtest the design', 'fbtest a key'])]) {
    const label = language + ', ' + block.hook.kind
    const w = await acceptWorld(t, { language })
    const id = await w.add({ project: P.main, title: TITLE })
    for (let i = 0; i < SPEC.refusals; i += 1) ok(await refuse(w, id, await w.pause(id, block), P.main), label)
    await w.pause(id, block)
    const [card, ...more] = w.questions()
    assert.ok(card !== undefined && more.length === 0, label + ': ' + json(w.questions()))
    const [reason, question] = [w.task(id).block.reason, card.question.question]
    assert.ok(isOneSentence(reason) && !/[.。]$/u.test(reason) && spoken(reason) && refusedWord.test(reason), label + ': the reason: ' + reason)
    assert.ok(isOneSentence(question) && /[?？]$/u.test(question) && spoken(question), label + ': the question: ' + question)
    for (const words of [TITLE, block.reason, ...(block.hook.needs ?? [])]) assert.ok(question.includes(words), label + ': ' + words + ' in ' + question)
  }
})
