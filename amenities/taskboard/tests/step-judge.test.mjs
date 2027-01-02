// The step judge on DSH's real model service (C §7; DESIGN §53.3): a step with auto-judge instructions that its session handed in as done gets one
// prepared call with the one forced step_transition tool. Here: the request, the replies that are valid and each way to have none, the deadline, what
// a verdict writes, and what happens to one while the board, the owner or the task's other steps go on (TBJ-*); last, the models it may use: GET models
// follows DSH's events within its minute. What the two answers do, who judges without a valid one, and the owner's review: step-judgement.test.mjs.
// Techniques: EP (a reply's shapes and arguments), BVA (note, input budget, deadline), DT (failures; what comes in between), ST (rounds, restarts of a list).
import assert from 'node:assert/strict'
import { sleep, until } from 'fishball-test-helpers/wait'
import { FAKE_CORE, FIXTURE, JUDGE, JUDGE_FIXTURE, LISTED, MODEL, MODEL_EVENTS, PROCEDURE, ROUTE, STATUS, TARGET, WAIT } from './system/constants.mjs'
import { inputs, letGo, row, sessionOf, sortedKeys, worker } from './system/cases.mjs'
import { approve, assertStoppedAndKept, bodyOf as ownerBodyOf, drop, keptOf, workingOf } from './system/owner.mjs'
import { json, sharedWorld } from './system/world.mjs'
import {
  assertNotNamed, assertStatuses, assertStepEntry, entriesOfStep, finish, handIn, inReview, reportOf, reviewStep, skip, staff, stepOf, stepOk, stepsOf, stops, taskWith, wokenWith,
} from './system/procedures.mjs'
import {
  answered, assertLinedCommits, blockChunks, eventIds, handedAt, handedToJudge, heldReturn, judgeLines, judgedStep, keyOf, reply, requestOf, requestsHeld, returnWith,
  sessionReturn, setModel, settledCalls, transition, verdictOf, watchCommits,
} from './system/judge.mjs'

const world = sharedWorld('tb-step-judge')
const { status, step, handed } = PROCEDURE
const { verdict: V, failure: F } = JUDGE
const X = JUDGE_FIXTURE
/** Test data: the judged step A (with autoJudge) of stage 0, then Z. */
const judgedSpec = (label, more = {}) => [[stepOf('A', { autoJudge: X.autoJudge(label), ...more })], ['Z']]
/** Test data: [Prep] → [A (autoJudge) ‖ B] → [Z]; A is judged once Prep is done. */
const stagedSpec = (label, b = 'B') => [[stepOf('Prep')], [stepOf('A', { autoJudge: X.autoJudge(label) }), b], ['Z']]
/** The model on and step A of `spec` at work (`done`: steps finished first). */
async function ready(tb, label, spec = judgedSpec(label), done = []) {
  await setModel(tb, MODEL)
  return judgedStep(tb, label, spec, { done })
}
/** One hand-in of A answered by `answer`: exactly one request, then the task. */
async function judgeOnce(tb, f, answer, options) {
  const calls = await returnWith(tb, f.s, [answer], options)
  assert.equal(calls.length, 1, 'exactly one request, no retry: ' + json(calls.map((c) => c.user.slice(0, 200))))
  return { call: calls[0], task: await tb.task(f.id) }
}
const doneReply = (label) => reply(verdictOf(V.done, X.note(label)))
const brief = (task) => json([Object.values(stepsOf(task)).map((s) => [s.name, s.status, s.run ?? 1, s.handed?.why ?? null]), judgeLines(task)])

