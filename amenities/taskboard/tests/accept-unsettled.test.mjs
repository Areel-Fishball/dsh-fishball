/**
 * A request nothing came of is told again, and goes on after the third telling (DESIGN §46.5 "Nobody acts" and the two bullets
 * after the owner's Stop), written from that section alone: when the turn of its holder that had it failed or was cut, when it
 * never reached the holder, and at a start of Fishball. What a completed turn leaves is accept-climb, accept-result and
 * accept-still's. The world is accept/world.mjs.
 *
 * Every kind of request (KINDS): a result, a question, a pause, a stillness, held by a Project session and by main.
 * ACU-DT-01 the turn that read it fails or is cut. ACU-DT-02 how each of the three turns ended, mixed. ACU-EP-01 a holder whose
 * every turn fails, over two days. ACU-ST-01 a start of Fishball. ACU-ST-02 a paused board, an archived Project, a closing task.
 * ACU-ST-05 those for a raised request. ACU-ST-03 the owner's Stop of a Project session. ACU-ST-04 the owner's Stop of main.
 * ACU-DT-03 settled in the turn that fails. ACU-DT-04 several requests at once. ACU-ST-06 more of them than a holder settles in
 * three turns. ACU-DT-05 what counts as working through them, and ACU-DT-06 what does not. ACU-ST-07 raised ones.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { accepted, LOOKED, MISSING, ownersCard, passed, sentBack, unchecked, withOwner } from './accept/reviews.mjs'
import { about, acceptWorld, HOW, json, NAME, P, PAUSE, SPEC, STATUS } from './accept/world.mjs'

const HOUR = 3_600_000
const WORDS = 'fbtest take the second one'
const LANES = Object.freeze([P.low, P.mid, P.top, P.main, P.side])
/** A turn that did not complete and that no Stop of the owner's ended: an error or a cut, and its session torn down. */
const UNFINISHED = Object.freeze(['interrupted', 'teardown'])
const ok = (out, label = '') => { assert.equal(out?.ok, true, label + ': ' + json(out)); return out }

/** Where a request went after its third telling, by what §46.5 says of its kind. */
const WENT = Object.freeze({
  owner: (w, id, label) => { withOwner(w, id, label); assert.deepEqual([w.card(id).review.direct, w.questions().length], ['unanswered', 0], label) },
  question: (w, id, label) => assert.deepEqual([w.task(id).status, w.questions().length, w.reviews().length], [STATUS.blocked, 1, 0], label + ': the owner\'s question'),
  above: (w, id, label, request) => assert.deepEqual([w.task(id).status, w.snapshot(P.mid).includes(request.id), w.snapshot(P.low).includes(request.id), w.questions().length], [STATUS.inProgress, true, false, 0], label + ': with the Project session above'),
})
const file = Object.freeze({
  result: (w, id) => w.submit(id),
  question: (w, id) => w.ask(id, 'fbtest which format?'),
  pause: (w, id) => w.pause(id, PAUSE.time()),
  stillness: (w, id) => w.turn(id),
})
/** `holder`: who is told; `went`: where its request goes after the third telling; `above`: who is told of it then. */
const KINDS = Object.freeze({
  'a result': { holder: P.top, file: file.result, went: WENT.owner },
  'a result in Everything': { holder: P.main, file: file.result, went: WENT.owner },
  'a question': { holder: P.low, file: file.question, went: WENT.above, above: P.mid },
  'a question in Everything': { holder: P.main, file: file.question, went: WENT.question },
  'a pause': { holder: P.low, file: file.pause, went: WENT.above, above: P.mid },
  'a pause in Everything': { holder: P.main, file: file.pause, went: WENT.question },
  'a stillness': { holder: P.top, file: file.stillness, went: WENT.question },
  'a stillness in Everything': { holder: P.main, file: file.stillness, went: WENT.question },
})
const KIND = Object.entries(KINDS)
const OF_PROJECTS = KIND.filter(([, { holder }]) => holder !== P.main)
const OF_MAIN = KIND.filter(([, { holder }]) => holder === P.main)

