/**
 * B03 "A task may only block itself with one explicit wait" (split task B03, DESIGN §41.1 B03; docs/plugins/fishball-taskboard.md
 * Roles "Own block" and "Authored blocks"): the lead's requirements of 2026-12-18, as DESIGN §46.4 (2026-12-31) changed them: a
 * task asks its manager to let it wait, for a time or for what it needs first, in words; it stays in_progress until its
 * manager approves that (taskboard_task approve_block), which writes the block. Written from the requirements alone (no
 * product source of the new operation read); techniques: EP, BVA, decision tables and state transitions, each named on
 * its case. Two harnesses: the system world (a real DSH with this package and the fake core offering registerSetup,
 * registerTaskSetup, taskTools with the S02 guard and taskPort) for the acceptance rows, and the v4 unit harness (the
 * board's real service, store and scheduler with an injected clock) driving the task table's own entries for the exact
 * boundaries (now, now + 1 ms, 500/501 code points) and the hook resolution. What the manager does with a request is
 * accept-pause.test.mjs; here it only approves, to see the wait the task asked for.
 *
 * Case matrix (measured input → observation points → expected result):
 * B03-1 (acceptance B03-1; ST in_progress → asked → blocked → unlocked) A's task Session: a time hook at the caller's now
 *   and in the past → invalid-input block.hook.at, nothing written; reason "等窗口开放" with a near-future ISO +13:00 instant →
 *   {ok, task, requestId} only, task = taskboard_read_own's card: still in_progress, one open request about "block" with the
 *   same reason and instant, and main, its manager, woken with it; approved → blocked, block id "block:…", the same reason and
 *   instant, an "in_progress → blocked" activity line; the hook unlocks in place once its time passes.
 * B03-2 (acceptance B03-2; DT) A names a task itself (unfinished B, itself, a done one) → invalid-input block.hook with the
 *   hint to say what it needs, nothing written; A needs something first, main names B for it → only A's record changes in
 *   the stored board, no notice names A while pending; B's need met by A (mutual) → refused, nothing written.
 * B03-3 (acceptance B03-3; EP invalid) whitespace reason, missing hook, a hook array, a time hook with a dependency field,
 *   the outer taskId of B (impersonation), no taskId → refused; A's version, activity, wake and notices unchanged.
 * B03-4 (tools) A's declaration {taskId, block, expectedVersion?}; a task sees exactly taskboard_read_own,
 *   taskboard_block_own and (since L02) taskboard_submit_own, main the ten tools and no own tool; taskTools.register
 *   names exactly those three.
 * B03-5 (BVA reason) '' / blank / non-string / missing / 501 code points refused block.reason; 1 and 500 code points
 *   (astral characters, surrounded by blanks) accepted and asked trimmed; each new request withdraws the one before.
 * B03-6 (BVA/EP time) at now, now − 1, ISO of now, no offset, date only, malformed, nonexistent dates, a fractional ms
 *   → refused block.hook.at; now + 1 ms (integer and ISO Z) and an ISO +13:00 instant accepted, asked as epoch ms.
 * B03-7 (DT shape, BVA needs) block not a record, extra block key, hook missing / null / array / string → block; userFeedback,
 *   unknown or missing kind, any dependency hook, a time hook with taskId, a prerequisites hook with at or taskIds →
 *   block.hook; needs missing / not a list / 0 / 11 / one empty, blank, 501 code points or no text → block.hook.needs; 1 and
 *   10 needs of 1 and 500 code points accepted; outer extra keys status, id, note, hooks → invalid-input naming the key
 *   (done/dropped status: refused on status).
 * B03-8 (DT dependency) whatever task A names (unknown, non-string, empty, done, fired-watching, itself, one that waits on it,
 *   an unfinished one) → invalid-input block.hook, never looked up. The tasks its manager names for its needs are: unknown,
 *   done or fired-watching → invalid-input; self, direct and indirect cycles → DEPENDENCY_CYCLE; a chain without A and an
 *   armed watching task accepted.
 * B03-9 (ST card state) stale expectedVersion (v − 1, v + 1) → stale; the read version accepted; done / dropped card
 *   → TASK_CLOSED taskId; a running work session → SESSIONS_STILL_RUNNING; awaiting_review →
 *   STATUS_TRANSITION_NOT_ALLOWED; a second request replaces the first; an unlocked card may ask again, and its approval
 *   writes a new block, no unlockedAt.
 * B03-10 (ST resolution) a request and pending time / prerequisite waits: no wake entry for A across a stop; the time passing,
 *   the target done and an armed watching target firing each unlock A in place (blocked, unlockedAt, resolution).
 * B03-11 (the owner, 2026-12-18; ST pending → answered) main blocks A on a userFeedback question: A's own block with a
 *   valid time or prerequisites hook, a userFeedback hook or an invalid block → OWNER_QUESTION_PENDING taskId, nothing
 *   written (block id, version, activity, wake, notices) and the question still listed; the owner answers → A may ask
 *   for a time, and its approval replaces main's block.
 * B03-12 (EP, changed by the contract "Own block") a host-held waiting_for_owner block (a waiting worker) is no owner question
 *   either, but a waiting work session refuses a request like a running one: SESSIONS_WAITING_FOR_OWNER, nothing written;
 *   once it is idle A may ask.
 * B03-13 (DT check order) card lookup (stale, TASK_CLOSED) → OWNER_QUESTION_PENDING → the block and its hook (shape, reason,
 *   kind, time, needs) → the status table; the entry guard (task-not-owned, extra key) first.
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'
import { inputs, row, setWorker, worker } from './system/cases.mjs'
import { FAKE_CORE, FIXTURE, STATUS, TARGET, TOOL, TOOLS } from './system/constants.mjs'
import { whenBlocked } from './system/waiting.mjs'
import { json, sharedWorld } from './system/world.mjs'
import { BLOCK, HOOK_DEF, REVIEW, SESSION_STATE, WAKE, WATCH_STATE, answer, v4World } from './v4-support.mjs'

// The table module imports DSH's own packages (peers), so it is imported bound to the current DSH like the row.
const { taskEntries } = await importBound(path.join(import.meta.dirname, '..', 'src', 'task-entries.js'))

/** The B03 oracle (the lead's requirements; docs Roles "Own block", "Authored blocks"). */
const B03 = Object.freeze({
  tool: 'taskboard_block_own', read: 'taskboard_read_own', submit: 'taskboard_submit_own',
  /** A02: the task table's fourth entry, the own watch of a watching task. */
  watch: 'taskboard_watch_own',
  /** B06: the task table's fifth entry, the own ordered requirement addition. */
  append: 'taskboard_append_own',
  /** U12: the task table's report entry, the task's own latest report. */
  report: 'taskboard_report_own',
  /** PS1-WORKER (2026-12-22): the task's request to its manager. */
  ask: 'taskboard_ask_project',
  /** G1 (2026-12-23): the task's give-up. */
  giveUp: 'taskboard_give_up_own',
  /** B07: the task table's sixth entry, the restricted own step sharing main's taskboard_step name. */
  step: 'taskboard_step',
  parameters: Object.freeze(['block', 'expectedVersion', 'taskId']), required: 'taskId', optional: 'expectedVersion',
  code: Object.freeze({
    invalidInput: 'invalid-input', cycle: 'DEPENDENCY_CYCLE', stale: 'stale', closed: 'TASK_CLOSED', selfClose: 'SELF_CLOSE_NOT_ALLOWED',
    required: 'task-id-required', notOwned: 'task-not-owned', stillRunning: 'SESSIONS_STILL_RUNNING', notAllowed: 'STATUS_TRANSITION_NOT_ALLOWED',
    /** The owner's decision of 2026-12-18: a task may not replace main's still-unanswered userFeedback block. */
    ownerQuestion: 'OWNER_QUESTION_PENDING', waitingForOwner: 'SESSIONS_WAITING_FOR_OWNER',
  }),
  field: Object.freeze({
    block: 'block', hook: 'block.hook', reason: 'block.reason', at: 'block.hook.at', needs: 'block.hook.needs',
    expectedVersion: 'expectedVersion', taskId: 'taskId', status: 'status',
  }),
  kind: Object.freeze({ time: 'time', dependency: 'dependency', feedback: 'userFeedback', needs: 'prerequisites' }),
  blockIdPrefix: 'block:', reasonMax: 500, needs: Object.freeze({ max: 10, chars: 500 }),
  answerKeys: Object.freeze(['ok', 'requestId', 'task']),
  /** DESIGN §46.4: the request on the card (task.exchanges), and its manager's approval of it. */
  request: Object.freeze({ kind: 'request', about: 'block', open: 'open', withdrawn: 'withdrawn' }),
  approve: 'approve_block',
  /** B02's board shell: none of it in an own answer. */
  shell: Object.freeze(['revision', 'managerSessionId', 'timeZone', 'now', 'paused', 'updater', 'targets', 'unassigned', 'unfinished', 'memos', 'watchHooks', 'defaultProjectId', 'projects', 'procedures', 'home', 'scope', 'tasks']),
  /** The activity line of a status change (the board's existing "<from> → <to>"). */
  statusLine: (from, to) => from + ' → ' + to,
})
/** Test data and harness switches only. */
const DATA = Object.freeze({
  worldEnv: Object.freeze({ [FAKE_CORE.taskRolesEnv]: '1' }),
  reason: '等窗口开放', otherReason: 'fbtest b03 wait for B', need: 'fbtest b03 the result of B',
  session: Object.freeze({ prefix: 'session-fbtest-b03-' }), callId: 'fbtest-b03-call',
  hourMs: 3_600_000, minuteMs: 60_000, pastMs: 60_000,
  /** System world: how far ahead the unlocking time hook lies (long enough for the write to arrive first). */
  unlockMs: 6_000,
  offset: Object.freeze({ text: '+13:00', ms: 13 * 3_600_000 }),
  /** An astral character: one code point, two UTF-16 units. */
  astral: '😀',
  turnText: 'fbtest b03 turn',
  unknownTask: FIXTURE.oldId(3),
  /** Main's userFeedback block on A and the owner's answer (the board's feedback waiting source). */
  feedback: Object.freeze({ source: 'fishball-taskboard:feedback', reason: 'fbtest b03 ask the owner', question: 'fbtest b03 may A go ahead?', option: 'fbtest b03 yes', custom: 'fbtest b03 go' }),
})