// ---------------------------------------------------------------- the request
row(world, 'TBJ-UC-01', 'request', 'C §7: one request per step handed in, of no session and on the model the owner picked: a non-empty fixed system text (the same for every call), exactly one user message of one text block, the JSON exactly {instruction, autoJudge, run 1, report, targets} with < and ｜ JSON-escaped and no task id or title, real step id, stage or review flag; targets are {id, name} keyed S1, S2, … in order, every step of every earlier stage in stage order (a skipped one too) and the judged step, never a sibling or a later step; report is this turn\'s whole last reply, not the payload\'s older finalMessage; exactly one tool step_transition {verdict enum done | redo, redoStepId enum exactly the target keys, note 1–1000} (additionalProperties false, required verdict and note)', async (tb) => {
  await setModel(tb, MODEL)
  const [aj, bj, instruction] = [X.autoJudge('request A'), X.autoJudge('request B'), FIXTURE.title('instruction <a> ｜')]
  const id = await taskWith(tb, 'request', [['P1', 'P2'], [stepOf('A', { autoJudge: aj, instruction }), stepOf('B', { autoJudge: bj })], ['Z']])
  await finish(tb, id, 'P1')
  await skip(tb, id, 'P2')
  const [a, b] = [await staff(tb, id, 'A'), await staff(tb, id, 'B')]
  const t = await tb.task(id)
  const report = PROCEDURE.line.done + '\n' + X.reportOf(400)
  const older = { text: PROCEDURE.line.done + '\n' + FIXTURE.reportText('older'), truncated: false }
  const [callA] = await returnWith(tb, a.s, [doneReply('A')], { text: report, finalMessage: older })
  const [callB, ...more] = await returnWith(tb, b.s, [doneReply('B')])
  assert.ok(callA && callB && more.length === 0, 'one request per hand-in: ' + json([callA, callB, more].map((c) => Boolean(c))))
  for (const call of [callA, callB]) assert.deepEqual([call.provider, call.model, call.sessionId], [MODEL.provider, MODEL.model, null], 'its route, and no session')
  assert.ok(typeof callA.system === 'string' && callA.system.trim() !== '' && callB.system === callA.system, 'a fixed, non-empty system text')
  assert.deepEqual([callA.roles, callA.userBlocks], [[JUDGE.userRole], [JUDGE.textBlock]], 'one user message of one text block')
  for (const [char, escape] of JUDGE.escaped) assert.ok(!callA.user.includes(char) && callA.user.includes(escape), char + ' is sent as ' + escape)
  const body = requestOf(callA)
  assert.deepEqual([sortedKeys(body), body.instruction, body.autoJudge, body.run, body.report], [JUDGE.requestKeys, instruction, aj, 1, report], callA.user)
  for (const call of [callA, callB]) {
    for (const hidden of [id, t.title, JUDGE.realStepId, '"stage"', '"review"']) assert.ok(!call.user.includes(hidden) && !call.user.includes(JSON.stringify(hidden).slice(1, -1)), 'not sent: ' + hidden)
  }
  for (const [call, name] of [[callA, 'A'], [callB, 'B']]) {
    const targets = requestOf(call).targets
    for (const target of targets) assert.deepEqual(sortedKeys(target), JUDGE.targetKeys, json(target))
    assert.deepEqual(targets, ['P1', 'P2', name].map((n, i) => ({ id: JUDGE.targetKey(i + 1), name: n })), name + ': the earlier stage and the judged step only, in order')
    const [tool, ...others] = call.tools
    assert.deepEqual([others, tool?.name, typeof tool?.description, String(tool?.description ?? '').trim() !== ''], [[], JUDGE.tool, 'string', true], 'one ToolSchema: ' + json(call.tools))
    const p = tool.parameters
    assert.deepEqual([p?.type, p?.additionalProperties, p?.required, sortedKeys(p?.properties)], ['object', false, JUDGE.required, JUDGE.argKeys], json(p))
    const { verdict, redoStepId, note } = p.properties
    assert.deepEqual([verdict.type, verdict.enum, redoStepId.type, redoStepId.enum, note.type, note.minLength, note.maxLength],
      ['string', JUDGE.verdicts, 'string', targets.map((x) => x.id), 'string', JUDGE.noteMin, JUDGE.noteMax], json(p))
  }
  assert.equal(requestOf(callB).autoJudge, bj)
})
const utf8 = (s) => Buffer.byteLength(s, 'utf8')
row(world, 'TBJ-BVA-01', 'input budget', 'C §7: the input is the UTF-8 bytes of the system text, the user JSON text and the JSON of the tools array: on one step handed in again and again, a report making it exactly 32768 bytes is sent whole (one request), one byte more is never trimmed: no request, logged "input-budget", and the step is its task session\'s to judge', async (tb) => {
  const f = await ready(tb, 'budget')
  const base = PROCEDURE.line.done + '\n' + X.reportOf(100)
  const { call } = await judgeOnce(tb, f, X.prose, { text: base })
  await handedToJudge(tb, f.id, 'A')
  const room = JUDGE.inputBudgetBytes - (utf8(call.system) + utf8(call.user) + utf8(JSON.stringify(call.tools)))
  assert.ok(room > 0, 'precondition: the probe fits: ' + room)
  // The same step is handed in again: only the report changes, and each added ASCII character adds one byte to the user JSON.
  await inputs([['exactly at the budget', 0, 1], ['one byte over', 1, 0]], async (label, extra, requests) => {
    const [before, text] = [await handedAt(tb, f.id, 'A'), base + 'r'.repeat(room + extra)]
    const calls = await returnWith(tb, f.s, requests === 0 ? [] : [X.prose], { text })
    assert.equal(calls.length, requests, json(calls.map((c) => utf8(c.system) + utf8(c.user) + utf8(JSON.stringify(c.tools)))))
    for (const sent of calls) assert.equal(requestOf(sent).report, text, 'the whole report')
    await handedToJudge(tb, f.id, 'A')
    assert.ok(await handedAt(tb, f.id, 'A') > before, 'handed over anew')
  })
  assert.ok(json(await tb.rowProblems()).includes(F.inputBudget), json(await tb.rowProblems()))
})
/** [label, reasoning as the model tells it, whether it can be off]. */
const effort = (id) => ({ id, name: 'fbtest ' + id })
const REASONING = Object.freeze([
  ['a model that offers reasoning off', { efforts: [effort(JUDGE.reasoningOff), effort('high')], defaultEffort: 'high' }, true],
  ['a model that always reasons', { efforts: [effort('low'), effort('high')], defaultEffort: 'high' }, false],
  ['a model that tells nothing of its reasoning', undefined, false],
])
row(world, 'TBJ-DT-01', 'reasoning', 'C §7: ' + REASONING.map(([l, , off]) => l + ' → ' + (off ? 'reasoning off and maxTokens ' + JUDGE.maxTokens : 'maxTokens ' + JUDGE.reasoningMaxTokens)).join(', '), async (tb) => {
  await inputs(REASONING, async (label, reasoning, isOff) => {
    const model = { ...FIXTURE.listedModel(label), reasoning }
    await tb.call('listedModels', { list: [model], told: true })
    const r = await setModel(tb, { provider: LISTED.provider, model: model.id })
    assert.equal(r.status, ROUTE.status.ok, 'precondition: the model is picked: ' + r.text)
    const f = await judgedStep(tb, label, judgedSpec(label))
    const { call } = await judgeOnce(tb, f, doneReply(label))
    assert.deepEqual([call.model, call.reasoningEffort === JUDGE.reasoningOff, call.maxTokens], [model.id, isOff, isOff ? JUDGE.maxTokens : JUDGE.reasoningMaxTokens], json({ ...call, user: '', system: '', tools: [] }))
  })
})