const openOf = (w, id) => w.task(id).exchanges.filter(({ kind, state }) => kind === 'request' && state === 'open')
/**
 * What the rows look at in `w`, a board where task `id` has one request, of `kind`, told or about to be: `stands(n)`: it is still
 * with its holder, who was given it `n` times (read or not) since `from`, and nobody else knows of it; `went(n)`: it went on then.
 */
function watched(w, kind, id, { from } = {}) {
  const given = Object.fromEntries(LANES.map((lane) => [lane, w.reader(lane, { given: true, from })]))
  const own = w.reader(id, { from })
  const counts = () => Object.fromEntries(LANES.map((lane) => [lane, about(given[lane](), id).length]))
  const expected = (n, above = 0) => Object.fromEntries(LANES.map((lane) => [lane, lane === kind.holder ? n : lane === kind.above ? above : 0]))
  const request = () => w.task(id).exchanges[0]
  return {
    stands(n, label) {
      assert.deepEqual(counts(), expected(n), label + ': who was told')
      assert.deepEqual([openOf(w, id), w.questions().length, ownersCard(w, id).length, own().length], [[request()], 0, 0, 0], label + ': it stands')
      for (const lane of LANES) if (lane !== kind.holder) assert.equal(w.snapshot(lane).includes(request().id), false, label + ': not listed for ' + NAME[lane])
    },
    went(n, label) {
      assert.deepEqual(counts(), expected(n, 1), label + ': who was told')
      kind.went(w, id, label, request())
    },
  }
}
/** A board with `kind`'s request filed by a task and told once; `before(w)`: what stands before it is filed. */
async function filed(t, kind, before = () => {}) {
  const w = await acceptWorld(t)
  const id = await w.add({ project: kind.holder })
  const beside = await w.add({ project: kind.holder, title: 'fbtest beside' })
  const kept = json(w.task(beside))
  await before(w)
  const look = watched(w, kind, id)
  await kind.file(w, id)
  return {
    w, id, ...look,
    untouched: (label, world = w) => assert.equal(json(world.task(beside)), kept, label + ': the task beside it is as it was'),
  }
}
/** Nothing but time: two days, an hour at a time. */
async function twoDays(w) { for (let i = 0; i < 48; i += 1) await w.tick(HOUR) }
/** `holder` completes turns until the request was told `n` times. */
const toldUntil = ({ w }, { holder }, n) => w.turns(holder, n - 1)

test('ACU-DT-01 the holder\'s turn that had the telling fails, or is cut: told again at once, by nothing else, three times in all; then a result is the owner\'s to review (unanswered), a question or a pause is with the Project session above and from Everything the owner\'s question, a stillness the owner\'s question', async (t) => {
  for (const [name, kind] of KIND) for (const outcome of UNFINISHED) {
    const label = name + ', ' + outcome
    const c = await filed(t, kind)
    for (let told = 1; told <= SPEC.tells; told += 1) {
      c.stands(told, label)
      for (const lane of LANES) if (lane !== kind.holder) await c.w.turn(lane, outcome)
      c.stands(told, label + ': another session\'s turn tells it nothing')
      await c.w.turn(kind.holder, outcome)
    }
    c.went(SPEC.tells, label)
    await c.w.turns(kind.holder, 2)
    await twoDays(c.w)
    c.went(SPEC.tells, label + ', later')
    c.untouched(label)
  }
})

// How each of the three turns that had a telling ended: every way stands once at every place.
const [READ, UNREAD, LATE] = ['read, then failed', 'failed before it read', 'failed before it read, its end told first']
const COMPLETED = 'completed'
const MIXED = Object.freeze([[COMPLETED, READ, UNREAD], [READ, UNREAD, LATE], [UNREAD, LATE, COMPLETED], [LATE, COMPLETED, READ]])
test('ACU-DT-02 a telling that never reached the holder, because its turn failed, counts as one: whatever way each turn ended (completed, failed after or before it read), the request is told again at once and goes on after the third', async (t) => {
  for (const [name, kind] of KIND) for (const ways of MIXED) {
    const label = name + ': ' + ways.join(' | ')
    const c = await filed(t, kind, (w) => w.fails(kind.holder, ways.map((way) => HOW[way])))
    for (const [i, way] of ways.entries()) if (way === COMPLETED) {
      c.stands(i + 1, label)
      await c.w.turn(kind.holder)
    }
    c.went(SPEC.tells, label)
    c.untouched(label)
  }
})