/** The instant `ms` as ISO 8601 with DATA.offset (e.g. 2026-12-24T13:00:00.000+13:00). */
const isoWithOffset = (ms) => new Date(ms + DATA.offset.ms).toISOString().replace('Z', DATA.offset.text)
/** Any instant representation (epoch ms or ISO) as epoch ms. */
const instant = (value) => new Date(value).getTime()
const timeHook = (at) => ({ kind: B03.kind.time, at })
const dependencyHook = (taskId) => ({ kind: B03.kind.dependency, taskId })
/** DESIGN §46.4: what must be there first, in the task's own words. */
const needsHook = (needs = [DATA.need]) => ({ kind: B03.kind.needs, needs })
const statusLines = (task, from, to) => (task?.activity ?? []).filter((a) => String(a.text ?? '').includes(B03.statusLine(from, to))).length
/**
 * The board document without `id`'s record and activity, the revision, the wake bookkeeping and the facts on their way (its
 * manager is told of a request): what A's write may not touch. Wake state is not a card: the existing dependency latch records, on a task waiting on A, that A's status moved.
 */
function othersOf(doc, id) {
  const { revision: _revision, wakes: _wakes, facts: _facts, tasks = [], activity = {}, ...rest } = JSON.parse(json(doc))
  delete activity[id]
  return { ...rest, tasks: tasks.filter((t) => t.id !== id), activity }
}
/** A refusal {ok: false, code, field?}; `code` may list the accepted codes, null skips it; no card record. */
function assertRefusal(value, code, field) {
  assert.equal(value?.ok, false, 'refused: ' + json(value))
  if (Array.isArray(code)) assert.ok(code.includes(value.code), 'code one of ' + json(code) + ': ' + json(value))
  else if (code !== null) assert.equal(value.code, code, 'code: ' + json(value))
  if (field !== undefined) assert.equal(value.field, field, 'field: ' + json(value))
  assert.ok(!Object.hasOwn(value, 'task'), 'no card in a refusal: ' + json(value))
}
/** The success answer: exactly {ok: true, task, requestId}, no board shell. */
function assertAnswer(value) {
  assert.equal(value?.ok, true, 'accepted: ' + json(value))
  assert.deepEqual(Object.keys(value).sort(), [...B03.answerKeys].sort(), 'only ok, task and requestId: ' + json(Object.keys(value)))
  for (const key of B03.shell) assert.ok(!Object.hasOwn(value, key), 'no board shell key ' + key)
}
const requestsOf = (task) => (task.exchanges ?? []).filter((item) => item.kind === B03.request.kind && item.about === B03.request.about)
/** DESIGN §46.4: the card's one open request to wait is `requestId`, with the trimmed `reason` and `wait` exactly. */
function assertAsked(task, requestId, reason, wait) {
  const open = requestsOf(task).filter((item) => item.state === B03.request.open)
  assert.deepEqual(open.map((item) => item.id), [requestId], 'one open request, the answered one: ' + json(task.exchanges))
  assert.deepEqual([open[0].text, open[0].wait], [reason, wait], 'its reason and wait: ' + json(open[0]))
}
/** The stored block of a wait for other tasks, however one is written (`taskId` or `taskIds`). */
function assertWaitsFor(task, reason, taskIds) {
  const { kind, taskId, taskIds: several } = task.block?.hook ?? {}
  assert.deepEqual([kind, [several ?? taskId].flat()], [B03.kind.dependency, taskIds], 'waits for: ' + json(task.block))
  assertStoredBlock(task, reason, task.block.hook)
}
/** The stored block: id "block:…", the trimmed reason, `hook` exactly, and not unlocked. */
function assertStoredBlock(task, reason, hook) {
  assert.equal(task.status, STATUS.blocked, json(task))
  assert.ok(String(task.block?.id).startsWith(B03.blockIdPrefix), 'block id: ' + json(task.block))
  assert.equal(task.block.reason, reason)
  assert.deepEqual(task.block.hook, hook)
  assert.equal(task.block.unlockedAt ?? undefined, undefined, 'a new block is pending: ' + json(task.block))
}

// ---------------------------------------------------------------------------------------- system world (acceptance)

const world = sharedWorld('tb-own-block', { env: DATA.worldEnv })