// ---------------------------------------------------------------- what is judged
/** [label, make(tb) → {id, s}]: whose session hands in though there is no step to be judged. */
const NOT_JUDGED = Object.freeze([
  ['a step whose auto-judge instructions are whitespace only (stored empty)', (tb) => ready(tb, 'blank autojudge', judgedSpec('blank', { autoJudge: X.blank }))],
  ['a task without a procedure', async (tb) => { await setModel(tb, MODEL); const id = await tb.addOne(FIXTURE.title('plain')); const s = await worker(tb); await tb.attach(id, s, TARGET.a.targetId); return { id, s } }],
  ['a step that is with the owner already', async (tb) => {
    const id = await taskWith(tb, 'in review', [[{ ...reviewStep('A'), autoJudge: X.autoJudge('review') }], ['Z']])
    await setModel(tb, MODEL)
    await staff(tb, id, 'A')
    await tb.call('judgeAnswers', { answers: [doneReply('review')] })
    return { id, s: (await handIn(tb, id, 'A')).s, lines: 1 }
  }],
  ['a step that is over (its session is kept)', async (tb) => {
    await setModel(tb, MODEL)
    const id = await taskWith(tb, 'over', judgedSpec('over'))
    await staff(tb, id, 'A')
    await tb.call('judgeAnswers', { answers: [doneReply('over')] })
    return { id, s: (await handIn(tb, id, 'A')).s, lines: 1 }
  }],
])
row(world, 'TBJ-DT-02', 'nothing else', 'C §7: only a step with non-empty auto-judge instructions is judged, once it is handed in as done; a hand-in of ' + NOT_JUDGED.map(([l]) => l).join(' / ') + ' makes no request and adds no judge line', async (tb) => {
  await inputs(NOT_JUDGED, async (label, make) => {
    const f = await make(tb)
    const from = await tb.call('judgeCallCount')
    await sessionReturn(tb, f.s)
    assert.deepEqual(await settledCalls(tb, from), [], 'no request')
    assert.equal(judgeLines(await tb.task(f.id)).length, f.lines ?? 0)
  })
})
row(world, 'TBJ-DT-06', 'the setting of the request', 'C §7: the model setting is read at the request: turned off while a step that was handed in waits for the owner\'s decision on its sibling → no request, its task session judges; turned off while the request is in flight → its verdict counts', async (tb) => {
  const waiting = await ready(tb, 'off before', [[reviewStep('R'), stepOf('A', { autoJudge: X.autoJudge('off before') })], ['Z']])
  const { recordId } = await inReview(tb, waiting.id, 'R')
  const from = await tb.call('judgeCallCount')
  await sessionReturn(tb, waiting.s)
  assert.deepEqual(await settledCalls(tb, from), [], 'precondition: it waits for the owner')
  await setModel(tb, null)
  assert.equal((await approve(tb, { taskId: waiting.id, expectedVersion: (await tb.task(waiting.id)).version, reviewId: recordId })).status, ROUTE.status.ok, 'precondition: R accepted')
  await handedToJudge(tb, waiting.id, 'A')
  assert.deepEqual(await settledCalls(tb, from), [], 'no request once the model is off')
  const calling = await ready(tb, 'off during')
  await heldReturn(tb, calling.s, doneReply('off during'))
  await setModel(tb, null)
  await answered(tb)
  const t = await tb.task(calling.id)
  assert.deepEqual([stepsOf(t).A.status, judgeLines(t).length], [status.done, 1], brief(t))
})