test('ACU-EP-01 no endless loop: a holder whose every turn fails, before or after it read, is given a request exactly three times, at once, and nothing more in two days; with every session failing so is each level, and the owner is asked once', async (t) => {
  for (const way of [READ, UNREAD, LATE]) {
    for (const [name, kind] of KIND) {
      const label = name + ', ' + way
      const c = await filed(t, kind, (w) => w.fails(kind.holder, HOW[way]))
      c.went(SPEC.tells, label)
      await twoDays(c.w)
      c.went(SPEC.tells, label + ', two days later')
      c.untouched(label)
    }
    const w = await acceptWorld(t)
    const id = await w.add({ project: P.low })
    for (const lane of LANES) w.fails(lane, HOW[way])
    const given = [P.low, P.mid, P.top, P.main].map((lane) => w.reader(lane, { given: true }))
    await file.question(w, id)
    for (const when of ['at once', 'two days later']) {
      await w.flush()
      assert.deepEqual([given.map((texts) => about(texts(), id).length), w.questions().length, w.task(id).status], [[3, 3, 3, 3], 1, STATUS.blocked], 'every session failing, ' + way + ', ' + when)
      await twoDays(w)
    }
    const own = w.reader(id)
    await w.answerOwner(id, WORDS)
    assert.ok(own().some((text) => text.includes(WORDS)), 'the answer reaches the task: ' + json(own()))
  }
})

test('ACU-ST-01 a start of Fishball: a request that was told and whose turn the end cut is told once more at the start and no more until that turn is over; one still on its way is told once, not twice; one told three times goes on; on a paused board all wait until it goes on', async (t) => {
  for (const [name, kind] of KIND) {
    const start = async (c, w = c.w) => {
      const { next } = await w.restart()
      return { w: next, ...watched(next, kind, c.id, { from: 0 }) }
    }
    const goesOn = async (next, left, label) => {
      for (let n = 1; n <= left; n += 1) {
        next.stands(n, label)
        if (n === 1) { await twoDays(next.w); next.stands(n, label + ': time tells nothing') }
        await next.w.turn(kind.holder, 'interrupted')
      }
      next.went(left, label)
    }
    // Told once before, so two are left.
    const cut = await filed(t, kind)
    cut.stands(1, name)
    const next = await start(cut)
    await goesOn(next, SPEC.tells - 1, name + ', its turn cut by the end')
    cut.untouched(name, next.w)

    const waiting = await filed(t, kind, (w) => w.hold(kind.holder))
    waiting.stands(0, name + ', on its way')
    await goesOn(await start(waiting), SPEC.tells, name + ', on its way')

    const third = await filed(t, kind)
    await toldUntil(third, kind, SPEC.tells)
    third.stands(SPEC.tells, name)
    const after = await start(third)
    after.went(0, name + ', told three times before')

    // Every start cuts a turn that had a telling.
    const often = await filed(t, kind)
    const second = await start(often)
    second.stands(1, name + ', the first start')
    const again = await start(often, second.w)
    again.stands(1, name + ', the second start')
    ;(await start(often, again.w)).went(0, name + ', the third start')

    const paused = await filed(t, kind)
    await paused.w.turn(P.main, 'stopped')
    const held = await start(paused)
    await twoDays(held.w)
    held.stands(0, name + ', started while the board is paused')
    ok(await held.w.owner('settings', { resume: true }))
    held.stands(1, name + ', the board goes on')
  }
})

