/**
 * A question or a pause no Project session can settle climbs level by level (DESIGN §46.5), written from that section alone. The
 * world is accept/world.mjs: a task of `P.low`, whose Projects above are `P.mid`, `P.top` and Everything (`P.main`), and
 * `P.side` beside them.
 *
 * ACL-ST-01 handed up by hand, level by level, to the owner. ACL-DT-01 settled at each level. ACL-DT-03 needs judged above.
 * ACL-DT-02 whose it is at a level. ACL-DT-04 the task's own manager settles it after all. ACL-EP-01 a Project without a running session is skipped. ACL-BVA-01 three tellings nobody
 * acts on, at each level. ACL-BVA-02 one of every kind at the same turn end. ACL-BVA-03 a running procedure's, nobody acting.
 * ACL-ST-06, ACL-ST-07 a procedure's question that names no due step, left at every level: a step is due, or the task. ACL-DT-05 a step's pause once the step is over.
 * ACL-EP-02 the board's own words to the owner. ACL-ST-02 a step. ACL-ST-03 a moved task. ACL-ST-05 a moved task's result. ACL-ST-04 a holder that is archived or gone.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { about, acceptWorld, FAR, json, NAME, P, PAUSE, procedure, QUESTION, refused, refusedCall, SPEC, STATUS } from './accept/world.mjs'

const { code } = SPEC
const LEVELS = Object.freeze([P.low, P.mid, P.top, P.main])
const REASON = 'fbtest outside my goal'
const WORDS = 'fbtest take the second one'
const ok = (out, label = '') => { assert.equal(out?.ok, true, label + ': ' + json(out)); return out }
/** The two requests that climb: how a task files one, and a word of its own in it. */
const KIND = Object.freeze({
  'a question': { file: (w, id) => w.ask(id, 'fbtest which format?'), says: 'fbtest which format?', what: undefined },
  'a pause': { file: (w, id) => w.pause(id, PAUSE.time()), says: PAUSE.time().reason, what: 'block' },
})
const escalate = (w, from, id, requestId, more) => w.act(from, 'escalate', { taskId: id, requestId, reason: REASON, ...more })
const everything = (w) => w.doc().projects.find(({ id }) => id === P.main).name
/** A world with a task of `P.low`, its request `kind` raised up to `level`, and a task beside it that nothing may touch. */
async function climbed(t, kind, level = P.low, options) {
  const w = await acceptWorld(t, options)
  const id = await w.add({ project: P.low })
  const beside = await w.add({ project: P.low, title: 'fbtest beside' })
  const before = json(w.task(beside))
  const requestId = await KIND[kind].file(w, id)
  for (const from of LEVELS.slice(0, LEVELS.indexOf(level))) ok(await escalate(w, from, id, requestId), 'precondition: raised from ' + NAME[from])
  return { w, id, requestId, untouched: () => assert.equal(json(w.task(beside)), before, 'the task beside it is as it was') }
}
const readers = (w) => Object.fromEntries([...LEVELS, P.side].map((lane) => [lane, w.reader(lane)]))

