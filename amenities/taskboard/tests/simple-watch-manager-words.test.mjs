/**
 * Watches (docs/design/simple-watch): what a task's manager says to it while the task's own watch runs, from the requirement alone. A message,
 * an answer and an added requirement reach the task's session at once; if it does nothing about them it is reminded three times in all and
 * then its manager is told once, exactly as without a watch (the control rows). Setting the watch again, putting a worker to it, asking back or
 * blocking the task is an answer. World: ./simple-watch/world.mjs.
 * Techniques: decision table (what is said x who set the watch; what is said x the answer), state transition (read, answer, new words, Stop,
 * restart), BVA (reminders), EP (own Project, Default, a task at its steps).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { procedureTask, workerReturns } from './ps1-worker/world.mjs'
import { HOUR, MINUTE, NOTHING, O, P, PROMPT, T1, TOOL, accepted, clone, json, watchBoard, watchWorld } from './simple-watch/world.mjs'

const EVERY = 10
const watch = { prompt: PROMPT, everyMinutes: EVERY }
const WORDS = 'fbtest please use the blue lamp'
const WORKER = 'session-fbtest-words-a'
const [OWN, NONE] = ['its own watch', 'no watch (control)']
const setWatch = async (w, id) => accepted(await w.own(id, TOOL.own, { taskId: id, watch }))
/** Words nobody acted on: three reminders after them, its manager told once that it is stuck. */
const FOLLOWED = Object.freeze({ reminders: 3, reported: 1 })
const QUIET = Object.freeze({ reminders: 0, reported: 0 })

const live = (w, id) => w.deliverable(w.io.task, (record) => record.wake && record.delivery.taskId === id)
const reported = (w, id) => w.managerLane(w.task(id).project_id, id).filter((record) => record.payloadRef?.failure === 'unhandled').length
/** One completed turn of the task's session: the texts it was woken with. */
const turn = async (w, id, during) => (await w.taskTurn(id, O.completed, during)).filter((record) => record.wake).map(({ text }) => text)
/** Six completed turns, a check that finds nothing among them where the watch runs. */
async function told(w, id) {
  await w.look()
  const before = reported(w, id)
  let reminders = 0
  for (let i = 0; i < 6; i += 1) {
    reminders += (await turn(w, id)).length
    if (i !== 1) continue
    await w.pass(EVERY * MINUTE)
    for (const check of w.open()) await check.end(NOTHING)
  }
  return { reminders, reported: reported(w, id) - before }
}
/** The turn that reads the words, and does only `during`. */
async function reads(w, id, during) {
  await w.look()
  const texts = await turn(w, id, during)
  assert.equal(texts.filter((text) => text.includes(WORDS)).length, 1, 'the words arrive once: ' + json(texts))
}

// ------------------------------------------------------------------------------------------------------- what is said, and to which task

const managerOf = (w, id) => w.task(id).project_id
const REVIEW = { whatToReview: 'fbtest what', howToVerify: 'fbtest how' }
const SAID = Object.freeze({
  'a message': { say: async (w, { id }) => accepted(await w.act(managerOf(w, id), 'message', { taskId: id, text: WORDS })) },
  'an added requirement': { say: async (w, { id }) => accepted(await w.manage(managerOf(w, id), 'taskboard_append', { id, text: WORDS })) },
  'an added requirement while it awaits its review': {
    before: async (w, { id }) => accepted(await w.own(id, 'taskboard_submit_own', { taskId: id, review: REVIEW })),
    say: async (w, { id }) => accepted(await w.manage(managerOf(w, id), 'taskboard_append', { id, text: WORDS })),
  },
  'the answer to its question': {
    before: async (w, x) => { x.asked = (await w.ask(x.id, undefined, x.left === undefined ? {} : { stepId: x.left })).id },
    say: async (w, { id, asked }) => accepted(await w.act(managerOf(w, id), 'answer', { taskId: id, requestId: asked, text: WORDS })),
  },
})
const [MESSAGE, ADDED, IN_REVIEW, ANSWER] = Object.keys(SAID)
const AT_STEPS = 'a task at two steps'
const TASKS = Object.freeze({ 'a task of a Project': () => ({ id: T1.own }), 'a task of Default': () => ({ id: T1.def }), [AT_STEPS]: procedureTask })
/** The task with `who`'s watch, one turn after it was set, up to just before the words. */
async function arrange(t, what, who, where = 'a task of a Project') {
  const w = await watchWorld(t)
  const x = { ...await TASKS[where](w) }
  await turn(w, x.id)
  if (who === OWN) await setWatch(w, x.id)
  await SAID[what].before?.(w, x)
  await turn(w, x.id)
  await w.look()
  if (who === OWN) assert.equal(live(w, x.id).length, 0, 'precondition: it only waits for its watch')
  return { w, x, id: x.id }
}
async function said(t, what, who, where) {
  const all = await arrange(t, what, who, where)
  await SAID[what].say(all.w, all.x)
  return all
}