/** What holds a request back (§46.5), as `during()` runs in it: the board stopped with main, the task's Project archived, its close, which core then refuses. */
const HELD = Object.freeze({
  'the board paused': async (w, _id, _project, during) => {
    await w.turn(P.main, 'stopped')
    assert.ok(w.doc().paused, 'precondition: paused')
    await during()
    ok(await w.owner('settings', { resume: true }))
  },
  'the Project archived': async (w, _id, project, during) => {
    await w.archive(project)
    await during()
    await w.archive(project, false)
  },
  'the task closing': (w, id, project, during) => w.refusedClose(project, id, during),
})
test('ACU-ST-02 while the board is paused, the task\'s Project is archived or the task is closing, a request whose turn is over is neither told again nor passed on; once that is over it is, by itself: told again, or after the third telling gone on', async (t) => {
  for (const [name, kind] of KIND) for (const [why, held] of Object.entries(HELD)) {
    if (kind.holder === P.main && why === 'the Project archived') continue
    for (const told of [1, SPEC.tells]) for (const outcome of ['interrupted', 'completed']) {
      const label = name + ' told ' + told + ' times, ' + why + ', ' + outcome
      const c = await filed(t, kind)
      await toldUntil(c, kind, told)
      await held(c.w, c.id, kind.holder, async () => {
        await c.w.turn(kind.holder, outcome)
        await twoDays(c.w)
        c.stands(told, label + ': held')
      })
      if (told < SPEC.tells) c.stands(told + 1, label + ': told again')
      else c.went(told, label)
      await c.w.tick(HOUR)
      if (told < SPEC.tells) c.stands(told + 1, label + ': once')
      c.untouched(label)
    }
  }
})

test('ACU-ST-05 a request raised to the Project above waits with its task\'s own Project, and for the board; what its holder still works on when the board goes on is not told again', async (t) => {
  const raised = async () => {
    const w = await acceptWorld(t)
    const id = await w.add({ project: P.low })
    const requestId = await file.question(w, id)
    const read = w.reader(P.mid)
    ok(await w.act(P.low, 'escalate', { taskId: id, requestId, reason: 'fbtest outside my goal' }))
    return { w, id, told: () => about(read(), requestId).length }
  }
  for (const why of ['the board paused', 'the Project archived']) {
    const { w, id, told } = await raised()
    await HELD[why](w, id, P.low, async () => {
      await w.turn(P.mid, 'interrupted')
      await twoDays(w)
      assert.equal(told(), 1, why + ': held')
    })
    assert.equal(told(), 2, why + ': over')
  }
  const { w, id, told } = await raised()
  await HELD['the board paused'](w, id, P.low, () => w.tick(HOUR))
  assert.equal(told(), 1, 'its turn is not over')
  await w.turn(P.mid, 'interrupted')
  assert.equal(told(), 2, 'now it is')
})

test('ACU-ST-03 the owner\'s Stop of a Project session tells it nothing and passes nothing on, however long; the end of that session\'s next turn does, completed or failed; the same for a telling the stopped turn had not read', async (t) => {
  for (const [name, kind] of OF_PROJECTS) for (const outcome of [COMPLETED, 'interrupted']) {
    for (const told of [1, SPEC.tells]) {
      const label = name + ' told ' + told + ' times, then ' + outcome
      const c = await filed(t, kind)
      await toldUntil(c, kind, told)
      await c.w.turn(kind.holder, 'stopped')
      c.stands(told, label + ': stopped')
      await twoDays(c.w)
      for (const lane of LANES) if (lane !== kind.holder) await c.w.turn(lane)
      c.stands(told, label + ': later')
      await c.w.turn(kind.holder, outcome)
      if (told < SPEC.tells) c.stands(told + 1, label)
      else c.went(told, label)
      c.untouched(label)
    }
    const label = name + ' not read, then ' + outcome
    const c = await filed(t, kind, (w) => w.fails(kind.holder, [HOW['stopped before it read']]))
    await twoDays(c.w)
    c.stands(1, label + ': stopped')
    await c.w.turn(kind.holder, outcome)
    c.stands(2, label)
  }
})