test('ACL-ST-01 escalate: each Project session hands the request to the one above, where it is told once with the reason and from whom it comes, and listed; the task stays in_progress until Everything asks the owner one question, whose answer goes to the task alone', async (t) => {
  for (const kind of Object.keys(KIND)) {
    const { w, id, requestId, untouched } = await climbed(t, kind)
    for (const [i, from] of LEVELS.slice(0, -1).entries()) {
      const above = LEVELS[i + 1]
      const read = readers(w)
      await refusedCall(w, () => escalate(w, from, id, requestId, { reason: ' ' }), code.invalid, 'reason')
      const out = ok(await escalate(w, from, id, requestId), kind)
      assert.deepEqual([out.raisedTo, w.task(id).status, w.open(id, KIND[kind].what).length], [above, STATUS.inProgress, 1], kind + ' from ' + NAME[from])
      const [told, ...more] = about(read[above](), id)
      assert.equal(more.length, 0, 'told once')
      for (const words of [requestId, KIND[kind].says, REASON, NAME[from]]) assert.ok(told.includes(words), NAME[above] + ' reads ' + words + ' in ' + told)
      for (const lane of [...LEVELS, P.side]) {
        if (lane !== above) assert.equal(about(read[lane](), id).length, 0, NAME[lane] + ' is told nothing')
        assert.equal(w.snapshot(lane).includes(requestId), lane === above, NAME[lane] + ': listed where it is')
      }
    }
    const read = readers(w)
    const own = w.reader(id)
    await refusedCall(w, () => escalate(w, P.main, id, requestId), code.invalid, undefined, 'Everything needs a question for the owner')
    ok(await escalate(w, P.main, id, requestId, { ownerQuestion: QUESTION }))
    assert.deepEqual([w.task(id).status, w.questions().map(({ question }) => question.question)], [STATUS.blocked, [QUESTION.question]], kind)
    await w.answerOwner(id, WORDS)
    assert.ok(own().length >= 1 && own().some((text) => text.includes(WORDS) && /owner/i.test(text)), kind + ': ' + json(own()))
    assert.deepEqual([w.exchange(id, requestId).answer.by, w.questions().length], ['owner', 0])
    for (const lane of LEVELS) assert.equal(about(read[lane](), id).length, 0, kind + ': ' + NAME[lane] + ' is not woken by the answer')
    untouched()
  }
})

test('ACL-DT-01 settled at each level: an answer, a refusal and an approval reach the task at once from the session that holds the request, name its Project, and are never the owner\'s', async (t) => {
  const judge = {
    answer: ['a question', { text: WORDS }, STATUS.inProgress],
    refuse_block: ['a pause', { text: WORDS }, STATUS.inProgress],
    approve_block: ['a pause', { text: WORDS }, STATUS.blocked],
  }
  for (const level of LEVELS) for (const [action, [kind, args, status]] of Object.entries(judge)) {
    const label = action + ' at ' + NAME[level]
    const { w, id, requestId, untouched } = await climbed(t, kind, level)
    const [woken, quiet] = [w.reader(id), w.reader(id, { waking: false })]
    const read = readers(w)
    ok(await w.act(level, action, { taskId: id, requestId, ...args }), label)
    const texts = action === 'approve_block' ? quiet() : woken()
    assert.ok(texts.length === 1 && texts[0].includes(WORDS) && woken().length === (action === 'approve_block' ? 0 : 1), label + ': ' + json(texts))
    if (level !== P.low) assert.ok(texts[0].includes(level === P.main ? everything(w) : NAME[level]), label + ': names the Project: ' + texts[0])
    assert.ok(!/answer from the owner|the owner answered|owner's decision/i.test(texts[0]), label + ': ' + texts[0])
    const { state, answer } = w.exchange(id, requestId)
    assert.deepEqual([state, answer.by, answer.projectId, w.task(id).status], ['answered', 'project', level, status], label)
    if (status === STATUS.blocked) assert.deepEqual(w.task(id).block.hook, { kind: 'time', at: FAR }, label)
    await w.turns(level, 2)
    for (const lane of LEVELS) assert.equal(about(read[lane](), requestId).length, 0, label + ': nobody is told of it again')
    untouched()
  }
})

test('ACL-DT-03 a pause for needs, judged above: the session approves it with tasks of its own board, and the task waits for those', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add({ project: P.low })
  const requestId = await w.pause(id, PAUSE.needs())
  ok(await escalate(w, P.low, id, requestId))
  const other = await w.add({ project: P.mid })
  const own = w.reader(id)
  ok(await w.act(P.mid, 'approve_block', { taskId: id, requestId, taskIds: [other] }))
  assert.equal(w.task(id).status, STATUS.blocked)
  const reviewId = await w.submit(other)
  ok(await w.owner('approve', { taskId: other, reviewId, expectedVersion: w.task(other).version }))
  assert.deepEqual([w.task(id).block.unlockedAt === undefined, own().length], [false, 1])
})