/** A task Session as core makes one: a new DSH session bound to `taskId` through the board's port, its task setups run. */
async function taskSession(tb, taskId) {
  const sessionId = await tb.session()
  const bound = await tb.call('coreTaskSession', { sessionId, taskId })
  assert.equal(bound?.ok, true, 'precondition: the board binds the task Session: ' + json(bound))
  return sessionId
}
/** One own tool executed in `sessionId`'s scope: {value} or {threw} (the S02 guard throws its refusal). */
async function own(tb, sessionId, name, args) {
  const out = await tb.call('tool', { sessionId, name, args })
  assert.ok(!out.missing, name + ' is registered in the task Session')
  return out
}
const blockOwn = (tb, sessionId, args) => own(tb, sessionId, B03.tool, args)
/** Main, A's manager, approves A's request (`taskIds`: the tasks that deliver what it needs first). */
const approve = (tb, taskId, requestId, taskIds) => tb.ok(TOOL.task, { action: B03.approve, taskId, requestId, ...(taskIds === undefined ? {} : { taskIds }) })
const storedTask = async (tb, id) => (await tb.storedBoard()).tasks.find((t) => t.id === id)
async function readOwn(tb, sessionId, taskId) {
  const out = await own(tb, sessionId, B03.read, { taskId })
  assert.equal(out.value?.ok, true, 'own read: ' + json(out))
  return out.value.task
}
/** A thrown S02 refusal or a returned one. */
function refusedOut(out, code, field) {
  if (out.threw) return assert.equal(out.threw.code, code, 'thrown refusal: ' + json(out.threw))
  assertRefusal(out.value, code, field)
}
/** What a refusal may not change: the stored board, A's card (version, activity, wake) and the notices naming A. */
async function snapshot(tb, sessionId, id) {
  const card = await readOwn(tb, sessionId, id)
  return { stored: json(await tb.storedBoard()), card: { version: card.version, status: card.status, block: card.block ?? null, activity: card.activity, wake: card.wake } }
}
/** Each row [label, sessionId, args, code, field] is refused and changes nothing, per call and after a quiet spell. */
async function refusedRows(tb, s, rows) {
  await tb.quiet()
  const [initial, mark] = [await snapshot(tb, s.taskA, s.a), await tb.noticeMark()]
  await inputs(rows, async (label, sessionId, args, code, field) => {
    const before = await snapshot(tb, s.taskA, s.a)
    refusedOut(await blockOwn(tb, sessionId, args), code, field)
    assert.deepEqual(await snapshot(tb, s.taskA, s.a), before, 'nothing written')
  })
  await tb.quiet()
  assert.deepEqual(await snapshot(tb, s.taskA, s.a), initial, 'nothing written after all refusals')
  assert.deepEqual(await tb.noticesOf(s.a, mark), [], 'no notice names A')
}

row(world, 'B03-1', 'time block', 'ST: A asks to wait with reason "等窗口开放" and a future time: re-read shows the same reason and instant as one open request, still in_progress, and its manager is woken with it; a time at now or in the past is refused; approved, A is blocked with that reason and instant (activity line), and the hook unlocks once its time passes', async (tb) => {
  const a = await tb.addOne(FIXTURE.title('b03 A'))
  const s = { a, taskA: await taskSession(tb, a) }
  await refusedRows(tb, s, [
    ['at now (epoch ms)', s.taskA, { taskId: a, block: { reason: DATA.reason, hook: timeHook(Date.now()) } }, B03.code.invalidInput, B03.field.at],
    ['at in the past (ISO Z)', s.taskA, { taskId: a, block: { reason: DATA.reason, hook: timeHook(new Date(Date.now() - DATA.pastMs).toISOString()) } }, B03.code.invalidInput, B03.field.at],
  ])
  const mark = await tb.noticeMark()
  const at = Date.now() + DATA.unlockMs
  const out = await blockOwn(tb, s.taskA, { taskId: a, block: { reason: DATA.reason, hook: timeHook(isoWithOffset(at)) } })
  assert.ok(!out.threw, 'not refused: ' + json(out.threw))
  assertAnswer(out.value)
  const asked = await readOwn(tb, s.taskA, a)
  assert.deepEqual(out.value.task, asked, 'the answer is the card taskboard_read_own shows')
  assert.deepEqual([asked.status, asked.block ?? null], [STATUS.inProgress, null], 'not blocked before its manager judged it')
  assertAsked(asked, out.value.requestId, DATA.reason, timeHook(at))
  await approve(tb, a, out.value.requestId)
  const told = await tb.noticesOf(a, mark)
  assert.ok(told.length > 0 && told.some((n) => String(n.text).includes(DATA.reason)), 'its manager was told the reason: ' + json(told))
  const after = await readOwn(tb, s.taskA, a)
  assert.equal(after.status, STATUS.blocked)
  assert.ok(String(after.block?.id).startsWith(B03.blockIdPrefix), json(after.block))
  assert.deepEqual([after.block.reason, after.block.hook.kind, instant(after.block.hook.at)], [DATA.reason, B03.kind.time, at], 'same reason and instant: ' + json(after.block))
  assert.equal(statusLines(after, STATUS.inProgress, STATUS.blocked), statusLines(asked, STATUS.inProgress, STATUS.blocked) + 1, 'one status line: ' + json(after.activity))
  await tb.ownerTurn()
  const unlocked = await tb.taskWhen(a, (t) => t.status === STATUS.blocked && Boolean(t.block?.unlockedAt), 'the time hook unlocks in place')
  assert.ok(unlocked.block.unlockedAt >= at, 'not before its time: ' + json(unlocked.block))
  assert.equal(unlocked.block.id, after.block.id)
})

row(world, 'B03-2', 'wait for a task', 'DT: A names no task itself (unfinished B, itself, a done one: refused with the hint to say what it needs, nothing written); A says what it needs first and its manager names B for it: only A changes, nothing wakes for A while pending; B waiting for A (mutual) is refused and writes nothing', async (tb) => {
  const a = await tb.addOne(FIXTURE.title('b03 A'))
  const b = await tb.addBlocked(FIXTURE.title('b03 B'))
  const d = await tb.addOne(FIXTURE.title('b03 done'))
  await tb.finish(d)
  const s = { a, b, taskA: await taskSession(tb, a), taskB: await taskSession(tb, b) }
  const wait = (hook) => ({ reason: DATA.otherReason, hook })
  await refusedRows(tb, s, [['unfinished B', b], ['itself', a], ['a done task', d]].map(([label, target]) => (
    [label, s.taskA, { taskId: a, block: wait(dependencyHook(target)) }, B03.code.invalidInput, B03.field.hook])))
  assert.match((await blockOwn(tb, s.taskA, { taskId: a, block: wait(dependencyHook(b)) })).value.hint, new RegExp(B03.kind.needs), 'the hint names the other way')
  const out = await blockOwn(tb, s.taskA, { taskId: a, block: wait(needsHook()) })
  assert.ok(!out.threw, 'not refused: ' + json(out.threw))
  assertAnswer(out.value)
  assertAsked(out.value.task, out.value.requestId, DATA.otherReason, needsHook())
  await tb.quiet()
  const [storedBefore, bBefore] = [await tb.storedBoard(), await tb.task(b)]
  await approve(tb, a, out.value.requestId, [b])
  const mark = await tb.noticeMark()
  const storedAfter = await tb.storedBoard()
  assertWaitsFor(storedAfter.tasks.find((t) => t.id === a), DATA.otherReason, [b])
  assert.deepEqual(othersOf(storedAfter, a), othersOf(storedBefore, a), 'only A\'s record changes')
  assert.deepEqual(await tb.task(b), bBefore, 'B is untouched')
  await tb.ownerTurn()
  assert.deepEqual(await tb.noticesOf(a, mark), [], 'a pending wait wakes nobody')
  assert.equal((await tb.task(a)).block.unlockedAt ?? undefined, undefined, 'still pending')
  // Mutual: B (blocked on its far time) asks for what A delivers, and A waits for B.
  const mutual = await blockOwn(tb, s.taskB, { taskId: b, block: wait(needsHook()) })
  assertAnswer(mutual.value)
  await tb.quiet()
  const bState = json((await storedTask(tb, b)).block)
  assertRefusal(await tb.tool(TOOL.task, { action: B03.approve, taskId: b, requestId: mutual.value.requestId, taskIds: [a] }), B03.code.cycle)
  assert.equal(json((await storedTask(tb, b)).block), bState, 'the mutual wait writes no block')
  assertAsked(await tb.task(b), mutual.value.requestId, DATA.otherReason, needsHook())
})