test('ACU-ST-04 the owner\'s Stop of main tells it nothing and passes nothing on until the board goes on; then each request its stopped turn had is told again, or goes on, without another turn', async (t) => {
  for (const [name, kind] of OF_MAIN) for (const told of [1, SPEC.tells]) {
    const label = name + ' told ' + told + ' times'
    const c = await filed(t, kind)
    await toldUntil(c, kind, told)
    await c.w.turn(P.main, 'stopped')
    await twoDays(c.w)
    c.stands(told, label + ': stopped')
    ok(await c.w.owner('settings', { resume: true }))
    if (told < SPEC.tells) c.stands(told + 1, label)
    else c.went(told, label)
    c.untouched(label)
  }
})

/** What settles each kind, by the session that holds it. */
const reviewed = (action, words) => (w, id, holder) => w.act(holder, action, { taskId: id, reviewId: w.card(id).review.id, ...words })
const decided = (action, words) => (w, id, holder) => w.act(holder, action, { taskId: id, requestId: openOf(w, id)[0].id, ...words })
const SETTLED = Object.freeze({
  'a result': { pass: reviewed('pass', { checked: LOOKED }), ask_owner: reviewed('ask_owner', { checked: LOOKED }), send_back: reviewed('send_back', { text: MISSING }) },
  'a question': { answer: decided('answer', { text: WORDS }), escalate: decided('escalate', { reason: 'fbtest outside my goal' }) },
  'a pause': { approve_block: decided('approve_block'), refuse_block: decided('refuse_block', { text: WORDS }), escalate: decided('escalate', { reason: 'fbtest outside my goal' }) },
  'a stillness': { message: (w, id, holder) => w.act(holder, 'message', { taskId: id, text: WORDS }), note: (w, id, holder) => w.lead(holder, 'taskboard_update', { id, note: 'fbtest noted' }) },
})
test('ACU-DT-03 a request settled, or handed up, in the very turn that then fails or is cut is not told again, neither at that turn\'s end nor at a start of Fishball', async (t) => {
  for (const [name, ways] of Object.entries(SETTLED)) for (const [way, settle] of Object.entries(ways)) for (const end of [...UNFINISHED, 'a start of Fishball']) {
    const label = name + ', ' + way + ', ' + end
    const kind = KINDS[name]
    const { w, id, untouched } = await filed(t, kind)
    ok(await settle(w, id, kind.holder), label)
    const read = LANES.map((lane) => w.reader(lane, { given: true }))
    if (UNFINISHED.includes(end)) {
      await w.turn(kind.holder, end)
      await twoDays(w)
      assert.deepEqual(read.map((texts) => about(texts(), id).length), LANES.map(() => 0), label)
      untouched(label)
    } else {
      const { next } = await w.restart()
      await twoDays(next)
      assert.deepEqual(about(next.reader(kind.holder, { given: true, from: 0 })(), id), [], label)
      untouched(label, next)
    }
  }
})