test('ACL-DT-02 whose it is: the session that holds a raised request settles that one alone; it reads no card of the task and does nothing else with it, and every other session but the task\'s own manager (ACL-DT-04) is refused, one that handed it up too', async (t) => {
  const { w, id, requestId } = await climbed(t, 'a question', P.mid)
  const other = await w.ask(id, 'fbtest and this?')
  await refusedCall(w, () => w.lead(P.mid, 'taskboard_read', { taskIds: [id] }), code.notInProject, undefined, 'the card')
  const foreign = { message: { text: WORDS }, block: { taskIds: [id], reason: REASON }, stop: {}, answer: { requestId: other, text: WORDS } }
  for (const [action, args] of Object.entries(foreign)) await refusedCall(w, () => w.act(P.mid, action, { taskId: id, ...args }), code.notInProject, undefined, action)
  await refusedCall(w, () => w.lead(P.mid, 'taskboard_update', { id, status: STATUS.dropped }), code.notInProject)
  for (const lane of [P.top, P.main, P.side]) {
    const before = json(w.doc())
    assert.equal((await w.act(lane, 'answer', { taskId: id, requestId, text: WORDS })).ok, false, NAME[lane])
    assert.equal(json(w.doc()), before, NAME[lane] + ': nothing written')
  }
  const out = ok(await w.act(P.mid, 'answer', { taskId: id, requestId, text: WORDS }))
  assert.equal(out.task, undefined, 'no card in its answer')
  ok(await w.act(P.low, 'answer', { taskId: id, requestId: other, text: WORDS }), 'the rest stays with the task\'s manager')
  assert.equal((await w.act(P.mid, 'answer', { taskId: id, requestId, text: WORDS })).ok, false, 'settled once')

  const higher = await climbed(t, 'a question', P.main)
  for (const lane of [P.mid, P.top, P.side]) {
    for (const [action, args] of Object.entries({ answer: { text: WORDS }, escalate: { reason: REASON } })) await refusedCall(higher.w, () => higher.w.act(lane, action, { taskId: higher.id, requestId: higher.requestId, ...args }), code.notInProject, undefined, NAME[lane] + ': ' + action)
  }
})

/** What the task's own manager settles a request with, whatever level holds it: the kind, the words and the task's status then. */
const SETTLE = Object.freeze({
  answer: ['a question', { text: WORDS }, STATUS.inProgress],
  refuse_block: ['a pause', { text: WORDS }, STATUS.inProgress],
  approve_block: ['a pause', { text: WORDS }, STATUS.blocked],
})
test('ACL-DT-04 the task\'s own manager may still answer, approve or refuse a request that went up, by its own hand or because it did not act, while nobody above has: the task has it at once, the session above is no longer asked and may settle it no more; but it cannot escalate it a second time', async (t) => {
  for (const level of LEVELS.slice(1)) for (const byHand of [true, false]) for (const [action, [kind, args, status]] of Object.entries(SETTLE)) {
    const label = action + ', with ' + NAME[level] + (byHand ? '' : ', gone up by itself')
    const { w, id, requestId, untouched } = await climbed(t, kind, byHand ? level : P.low)
    if (!byHand) for (const from of LEVELS.slice(0, LEVELS.indexOf(level))) await w.turns(from, SPEC.tells)
    assert.ok(w.snapshot(level).includes(requestId) && !w.snapshot(P.low).includes(requestId), 'precondition: ' + label)
    await refusedCall(w, () => escalate(w, P.low, id, requestId), code.settled, undefined, label + ': a second time')
    const [woken, quiet] = [w.reader(id), w.reader(id, { waking: false })]
    const read = readers(w)
    ok(await w.act(P.low, action, { taskId: id, requestId, ...args }), label)
    const texts = [...woken(), ...quiet()]
    assert.ok(texts.length === 1 && texts[0].includes(WORDS) && woken().length === (action === 'approve_block' ? 0 : 1), label + ': ' + json(texts))
    const { state, answer } = w.exchange(id, requestId)
    assert.deepEqual([state, answer.by, answer.projectId, w.task(id).status], ['answered', 'project', P.low, status], label)
    for (const again of [action, 'escalate']) assert.equal((await w.act(level, again, { taskId: id, requestId, reason: REASON, ownerQuestion: QUESTION, ...args })).ok, false, label + ': too late for the one above: ' + again)
    assert.ok(!w.snapshot(level).includes(requestId), label + ': no longer listed above')
    for (const lane of LEVELS) await w.turns(lane, 2)
    for (const lane of LEVELS) assert.equal(about(read[lane](), requestId).length, 0, label + ': nobody is told of it again')
    assert.deepEqual([w.questions().length, woken().length + quiet().length], [0, 1], label)
    untouched()
  }

  // Settled before the one above read that it was asked.
  const { w, id, requestId } = await climbed(t, 'a question')
  await w.hold(P.mid)
  const read = w.reader(P.mid)
  ok(await escalate(w, P.low, id, requestId))
  ok(await w.act(P.low, 'answer', { taskId: id, requestId, text: WORDS }))
  await w.hold(P.mid, false)
  assert.equal(about(read(), requestId).length, 0, 'the one above is not asked any more')
})