row(world, 'B03-3', 'refusals', 'EP invalid: whitespace reason, missing hook, a hook array, a time hook carrying a dependency field, B\'s taskId (impersonation) and no taskId all fail; A\'s version, activity, wake and notices are unchanged', async (tb) => {
  const a = await tb.addOne(FIXTURE.title('b03 A'))
  const b = await tb.addBlocked(FIXTURE.title('b03 B'))
  const s = { a, b, taskA: await taskSession(tb, a) }
  const future = isoWithOffset(Date.now() + DATA.hourMs)
  const valid = { reason: DATA.reason, hook: timeHook(future) }
  const bBefore = await tb.task(b)
  await refusedRows(tb, s, [
    ['whitespace reason', s.taskA, { taskId: a, block: { ...valid, reason: ' \t\n ' } }, B03.code.invalidInput, B03.field.reason],
    ['missing hook', s.taskA, { taskId: a, block: { reason: DATA.reason } }, B03.code.invalidInput, B03.field.block],
    ['a hook array', s.taskA, { taskId: a, block: { reason: DATA.reason, hook: [timeHook(future), needsHook()] } }, B03.code.invalidInput, B03.field.block],
    ['a time hook with a dependency field', s.taskA, { taskId: a, block: { reason: DATA.reason, hook: { ...timeHook(future), taskId: b } } }, B03.code.invalidInput, B03.field.hook],
    ['the outer taskId of B', s.taskA, { taskId: b, block: valid }, B03.code.notOwned],
    ['no outer taskId', s.taskA, { block: valid }, B03.code.required],
  ])
  assert.deepEqual(await tb.task(b), bBefore, 'B is untouched')
})

row(world, 'B03-4', 'declaration', 'A declares taskboard_block_own {taskId, block, expectedVersion?}; a task sees exactly the own read, the own block, (L02) the own submit, (A02) the own watch, (B06) the own append, (U12) the own report and (B07) the own step, main the eleven tools and none of the own-only ones; taskTools.register names exactly those and (PS1-WORKER) the request to its Project', async (tb) => {
  const a = await tb.addOne(FIXTURE.title('b03 A'))
  const taskA = await taskSession(tb, a)
  const params = await tb.call('toolParameters', { sessionId: taskA, name: B03.tool })
  assert.deepEqual(Object.keys(params?.properties ?? {}).sort(), [...B03.parameters], json(params))
  const required = params.required ?? []
  assert.ok(required.includes(B03.required) && !required.includes(B03.optional), 'taskId required, expectedVersion optional: ' + json(required))
  // L02 adds the own submit (taskboard_submit_own) as the task table's third entry, A02 the own watch as its fourth.
  const ownTools = [B03.read, B03.tool, B03.submit, B03.watch, B03.append, B03.report, B03.ask, B03.giveUp, B03.step]
  const names = [...new Set([...TOOLS, ...ownTools])]
  assert.deepEqual(await tb.call('visibleTools', { sessionId: taskA, names }), Object.fromEntries(names.map((n) => [n, ownTools.includes(n)])), 'a task: the own read, block, submit, (A02) watch, (B06) append, (U12) report and (B07) own step only')
  assert.deepEqual(await tb.call('visibleTools', { sessionId: tb.manager, names }), Object.fromEntries(names.map((n) => [n, TOOLS.includes(n)])), 'main: the eleven tools (own append and step included), no own-only tool')
  assert.deepEqual([...new Set((await tb.call('coreTaskRoles')).taskTools)].sort(), [...ownTools].sort(), 'every task tool registration')
  const offered = (await tb.call('turn', { sessionId: taskA, text: DATA.turnText }))[0]?.tools ?? []
  assert.ok(ownTools.every((n) => offered.includes(n)), 'A\'s model request offers every own tool: ' + json(offered))
  assert.deepEqual(offered.filter((n) => TOOLS.includes(n)), [B03.step], 'and no management tool (the own step shares main\'s name)')
})

// ------------------------------------------------------------------------- unit harness (injected clock, exact bounds)

const execOf = (agent) => ({ callId: DATA.callId, rootCallId: DATA.callId, agent, signal: new AbortController().signal })
/** One task entry's execute; a throw fails the case (the operation returns its refusals). */
async function execute(entry, args, agent) {
  try { return await entry.execute(args, execOf(agent)) } catch (error) { return assert.fail(entry.name + ' threw: ' + (error?.code ?? '') + ' ' + error?.message) }
}
/** The own entries of task `taskId` from the default task table, for its task Session, bound to it here (while it is open). */
async function ownPort(w, taskId) {
  await w.bindTask(taskId, DATA.session.prefix + taskId)
  const agent = Object.freeze({ id: DATA.session.prefix + taskId })
  const identity = Object.freeze({ role: FAKE_CORE.role.task, sessionId: agent.id, taskId })
  const entries = taskEntries({ service: w.service, agent, identity })
  const entry = (name) => { const found = entries.find((e) => e.name === name); assert.ok(found, name + ' in the task table: ' + json(entries.map((e) => e.name))); return found }
  return {
    id: taskId,
    block: (args) => execute(entry(B03.tool), args, agent),
    async read() { const out = await execute(entry(B03.read), { taskId }, agent); assert.equal(out?.ok, true, json(out)); return out.task },
  }
}
/** A board with A (in_progress, its start wake delivered) and B (blocked on a far time: unfinished and quiet). */
async function ownBoard(t, options) {
  const w = await v4World(t, options)
  const a = await w.addOne('fbtest b03 A')
  const b = await w.addOne('fbtest b03 B', { status: STATUS.blocked, block: BLOCK.time() })
  const [A, B] = [await ownPort(w, a), await ownPort(w, b)]
  await w.stop()
  return { w, a, b, A, B }
}
const reasoned = (hook, reason = DATA.reason) => ({ reason, hook })
const far = (w) => timeHook(w.now() + DATA.hourMs)
const manyNeeds = (count) => Array.from({ length: count }, (_, i) => DATA.need + ' ' + i)
const state = (w) => ({ doc: json(w.doc()), commits: w.commits.length, notices: w.notices.length })
/** `port.block(args)` is refused (code, field) with no commit, no notice and the board document unchanged. */
async function refusedUnit(w, port, args, code, field) {
  await w.tick()
  const before = state(w)
  assertRefusal(await port.block(args), code, field)
  await w.tick()
  assert.deepEqual(state(w), before, 'nothing written')
}
/** Each [label, args, code, field] row refused for `port`. */
const refusedTable = (w, port, rows) => inputs(rows, (label, args, code, field) => refusedUnit(w, port, args, code, field))
/**
 * `port.block(args)` succeeds: {ok, task, requestId} = the own read; its status and block as they were, the one open request
 * with the trimmed `reason` and `wait`, the one before it withdrawn, and nothing else on the board changed. Answers the request's id.
 */