// ---------------------------------------------------------------- the reply
/** [label, answer(args)]: the accepted reply's shapes (text and reasoning blocks beside the call are ignored). */
const ACCEPTED = Object.freeze([
  ['the call alone', (args) => reply(args)],
  ['a text block beside the call', (args) => ({ script: [{ text: X.prose }, transition(args)] })],
  ['a reasoning block beside the call', (args) => reply(args, { tail: blockChunks('reasoning', X.reasoning) })],
])
/** [label, note]: the note's bounds (code points; an astral symbol is one). */
const NOTES = Object.freeze([['a note of 1 code point', 'n'], ['a note of 1000 code points', X.codePointsOf(JUDGE.noteMax)]])
row(world, 'TBJ-EP-01', 'accepted replies', 'C §7: ' + [...ACCEPTED, ...NOTES].map(([l]) => l).join(' / ') + ' with verdict done: one request, the step is done, one line "step-judge done <step> <note JSON>"', async (tb) => {
  const table = [...ACCEPTED.map(([l, make]) => [l, make, X.note(l)]), ...NOTES.map(([l, note]) => [l, reply, note])]
  await inputs(table, async (label, make, note) => {
    const f = await ready(tb, label)
    const { task } = await judgeOnce(tb, f, make(verdictOf(V.done, note)))
    assert.deepEqual([stepsOf(task).A.status, judgeLines(task)], [status.done, [JUDGE.line(V.done, f.stepId, note)]], brief(task))
  })
})
/** Valid arguments of A's judge (test data). */
const valid = () => verdictOf(V.done, X.note('shape'))
/** [label, answer] of a reply whose shape is not the one accepted. */
const BAD_SHAPES = Object.freeze([
  ['text only (finish stop)', () => X.prose],
  ['two calls', () => ({ script: [transition(valid()), transition(valid())] })],
  ['a wrong tool name', () => ({ script: [transition(valid(), X.wrongTool)] })],
  ['arguments that are not JSON', () => ({ script: [{ tool: JUDGE.tool, rawArgs: '{"verdict":"done",' }] })],
  ['finish max-tokens', () => reply(valid(), { finish: 'max-tokens' })],
  ['finish stop with the call', () => reply(valid(), { finish: 'stop' })],
  ['an unknown chunk beside the call', () => reply(valid(), { tail: [{ type: X.unknownChunk, index: 0 }] })],
])
/** [label, args(ids)] of a step_transition call whose arguments are not accepted; ids: the task's step ids by name. More of them: SJ-DT-06 in step-judgement.test.mjs. */
const BAD_ARGS = Object.freeze([
  // redoStepId is a request key; a real step id (the earlier step's, the judged one's, a sibling's) is not.
  ['redo naming the earlier step\'s real id', (ids) => verdictOf(V.redo, X.note('redo'), ids.Prep)],
  ['redo naming the step\'s own real id', (ids) => verdictOf(V.redo, X.note('redo'), ids.A)],
  ['redo naming a sibling\'s real id', (ids) => verdictOf(V.redo, X.note('redo'), ids.B)],
  ['an empty note', () => verdictOf(V.done, '')],
  ['a note of 1001 code points', () => verdictOf(V.done, X.codePointsOf(JUDGE.noteMax + 1))],
  ['a note that is a number', () => verdictOf(V.done, 42)],
])
/** Each `table` input on a new task: one request, nothing applied, the step its task session's to judge. */
async function assertInvalid(tb, table, answerOf) {
  await inputs(table, async (label, make) => {
    const f = await ready(tb, label, stagedSpec(label), ['Prep'])
    const ids = Object.fromEntries(Object.entries(stepsOf(await tb.task(f.id))).map(([n, s]) => [n, s.id]))
    await judgeOnce(tb, f, answerOf(make, ids))
    const t = await handedToJudge(tb, f.id, 'A')
    assertStatuses(t, { Prep: status.done, A: status.inProgress, B: status.inProgress, Z: status.pending }, 'nothing applied')
  })
}
row(world, 'TBJ-EP-02', 'invalid reply shapes', 'C §7: a reply with ' + BAD_SHAPES.map(([l]) => l).join(' / ') + ' is no valid answer: one request (no retry), nothing applied, the step handed over (judge)', async (tb) => {
  await assertInvalid(tb, BAD_SHAPES, (make) => make())
})
row(world, 'TBJ-EP-03', 'invalid arguments', 'C §7: one step_transition call with ' + BAD_ARGS.map(([l]) => l).join(' / ') + ' is no valid answer: nothing applied, the step handed over (judge)', async (tb) => {
  await assertInvalid(tb, BAD_ARGS, (make, ids) => reply(make(ids)))
})
const errorReply = (failure) => ({ script: [], finish: { kind: 'error', failure: { message: X.prose, ...failure } } })
row(world, 'TBJ-EP-04', 'model failures', 'C §7: an error finish (model-failed) and a rate limit (rate-limited) after one request each, and a picked model that its provider lists no more (model-unavailable) without one, are no valid answer: each is logged by its word and the step handed over (judge)', async (tb) => {
  await inputs([
    ['an error finish', errorReply({ code: X.failCode }), F.modelFailed],
    ['a rate limit', errorReply(X.rateLimit), F.rateLimited],
  ], async (label, answer, word) => {
    const f = await ready(tb, label)
    await judgeOnce(tb, f, answer)
    await handedToJudge(tb, f.id, 'A')
    assert.ok((await tb.rowProblems()).at(-1)?.includes(word), word + ': ' + json(await tb.rowProblems()))
  })
  const model = FIXTURE.listedModel('gone')
  await tb.call('listedModels', { list: [model], told: true })
  assert.equal((await setModel(tb, { provider: LISTED.provider, model: model.id })).status, ROUTE.status.ok, 'precondition: the model is picked')
  const gone = await judgedStep(tb, 'gone', judgedSpec('gone'))
  await tb.call('listedModels', { list: [], told: true })
  assert.deepEqual(await returnWith(tb, gone.s, []), [], 'no request')
  await handedToJudge(tb, gone.id, 'A')
  assert.ok((await tb.rowProblems()).at(-1)?.includes(F.modelUnavailable), json(await tb.rowProblems()))
})
row(world, 'TBJ-BVA-02', 'deadline', 'C §7: a request that never answers is given up after 30 s (logged "timeout"): until then the step stands, neither its task session nor its manager is woken for it, then it is its task session\'s to judge, which is woken with its entry', async (tb) => {
  const f = await ready(tb, 'deadline')
  await tb.quiet()
  const [mark, calls] = [await tb.noticeMark(), await tb.call('judgeCallCount')]
  await heldReturn(tb, f.s, reply(valid()))
  try {
    await tb.turnNow()
    const waits = await tb.task(f.id)
    assert.deepEqual([stepsOf(waits).A.status, stepsOf(waits).A.handed, await wokenWith(tb, f.id), await tb.wakesOf(f.id, mark)], [status.inProgress, undefined, [], []], 'it waits for the model')
    const t = await handedToJudge(tb, f.id, 'A', JUDGE.deadlineMs + WAIT.untilMs)
    const [{ at }] = await tb.call('judgeCalls', { from: calls })
    const took = await handedAt(tb, f.id, 'A') - at
    assert.ok(took >= JUDGE.deadlineMs - WAIT.gapMarginMs && took <= JUDGE.deadlineMs + WAIT.gapMarginMs, 'after ' + took + ' ms')
    await tb.quiet()
    const woken = await wokenWith(tb, f.id)
    assert.equal(woken.length, 1, 'the task session is woken: ' + json(woken.map(({ text }) => text)))
    assertStepEntry(woken[0], t, 'A', [f.s], { own: true })
    assert.ok((await tb.rowProblems()).at(-1)?.includes(F.timeout), json(await tb.rowProblems()))
  } finally { await answered(tb) }
  assert.deepEqual([stepsOf(await tb.task(f.id)).A.handed?.why, judgeLines(await tb.task(f.id))], [handed.judge, []], 'its late answer changes nothing')
})