test('ACL-DT-06 once the owner has the question it is theirs: the task\'s own manager can neither answer, approve or refuse the request nor escalate it, whether Everything asked them or nobody acted, and nothing changes; their answer still reaches the task', async (t) => {
  for (const byHand of [true, false]) for (const [action, [kind, args]] of Object.entries({ ...SETTLE, escalate: ['a question', {}] })) {
    const label = action + (byHand ? ', asked by Everything' : ', nobody acted')
    const { w, id, requestId } = await climbed(t, kind, P.main)
    if (byHand) ok(await escalate(w, P.main, id, requestId, { ownerQuestion: QUESTION }))
    else await w.turns(P.main, SPEC.tells)
    assert.deepEqual([w.task(id).status, w.questions().length], [STATUS.blocked, 1], 'precondition: ' + label)
    const before = json(w.doc())
    const out = await w.act(P.low, action, { taskId: id, requestId, reason: REASON, ...args })
    assert.deepEqual([out.ok, json(w.doc()) === before, w.questions().length], [false, true, 1], label + ': ' + json(out))
    const own = w.reader(id)
    await w.answerOwner(id, WORDS)
    assert.ok(own().some((text) => text.includes(WORDS)), label + ': ' + json(own()))
  }
})

test('ACL-EP-01 a Project above without a running session is skipped, by hand and when nobody acts: one that never started, whose start failed or runs, and an archived one; with none left it is Everything\'s', async (t) => {
  const withStatus = (...ids) => (projectSessionStatus) => (projects) => projects.map((project) => (ids.includes(project.id) ? { ...project, projectSessionStatus, projectHandoff: { ...project.projectHandoff, state: 'reserved' } } : project))
  const never = (...ids) => (projects) => projects.map((project) => (ids.includes(project.id) ? { id: project.id, name: project.name, parent_project_id: project.parent_project_id, icon: project.icon } : project))
  const cases = {
    'never started': [{ records: never(P.mid) }, [], P.top],
    'its start failed': [{ records: withStatus(P.mid)('start-failed') }, [], P.top],
    'still starting': [{ records: withStatus(P.mid)('starting') }, [], P.top],
    archived: [undefined, [P.mid], P.top],
    'both above': [{ records: never(P.mid) }, [P.top], P.main],
  }
  for (const [label, [options, archived, expected]] of Object.entries(cases)) for (const byHand of [true, false]) {
    const { w, id, requestId, untouched } = await climbed(t, 'a question', P.low, options)
    for (const project of archived) await w.archive(project)
    const read = w.reader(expected)
    if (byHand) assert.equal(ok(await escalate(w, P.low, id, requestId)).raisedTo, expected, label)
    else await w.turns(P.low, SPEC.tells)
    assert.equal(about(read(), id).length, 1, label + (byHand ? '' : ', by itself') + ': told ' + NAME[expected])
    untouched()
  }
})