async function asksUnit(w, port, args, reason, wait) {
  await w.tick()
  const [doc, card] = [JSON.parse(json(w.doc())), await port.read()]
  const before = requestsOf(w.task(port.id)).filter((item) => item.state === B03.request.open)
  const out = await port.block(args)
  assertAnswer(out)
  const after = await port.read()
  // The manager is handed the request at once, which the card then tells too (its activity, its last wake, how often it was told).
  const shown = ({ activity: _activity, wake: _wake, exchanges = [], ...rest }) => ({ ...rest, exchanges: exchanges.map(({ told: _told, ...item }) => item) })
  assert.deepEqual(shown(out.task), shown(after), 'the answer is the card taskboard_read_own shows')
  assertAsked(out.task, out.requestId, reason, wait)
  assert.deepEqual([after.status, after.block ?? null], [card.status, card.block ?? null], 'nothing is blocked before its manager judged it')
  assertAsked(w.task(port.id), out.requestId, reason, wait)
  for (const { id } of before) assert.equal(requestsOf(w.task(port.id)).find((item) => item.id === id).state, B03.request.withdrawn, 'the request before it is withdrawn')
  assert.deepEqual(othersOf(w.doc(), port.id), othersOf(doc, port.id), 'only the caller\'s card changes')
  return out.requestId
}
/** Main, the manager of a Default task, approves request `requestId` of `id`; answers the tool's value or refusal. */
const approval = (w, id, requestId, taskIds) => answer(() => w.service.manageTask({ action: B03.approve, taskId: id, requestId, ...(taskIds === undefined ? {} : { taskIds }) }, { projectId: w.task(id).project_id }))
/** `port` asks with `args` and its manager approves (`taskIds` for what it needs first): the stored card, blocked. */
async function waitsUnit(w, port, block, taskIds) {
  const wait = block.hook.kind === B03.kind.time ? { ...block.hook, at: instant(block.hook.at) } : block.hook
  const requestId = await asksUnit(w, port, { taskId: port.id, block }, block.reason, wait)
  const out = await approval(w, port.id, requestId, taskIds)
  assert.equal(out?.ok, true, 'approved: ' + json(out))
  const stored = w.task(port.id)
  if (taskIds === undefined) assertStoredBlock(stored, block.reason, wait)
  else assertWaitsFor(stored, block.reason, taskIds)
  return stored
}

test('B03-5 BVA reason: empty, blank, non-string, missing and 501 code points are refused on block.reason; 1 and 500 code points (astral, blank-padded) are asked trimmed', async (t) => {
  const { w, A } = await ownBoard(t)
  const hook = far(w)
  await refusedTable(w, A, [
    ['empty', { taskId: A.id, block: reasoned(hook, '') }, B03.code.invalidInput, B03.field.reason],
    ['blank', { taskId: A.id, block: reasoned(hook, ' \t\n ') }, B03.code.invalidInput, B03.field.reason],
    ['a number', { taskId: A.id, block: reasoned(hook, 42) }, B03.code.invalidInput, B03.field.reason],
    ['null', { taskId: A.id, block: reasoned(hook, null) }, B03.code.invalidInput, B03.field.reason],
    ['an array', { taskId: A.id, block: reasoned(hook, [DATA.reason]) }, B03.code.invalidInput, B03.field.reason],
    ['missing', { taskId: A.id, block: { hook } }, B03.code.invalidInput, B03.field.reason],
    ['501 code points', { taskId: A.id, block: reasoned(hook, DATA.astral.repeat(B03.reasonMax + 1)) }, B03.code.invalidInput, B03.field.reason],
    ['501 code points, blank-padded', { taskId: A.id, block: reasoned(hook, ' ' + 'x'.repeat(B03.reasonMax + 1) + ' ') }, B03.code.invalidInput, B03.field.reason],
  ])
  const max = DATA.astral.repeat(B03.reasonMax)
  await inputs([['1 code point', 'x'], ['500 code points (1000 UTF-16 units)', max], ['500 code points, blank-padded', max]], async (label, reason) => {
    const padded = label.endsWith('padded') ? ' \t' + reason + '\n ' : reason
    await asksUnit(w, A, { taskId: A.id, block: reasoned(hook, padded) }, reason, hook)
  })
})

test('B03-6 BVA/EP time: at must be an explicit instant strictly after the board clock; now + 1 ms accepted (epoch ms and ISO), asked as epoch ms', async (t) => {
  const { w, A } = await ownBoard(t)
  const now = w.now()
  const later = now + DATA.hourMs
  const at = (value) => ({ taskId: A.id, block: reasoned(timeHook(value)) })
  await refusedTable(w, A, [
    ['now (epoch ms)', at(now), B03.code.invalidInput, B03.field.at],
    ['now − 1 ms', at(now - 1), B03.code.invalidInput, B03.field.at],
    ['now (ISO Z)', at(new Date(now).toISOString()), B03.code.invalidInput, B03.field.at],
    ['now (ISO +13:00)', at(isoWithOffset(now)), B03.code.invalidInput, B03.field.at],
    ['an hour ago (ISO +13:00)', at(isoWithOffset(now - DATA.hourMs)), B03.code.invalidInput, B03.field.at],
    ['ISO without an offset', at(new Date(later).toISOString().slice(0, -1)), B03.code.invalidInput, B03.field.at],
    ['a date only', at('2099-01-01'), B03.code.invalidInput, B03.field.at],
    ['malformed text', at('tomorrow at noon'), B03.code.invalidInput, B03.field.at],
    ['an empty string', at(''), B03.code.invalidInput, B03.field.at],
    ['a nonexistent day (Feb 30)', at('2099-02-30T00:00:00Z'), B03.code.invalidInput, B03.field.at],
    ['a nonexistent month (13)', at('2099-13-01T00:00:00Z'), B03.code.invalidInput, B03.field.at],
    ['a nonexistent hour (25)', at('2099-01-01T25:00:00Z'), B03.code.invalidInput, B03.field.at],
    ['a fractional epoch ms', at(later + 0.5), B03.code.invalidInput, B03.field.at],
    // Not an instant at all: refused, field not pinned by the requirements.
    ['null', at(null), B03.code.invalidInput],
    ['a boolean', at(true), B03.code.invalidInput],
    ['missing at', { taskId: A.id, block: reasoned({ kind: B03.kind.time }) }, B03.code.invalidInput],
  ])
  await inputs([
    ['now + 1 ms (epoch ms)', now + 1, now + 1],
    ['now + 1 ms (ISO Z)', new Date(now + 1).toISOString(), now + 1],
    ['an hour ahead (ISO +13:00)', isoWithOffset(later), later],
    ['an hour ahead (ISO −05:30)', new Date(later - 5.5 * DATA.hourMs).toISOString().replace('Z', '-05:30'), later],
  ], (label, value, ms) => asksUnit(w, A, at(value), DATA.reason, { kind: B03.kind.time, at: ms }))
})