// ---------------------------------------------------------------- what a verdict writes
row(world, 'TBJ-ST-01', 'done applied', 'C §7, §3.1 kept sessions: done ends the step: its session stopped and kept on the task with its report, the task\'s note as it was, one line "step-judge done"; the next stage\'s steps are in_progress and the judged one wakes nobody; of the only stage, the procedure is complete and the task in_progress', async (tb) => {
  await inputs([['a stage after it', [['B', 'C']]], ['the only stage', []]], async (label, after) => {
    const f = await ready(tb, label, [[stepOf('A', { autoJudge: X.autoJudge('done') })], ...after])
    const { note: before } = await tb.task(f.id)
    await tb.quiet()
    const [note, text, from] = [X.note('done'), reportOf('A'), await tb.call('coreBridgeCount')]
    const { task: t } = await judgeOnce(tb, f, reply(verdictOf(V.done, note)), { text })
    assertStatuses(t, { A: status.done, ...Object.fromEntries(after.flat().map((n) => [n, status.inProgress])) })
    assert.deepEqual([t.status, t.procedure.complete, t.note, workingOf(t), keptOf(t), judgeLines(t)], [STATUS.inProgress, after.length === 0, before, [], [f.s], [JUDGE.line(V.done, f.stepId, note)]], json(t))
    assert.equal(sessionOf(t, f.s)?.lastReport?.text, text, 'its report')
    await assertStoppedAndKept(tb, from, f.s, f.bindingId)
    const woken = await wokenWith(tb, f.id)
    for (const notice of woken) assertNotNamed(notice, t, 'A')
    for (const n of after.flat()) assert.equal(woken.filter((notice) => entriesOfStep(notice, stepsOf(t)[n].id).length > 0).length, 1, n + ' waits for its place: ' + json(woken.map((notice) => notice.text)))
  })
})
/** [label, the verdict, its redo's target, whether a state of the task shows what it did]. */
const APPLIED = Object.freeze([
  ['done', V.done, undefined, (t) => stepsOf(t).A?.status === status.done],
  ['redo of the step itself', V.redo, 'A', (t) => stepsOf(t).A?.run === 2],
  ['redo of an earlier step', V.redo, 'Prep', (t) => stepsOf(t).Prep?.run === 2],
])
row(world, 'TBJ-RR2-07', 'the verdict and its line in one commit', 'C §7: each verdict is one activity line "step-judge <verdict> <stepId> <note>"; no change listener of the board sees what it did (' + APPLIED.map(([l]) => l).join(' / ') + ') without that line', async (tb) => {
  await inputs(APPLIED, async (label, verdict, target, shows) => {
    const f = await ready(tb, label, stagedSpec(label), ['Prep'])
    const note = X.note(label)
    await watchCommits(tb, f.id)
    await judgeOnce(tb, f, reply(verdictOf(verdict, note, target === undefined ? undefined : keyOf(target))))
    const line = JUDGE.line(verdict, f.stepId, note)
    await assertLinedCommits(tb, shows, line)
    assert.deepEqual(judgeLines(await tb.task(f.id)), [line], 'one line')
  })
})
row(world, 'TBJ-RR2-06', 'the line of the verdict that is handed over', 'C §7: a step sent back three times is handed over at the next time (backs), and that verdict has its line too', async (tb) => {
  const f = await ready(tb, 'backs')
  const notes = Array.from({ length: 4 }, (_, i) => X.note('back ' + (i + 1)))
  for (const [i, note] of notes.entries()) {
    await tb.taskWhen(f.id, (t) => (stepsOf(t).A.run ?? 1) === i + 1 && stepsOf(t).A.sessions.length === 1, 'precondition: run ' + (i + 1) + ' is at work')
    await judgeOnce(tb, f, reply(verdictOf(V.redo, note, keyOf('A'))))
  }
  const t = await tb.task(f.id)
  assert.deepEqual([stepsOf(t).A.run, stepsOf(t).A.handed?.why], [4, handed.backs], 'precondition: ' + brief(t))
  assert.deepEqual(judgeLines(t), notes.map((note) => JUDGE.line(V.redo, f.stepId, note)).toReversed())
})