test('ACU-DT-04 several requests in one failed turn, of one task and of two: each that still stands is told again, once, a settled one is not, and each has three tellings of its own', async (t) => {
  for (const way of [READ, UNREAD, LATE]) {
    const w = await acceptWorld(t)
    const [id, other, done] = [await w.add({ project: P.low }), await w.add({ project: P.low }), await w.add({ project: P.low })]
    const given = w.reader(P.low, { given: true })
    await w.hold(P.low)
    const requests = [await w.ask(id, 'fbtest one?'), await w.ask(id, 'fbtest two?'), await w.pause(id, PAUSE.time()), await w.ask(other, 'fbtest three?')]
    await w.submit(done)
    const count = () => [...requests, done].map((named) => about(given(), named).length)
    assert.deepEqual(count(), [0, 0, 0, 0, 0], way + ': all on their way')
    w.fails(P.low, [HOW[way]])
    await w.hold(P.low, false)
    assert.deepEqual(count(), [2, 2, 2, 2, 2], way + ': all in one turn, each told again')
    ok(await w.act(P.low, 'answer', { taskId: id, requestId: requests[0], text: WORDS }))
    await w.turn(P.low, 'interrupted')
    assert.deepEqual(count(), [2, 3, 3, 3, 3], way + ': one settled')
  }
  const w = await acceptWorld(t)
  const id = await w.add({ project: P.low })
  const read = Object.fromEntries([P.low, P.mid].map((lane) => [lane, w.reader(lane)]))
  const first = await w.ask(id, 'fbtest first?')
  await w.turn(P.low, 'interrupted')
  const second = await w.ask(id, 'fbtest second?')
  const seen = () => [P.low, P.mid].map((lane) => [first, second].map((requestId) => about(read[lane](), requestId).length))
  const expected = [[[2, 1], [0, 0]], [[3, 2], [0, 0]], [[3, 3], [1, 0]], [[3, 3], [1, 1]]]
  for (const [i, counts] of expected.entries()) {
    assert.deepEqual(seen(), counts, 'after ' + (i + 1) + ' failed turns')
    await w.turn(P.low, 'interrupted')
  }
})

const TEN = 10
test('ACU-ST-06 ten results at once and a holder that settles one a turn, whatever it does with it and however that turn ends: none of the others goes to the owner unchecked, each is told again until it is done; once the holder does nothing for three turns in a row, what is left is the owner\'s', async (t) => {
  for (const holder of [P.top, P.main]) for (const outcome of [COMPLETED, 'interrupted']) for (const settledFirst of [TEN - 1, TEN - 3]) {
    const label = NAME[holder] + ', ' + outcome + ', ' + settledFirst + ' settled'
    const w = await acceptWorld(t)
    const ids = []
    for (let i = 0; i < TEN; i += 1) ids.push(await w.add({ project: holder }))
    for (const id of ids) await w.submit(id)
    const given = w.reader(holder, { given: true, from: 0 })
    const told = (id) => about(given(), id).length
    const waiting = [...ids]
    for (let turn = 1; turn <= settledFirst; turn += 1) {
      const id = waiting.shift()
      ok(await (turn % 2 ? passed : sentBack)(w, id, holder), label)
      await w.turn(holder, outcome)
      for (const each of waiting) { unchecked(w, each, label + ', turn ' + turn); assert.equal(told(each), turn + 1, label + ': told again after turn ' + turn) }
    }
    for (let idle = 1; idle <= SPEC.tells; idle += 1) {
      for (const each of waiting) unchecked(w, each, label + ', ' + (idle - 1) + ' turns without doing anything')
      await w.turn(holder, outcome)
    }
    for (const each of waiting) { withOwner(w, each, label); assert.equal(w.card(each).review.direct, 'unanswered', label) }
    assert.equal(w.reviews().length, TEN - settledFirst, label)
  }
})

/** Every way a holder settles a request of each kind, or hands it up (SETTLED), and the others that settle a stillness (§46.3). */
const WORKS = Object.freeze({
  ...SETTLED,
  'a stillness': {
    message: SETTLED['a stillness'].message,
    block: async (w, id, holder) => w.act(holder, 'block', { taskId: id, taskIds: [await w.add({ project: holder })], reason: 'fbtest after it' }),
  },
})
/** A request of `kind` told for the third time, and with the same holder another of kind `other`; the holder's turn is not over. */
async function toldThrice(t, kind, other) {
  const w = await acceptWorld(t)
  const [id, second] = [await w.add({ project: kind.holder }), await w.add({ project: kind.holder })]
  const look = watched(w, kind, id)
  await kind.file(w, id)
  await other?.file(w, second)
  await w.turns(kind.holder, SPEC.tells - 1)
  look.stands(SPEC.tells, 'precondition')
  const { id: requestId } = openOf(w, id)[0]
  const given = w.reader(kind.holder, { given: true, from: 0 })
  return {
    w, id, second, stands: look.stands,
    /** It was told `n` times and is with its holder no more. */
    gone: (n, label) => assert.deepEqual([about(given(), id).length, w.snapshot(kind.holder).includes(json(requestId))], [n, false], label + ': gone on after ' + n),
  }
}
for (const [name, ways] of Object.entries(WORKS)) for (const [way, settle] of Object.entries(ways)) {
  test('ACU-DT-05 a turn in which the holder settled or escalated another request (' + name + ', ' + way + ') does not count as the third that brought nothing for this one, whatever kind it is and however the turn ended: it is told again, and goes on at the next turn that does', async (t) => {
    const other = KINDS[name]
    for (const [left, kind] of OF_PROJECTS.filter(([, { holder }]) => holder === other.holder)) for (const outcome of [COMPLETED, 'interrupted']) {
      const label = left + ' beside ' + name + ', ' + outcome
      const { w, second, stands, gone } = await toldThrice(t, kind, other)
      ok(await settle(w, second, kind.holder), label)
      await w.turn(kind.holder, outcome)
      stands(SPEC.tells + 1, label)
      await w.turn(kind.holder, outcome)
      gone(SPEC.tells + 1, label)
    }
  })
}