test('ACL-BVA-01 nobody acts: a level is told three times, at once and at its next two completed turns; after the third the request is the next level\'s by itself, and from Everything one question to the owner, whose answer goes to the task', async (t) => {
  for (const kind of Object.keys(KIND)) {
    const { w, id, requestId, untouched } = await climbed(t, kind)
    const read = readers(w)
    // The first telling, at its own manager, came before the readers.
    const seen = (lane) => about(read[lane](), id).length + (lane === P.low ? 1 : 0)
    for (const [i, level] of LEVELS.entries()) {
      for (let told = 1; told <= SPEC.tells; told += 1) {
        assert.deepEqual([seen(level), w.questions().length, w.task(id).status], [told, 0, STATUS.inProgress], kind + ': ' + NAME[level])
        for (const lane of LEVELS) if (lane !== level) await w.turn(lane)
        assert.equal(seen(level), told, kind + ': another session\'s turn tells ' + NAME[level] + ' nothing')
        await w.turn(level)
      }
      if (i + 1 < LEVELS.length) assert.ok(w.snapshot(LEVELS[i + 1]).includes(requestId), kind + ': handed to ' + NAME[LEVELS[i + 1]])
    }
    assert.deepEqual(LEVELS.map(seen), LEVELS.map(() => SPEC.tells), kind + ': three times each')
    const [card, ...more] = w.questions()
    assert.deepEqual([more.length, w.task(id).status], [0, STATUS.blocked], kind)
    assert.ok(json(card.question).includes(KIND[kind].says), kind + ': the owner reads what was asked: ' + json(card))
    const own = w.reader(id)
    await w.answerOwner(id, WORDS)
    assert.ok(own().some((text) => text.includes(WORDS)), kind + ': ' + json(own()))
    untouched()
  }
})

test('ACL-BVA-02 one of every kind, of four tasks, left alone at the same three turns: each goes its own way at that one turn end, and none takes another with it', async (t) => {
  const w = await acceptWorld(t)
  const [asked, paused, filed, quiet, beside] = [await w.add(), await w.add(), await w.add(), await w.add(), await w.add()]
  const before = json(w.task(beside))
  const requests = [await w.ask(asked), await w.pause(paused)]
  const reviewId = await w.submit(filed)
  await w.turn(quiet)
  const read = w.reader(P.main)
  await w.turns(P.top, SPEC.tells)
  assert.deepEqual(requests.map((requestId) => about(read(), requestId).length), [1, 1], 'the question and the pause go one level up')
  assert.deepEqual([w.card(filed).review.direct, w.reviews().map(({ cardId }) => cardId)], ['unanswered', [reviewId]], 'the result is the owner\'s')
  assert.deepEqual([w.task(quiet).status, w.questions().length], [STATUS.blocked, 1], 'the stillness is the owner\'s question')
  assert.equal(json(w.task(beside)), before, 'the task beside them is as it was')
})

test('ACL-BVA-03 a running procedure\'s request nobody acts on at Everything blocks on the owner\'s question too: the step it names, or an open one when it names none', async (t) => {
  const cases = {
    'a step\'s question': (w, id, stepId) => w.ask(id, 'fbtest for the step', { stepId }),
    'a step\'s pause': async (w, id, stepId) => ok(await w.own(id, 'taskboard_step', { stepId, action: 'block', block: PAUSE.needs() })).requestId,
    'the whole task\'s question': (w, id) => w.ask(id),
  }
  for (const [label, file] of Object.entries(cases)) {
    const w = await acceptWorld(t)
    const id = await w.add({ project: P.main, procedure: procedure(['a', 'b']) })
    await w.add({ project: P.main })
    const [, b] = w.stepsOf(id)
    await file(w, id, b.id)
    await w.turns(P.main, SPEC.tells)
    const blocked = w.stepsOf(id).filter(({ status }) => status === STATUS.blocked)
    assert.deepEqual([blocked.length, w.questions().length], [1, 1], label)
    if (label.startsWith('a step')) assert.equal(blocked[0].id, b.id, label)
    const own = w.reader(id)
    await w.answerOwner(id, WORDS)
    assert.ok(own().some((text) => text.includes(WORDS)), label)
  }
})