for (const where of Object.keys(TASKS)) for (const what of Object.keys(SAID)) {
  if (where === AT_STEPS && what === IN_REVIEW) continue
  // Without a watch the step that asks nothing is reminded of meanwhile, so its count is not that of the answer: no control there.
  for (const who of where === AT_STEPS && what === ANSWER ? [OWN] : [OWN, NONE]) {
    test('SW-MGR-01 ' + where + ', ' + who + ', its manager sends ' + what + ', and its session does nothing: it is reminded three times, then its manager is told', async (t) => {
      const { w, id } = await said(t, what, who, where)
      await reads(w, id)
      assert.deepEqual(await told(w, id), FOLLOWED)
      if (who === OWN) assert.equal(w.watch(id).state, 'armed', 'its watch goes on')
    })
  }
}

// ------------------------------------------------------------------------------------------------------- the answers

const returned = async (w) => {
  w.io.workers.set(WORKER, 'idle')
  await workerReturns(w, WORKER, { outcome: O.completed, finalMessage: { text: 'fbtest all done', truncated: false } })
}
const ANSWERS = Object.freeze({
  'sets its watch again': { act: setWatch },
  'keeps its watch as it is': { act: async (w, id) => accepted(await w.own(id, TOOL.own, { taskId: id, watch: {} })) },
  'puts a worker to it, which returns': { act: (w, id) => w.worker(id, WORKER, 'running'), after: returned },
  'asks its manager back': { act: (w, id) => w.ask(id) },
  'blocks the task': { act: async (w, id) => accepted(await w.own(id, 'taskboard_block_own', { taskId: id, block: { reason: 'fbtest wait', hook: { kind: 'time', at: Date.now() + 5000 * HOUR } } })) },
})
for (const what of [MESSAGE, ADDED, ANSWER]) for (const [answer, { act, after }] of Object.entries(ANSWERS)) {
  test('SW-MGR-02 its manager sends ' + what + '; its session reads it and ' + answer + ': it only waits from then on', async (t) => {
    const { w, id } = await said(t, what, OWN)
    await reads(w, id, () => act(w, id))
    await after?.(w)
    assert.deepEqual(await told(w, id), QUIET)
  })
}
test('SW-MGR-02 its session sets its watch again only at the second reminder: no third one', async (t) => {
  const { w, id } = await said(t, MESSAGE, OWN)
  await reads(w, id)
  assert.equal((await turn(w, id)).length, 1, 'the first reminder')
  assert.equal((await turn(w, id, () => setWatch(w, id))).length, 1, 'the second')
  assert.deepEqual(await told(w, id), QUIET)
})
test('SW-MGR-02 a task at two steps; its session reads the message and sets its watch again: neither step is reminded of', async (t) => {
  const { w, id } = await said(t, MESSAGE, OWN, AT_STEPS)
  await reads(w, id, () => setWatch(w, id))
  assert.deepEqual(await told(w, id), QUIET)
})
test('SW-MGR-03 answered once, its manager writes again: the new words are followed up as the first', async (t) => {
  const { w, x, id } = await said(t, MESSAGE, OWN)
  await reads(w, id, () => setWatch(w, id))
  assert.deepEqual(await told(w, id), QUIET, 'after its answer')
  await SAID[MESSAGE].say(w, x)
  await reads(w, id)
  assert.deepEqual(await told(w, id), FOLLOWED)
})
for (const what of [MESSAGE, ADDED, ANSWER]) {
  test('SW-MGR-04 its session sets its watch before it read ' + what + ': that is no answer, they are followed up', async (t) => {
    const { w, id } = await said(t, what, OWN)
    await setWatch(w, id)
    await reads(w, id)
    assert.deepEqual(await told(w, id), FOLLOWED)
  })
}
test('SW-MGR-04 two messages, the watch set after only the first was read: the second is followed up', async (t) => {
  const { w, x, id } = await said(t, MESSAGE, OWN)
  await reads(w, id, async () => { await SAID[MESSAGE].say(w, x); await setWatch(w, id) })
  await reads(w, id)
  assert.deepEqual(await told(w, id), FOLLOWED)
})

