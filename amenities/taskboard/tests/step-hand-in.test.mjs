// How a step's work session hands in, and what the board does when it stops in any other way (fishball-core's DESIGN §53.2, §53.3 "a step handed to
// the task session" and §53.6; the contract's §3 "Own steps" and §9): the first line of its last reply ends the step, everything else wakes the
// task's session at once, which judges the reason and says how it goes on. Black box, from the requirements only; world: ./steps/world.mjs. How a step
// opens: step-drive. How often in a row somebody is asked, and who: the other step-*.test.mjs.
// Techniques: DT (the line; how the session stopped x what its task's session is told x what it may do then), BVA (45 s of standing still), ST (at work
// -> stopped -> sent back to work -> handed in; waiting for a permission -> at work; the procedure's end), EP (the owner's language).
import assert from 'node:assert/strict'
import test from 'node:test'
import { A, P, S, SPEC, TARGET, W1, accepted, flow, json, next, refused, stepWorld } from './steps/world.mjs'

const HOUR = 3_600_000
const WHY = Object.freeze({ notDone: 'not-done', line: 'line', cut: 'cut', stopped: 'stopped', gone: 'gone' })
/** A turn that did not finish, as DSH tells it. */
const STOP = Object.freeze({
  failed: { outcome: 'stopped', stop: { kind: 'error', message: 'QUOTA: fbtest used up' } },
  restarted: { outcome: 'stopped', stop: { kind: 'interrupted', message: 'the turn was interrupted: its DSH stopped or restarted, and it did not finish; any request it was waiting on is closed' } },
  byOwner: { outcome: 'stopped', stop: { kind: 'aborted', message: 'the turn was cancelled (user)' } },
})
/** What every wake that asks for a judgement of the reason says of a real one (DESIGN §53.6). */
const JUDGE = /real reason to stop.*neither do, decide nor get itself/s

async function pass(w, ms) { await w.clock.pass(ms); await w.quiet() }
const sole = (list, label) => { assert.equal(list.length, 1, label + ': ' + json(list)); return list[0] }
/** Step `name` as the task's own card shows it. */
async function own(w, id, name) {
  const out = accepted(await w.own(id, 'taskboard_read_own', { taskId: id }))
  return (out.task ?? out).procedure.stages.flatMap(({ steps }) => steps).find((step) => step.name === name)
}
const handed = async (w, id, name) => (await own(w, id, name)).handed
/** What the board said to the DSH until now: the starts and messages it made. */
const said = (w) => [w.dsh.starts.length, w.dsh.messages.length]
const stopsOf = (w, id, name) => w.doc().wakes[w.step(id, name).id]?.stops?.count ?? 0
/** A task whose step Plan works, with Write beside it and Build after them; its session read what woke it until now. */
async function atWork(w, options) {
  const id = await flow(w, [['Plan', 'Write'], 'Build'], options)
  assert.deepEqual([w.standing(id), w.waking(id)], [[['Plan', S.inProgress], ['Write', S.inProgress], ['Build', S.pending]], []], 'precondition: both at work')
  return id
}

// ------------------------------------------------------------------------------------------------ the line

const DONE = Object.freeze({
  'the word alone': 'Done', 'the other language\'s': '已完成', 'with what was done below it': 'Done\nfbtest both forms are there', 'the other language\'s with a text below': '已完成\n两个表单都做好了',
  'blank lines before it': '\n\n   \nDone\nfbtest text', 'spaces around it': '   Done   \nfbtest text', 'bold': '**Done**\n\nfbtest text', 'bold in Chinese': '**已完成**\n\n说明', 'italic': '_Done_',
  'code': '`Done`', 'a heading': '# Done\n\nfbtest text', 'a list item': '- Done\n- fbtest text', 'a quotation': '> Done', 'in quotes': '"Done"', 'in Chinese quotes': '「已完成」\n说明',
  'a full stop': 'Done.', 'a Chinese full stop': '已完成。\n说明', 'a colon and what was done': 'Done: both forms are there', 'a Chinese colon and what was done': '已完成：两个表单都做好了', 'bold with a colon': '**Done:** both forms are there',
})
const NOT_THE_LINE = Object.freeze({
  'more words of the same sentence': 'Done with half of it', 'a but': 'Done, but the export is missing', 'another but': 'Done but the tests fail', 'words in brackets': 'Done (except for the tests)',
  'half of it in Chinese': '已完成一半', 'a but in Chinese': '已完成，但是导出还没有做', 'the line further down': 'I looked at everything.\nDone', 'the line further down in Chinese': '我都看过了。\n已完成',
  'the word inside another': 'Undone', 'a question': 'Should I go on?', 'an empty reply': '', 'blanks alone': ' \n \n',
})