/** Steps by name, and what happens to them in a row: the task ends one, its manager (`project`) skips one or has one wait. */
const byName = (w, id, name) => w.stepsOf(id).find((step) => step.name === name)
const asked = (name) => (w, id) => w.ask(id, 'fbtest which format?', name === undefined ? {} : { stepId: byName(w, id, name).id })
const done = (name) => async (w, id) => ok(await w.own(id, 'taskboard_step', { stepId: byName(w, id, name).id, action: 'done' }))
const led = (action, more) => (name) => async (w, id, project) => ok(await w.lead(project, 'taskboard_step', { taskId: id, stepId: byName(w, id, name).id, action, ...more }))
const [skip, waits] = [led('skip'), led('block', { block: PAUSE.time() })]
/** A task of `stages` whose question `file` nobody at `levels` settles, after `then` happened: the owner is asked it once, `due` waits for them (undefined: the task itself), and their answer reaches the task. */
async function endsWithOwner(t, label, { stages, file, then, due }, levels) {
  const where = label + ', from ' + NAME[levels[0]]
  const w = await acceptWorld(t)
  const id = await w.add({ project: levels[0], procedure: procedure(...stages) })
  const requestId = await file(w, id)
  for (const happens of then) await happens(w, id, levels[0])
  const blocked = () => w.stepsOf(id).filter(({ status }) => status === STATUS.blocked).length
  const before = blocked()
  for (const level of levels) {
    assert.ok(w.snapshot(level).includes(requestId) && w.questions().length === 0, where + ': still asked of ' + NAME[level])
    await w.turns(level, SPEC.tells)
  }
  const [card, ...more] = w.questions()
  assert.ok(card !== undefined && more.length === 0 && json(card.question).includes('fbtest which format?'), where + ': one question to the owner: ' + json(w.questions()) + ', the request: ' + json(w.exchange(id, requestId)))
  assert.deepEqual([w.task(id).status, blocked()], [STATUS.blocked, before + (due === undefined ? 0 : 1)], where + ': ' + json(w.stepsOf(id).map(({ name, status }) => [name, status])))
  const unit = due === undefined ? w.task(id) : byName(w, id, due)
  assert.deepEqual([unit.status, unit.block.hook.kind], [STATUS.blocked, 'userFeedback'], where)
  const own = w.reader(id)
  await w.answerOwner(id, WORDS)
  assert.ok(own().length === 1 && own()[0].includes(WORDS), where + ': ' + json(own()))
}
test('ACL-ST-06 a question that names no step that is due, left alone by every session, ends as one question to the owner on the step that is: of a step that is done, of one that was skipped, and of the whole procedure; their answer goes to the task', async (t) => {
  const cases = {
    'of a step that is done, the next stage due': { stages: [['a'], ['b']], file: asked('a'), then: [done('a')], due: 'b' },
    'of a step that is done, one beside it due': { stages: [['a', 'b'], ['c']], file: asked('a'), then: [done('a')], due: 'b' },
    'of a step that was skipped': { stages: [['a', 'b'], ['c']], file: asked('b'), then: [skip('b')], due: 'a' },
    'of a step that is done, one that waits beside one that is due': { stages: [['a'], ['b', 'c']], file: asked('a'), then: [done('a'), waits('b')], due: 'c' },
    'of the whole procedure': { stages: [['a'], ['b']], file: asked(), then: [], due: 'a' },
    'of the whole procedure, a stage later': { stages: [['a'], ['b']], file: asked(), then: [done('a')], due: 'b' },
  }
  for (const [label, given] of Object.entries(cases)) for (const levels of [LEVELS, [P.main]]) await endsWithOwner(t, label, given, levels)
})

test('ACL-ST-07 a question of the last step, left alone by every session, once that step is done and the task has still to submit: no step is due any more, the task is, and the owner is asked', async (t) => {
  for (const levels of [[P.main], LEVELS]) await endsWithOwner(t, 'of the last step, which is done', { stages: [['a']], file: asked('a'), then: [done('a')], due: undefined }, levels)
})