// ------------------------------------------------------------------------------------------------------- the words on their way

test('SW-MGR-05 the owner stops the turn that took the message, before it was read: it comes again once they let the task go on, and is followed up', async (t) => {
  const { w, id } = await said(t, MESSAGE, OWN)
  await w.look()
  assert.equal((await w.dismiss(id)).length, 1, 'taken')
  await w.taskTurn(id, O.stopped)
  assert.equal(live(w, id).length, 0, 'nothing while it is stopped')
  await w.ownerSays(id)
  await reads(w, id)
  assert.deepEqual(await told(w, id), FOLLOWED)
})
test('SW-MGR-05 the board is opened again after the words were read: they still stand', async (t) => {
  const { w, id } = await said(t, MESSAGE, OWN)
  await reads(w, id, () => { w.stopRow() })
  const later = await watchBoard(t, { doc: clone(w.doc()) })
  assert.deepEqual(await told(later, id), FOLLOWED)
})
test('SW-MGR-06 a worker stands idle, its return delivered, when the message comes: the message is followed up', async (t) => {
  const { w, x, id } = await arrange(t, MESSAGE, OWN)
  await w.worker(id, WORKER, 'running')
  await returned(w)
  await turn(w, id)
  assert.deepEqual(await told(w, id), QUIET, 'precondition')
  await SAID[MESSAGE].say(w, x)
  await reads(w, id)
  assert.deepEqual(await told(w, id), FOLLOWED)
})
test('SW-MGR-06 a worker is at work when the message comes, and returns after its session read it: the words may be with that worker, so nobody is reminded', async (t) => {
  const { w, x, id } = await arrange(t, MESSAGE, OWN)
  await w.worker(id, WORKER, 'running')
  await SAID[MESSAGE].say(w, x)
  await reads(w, id)
  await returned(w)
  assert.deepEqual(await told(w, id), QUIET)
})
test('SW-MGR-07 what its manager does to the card besides (its note, the watch) is nothing said to its session: it is not reminded', async (t) => {
  const { w, id } = await arrange(t, MESSAGE, OWN)
  accepted(await w.change(id, { note: 'fbtest note' }))
  accepted(await w.change(id, { watch: { everyMinutes: EVERY + 1 } }))
  await w.look()
  assert.equal(live(w, id).length, 0)
  assert.deepEqual(await told(w, id), QUIET)
})

// ------------------------------------------------------------------------------------------------------- its own words

const ownAdded = async (w, id) => accepted(await w.own(id, 'taskboard_append_own', { taskId: id, text: WORDS }))
for (const where of Object.keys(TASKS)) {
  test('SW-MGR-08 ' + where + ' adds a requirement to its own card and goes on waiting for its watch: it reads it once, is not reminded, and its manager is not told', async (t) => {
    const { w, id } = await arrange(t, MESSAGE, OWN, where)
    await turn(w, id, async () => { await ownAdded(w, id); accepted(await w.own(id, TOOL.own, { taskId: id, watch: {} })) })
    await reads(w, id)
    assert.deepEqual(await told(w, id), QUIET)
  })
}
test('SW-MGR-08 its own addition, taken by a turn the owner stopped before it was read, comes again and is still not its manager\'s', async (t) => {
  const { w, id } = await arrange(t, MESSAGE, OWN)
  await ownAdded(w, id)
  await w.look()
  assert.equal((await w.dismiss(id)).length, 1, 'taken')
  await w.taskTurn(id, O.stopped)
  await w.ownerSays(id)
  await reads(w, id)
  assert.deepEqual(await told(w, id), QUIET)
})
test('SW-MGR-08 its own addition after its manager\'s message does not end what that message asks: it is followed up', async (t) => {
  const { w, id } = await said(t, MESSAGE, OWN)
  await reads(w, id, () => ownAdded(w, id))
  await reads(w, id)
  assert.deepEqual(await told(w, id), FOLLOWED)
})