// ---------------------------------------------------------------- what comes in between
/** [label, act(tb, f) while the request is in flight, whether its done still counts, A afterwards]. */
const BETWEEN = Object.freeze([
  ['the owner skips the step', (tb, f) => skip(tb, f.id, 'A'), false, status.skipped],
  ['its manager has it done again', (tb, f) => stepOk(tb, f.id, 'A', step.redo, { note: X.note('manager') }), false, status.inProgress],
  ['its session is gone from its DSH', (tb, f) => letGo(tb, f.id, f.s), true, status.done],
  ['a task is added', (tb) => tb.addOne(FIXTURE.title('unrelated')), true, status.done],
])
row(world, 'TBJ-DT-04', 'fences', 'C §7: a verdict counts only while the step stands as it did when it was judged (same report, still to be judged): ' + BETWEEN.map(([l, , counts]) => l + ' → ' + (counts ? 'applied' : 'nothing changes, no judge line')).join('; '), async (tb) => {
  await inputs(BETWEEN, async (label, act, counts, after) => {
    const f = await ready(tb, label)
    await heldReturn(tb, f.s, doneReply(label))
    try { await act(tb, f) } finally { await answered(tb) }
    const t = await tb.task(f.id)
    assert.deepEqual([stepsOf(t).A.status, judgeLines(t).length], [after, counts ? 1 : 0], brief(t))
  })
})
row(world, 'TBJ-DT-07', 'closes', 'C §7, §3.1: (a) the owner\'s Drop while the request is in flight answers without waiting for the model, and the late done changes nothing; (b) a done that comes while the Drop\'s close stops the session (session_stop held) does not end the step; (c) the hand-over of a judgement is no change of the task: Drop with the version read before it succeeds', async (tb) => {
  const f = await ready(tb, 'dropped in flight')
  await heldReturn(tb, f.s, doneReply('dropped'))
  assert.equal((await drop(tb, await ownerBodyOf(tb, f.id))).status, ROUTE.status.ok, 'the Drop')
  assert.ok(await tb.call('judgeHeld') > 0, 'the model has not answered yet')
  await answered(tb)
  let t = await tb.task(f.id)
  assert.deepEqual([t.status, stepsOf(t).A.status === status.done, judgeLines(t)], [STATUS.dropped, false, []], brief(t))

  const g = await ready(tb, 'drop under way')
  await heldReturn(tb, g.s, doneReply('race'))
  await tb.call('coreSessionOps', { sessionId: g.s, answers: { [FAKE_CORE.sessionStop]: FAKE_CORE.opAnswer.hold } })
  const dropping = drop(tb, await ownerBodyOf(tb, g.id))
  try {
    assert.ok(await until(async () => (await tb.call('coreSessionOpsHeld')) > 0, WAIT.untilMs, WAIT.pollMs), 'precondition: the Drop\'s close is under way')
    await answered(tb)
  } finally { await tb.call('coreSessionOpsRelease') }
  assert.equal((await dropping).status, ROUTE.status.ok, 'the Drop')
  await tb.quiet()
  t = await tb.task(g.id)
  assert.deepEqual([t.status, stepsOf(t).A.status === status.done], [STATUS.dropped, false], brief(t))

  const h = await ready(tb, 'handed over')
  const { version } = await tb.task(h.id)
  await judgeOnce(tb, h, X.prose)
  await handedToJudge(tb, h.id, 'A')
  assert.equal((await drop(tb, { taskId: h.id, expectedVersion: version })).status, ROUTE.status.ok, 'Drop with the version read before')
})
row(world, 'TBJ-ST-03', 'the same return again', 'C §7: a return that core offers the board a second time while its request is in flight is judged once: no second request, one line', async (tb) => {
  const f = await ready(tb, 'again')
  const [event, from] = [{ ...eventIds(), text: reportOf('A') }, await tb.call('judgeCallCount')]
  await heldReturn(tb, f.s, doneReply('again'), event)
  await sessionReturn(tb, f.s, event)
  await answered(tb)
  const t = await tb.task(f.id)
  assert.deepEqual([(await tb.call('judgeCalls', { from })).length, stepsOf(t).A.status, judgeLines(t).length], [1, status.done, 1], brief(t))
})
row(world, 'TBJ-ST-04', 'two rounds, and a sibling', 'C §7: a step handed in again while its first report is judged: the verdict on that one changes nothing, the new report gets a request of its own and its verdict counts; while a step is judged its parallel sibling that stops without the line wakes their task session, and the judged one is not named', async (tb) => {
  const f = await ready(tb, 'two rounds')
  const from = await tb.call('judgeCallCount')
  await heldReturn(tb, f.s, reply(verdictOf(V.redo, X.note('first'), keyOf('A'))))
  const [text, note] = [reportOf('the rest of A'), X.note('second')]
  await tb.call('judgeAnswers', { answers: [reply(verdictOf(V.done, note))] })
  await sessionReturn(tb, f.s, { text })
  await answered(tb)
  const calls = await tb.call('judgeCalls', { from })
  assert.deepEqual([calls.length, requestOf(calls.at(-1)).report], [2, text])
  let t = await tb.task(f.id)
  assert.deepEqual([stepsOf(t).A.status, stepsOf(t).A.run ?? 1, judgeLines(t)], [status.done, 1, [JUDGE.line(V.done, f.stepId, note)]], brief(t))

  const g = await ready(tb, 'sibling', [[stepOf('A', { autoJudge: X.autoJudge('sibling') }), 'B'], ['Z']])
  const b = await staff(tb, g.id, 'B')
  await heldReturn(tb, g.s, doneReply('sibling'))
  try {
    t = (await stops(tb, g.id, 'B')).task
    await tb.quiet()
    const woken = await wokenWith(tb, g.id)
    assert.equal(woken.length, 1, 'their task session is woken: ' + json(woken.map((notice) => notice.text)))
    assertStepEntry(woken[0], t, 'B', [b.s], { own: true })
    assertNotNamed(woken[0], t, 'A')
  } finally { await answered(tb) }
})
row(world, 'TBJ-RR2-02', 'parallel verdicts', 'C §7: two parallel steps judged done at once are both done; a done in flight while a sibling opens counts', async (tb) => {
  await setModel(tb, MODEL)
  const both = await taskWith(tb, 'both done', [[stepOf('A', { autoJudge: X.autoJudge('rr2 a') }), stepOf('B', { autoJudge: X.autoJudge('rr2 b') })], ['Z']])
  const [a, b] = [await staff(tb, both, 'A'), await staff(tb, both, 'B')]
  await tb.call('judgeAnswers', { answers: ['a', 'b'].map((label) => ({ ...doneReply(label), hold: true })) })
  for (const { s } of [a, b]) await sessionReturn(tb, s)
  await requestsHeld(tb, 2)
  await answered(tb)
  const t = await tb.task(both)
  assertStatuses(t, { A: status.done, B: status.done, Z: status.inProgress }, 'both done')
  assert.equal(judgeLines(t).length, 2, 'a line each: ' + brief(t))
  const sibling = await ready(tb, 'sibling opens', [[stepOf('A', { autoJudge: X.autoJudge('rr2 s') }), 'B'], ['Z']])
  await heldReturn(tb, sibling.s, doneReply('sibling opens'))
  try { await staff(tb, sibling.id, 'B') } finally { await answered(tb) }
  assertStatuses(await tb.task(sibling.id), { A: status.done, B: status.inProgress, Z: status.pending }, 'A done, B at work')
})
row(world, 'TBJ-RR2-01', 'a review that is with the owner', 'C §7: while another step of the stage is with the owner, the judgement waits: a redo of an earlier step whose request was in flight when a sibling came to them is applied once they decided, and until then the sibling stays with them', async (tb) => {
  const flip = await ready(tb, 'with the owner', [['P'], [stepOf('A', { autoJudge: X.autoJudge('rr2 flip') }), reviewStep('B')], ['Z']], ['P'])
  await staff(tb, flip.id, 'B')
  const redo = reply(verdictOf(V.redo, X.note('flip'), keyOf('P')))
  await heldReturn(tb, flip.s, redo)
  try { await handIn(tb, flip.id, 'B') } finally { await answered(tb) }
  let t = await tb.task(flip.id)
  assertStatuses(t, { P: status.done, A: status.inProgress, B: status.awaitingReview, Z: status.pending }, 'the owner decides first')
  // Whether the verdict was kept or is made again is the board's: it is there for both.
  await tb.call('judgeAnswers', { answers: [redo] })
  const reviewId = stepsOf(t).B.review_record.id
  assert.equal((await approve(tb, { taskId: flip.id, expectedVersion: t.version, reviewId })).status, ROUTE.status.ok, 'the owner accepts B')
  t = await tb.taskWhen(flip.id, (x) => stepsOf(x).P.status === status.inProgress, 'then P is done again')
  assertStatuses(t, { A: status.pending, B: status.pending, Z: status.pending })
  await tb.call('judgeReset')
})