test('ACL-DT-05 a pause left by every session: one asked for before the task had its procedure ends as the owner\'s question on the due step; one of a step that is over is withdrawn with it, and nobody is asked any more', async (t) => {
  for (const levels of [LEVELS, [P.main]]) {
    const w = await acceptWorld(t)
    const id = await w.add({ project: levels[0] })
    const requestId = await w.pause(id, PAUSE.needs())
    ok(await w.lead(levels[0], 'taskboard_update', { id, procedure: procedure(['a'], ['b']) }))
    assert.equal(w.exchange(id, requestId).state, 'open', 'precondition: it stands')
    for (const level of levels) await w.turns(level, SPEC.tells)
    assert.deepEqual([w.stepsOf(id).map(({ status }) => status), w.questions().length], [[STATUS.blocked, 'pending'], 1], 'from ' + NAME[levels[0]])
    const own = w.reader(id)
    await w.answerOwner(id, WORDS)
    assert.ok(own().some((text) => text.includes(WORDS)), json(own()))
  }
  const w = await acceptWorld(t)
  const id = await w.add({ project: P.main, procedure: procedure(['a', 'b'], ['c']) })
  const [a, b] = w.stepsOf(id).map((step) => step.id)
  const ask = async (stepId) => ok(await w.own(id, 'taskboard_step', { stepId, action: 'block', block: PAUSE.needs() })).requestId
  const requests = [await ask(a), await ask(b)]
  ok(await w.own(id, 'taskboard_step', { stepId: a, action: 'done' }))
  ok(await w.lead(P.main, 'taskboard_step', { taskId: id, stepId: b, action: 'skip' }))
  assert.deepEqual(requests.map((requestId) => w.exchange(id, requestId).state), ['withdrawn', 'withdrawn'])
  const read = w.reader(P.main)
  await w.turns(P.main, SPEC.tells + 1)
  assert.deepEqual([requests.map((requestId) => about(read(), requestId).length), w.questions().length], [[0, 0], 0])
})

/** One sentence: on one line, and nothing ends one before its last character. */
const isOneSentence = (text) => text.trim() !== '' && !/[\n.!?。！？](?=.)/su.test(text)
test('ACL-EP-02 what the board itself puts to the owner (en, zh): each reason is one sentence without a full stop, each question one sentence that names its task; a question nobody answered is the task\'s own, word for word', async (t) => {
  const TITLE = 'fbtest the export'
  const alone = async (w, id, file) => { await file(w, id); await w.turns(P.main, SPEC.tells) }
  // How each comes about, and the question when it is the task's own.
  const cases = {
    'a question nobody answered': [(w, id) => alone(w, id, () => w.ask(id, 'fbtest which format?')), 'fbtest which format?'],
    'a pause until a time nobody judged': [(w, id) => alone(w, id, () => w.pause(id, PAUSE.time()))],
    'a pause for needs nobody judged': [(w, id) => alone(w, id, () => w.pause(id, PAUSE.needs(['fbtest the design', 'fbtest a key'])))],
    'a stillness nobody acted on': [(w, id) => alone(w, id, () => w.turn(id))],
    'one more after three stillnesses': [async (w, id) => { for (let i = 0; i <= SPEC.stills; i += 1) { if (i > 0) ok(await w.act(P.main, 'message', { taskId: id, text: WORDS })); await w.turn(id) } }],
  }
  const speaks = { en: (text) => !/\p{Script=Han}/u.test(text), zh: (text) => /\p{Script=Han}/u.test(text) }
  for (const [label, [happen, own]] of Object.entries(cases)) for (const [language, spoken] of Object.entries(speaks)) {
    const w = await acceptWorld(t, { language })
    const id = await w.add({ project: P.main, title: TITLE })
    await happen(w, id)
    const where = label + ', ' + language
    const [card, ...more] = w.questions()
    assert.ok(card !== undefined && more.length === 0 && w.task(id).status === STATUS.blocked, where + ': one question to the owner: ' + json(w.questions()))
    const [reason, question] = [w.task(id).block.reason, card.question.question]
    assert.ok(isOneSentence(reason) && !/[.。]$/u.test(reason) && spoken(reason), where + ': the reason: ' + reason)
    if (own !== undefined) assert.equal(question, own, where)
    else assert.ok(isOneSentence(question) && /[?？]$/u.test(question) && spoken(question) && question.includes(TITLE), where + ': the question: ' + question)
  }
})

test('ACL-ST-02 a step\'s question at Everything blocks that step alone on the owner\'s question; one of a running procedure that names no step is STEP_REQUIRED there', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add({ project: P.top, procedure: procedure(['a', 'b']) })
  const [a] = w.stepsOf(id)
  const [whole, step] = [await w.ask(id), await w.ask(id, 'fbtest for the step', { stepId: a.id })]
  for (const requestId of [whole, step]) ok(await escalate(w, P.top, id, requestId))
  await refusedCall(w, () => escalate(w, P.main, id, whole, { ownerQuestion: QUESTION }), code.stepRequired)
  ok(await escalate(w, P.main, id, step, { ownerQuestion: QUESTION }))
  assert.deepEqual([w.stepsOf(id).map(({ status }) => status), w.questions().length], [[STATUS.blocked, STATUS.inProgress], 1])
})