test('B03-7 DT shape, BVA needs: one {reason, hook} record with exactly one time or prerequisites hook of only its fields, 1 to 10 needs of 1 to 500 characters; no outer argument but taskId, block and expectedVersion', async (t) => {
  const { w, a, b, A } = await ownBoard(t)
  const hook = far(w)
  const args = (block) => ({ taskId: a, block })
  await refusedTable(w, A, [
    ['block missing', { taskId: a }, B03.code.invalidInput, B03.field.block],
    ['block null', args(null), B03.code.invalidInput, B03.field.block],
    ['block a string', args(DATA.reason), B03.code.invalidInput, B03.field.block],
    ['block an array', args([reasoned(hook)]), B03.code.invalidInput, B03.field.block],
    ['block a number', args(42), B03.code.invalidInput, B03.field.block],
    ['block with an extra key', args({ ...reasoned(hook), note: DATA.reason }), B03.code.invalidInput, B03.field.block],
    ['block with hooks beside hook', args({ ...reasoned(hook), hooks: [hook] }), B03.code.invalidInput, B03.field.block],
    ['hook missing', args({ reason: DATA.reason }), B03.code.invalidInput, B03.field.block],
    ['hook null', args(reasoned(null)), B03.code.invalidInput, B03.field.block],
    ['hook an empty array', args(reasoned([])), B03.code.invalidInput, B03.field.block],
    ['hook an array of one', args(reasoned([hook])), B03.code.invalidInput, B03.field.block],
    ['hook an array of two', args(reasoned([hook, needsHook()])), B03.code.invalidInput, B03.field.block],
    ['hook a string', args(reasoned(B03.kind.time)), B03.code.invalidInput, B03.field.block],
    ['userFeedback hook', args(reasoned({ kind: B03.kind.feedback, question: { question: 'fbtest b03 go?' } })), B03.code.invalidInput, B03.field.hook],
    ['an unknown kind', args(reasoned({ kind: 'timer', delayMs: DATA.minuteMs })), B03.code.invalidInput, B03.field.hook],
    ['no kind', args(reasoned({ at: hook.at })), B03.code.invalidInput, B03.field.hook],
    ['time with a dependency taskId', args(reasoned({ ...hook, taskId: b })), B03.code.invalidInput, B03.field.hook],
    ['dependency with a time at', args(reasoned({ ...dependencyHook(b), at: hook.at })), B03.code.invalidInput, B03.field.hook],
    ['dependency with a batch item', args(reasoned({ ...dependencyHook(b), item: 0 })), B03.code.invalidInput, B03.field.hook],
    ['dependency on several tasks', args(reasoned({ kind: B03.kind.dependency, taskIds: [b] })), B03.code.invalidInput, B03.field.hook],
    ['prerequisites with a time at', args(reasoned({ ...needsHook(), at: hook.at })), B03.code.invalidInput, B03.field.hook],
    ['prerequisites that name tasks', args(reasoned({ ...needsHook(), taskIds: [b] })), B03.code.invalidInput, B03.field.hook],
    ['no needs', args(reasoned({ kind: B03.kind.needs })), B03.code.invalidInput, B03.field.needs],
    ['needs a string', args(reasoned(needsHook(DATA.need))), B03.code.invalidInput, B03.field.needs],
    ['0 needs', args(reasoned(needsHook([]))), B03.code.invalidInput, B03.field.needs],
    ['11 needs', args(reasoned(needsHook(manyNeeds(B03.needs.max + 1)))), B03.code.invalidInput, B03.field.needs],
    ['an empty need', args(reasoned(needsHook([DATA.need, '']))), B03.code.invalidInput, B03.field.needs],
    ['a blank need', args(reasoned(needsHook([' \t ', DATA.need]))), B03.code.invalidInput, B03.field.needs],
    ['a need of 501 code points', args(reasoned(needsHook([DATA.astral.repeat(B03.needs.chars + 1)]))), B03.code.invalidInput, B03.field.needs],
    ['a need that is no text', args(reasoned(needsHook([42]))), B03.code.invalidInput, B03.field.needs],
    ['outer status blocked', { ...args(reasoned(hook)), status: STATUS.blocked }, B03.code.invalidInput, B03.field.status],
    ['outer id of A', { ...args(reasoned(hook)), id: a }, B03.code.invalidInput, 'id'],
    ['outer id of B', { ...args(reasoned(hook)), id: b }, B03.code.invalidInput, 'id'],
    ['outer note', { ...args(reasoned(hook)), note: DATA.reason }, B03.code.invalidInput, 'note'],
    ['outer hooks', { ...args(reasoned(hook)), hooks: [hook] }, B03.code.invalidInput, 'hooks'],
    // The lead: the existing guard's SELF_CLOSE_NOT_ALLOWED; docs/B01-8: an undeclared status is invalid-input. Either way on status.
    ['outer status done', { ...args(reasoned(hook)), status: STATUS.done }, [B03.code.selfClose, B03.code.invalidInput], B03.field.status],
    ['outer status dropped', { ...args(reasoned(hook)), status: STATUS.dropped }, [B03.code.selfClose, B03.code.invalidInput], B03.field.status],
    ['outer taskId of B', { taskId: b, block: reasoned(hook) }, B03.code.notOwned],
  ])
  await asksUnit(w, A, args(reasoned(hook)), DATA.reason, hook)
  const longest = DATA.astral.repeat(B03.needs.chars)
  await inputs([
    ['1 need of 1 code point', ['x']], ['10 needs', manyNeeds(B03.needs.max)], ['a need of 500 code points', [longest]],
  ], (label, needs) => asksUnit(w, A, args(reasoned(needsHook(needs))), DATA.reason, needsHook(needs)))
})

test('B03-8 DT dependency: A names no other task, whatever it is (invalid-input block.hook, with the hint to say what it needs); of the tasks its manager names for its needs each must exist, be unmet and close no cycle; a chain without A and an armed watching task are accepted', async (t) => {
  const { w, a, b, A, B } = await ownBoard(t)
  const done = await w.addOne('fbtest b03 done')
  await w.finish(done)
  const fired = await w.watching('fbtest b03 fired', HOOK_DEF.timer('fbtest b03 fired hook', DATA.minuteMs))
  await w.tick(DATA.minuteMs)
  assert.equal(w.task(fired).watch.state, WATCH_STATE.fired, 'precondition: the watch fired')
  const armed = await w.watching('fbtest b03 armed', HOOK_DEF.timer('fbtest b03 armed hook', DATA.hourMs))
  // C waits on B; B (re-blocked by main) waits on A: A → C is indirect, A → B direct.
  const c = await w.addOne('fbtest b03 C', { status: STATUS.blocked, block: BLOCK.dependency(b) })
  await w.ok({ id: b, status: STATUS.blocked, block: BLOCK.dependency(a) })
  // E waits on F (neither waits on A): no cycle.
  const f = await w.addOne('fbtest b03 F')
  const e = await w.addOne('fbtest b03 E', { status: STATUS.blocked, block: BLOCK.dependency(f) })
  const targets = [
    ['an unknown task', DATA.unknownTask, B03.code.invalidInput], ['a number', 42, B03.code.invalidInput], ['null', null, B03.code.invalidInput],
    ['empty', '', B03.code.invalidInput], ['a done task', done, B03.code.invalidInput], ['a fired watching task', fired, B03.code.invalidInput],
    ['itself', a, B03.code.cycle], ['B, which waits on A (direct cycle)', b, B03.code.cycle],
    ['C, which waits on B, which waits on A (indirect cycle)', c, B03.code.cycle],
  ]
  const taken = [['E (waits on F, not on A)', e], ['an armed watching task', armed]]
  await refusedTable(w, A, [...targets, ...taken].map(([label, target]) => (
    [label, { taskId: a, block: reasoned(dependencyHook(target)) }, B03.code.invalidInput, B03.field.hook])))
  assert.match((await A.block({ taskId: a, block: reasoned(dependencyHook(e)) })).hint, new RegExp(B03.kind.needs), 'the hint names the other way')

  const requestId = await asksUnit(w, A, { taskId: a, block: reasoned(needsHook()) }, DATA.reason, needsHook())
  await w.tick()
  await inputs(targets, async (label, target, code) => {
    const before = state(w)
    assertRefusal(await approval(w, a, requestId, [target]), code)
    assert.deepEqual(state(w), before, 'nothing written')
  })
  for (const [, target] of taken) await waitsUnit(w, A, reasoned(needsHook()), [target])
  // B's own need (B waits on A) met by C, which waits on B: a cycle through B.
  const through = await asksUnit(w, B, { taskId: b, block: reasoned(needsHook()) }, DATA.reason, needsHook())
  assertRefusal(await approval(w, b, through, [c]), B03.code.cycle)
})