for (const language of ['en', 'zh']) {
  test('STH-DT-01 a reply whose first line says "Done" or 已完成 ends the step, for an owner in ' + language + ': ' + Object.keys(DONE).join('; ') + '; the next step starts, and the task\'s session is not woken', async (t) => {
    const w = await stepWorld(t, { language })
    for (const [label, text] of Object.entries(DONE)) {
      const id = await flow(w, ['Plan', 'Build'])
      const { released } = await w.handsIn(id, 'Plan', text)
      assert.deepEqual([w.standing(id), w.startsOf(id, 'Build').length, w.waking(id), released], [[['Plan', S.done], ['Build', S.inProgress]], 1, [], false], label)
    }
  })
  test('STH-DT-02 any other first line does not, for an owner in ' + language + ': ' + Object.keys(NOT_THE_LINE).join('; ') + '; the step stays, nothing starts, and the task\'s session is woken', async (t) => {
    const w = await stepWorld(t, { language })
    for (const [label, text] of Object.entries(NOT_THE_LINE)) {
      const id = await flow(w, ['Plan', 'Build'])
      await w.handsIn(id, 'Plan', text)
      assert.deepEqual([w.standing(id), w.startsOf(id, 'Build').length, (await handed(w, id, 'Plan'))?.why, w.waking(id).length], [[['Plan', S.inProgress], ['Build', S.pending]], 0, WHY.line, 1], label)
    }
  })
}

test('STH-DT-03 a turn that ended without a reply, or with an empty one, while the DSH still gives an older turn\'s "Done" as the session\'s last message: that is not this turn\'s, so the step stays', async (t) => {
  const w = await stepWorld(t)
  for (const [label, text] of [['none', undefined], ['empty', '']]) {
    const id = await flow(w, ['Plan', 'Build'])
    await w.ends(w.on(id, 'Plan'), text, { older: 'Done\nfbtest an older turn' })
    assert.deepEqual([w.standing(id), (await handed(w, id, 'Plan'))?.why, w.waking(id).length], [[['Plan', S.inProgress], ['Build', S.pending]], WHY.line, 1], label)
  }
})

test('STH-DT-04 "Not done" or 未完成 hands the step over with its reason, on the same line or below it, in either language and with Markdown around it, without one too', async (t) => {
  const reason = 'fbtest the server has no certificate'
  const zh = '服务器没有证书'
  for (const language of ['en', 'zh']) {
    const w = await stepWorld(t, { language })
    for (const [label, text, expected] of [
      ['on the line', 'Not done: ' + reason, reason], ['in Chinese', '未完成：' + zh, zh], ['a colon of the other kind', '未完成: ' + zh, zh], ['below it', 'Not done:\n' + reason, reason], ['below it in Chinese', '未完成：\n\n' + zh, zh],
      ['bold', '**Not done:** ' + reason, reason], ['a heading', '## 未完成：' + zh, zh], ['blank lines before', '\n\nNot done: ' + reason, reason], ['more below', 'Not done: ' + reason + '\nfbtest the rest works', reason], ['no reason', 'Not done', undefined],
    ]) {
      const id = await flow(w, ['Plan', 'Build'])
      await w.handsIn(id, 'Plan', text)
      const { why, text: given } = (await handed(w, id, 'Plan')) ?? {}
      assert.deepEqual([why, w.standing(id), w.startsOf(id, 'Build')], [WHY.notDone, [['Plan', S.inProgress], ['Build', S.pending]], []], label)
      const [woken] = await w.wokenWith(id)
      if (expected !== undefined) assert.ok(given.includes(expected) && woken.includes(expected), label + ': the reason: ' + json([given, woken]))
    }
  }
})