test('ACU-DT-06 what is no work of the holder on its requests: words to a task that asks nothing, a new task, a note on a task that stands still or its drop, a request that ended by itself, the owner\'s decision, and what another session settles; the third turn that left this one goes by, and it goes on', async (t) => {
  const answered = async (w, project, by = project) => { const id = await w.add({ project }); const requestId = await file.question(w, id); ok(await w.act(by, 'answer', { taskId: id, requestId, text: WORDS })) }
  const cases = {
    'nothing at all': async () => {},
    'words to a task that asks nothing': async (w, holder, second) => ok(await w.act(holder, 'message', { taskId: second, text: WORDS })),
    'a new task': (w, holder) => w.add({ project: holder }),
    'a note on a task that stood still': async (w, holder, second) => { await w.turn(second); ok(await SETTLED['a stillness'].note(w, second, holder)) },
    'a task that stood still dropped': async (w, holder, second) => { await w.turn(second); ok(await w.lead(holder, 'taskboard_update', { id: second, status: STATUS.dropped })) },
    'another request replaced by the task itself': async (w, _holder, second) => { await w.pause(second, PAUSE.time()); await w.pause(second, PAUSE.needs()) },
    'another result the owner accepted': async (w, _holder, second) => { await w.submit(second); ok(await accepted(w, second)) },
    'what another Project session settled': (w) => answered(w, P.side),
  }
  for (const [name, kind] of OF_PROJECTS) for (const [what, happens] of Object.entries(cases)) {
    const { w, second, gone } = await toldThrice(t, kind)
    await happens(w, kind.holder, second)
    await w.turn(kind.holder)
    gone(SPEC.tells, name + ', ' + what)
  }
})

test('ACU-ST-07 a raised request: the session above that holds it works through what it holds, and what the task\'s own manager settles meanwhile is no work of it', async (t) => {
  for (const worker of [P.mid, P.low]) {
    const w = await acceptWorld(t)
    const ids = [await w.add({ project: P.low }), await w.add({ project: P.low })]
    const requests = []
    for (const taskId of ids) {
      const requestId = await file.question(w, taskId)
      ok(await w.act(P.low, 'escalate', { taskId, requestId, reason: 'fbtest outside my goal' }))
      requests.push(requestId)
    }
    const given = w.reader(P.mid, { given: true, from: 0 })
    await w.turns(P.mid, SPEC.tells - 1)
    const label = NAME[worker] + ' answers one'
    assert.equal(about(given(), requests[1]).length, SPEC.tells, 'precondition: ' + label)
    ok(await w.act(worker, 'answer', { taskId: ids[0], requestId: requests[0], text: WORDS }), label)
    await w.turn(P.mid)
    const stays = worker === P.mid
    assert.deepEqual([about(given(), requests[1]).length, w.snapshot(P.mid).includes(requests[1]), w.snapshot(P.top).includes(requests[1])], [SPEC.tells + (stays ? 1 : 0), stays, !stays], label)
  }
})