// ---------------------------------------------------------------- the models it may use (GET models, C §4; 1.6.0)
const { listedModel } = FIXTURE
/** What GET models tells of LISTED's models. */
async function listed(tb) {
  const { status, json: body, text } = await tb.get(ROUTE.models)
  assert.deepEqual([status, body?.ok], [ROUTE.status.ok, true], text)
  return body.models.filter(({ provider }) => provider === LISTED.provider)
}
/** LISTED's models are `list`, and the route has made its list from them: what it told, and the calls prepared for it. */
async function listMade(tb, list) {
  await tb.call('listedModels', { list, told: true })
  const before = await tb.call('listedPrepared')
  assert.deepEqual(await listed(tb), list.map(LISTED.row), 'precondition: the list as DSH has it')
  assert.equal(await tb.call('listedPrepared') - before, list.length, 'precondition: the list was made, one call per model')
}
row(world, 'TBJ-UC-02', 'the list changes', 'C §4: within the minute a model is added, one is renamed, one is removed, each told by DSH\'s own llm service → the very next GET models tells the list as it is then', async (tb) => {
  const [first, second] = [listedModel('first'), listedModel('second')]
  const renamed = { ...first, name: listedModel('renamed').name }
  await listMade(tb, [first])
  await inputs([['added', [first, second]], ['renamed', [renamed, second]], ['removed', [renamed]]], async (label, list) => {
    await tb.call('listedModels', { list, told: true })
    assert.deepEqual(await listed(tb), list.map(LISTED.row))
  })
})
row(world, 'TBJ-ST-05', 'no event', 'C §4: within the minute and with no event of DSH\'s, a second and a third GET models tell the first one\'s list: it is not made again (no call is prepared), so a change that DSH does not tell is not seen', async (tb) => {
  const [first, untold] = [listedModel('first'), listedModel('untold')]
  await listMade(tb, [first])
  const prepared = await tb.call('listedPrepared')
  await tb.call('listedModels', { list: [first, untold] })
  assert.deepEqual([await listed(tb), await listed(tb)], [[LISTED.row(first)], [LISTED.row(first)]])
  assert.equal(await tb.call('listedPrepared'), prepared)
})
row(world, 'TBJ-DT-08', 'each event', 'C §4: any one of ' + MODEL_EVENTS.map(([event]) => event).join(', ') + ' on the host → the next GET models makes the list again, once, and the one after it shares that', async (tb) => {
  await listMade(tb, [listedModel('before')])
  await inputs(MODEL_EVENTS, async (event, ...args) => {
    const added = listedModel(event)
    await tb.call('listedModels', { list: [added] })
    const prepared = await tb.call('listedPrepared')
    await tb.call('hostEvent', { event, args })
    assert.deepEqual([await listed(tb), await listed(tb)], [[LISTED.row(added)], [LISTED.row(added)]])
    assert.equal(await tb.call('listedPrepared'), prepared + 1)
  })
})
row(world, 'TBJ-ST-06', 'an event while the list is made', 'C §4: a GET models is still making its list when a model is added and DSH tells it → the next GET makes its own and tells the new model; the first one\'s late end does not bring the old list back', async (tb) => {
  const [first, second] = [listedModel('first'), listedModel('second')]
  await listMade(tb, [first])
  await tb.call('listedHold')
  await tb.call('listedModels', { list: [first], told: true })
  const early = listed(tb)
  try {
    assert.ok(await until(() => tb.call('listedHeld'), WAIT.untilMs, WAIT.pollMs), 'precondition: the first list is being made')
    await tb.call('listedModels', { list: [first, second], told: true })
    const next = listed(tb)
    // One that waits for the held list instead would never end: it is released then, and tells what it has.
    await Promise.race([next, sleep(WAIT.quietMs)])
    await tb.call('listedRelease')
    assert.deepEqual(await next, [first, second].map(LISTED.row))
  } finally { await tb.call('listedRelease'); await early }
  assert.deepEqual(await listed(tb), [first, second].map(LISTED.row), 'after the first one ended')
})