test('STH-ST-18 the return and what the DSH shows of the session come apart: a "Done" that comes while it still shows it at work, and one that comes half a minute after it showed it idle, each end the step once, and the task\'s session is not woken meanwhile', async (t) => {
  const w = await stepWorld(t)
  const { offer } = w
  for (const [label, comes] of Object.entries({
    'the return first': async (sessionId, event) => { w.io.workers.set(sessionId, 'running'); await offer(event); await w.setWorker(sessionId, 'idle'); await w.quiet() },
    'the idle session first': async (_sessionId, event, id) => { await w.observe(); await pass(w, 30_000); assert.deepEqual([w.step(id, 'Plan').status, w.waking(id)], [S.inProgress, []]); await offer(event) },
  })) {
    const id = await flow(w, ['Plan', 'Build'])
    w.offer = (event) => comes(w.on(id, 'Plan'), event, id)
    await w.handsIn(id, 'Plan')
    w.offer = offer
    await pass(w, HOUR)
    assert.deepEqual([w.standing(id), w.startsOf(id, 'Build').length, w.waking(id), stopsOf(w, id, 'Plan')], [[['Plan', S.done], ['Build', S.inProgress]], 1, [], 0], label)
  }
})

test('STH-UC-05 what a step is handed in with is its report: the card shows it, and a later step\'s session reads it', async (t) => {
  const w = await stepWorld(t)
  const words = next('both forms are there, the export is a stub')
  const id = await flow(w, ['Plan', 'Build'])
  await w.handsIn(id, 'Plan', '**Done**\n\n' + words)
  assert.ok((await own(w, id, 'Plan')).report.includes(words))
  assert.ok(sole(w.startsOf(id, 'Build'), 'Build').message.includes(words))
})

// ------------------------------------------------------------------------------------------------ every other stop

/** How a work session of a step stops before the step is done: why the step is handed over, how the wake says it ended, and whether that counts as a stop. */
const STOPS = Object.freeze({
  'its first line says it is not done': { why: WHY.notDone, stop: (w, id, words) => w.handsIn(id, 'Plan', 'Not done: ' + words), quoted: true, counted: true },
  'its last reply does not say': { why: WHY.line, stop: (w, id, words) => w.handsIn(id, 'Plan', words), quoted: true, counted: true },
  'its turn failed': { why: WHY.cut, stop: (w, id, words) => w.ends(w.on(id, 'Plan'), words, STOP.failed), ended: 'failed', quoted: true, counted: true },
  'its DSH restarted': { why: WHY.cut, stop: (w, id) => w.ends(w.on(id, 'Plan'), undefined, STOP.restarted), ended: 'cut by a restart of its DSH', counted: true },
  'it stands still and never said anything': { why: WHY.line, stop: async (w, id) => { await w.setWorker(w.on(id, 'Plan'), 'idle'); await pass(w, SPEC.quietMs + 1000) }, counted: true },
  'the owner stopped it in its DSH': { why: WHY.stopped, stop: (w, id, words) => w.ends(w.on(id, 'Plan'), words, STOP.byOwner), ended: 'stopped in its DSH', quoted: true, counted: false, isOwners: true },
  'it was taken off the task': { why: WHY.gone, stop: async (w, id) => { await w.letGo(w.on(id, 'Plan')); await w.quiet() }, counted: false, isGone: true },
})
for (const [how, { why, stop, ended, quoted = false, counted, isGone = false, isOwners = false }] of Object.entries(STOPS)) {
  test('STH-DT-06 ' + how + ': the task\'s session is woken in the same moment, told how the session ended and its last words, and nothing is started or sent by the board; the step beside it goes on; ' + (counted ? 'the stop counts' : 'the stop does not count'), async (t) => {
    const w = await stepWorld(t)
    const id = await atWork(w)
    const [before, words] = [said(w), next('the export has no button yet')]
    await stop(w, id, words)
    assert.deepEqual([w.standing(id).map(([, status]) => status), (await handed(w, id, 'Plan'))?.why, w.waking(id).length, w.on(id, 'Write') !== undefined], [[S.inProgress, S.inProgress, S.pending], why, 1, true])
    const text = sole(await w.wokenWith(id), 'one wake')
    assert.ok(text.includes(w.step(id, 'Plan').id) && !text.includes(w.step(id, 'Write').id), text)
    if (quoted) assert.ok(text.includes(words), 'its last words: ' + text)
    if (ended !== undefined) assert.ok(text.includes(ended), 'how it ended: ' + text)
    assert.equal(stopsOf(w, id, 'Plan'), counted ? 1 : 0)
    await pass(w, HOUR)
    assert.deepEqual([said(w), w.standing(id)[0]], [before, ['Plan', S.inProgress]], 'the board does nothing for it by itself')
    await w.handsIn(id, 'Write')
    assert.deepEqual([said(w), w.step(id, 'Build').status], [before, S.pending], 'and its stage does not end without it')
    // What §53.6 asks for each turn that ended; the owner's own stop is theirs, and of a session that was taken off the task it says nothing.
    if (isOwners) assert.doesNotMatch(text, JUDGE, 'the owner\'s own stop is not judged')
    else if (!isGone) assert.match(text, JUDGE, 'the reason is to be judged first')
  })
}