test('B03-9 ST card state: stale expectedVersion, a closed card, a running work session and awaiting_review refuse; the read version, a second request and one of an unlocked card are accepted, and its approval writes a new block', async (t) => {
  const { w, a, b, A } = await ownBoard(t)
  const v = w.task(a).version
  const block = reasoned(far(w))
  await refusedTable(w, A, [
    ['expectedVersion v − 1', { taskId: a, block, expectedVersion: v - 1 }, B03.code.stale, B03.field.expectedVersion],
    ['expectedVersion v + 1', { taskId: a, block, expectedVersion: v + 1 }, B03.code.stale, B03.field.expectedVersion],
    // Not an integer version: refused, code and field not pinned by the requirements.
    ['expectedVersion fractional', { taskId: a, block, expectedVersion: v + 0.5 }, null],
  ])
  await asksUnit(w, A, { taskId: a, block, expectedVersion: v }, DATA.reason, block.hook)

  // A second request replaces the first; a wait for B, then one until a time that unlocks, asked again (no unlockedAt).
  await waitsUnit(w, A, reasoned(needsHook(), DATA.otherReason), [b])
  const soon = timeHook(w.now() + DATA.minuteMs)
  await waitsUnit(w, A, reasoned(soon))
  await w.tick(DATA.minuteMs)
  assert.ok(w.task(a).block.unlockedAt != null, 'precondition: unlocked: ' + json(w.task(a).block))
  await waitsUnit(w, A, reasoned(far(w), DATA.otherReason))

  const closed = []
  for (const status of [STATUS.done, STATUS.dropped]) {
    const id = await w.addOne('fbtest b03 ' + status)
    const port = await ownPort(w, id)
    await (status === STATUS.done ? w.finish(id) : w.ok({ id, status }))
    closed.push([status + ' card', port, B03.code.closed, B03.field.taskId])
  }
  const running = await w.addOne('fbtest b03 running')
  await w.attach(running, { state: SESSION_STATE.running })
  const review = await w.addOne('fbtest b03 review')
  const [runningPort, reviewPort] = [await ownPort(w, running), await ownPort(w, review)]
  await w.ok({ id: review, status: STATUS.awaitingReview, review: REVIEW })
  await inputs([
    ...closed,
    ['a running work session', runningPort, B03.code.stillRunning, undefined],
    ['awaiting_review', reviewPort, B03.code.notAllowed, undefined],
  ], (label, port, code, field) => refusedUnit(w, port, { taskId: port.id, block: reasoned(far(w)) }, code, field))
})

test('B03-10 ST resolution: a pending wait wakes nobody; the time passing, the target done and an armed watching target firing unlock the card in place', async (t) => {
  const { w, a, b, A } = await ownBoard(t)
  // What wakes main about A, and what wakes A's own Session.
  const entriesOfA = (from, lane) => [...w.wakes(from).flatMap((n) => WAKE.entryOf(n.text, a)), ...w.laneOf(a).slice(lane).filter((r) => r.wake).map((r) => r.key)]
  const resolvedBy = ({ resolution }) => [resolution?.taskIds ?? resolution?.taskId].flat()

  const at = w.now() + DATA.hourMs
  await waitsUnit(w, A, reasoned(timeHook(at)))
  let mark = [w.notices.length, w.laneOf(a).length]
  await w.stop()
  assert.deepEqual(entriesOfA(...mark), [], 'a pending time hook: no wake entry for A')
  assert.equal(w.task(a).block.unlockedAt ?? undefined, undefined, 'pending before its time')
  await w.tick(DATA.hourMs)
  const timed = w.task(a)
  assert.equal(timed.status, STATUS.blocked, 'unlocked in place')
  assert.ok(timed.block.unlockedAt >= at, 'unlocked at its time: ' + json(timed.block))
  assert.equal(timed.block.resolution?.kind, B03.kind.time, json(timed.block))

  await waitsUnit(w, A, reasoned(needsHook()), [b])
  mark = [w.notices.length, w.laneOf(a).length]
  await w.stop()
  assert.deepEqual(entriesOfA(...mark), [], 'a pending dependency: no wake entry for A')
  await w.finish(b)
  await w.tick()
  const met = w.task(a)
  assert.deepEqual([met.status, met.block.unlockedAt != null, met.block.resolution?.kind, resolvedBy(met.block)], [STATUS.blocked, true, B03.kind.dependency, [b]], json(met.block))

  const watching = await w.watching('fbtest b03 watch', HOOK_DEF.timer('fbtest b03 watch hook', DATA.hourMs))
  await waitsUnit(w, A, reasoned(needsHook()), [watching])
  await w.tick(DATA.hourMs)
  assert.equal(w.task(watching).watch.state, WATCH_STATE.fired, 'precondition: the watch fired')
  const fired = w.task(a)
  assert.deepEqual([fired.status, fired.block.unlockedAt != null, resolvedBy(fired.block)], [STATUS.blocked, true, [watching]], json(fired.block))
})

// --------------------------------------------------------------------- the owner's pending question (2026-12-18)

const feedbackBlock = () => ({ reason: DATA.feedback.reason, hook: { kind: B03.kind.feedback, question: { question: DATA.feedback.question, options: [{ label: DATA.feedback.option }] } } })
/** The owner's open question card for main's block on A (the board's feedback waiting source), or undefined. */
const openQuestion = async (tb) => (await tb.call('coreWaitingQuestions', { source: DATA.feedback.source })).find((c) => c.question?.question === DATA.feedback.question)

row(world, 'B03-11', 'owner question', 'ST: while main\'s userFeedback block on A is unanswered, A\'s own block (valid time or prerequisites, userFeedback, invalid) is OWNER_QUESTION_PENDING on taskId and writes nothing, the question stays open; once the owner answers, A may ask to wait, and its approval replaces main\'s block', async (tb) => {
  const a = await tb.addOne(FIXTURE.title('b03 A'))
  const b = await tb.addBlocked(FIXTURE.title('b03 B'))
  const s = { a, b, taskA: await taskSession(tb, a) }
  await tb.ok(TOOL.update, { id: a, status: STATUS.blocked, block: feedbackBlock() })
  const question = await openQuestion(tb)
  assert.ok(question, 'precondition: the owner\'s question for A is open')
  const future = isoWithOffset(Date.now() + DATA.hourMs)
  const pending = (label, args) => [label, s.taskA, { taskId: a, ...args }, B03.code.ownerQuestion, B03.field.taskId]
  await refusedRows(tb, s, [
    pending('a valid time hook', { block: { reason: DATA.reason, hook: timeHook(future) } }),
    pending('a valid prerequisites hook', { block: { reason: DATA.reason, hook: needsHook() } }),
    pending('a dependency hook', { block: { reason: DATA.reason, hook: dependencyHook(b) } }),
    pending('a valid hook at the read version', { block: { reason: DATA.reason, hook: timeHook(future) }, expectedVersion: (await tb.task(a)).version }),
    pending('a userFeedback hook', { block: feedbackBlock() }),
    pending('a whitespace reason', { block: { reason: ' \t ', hook: timeHook(future) } }),
    pending('a hook array', { block: { reason: DATA.reason, hook: [timeHook(future)] } }),
    pending('a past time', { block: { reason: DATA.reason, hook: timeHook(Date.now() - DATA.pastMs) } }),
    pending('itself as dependency', { block: { reason: DATA.reason, hook: dependencyHook(a) } }),
  ])
  const still = await openQuestion(tb)
  assert.deepEqual([still?.cardId, still?.question?.id], [question.cardId, question.question.id], 'the owner\'s question is still open and the same')

  await tb.call('coreWaitingAnswer', { source: DATA.feedback.source, cardId: still.cardId, questionId: still.question.id, selected: [DATA.feedback.option], custom: DATA.feedback.custom })
  await tb.taskWhen(a, (t) => t.status === STATUS.blocked && Boolean(t.block?.unlockedAt), 'the owner\'s answer unlocks main\'s block')
  const at = Date.now() + DATA.hourMs
  const out = await blockOwn(tb, s.taskA, { taskId: a, block: { reason: DATA.reason, hook: timeHook(isoWithOffset(at)) } })
  assert.ok(!out.threw, 'not refused: ' + json(out.threw))
  assertAnswer(out.value)
  assertAsked(out.value.task, out.value.requestId, DATA.reason, timeHook(at))
  await approve(tb, a, out.value.requestId)
  assertStoredBlock(await storedTask(tb, a), DATA.reason, timeHook(at))
})