test('ACL-ST-03 a moved task takes its open requests, raised or not, to its new manager, who is told each once and alone may settle them; the sessions that held them may not', async (t) => {
  for (const [to, level] of [[P.side, P.mid], [P.side, P.top], [P.mid, P.top], [P.main, P.mid]]) {
    const label = NAME[level] + ' held it, moved to ' + NAME[to]
    const { w, id, requestId: raised, untouched } = await climbed(t, 'a question', level)
    const pause = await w.pause(id)
    const read = readers(w)
    ok(await w.lead(P.low, 'taskboard_update', { id, project_id: to }), label)
    for (const requestId of [raised, pause]) {
      assert.equal(about(read[to](), requestId).length, 1, label + ': told')
      for (const lane of [...LEVELS, P.side]) assert.equal(w.snapshot(lane).includes(requestId), lane === to, label + ': listed for ' + NAME[lane])
    }
    for (const lane of [P.low, level]) refused(await w.act(lane, 'answer', { taskId: id, requestId: raised, text: WORDS }), code.notInProject)
    ok(await w.act(to, 'answer', { taskId: id, requestId: raised, text: WORDS }), label)
    ok(await w.act(to, 'refuse_block', { taskId: id, requestId: pause, text: WORDS }), label)
    untouched()
  }
})

test('ACL-ST-05 a moved task\'s unchecked result is its new manager\'s to look at: told once, passed by that session, which finishes the task, and by no other', async (t) => {
  const w = await acceptWorld(t)
  const id = await w.add({ project: P.low })
  const reviewId = await w.submit(id)
  const read = w.reader(P.side)
  ok(await w.lead(P.low, 'taskboard_update', { id, project_id: P.side }))
  assert.ok(w.open(id, 'review').length === 1 && about(read(), id).some((text) => text.includes(w.open(id, 'review')[0].id)), json(read()))
  const pass = { taskId: id, reviewId, checked: 'fbtest looked' }
  refused(await w.act(P.low, 'pass', pass), code.notInProject)
  ok(await w.act(P.side, 'pass', pass))
  const { answer } = w.exchange(id, w.task(id).exchanges.find((item) => item.about === 'review').id)
  assert.deepEqual([w.card(id).status, w.card(id).approvedReview.checked, answer.projectId, w.reviews().length], [STATUS.done, 'fbtest looked', P.side, 0])
})

test('ACL-ST-04 a holder that is archived, or is not there any more, gives the request back while the task\'s own Project goes on: its manager is told again, settles it or hands it past that Project', async (t) => {
  const lose = {
    archived: async (w) => { await w.archive(P.mid); return w },
    // A board stored with a holder that no longer exists.
    gone: async (w, id) => {
      const stored = JSON.parse(json(w.doc()))
      for (const item of stored.tasks.find((task) => task.id === id).exchanges) if (item.heldBy !== undefined) item.heldBy = 'p_eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
      return acceptWorld(t, { stored })
    },
  }
  for (const [label, without] of Object.entries(lose)) for (const settle of ['answer', 'escalate']) {
    const { w: before, id, requestId } = await climbed(t, 'a question', P.mid)
    // What the archived world tells is read from before the loss, the stored one's from its first evaluation.
    const early = label === 'archived' ? before.reader(P.low) : undefined
    const w = await without(before, id)
    const read = early ?? w.reader(P.low)
    await w.tick()
    assert.equal(about(read(), requestId).length, 1, label + ': its own manager has it again')
    assert.ok(w.snapshot(P.low).includes(requestId), label + ': listed')
    if (settle === 'answer') ok(await w.act(P.low, 'answer', { taskId: id, requestId, text: WORDS }), label)
    else assert.equal(ok(await escalate(w, P.low, id, requestId), label).raisedTo, label === 'archived' ? P.top : P.mid, label)
  }
})