test('STH-DT-07 whatever a stopped session left is its step\'s own: a stop before the word of the line is no "Done", though the turn that failed says so', async (t) => {
  const w = await stepWorld(t)
  for (const [label, stop] of Object.entries(STOP)) {
    const id = await flow(w, ['Plan', 'Build'])
    await w.ends(w.on(id, 'Plan'), 'Done\nfbtest as far as I came', stop)
    assert.deepEqual([w.standing(id), w.startsOf(id, 'Build').length], [[['Plan', S.inProgress], ['Build', S.pending]], 0], label)
  }
})

test('STH-BVA-08 a session that stands still without a return counts as stopped after 45 s, not before, and not when it worked again meanwhile', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  const sessionId = w.on(id, 'Plan')
  const why = async () => (await handed(w, id, 'Plan'))?.why
  await w.setWorker(sessionId, 'idle')
  await pass(w, SPEC.quietMs - 5000)
  assert.deepEqual([await why(), w.waking(id)], [undefined, []], 'not yet')
  await w.setWorker(sessionId, 'running')
  await pass(w, HOUR)
  assert.equal(await why(), undefined, 'at work again')
  await w.setWorker(sessionId, 'idle')
  await pass(w, SPEC.quietMs - 5000)
  assert.equal(await why(), undefined, 'counted anew')
  await pass(w, 6000)
  assert.deepEqual([await why(), w.waking(id).length], [WHY.line, 1])
})

test('STH-BVA-15 a session that its task\'s session sent back to work and that then stands still without a return is a new stop, alike: after 45 s and not before, as one that said nothing, and counted', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  const sessionId = w.on(id, 'Plan')
  await w.handsIn(id, 'Plan', 'Not done: fbtest')
  await w.wokenWith(id)
  accepted(await w.tells(id, 'Plan', sessionId, 'fbtest go on'))
  await pass(w, HOUR)
  await w.setWorker(sessionId, 'idle')
  await pass(w, SPEC.quietMs - 5000)
  assert.deepEqual(w.waking(id), [], 'not yet: its return may be on its way')
  await pass(w, 6000)
  assert.deepEqual([(await handed(w, id, 'Plan'))?.why, w.waking(id).length, stopsOf(w, id, 'Plan')], [WHY.line, 1, 2])
})