row(world, 'B03-12', 'host wait', 'EP: a host-held waiting_for_owner block (an attached worker waiting on the owner) is not an owner question, but a waiting work session refuses A\'s request like a running one (SESSIONS_WAITING_FOR_OWNER, nothing written); once it is idle A asks, {ok, task, requestId} = its own read', async (tb) => {
  const a = await tb.addOne(FIXTURE.title('b03 A'))
  const s = { a, taskA: await taskSession(tb, a) }
  const waiting = await worker(tb, { pendingInteraction: true })
  await tb.attach(a, waiting, TARGET.a.targetId)
  await whenBlocked(tb, a, waiting)
  const args = { taskId: a, block: { reason: ' ' + DATA.reason + ' ', hook: timeHook(isoWithOffset(Date.now() + DATA.hourMs)) } }
  await refusedRows(tb, s, [['while it waits', s.taskA, args, B03.code.waitingForOwner, undefined]])
  await setWorker(tb, waiting, { pendingInteraction: false })
  await tb.taskWhen(a, (t) => t.status === STATUS.inProgress, 'the host wait is over')
  const out = await blockOwn(tb, s.taskA, args)
  assert.ok(!out.threw, 'not thrown: ' + json(out.threw))
  assertAnswer(out.value)
  assert.deepEqual(out.value.task, await readOwn(tb, s.taskA, a), 'the answer is the card taskboard_read_own shows')
  assertAsked(out.value.task, out.value.requestId, DATA.reason, timeHook(instant(args.block.hook.at)))
})

test('B03-13 DT check order: card lookup (stale, TASK_CLOSED), then OWNER_QUESTION_PENDING, then the block and its hook, then the status table; the entry guard before all', async (t) => {
  const { w, a, b, A } = await ownBoard(t)
  const hook = far(w)
  const feedback = feedbackBlock()
  await w.ok({ id: a, status: STATUS.blocked, block: feedback })
  const v = w.task(a).version
  const own = (block, extra = {}) => ({ taskId: a, block, ...extra })
  // A with main's question pending: [label, args, code, field].
  await refusedTable(w, A, [
    ['B\'s taskId (entry guard)', { taskId: b, block: reasoned(hook) }, B03.code.notOwned],
    ['an extra key (entry guard)', own(reasoned(hook), { note: DATA.reason }), B03.code.invalidInput, 'note'],
    ['stale before the question', own(reasoned(hook), { expectedVersion: v - 1 }), B03.code.stale, B03.field.expectedVersion],
    ['stale userFeedback before the question', own(feedback, { expectedVersion: v + 1 }), B03.code.stale, B03.field.expectedVersion],
    ['a valid time at the read version', own(reasoned(hook), { expectedVersion: v }), B03.code.ownerQuestion, B03.field.taskId],
    ['valid needs', own(reasoned(needsHook())), B03.code.ownerQuestion, B03.field.taskId],
    ['question before hook kind: dependency', own(reasoned(dependencyHook(b))), B03.code.ownerQuestion, B03.field.taskId],
    ['question before hook kind: userFeedback', own(feedback), B03.code.ownerQuestion, B03.field.taskId],
    ['question before hook kind: unknown kind', own(reasoned({ kind: 'timer', delayMs: DATA.minuteMs })), B03.code.ownerQuestion, B03.field.taskId],
    ['question before shape: block missing', { taskId: a }, B03.code.ownerQuestion, B03.field.taskId],
    ['question before shape: hook array', own(reasoned([hook])), B03.code.ownerQuestion, B03.field.taskId],
    ['question before reason: blank', own(reasoned(hook, ' ')), B03.code.ownerQuestion, B03.field.taskId],
    ['question before time: past', own(reasoned(timeHook(w.now() - 1))), B03.code.ownerQuestion, B03.field.taskId],
    ['question before needs: none', own(reasoned(needsHook([]))), B03.code.ownerQuestion, B03.field.taskId],
  ])

  // No question pending: card lookup → the block and its hook → status table.
  const fresh = await w.addOne('fbtest b03 fresh')
  const closed = await w.addOne('fbtest b03 closed')
  const running = await w.addOne('fbtest b03 running')
  const review = await w.addOne('fbtest b03 review')
  const ports = new Map()
  for (const id of [fresh, closed, running, review]) ports.set(id, await ownPort(w, id))
  await w.finish(closed)
  await w.attach(running, { state: SESSION_STATE.running })
  await w.ok({ id: review, status: STATUS.awaitingReview, review: REVIEW })
  await inputs([
    ['userFeedback with a stale version → stale', fresh, feedback, { expectedVersion: w.task(fresh).version + 1 }, B03.code.stale, B03.field.expectedVersion],
    ['userFeedback on a closed card → TASK_CLOSED', closed, feedback, {}, B03.code.closed, B03.field.taskId],
    ['unknown kind on a closed card → TASK_CLOSED', closed, reasoned({ kind: 'timer' }), {}, B03.code.closed, B03.field.taskId],
    ['userFeedback with a running session → block.hook', running, feedback, {}, B03.code.invalidInput, B03.field.hook],
    ['valid hook with a running session → status table', running, reasoned(hook), {}, B03.code.stillRunning, undefined],
    ['userFeedback on awaiting_review → block.hook', review, feedback, {}, B03.code.invalidInput, B03.field.hook],
    ['unknown kind on awaiting_review → block.hook', review, reasoned({ kind: 'timer' }), {}, B03.code.invalidInput, B03.field.hook],
    ['valid hook on awaiting_review → status table', review, reasoned(hook), {}, B03.code.notAllowed, undefined],
    ['a blank reason with a running session → block.reason', running, reasoned(hook, ' '), {}, B03.code.invalidInput, B03.field.reason],
    ['a past time with a running session → block.hook.at', running, reasoned(timeHook(w.now() - 1)), {}, B03.code.invalidInput, B03.field.at],
    ['no needs on awaiting_review → block.hook.needs', review, reasoned(needsHook([])), {}, B03.code.invalidInput, B03.field.needs],
    ['valid needs on awaiting_review → status table', review, reasoned(needsHook()), {}, B03.code.notAllowed, undefined],
  ], (label, id, block, extra, code, field) => refusedUnit(w, ports.get(id), { taskId: id, block, ...extra }, code, field))
})