test('STH-ST-09 a session that waits for a permission or an answer has not stopped: nothing happens, however long; it goes on and hands in', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  const [sessionId, before] = [w.on(id, 'Plan'), said(w)]
  await w.setWorker(sessionId, 'waiting')
  await pass(w, 24 * HOUR)
  assert.deepEqual([await handed(w, id, 'Plan'), w.waking(id), said(w), stopsOf(w, id, 'Plan'), w.on(id, 'Plan')], [undefined, [], before, 0, sessionId])
  await w.setWorker(sessionId, 'running')
  await w.handsIn(id, 'Plan')
  assert.deepEqual(w.standing(id), [['Plan', S.done], ['Build', S.inProgress]])
})

// ------------------------------------------------------------------------------------------------ what the task's session may do then

test('STH-ST-10 the task\'s session sends the same session back to work with a message about its step, however it stopped; a "Done" then goes on by itself, and the stops before it no longer count', async (t) => {
  for (const [how, { stop, isGone = false }] of Object.entries(STOPS)) {
    if (isGone) continue
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build'])
    const sessionId = w.on(id, 'Plan')
    await stop(w, id, 'fbtest half of it')
    await w.wokenWith(id)
    accepted(await w.tells(id, 'Plan', sessionId, 'fbtest finish the rest'), how)
    await pass(w, HOUR)
    assert.deepEqual([w.on(id, 'Plan'), w.dsh.starts.length, w.dsh.messages.map(({ message }) => message), w.waking(id)], [sessionId, 1, ['fbtest finish the rest'], []], how + ': it works, and nobody says more')
    await w.handsIn(id, 'Plan')
    assert.deepEqual([w.standing(id), w.startsOf(id, 'Build').length, w.waking(id), stopsOf(w, id, 'Plan')], [[['Plan', S.done], ['Build', S.inProgress]], 1, [], 0], how)
  }
})

test('STH-DT-11 the task\'s session passes a step only where its session\'s line was missing, a silent one too; its last words are then the report, and the next step starts; in every other case, for a step at work and for one that is not open, done is refused and nothing changes', async (t) => {
  for (const [how, { why, stop }] of Object.entries(STOPS)) {
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build'])
    await stop(w, id, 'fbtest both forms are there')
    await w.wokenWith(id)
    const before = [said(w), json(w.task(id).procedure)]
    const out = await w.ownStep(id, A.done, { stepId: w.step(id, 'Plan').id })
    await w.quiet()
    if (why !== WHY.line) {
      refused(out, SPEC.code.byBoard, 'stepId', how)
      assert.deepEqual([said(w), json(w.task(id).procedure)], before, how)
      continue
    }
    accepted(out, how)
    assert.deepEqual([w.standing(id), w.startsOf(id, 'Build').length, w.waking(id)], [[['Plan', S.done], ['Build', S.inProgress]], 1, []], how)
  }
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  refused(await w.ownStep(id, A.done, { stepId: w.step(id, 'Plan').id }), SPEC.code.byBoard, 'stepId', 'a step at work')
  refused(await w.ownStep(id, A.done, { stepId: w.step(id, 'Build').id }), SPEC.code.notOpen, 'stepId', 'a step that is not open')
  await w.handsIn(id, 'Plan', 'fbtest both forms are there')
  accepted(await w.ownStep(id, A.done, { stepId: w.step(id, 'Plan').id }))
  await w.quiet()
  assert.ok((await own(w, id, 'Plan')).report.includes('both forms are there') && w.startsOf(id, 'Build')[0].message.includes('both forms are there'), 'its last words are the report')
})

for (const [label, { stop, more = {}, isNew }] of Object.entries({
  'its own session, without a failed call before': { stop: STOPS['its first line says it is not done'].stop, isNew: false },
  'its own session, which the owner stopped': { stop: STOPS['the owner stopped it in its DSH'].stop, isNew: false },
  'a new session, with newSession': { stop: STOPS['its first line says it is not done'].stop, more: { newSession: true }, isNew: true },
  'a new session, where its own is gone': { stop: STOPS['it was taken off the task'].stop, isNew: true },
})) {
  test('STH-DT-12 redo of a step that was handed over goes at once to ' + label + ', told the note and how to hand in' + (isNew ? ' and the task' : '') + (more.newSession ? '; the old one stays on the task, on no step' : ''), async (t) => {
    const note = next('use the other certificate')
    const w = await stepWorld(t)
    const id = await flow(w, ['Plan', 'Build'], { task: { goal: 'fbtest the whole goal' } })
    const first = w.on(id, 'Plan')
    await stop(w, id, 'fbtest no certificate')
    await w.wokenWith(id)
    accepted(await w.ownStep(id, A.redo, { stepId: w.step(id, 'Plan').id, note, ...more }))
    await w.quiet()
    assert.deepEqual(said(w), isNew ? [2, 0] : [1, 1], 'starts and messages: ' + json(w.step(id, 'Plan').drive))
    const sent = isNew ? w.dsh.starts.at(-1) : w.dsh.messages[0]
    assert.ok(sent.message.includes(note) && sent.message.includes(SPEC.done) && (!isNew || sent.message.includes('fbtest the whole goal')), sent.message)
    assert.deepEqual([w.on(id, 'Plan') === first, w.on(id, 'Plan'), await handed(w, id, 'Plan')], [!isNew, sent.sessionId, undefined])
    if (more.newSession) assert.deepEqual(w.doc().bindings.filter((item) => item.sessionId === first).map(({ stepId, endedAt }) => [stepId, endedAt]), [[null, null]])
    await w.handsIn(id, 'Plan')
    assert.deepEqual([w.standing(id), w.waking(id)], [[['Plan', S.done], ['Build', S.inProgress]], []])
  })
}

test('STH-ST-16 a step whose session its task\'s session sent back to work is at work, no longer handed over: the card does not show it so, and done is refused', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  const sessionId = w.on(id, 'Plan')
  await w.handsIn(id, 'Plan', 'fbtest both forms are there')
  await w.wokenWith(id)
  accepted(await w.tells(id, 'Plan', sessionId, 'fbtest run the tests too'))
  const before = json(w.task(id).procedure)
  refused(await w.ownStep(id, A.done, { stepId: w.step(id, 'Plan').id }), SPEC.code.byBoard, 'stepId', 'at work again')
  assert.equal(json(w.task(id).procedure), before)
  assert.equal(await handed(w, id, 'Plan'), undefined, 'not handed over')
})

test('STH-DT-13 a start of the task\'s own, with a step or without one, and a message that would give one of its sessions a step are refused STEP_BY_BOARD with a hint, whether the step is at work, handed over, without its session or to come, until the procedure is through; then the task\'s session may start one', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build', 'Check'])
  const kept = w.on(id, 'Plan')
  await w.handsIn(id, 'Plan')
  const calls = {
    'a start': (stepId) => w.port().check({ taskId: id, ...(stepId === undefined ? {} : { stepId }) }),
    'a message to a session on no step': (stepId) => (stepId === undefined ? undefined : w.port().workSession({ taskId: id, stepId, targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch, sessionId: kept, order: true })),
  }
  async function refuses(how) {
    const before = [said(w), json(w.task(id).procedure), json(w.doc().bindings)]
    for (const [call, run] of Object.entries(calls)) {
      for (const stepId of [undefined, w.step(id, 'Build').id, w.step(id, 'Check').id]) {
        const out = await run(stepId)
        if (out === undefined) continue
        refused(out, SPEC.code.byBoard, undefined, how + ', ' + call + ' for ' + (w.steps(id).find((step) => step.id === stepId)?.name ?? 'no step'))
        assert.ok(typeof out.hint === 'string' && out.hint.includes('taskboard_step'), json(out))
      }
    }
    assert.deepEqual([said(w), json(w.task(id).procedure), json(w.doc().bindings)], before, how + ': nothing changes')
  }
  await refuses('at work')
  await w.handsIn(id, 'Build', 'Not done: fbtest')
  await refuses('handed over')
  await w.letGo(w.on(id, 'Build'))
  await w.quiet()
  await refuses('its session gone')
  accepted(await w.ownStep(id, A.redo, { stepId: w.step(id, 'Build').id, newSession: true }))
  await w.quiet()
  await w.handsIn(id, 'Build')
  await w.handsIn(id, 'Check')
  accepted(await w.port().check({ taskId: id }), 'the procedure is through')
})

test('STH-ST-14 the same return offered a second time changes nothing: while the step is handed over, once its session works again, and after it was handed in', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  const { event: stopped } = await w.handsIn(id, 'Plan', 'Not done: fbtest')
  const frozen = () => json([w.task(id).procedure, w.doc().wakes[w.step(id, 'Plan').id]?.stops, said(w)])
  let before = frozen()
  await w.offer(stopped)
  await w.wokenWith(id)
  assert.equal(frozen(), before, 'while it is handed over')
  await w.tells(id, 'Plan', w.on(id, 'Plan'), 'fbtest go on')
  before = frozen()
  await w.offer(stopped)
  assert.deepEqual([frozen(), w.waking(id)], [before, []], 'while it works again')
  const { event: done } = await w.handsIn(id, 'Plan')
  before = frozen()
  await w.offer(done)
  assert.equal(frozen(), before, 'after it was handed in')
  assert.deepEqual(w.standing(id), [['Plan', S.done], ['Build', S.inProgress]])
})

test('STH-ST-17 a task its manager stopped while its step\'s session worked: the board starts and sends nothing meanwhile and after the resume, and the task\'s session, which reads its manager\'s words, is woken with the step', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  const sessionId = w.on(id, 'Plan')
  const before = said(w)
  accepted(await w.act(P.own, W1.action.stop, { taskId: id }))
  await w.quiet()
  assert.deepEqual([w.dsh.stops, w.io.workers.get(sessionId)], [[sessionId], 'idle'], 'precondition: stopped')
  await pass(w, HOUR)
  assert.deepEqual([said(w), w.waking(id), w.standing(id)], [before, [], [['Plan', S.inProgress], ['Build', S.pending]]])
  accepted(await w.act(P.own, W1.action.resume, { taskId: id, text: 'fbtest go on' }))
  await w.quiet()
  const texts = await w.wokenWith(id)
  assert.ok(texts.some((text) => text.includes('fbtest go on')), 'its manager\'s words: ' + json(texts))
  await pass(w, SPEC.retryMs + SPEC.quietMs + 1000)
  texts.push(...await w.wokenWith(id))
  assert.ok(texts.some((text) => text.includes(w.step(id, 'Plan').id)), 'its step: ' + json(texts))
  assert.deepEqual([said(w), w.on(id, 'Plan')], [before, sessionId])
})

test('STH-ST-19 a DSH that is another one now took its sessions along: a step whose session worked there is handed over at once and nothing starts by itself; redo opens a new session on the DSH as it is now', async (t) => {
  const w = await stepWorld(t)
  const id = await flow(w, ['Plan', 'Build'])
  const before = said(w)
  w.io.workers.clear()
  await w.repoint('epoch-fbtest-another')
  await w.quiet()
  assert.deepEqual([(await handed(w, id, 'Plan'))?.why, w.waking(id).length, stopsOf(w, id, 'Plan')], [WHY.gone, 1, 0])
  await pass(w, HOUR)
  assert.deepEqual(said(w), before)
  accepted(await w.ownStep(id, A.redo, { stepId: w.step(id, 'Plan').id }))
  await w.quiet()
  assert.deepEqual([w.startsOf(id, 'Plan').length, w.dsh.starts.at(-1).target], [2, { targetId: TARGET.targetId, endpointEpoch: 'epoch-fbtest-another' }])
  await w.handsIn(id, 'Plan')
  assert.deepEqual(w.standing(id), [['Plan', S.done], ['Build', S.inProgress]])
})
