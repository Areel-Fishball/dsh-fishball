// System rows of the board (C §3, §3.1, §4): tool scope, attach and its refusals (R3-P1-3), the host-derived in_progress
// and its locks, release, the owner's zone, the withdrawn routes and the guide. Status table: status-table.
import assert from 'node:assert/strict'
import { until } from 'fishball-test-helpers/wait'
import { WORK_BRIEF, withBrief } from './work-brief.mjs'
import { APPROVE, AUTHORED, BOARD_EXTRA_KEYS, CODE, FIXTURE, INITIAL, INVENTORY, KIND, NTW, OWNER, RETIRED_STATUS, ROUTE, ROUTINE, RUN_ROWS, SESSION_STATE, STATUS, TARGET, TOOL, TOOLS, UNDER_LOCK, WAIT, WITHDRAWN } from './system/constants.mjs'
import { inputs, letGo, listPage, refused, refusedWith, row, sessionOf, setWorker, statusChange, worker } from './system/cases.mjs'
import { unchanged } from './system/owner.mjs'
import { connected, failed, json, sharedWorld } from './system/world.mjs'

const world = sharedWorld('tb-board')
const READ_KEYS = Object.freeze(['memos', 'ok', 'paused', 'revision', 'targets', 'tasks', 'timeZone'])
/** v4 §3: every initial status but in_progress and blocked (the removed todo included, and a non-status). */
const NOT_INITIAL = Object.freeze([RETIRED_STATUS.todo, STATUS.watching, STATUS.awaitingReview, STATUS.done, STATUS.dropped, 'fbtest-status'])
const sameRevision = async (tb, before) => assert.equal((await tb.read()).revision, before, 'a refused write changes no revision')
const stateIs = (sessionId, state) => (t) => sessionOf(t, sessionId)?.state === state
const sorted = (list) => [...list].sort()
const add = (tb, label) => tb.addOne(FIXTURE.title(label))
const pickFacts = (t) => [t.status, t.version, t.sessions]
/** ST31: a session lock refuses every manual change but dropped with `code` (allowed [dropped]), naming `running`. */
async function assertLocked(tb, id, code, targets, running) {
  await inputs(targets.map((to) => ['→ ' + to, to]), async (label, to) => {
    const out = await tb.tool(TOOL.update, statusChange(id, to))
    refused(out, code, { taskId: id, from: STATUS.inProgress, to })
    assert.deepEqual(sorted(out.allowed), sorted(UNDER_LOCK), 'allowed')
    if (running !== undefined) assert.deepEqual((out.sessions ?? []).map((x) => x.sessionId), [running])
  })
}

row(world, 'TBS-EP-01', 'scope', '(updated, TBP3) the board tools, taskboard_project, taskboard_procedure and taskboard_step included, are visible in the Fishball manager\'s scope and in no other DSH session', async (tb) => {
  for (const [sessionId, visible] of [[tb.manager, true], [await tb.session(), false]]) assert.deepEqual(await tb.call('visibleTools', { sessionId, names: TOOLS }), Object.fromEntries(TOOLS.map((n) => [n, visible])))
})
row(world, 'TBS-EP-02', 'read', '(updated, TBP3) taskboard_read answers the contract members; GET board adds updater, defaultProjectId, projects, home and procedures; neither has a reviews list; without a routine wake.reason equals wake.state', async (tb) => {
  const id = await add(tb, 'plain')
  const [read, board] = [await tb.read(), await tb.board()]
  for (const key of READ_KEYS) assert.ok(Object.hasOwn(read, key), 'read has ' + key)
  for (const key of [...READ_KEYS, ...BOARD_EXTRA_KEYS]) assert.ok(Object.hasOwn(board, key), 'GET board has ' + key)
  for (const view of [read, board]) assert.ok(!Object.hasOwn(view, WITHDRAWN.readKey), 'no review queue (e72c10de)')
  const { wake } = read.tasks.find((t) => t.id === id)
  assert.equal(wake?.reason, wake?.state, json(wake))
})
/** v4 §3: a whole-batch refusal of taskboard_add writes no revision and creates none of the batch. */
async function refusedAdd(tb, tasks, check) {
  const before = await tb.read()
  const out = await tb.tool(TOOL.add, { tasks })
  check(out)
  await sameRevision(tb, before.revision)
  const titles = new Set(tasks.map((t) => t.title))
  assert.deepEqual((await tb.read()).tasks.filter((t) => titles.has(t.title)), [], 'no task of the batch was created')
}
const initialRefusal = (out, code, i, to) => {
  refusedWith(out, code, INITIAL.status(i))
  assert.deepEqual([out.from, out.to, out.allowed], [null, to, INITIAL.allowed], json(out))
  assert.ok(typeof out.hint === 'string' && out.hint.trim() !== '', 'a hint: ' + json(out))
}
const item = (label, extra = {}) => ({ ...WORK_BRIEF, title: FIXTURE.title(label), status: STATUS.inProgress, ...extra })
row(world, 'TBS-EP-03', 'initial status', 'v4 §3: taskboard_add without status is INITIAL_STATUS_REQUIRED (field tasks[i].status, from / to null, allowed [in_progress, blocked], a hint); with ' + NOT_INITIAL.join(' / ') + ' INITIAL_STATUS_NOT_ALLOWED (to the value); a bad later item refuses the whole batch; nothing is written', async (tb) => {
  await refusedAdd(tb, [{ ...WORK_BRIEF, title: FIXTURE.title('no status') }], (out) => initialRefusal(out, CODE.initialRequired, 0, null))
  await inputs(NOT_INITIAL.map((status) => [status]), (status) => refusedAdd(tb, [{ ...WORK_BRIEF, title: FIXTURE.title('initial ' + status), status }], (out) => initialRefusal(out, CODE.initialNotAllowed, 0, status)))
  await refusedAdd(tb, [item('batch ok'), { ...WORK_BRIEF, title: FIXTURE.title('batch todo'), status: RETIRED_STATUS.todo }], (out) => initialRefusal(out, CODE.initialNotAllowed, 1, RETIRED_STATUS.todo))
  await refusedAdd(tb, [item('batch ok'), item('batch ok 2'), { ...WORK_BRIEF, title: FIXTURE.title('batch none') }], (out) => initialRefusal(out, CODE.initialRequired, 2, null))
})
/** v4 §3 decision table: status × block (× hook) × kind of one item, [label, item fields, code, field] (refusals only). */
const ADD_REFUSALS = Object.freeze([
  ['blocked without block', { status: STATUS.blocked }, CODE.invalidInput, INITIAL.block(0)],
  ['in_progress with a block', { status: STATUS.inProgress, block: AUTHORED.block }, CODE.invalidInput, INITIAL.block(0)],
  ['blocked with a time hook whose at is not an instant', { status: STATUS.blocked, block: { reason: 'fbtest', hook: { kind: 'time', at: 'fbtest-not-a-time' } } }, CODE.invalidInput, INITIAL.block(0) + '.hook.at'],
  // Updated, A01: taskboard_add creates watching cards (status watching only, no block).
  ['kind watching (in_progress)', { status: STATUS.inProgress, kind: KIND.watching, watch: { prompt: 'fbtest look' } }, CODE.initialNotAllowed, INITIAL.status(0)],
  ['kind watching (status watching with a block)', { status: STATUS.watching, block: AUTHORED.block, kind: KIND.watching, watch: { prompt: 'fbtest look' } }, CODE.invalidInput, INITIAL.block(0)],
])
row(world, 'TBS-DT-03', 'add decision table', 'v4 §3: ' + ADD_REFUSALS.map(([label, , code, field]) => label + ' → ' + code + ' ' + field).join('; ') + '; nothing is written. Accepted: in_progress (kind omitted or "work") and blocked with block {reason, hook}, each kind work at version 1, the blocked one carrying its block', async (tb) => {
  await inputs(ADD_REFUSALS, (label, fields, code, field) => refusedAdd(tb, [withBrief({ title: FIXTURE.title(label), ...fields })], (out) => {
    refusedWith(out, code, field)
  }))
  const { created } = await tb.ok(TOOL.add, { tasks: [item('accepted plain'), item('accepted work', { kind: KIND.work }), { ...WORK_BRIEF, title: FIXTURE.title('accepted blocked'), status: STATUS.blocked, block: AUTHORED.block }] })
  const tasks = await Promise.all(created.map((c) => tb.task(c.id)))
  assert.deepEqual(tasks.map((t) => [t.kind, t.status, t.version]), [[KIND.work, STATUS.inProgress, 1], [KIND.work, STATUS.inProgress, 1], [KIND.work, STATUS.blocked, 1]], json(tasks))
  assert.deepEqual([tasks[2].block?.reason, tasks[2].block?.hook?.kind], [AUTHORED.block.reason, AUTHORED.block.hook.kind], 'the block as given: ' + json(tasks[2].block))
  assert.equal(tasks[0].block, undefined)
})
/** v4 §3 batch-local dependency: item k of item i; BVA around "earlier" (k = i - 1 accepted; k = i, i + 1, -1 refused). */
const dependsOn = (label, k) => ({ ...WORK_BRIEF, title: FIXTURE.title(label), status: STATUS.blocked, block: { reason: 'fbtest after ' + k, hook: { kind: 'dependency', item: k } } })
row(world, 'TBS-DT-04', 'batch dependency', 'v4 §3: a chain M0 in_progress, M1–M3 blocked on {kind: "dependency", item: i - 1} in one call creates four tasks with each hook stored as hook.taskId = the previous item\'s new id (no item key); item = its own index, a later index or -1 refuses the whole batch invalid-input "tasks[i].block.hook.item"', async (tb) => {
  const { created } = await tb.ok(TOOL.add, { tasks: [item('M0'), ...[1, 2, 3].map((i) => dependsOn('M' + i, i - 1))] })
  const ids = created.map((c) => c.id)
  for (const i of [1, 2, 3]) {
    const t = await tb.task(ids[i])
    assert.deepEqual([t.status, t.block?.hook?.kind, t.block?.hook?.taskId, Object.hasOwn(t.block?.hook ?? {}, 'item')], [STATUS.blocked, 'dependency', ids[i - 1], false], 'M' + i + ': ' + json(t.block))
  }
  await inputs([['own index', 1], ['a later index', 2], ['-1', -1]], (label, k) => refusedAdd(tb, [item('chain head'), dependsOn('chain ' + label, k), item('chain tail')], (out) => refusedWith(out, CODE.invalidInput, INITIAL.item(1))))
})

row(world, 'TBS-UC-01', 'attach', '(updated, v4: no rule 3) a verified attach of an idle session records the binding, in one revision, and never changes the status by itself: an in_progress task stays in_progress, a blocked one (pending hook) stays blocked', async (tb) => {
  const [id, s] = [await add(tb, 'attach'), await worker(tb)]
  const before = (await tb.read()).revision
  const out = await tb.attach(id, s, TARGET.a.targetId)
  const task = await tb.task(id)
  assert.deepEqual([(await tb.read()).revision, task.status, typeof out.bindingId], [before + 1, STATUS.inProgress, 'string'], json(out))
  const entry = sessionOf(task, s)
  assert.deepEqual([entry?.bindingId, entry?.targetId, entry?.endpointEpoch, entry?.state], [out.bindingId, TARGET.a.targetId, TARGET.a.endpointEpoch, SESSION_STATE.idle])
  const blocked = await tb.addBlocked(FIXTURE.title('attach blocked'))
  await tb.attach(blocked, await worker(tb), TARGET.a.targetId)
  assert.equal((await tb.task(blocked)).status, STATUS.blocked)
})
row(world, 'TBS-EP-08', 'unassigned sessions', 'a managed session no task holds is listed on the board with all that opens it on its own page: target, endpoint epoch, id, title and state; attached to a task it is listed no more', async (tb) => {
  const [id, s] = [await add(tb, 'unassigned'), await worker(tb, { running: true })]
  const listedOf = async () => (await tb.board()).unassigned.filter((item) => item.sessionId === s)
  // The board hears of a target's sessions a moment after they change.
  const rowsWhen = async (count) => { await until(async () => (await listedOf()).length === count, WAIT.untilMs, WAIT.pollMs); return listedOf() }
  const listed = [{ targetId: TARGET.a.targetId, endpointEpoch: TARGET.a.endpointEpoch, sessionId: s, title: FIXTURE.remoteTitle, state: SESSION_STATE.running }]
  assert.deepEqual(await rowsWhen(1), listed)
  await tb.attach(id, s, TARGET.a.targetId)
  assert.deepEqual(await rowsWhen(0), [], 'attached')
})
row(world, 'TBS-UC-02', 'one binding', 'attaching an active pair again is a no-op (same bindingId, the task unchanged); another task\'s claim of the session is refused SESSION_ALREADY_BOUND (that task stays in_progress without it, no revision); once its DSH no longer lists the session it is released: the binding closes and the status stays', async (tb) => {
  const [a, b] = [await add(tb, 'first claim'), await add(tb, 'second claim')]
  const s = await worker(tb)
  const first = await tb.attach(a, s, TARGET.a.targetId)
  const before = await tb.task(a)
  assert.equal((await tb.attach(a, s, TARGET.a.targetId)).bindingId, first.bindingId, 'the retry keeps the binding')
  assert.deepEqual(pickFacts(await tb.task(a)), pickFacts(before))
  const revision = (await tb.read()).revision
  refusedWith(await tb.tryAttach(b, s), CODE.alreadyBound, 'sessionId')
  assert.deepEqual([(await tb.task(b)).status, (await tb.task(b)).sessions], [STATUS.inProgress, []], 'the rival claim is atomic')
  await sameRevision(tb, revision)
  assert.equal((await letGo(tb, a, s)).status, STATUS.inProgress)
})
const REFUSED_ATTACH = Object.freeze([
  ['an unlisted session', null, () => FIXTURE.remoteSession(), TARGET.a.targetId, CODE.notManaged],
  ['a target that is not connected', [connected(TARGET.a), failed(TARGET.b)], (s) => s, TARGET.b.targetId, CODE.targetUnavailable],
])
row(world, 'TBS-EP-04', 'refused attach', 'attach of ' + REFUSED_ATTACH.map(([label, , , , code]) => label + ' is refused ' + code).join('; ') + ': no binding, the task stays in_progress, no revision', async (tb) => {
  await inputs(REFUSED_ATTACH, async (label, targets, session, target, code) => {
    const id = await add(tb, 'refused attach')
    const s = await worker(tb)
    if (targets) await tb.call('coreTargets', { targets })
    const before = (await tb.read()).revision
    refusedWith(await tb.tryAttach(id, session(s), target), code)
    assert.deepEqual([(await tb.task(id)).status, (await tb.task(id)).sessions], [STATUS.inProgress, []])
    await sameRevision(tb, before)
  })
})

// R3-P1-3 (C §2 "Session state"): only a fresh read proves a session is managed here; left out of a shorter list it is
// not managed, left out of a full page it is unverifiable. BVA at the page size: [label, sessions listed, the refusal].
const OMITTED = Object.freeze([
  ['99 listed (a complete list)', INVENTORY.pageLimit - 1, CODE.notManaged],
  ['100 listed (a full page)', INVENTORY.pageLimit, CODE.targetUnavailable],
])
row(world, 'R3-P1-3:', 'attach', 'a session seen idle by a verified read, then left out of ' + OMITTED.map(([label, , code]) => label + ': ' + code).join('; ') + ' (field sessionId); no binding, the task stays in_progress, no revision', async (tb) => {
  await inputs(OMITTED, async (label, count, code) => {
    const id = await add(tb, 'stale inventory attach')
    const [s, beside] = [await worker(tb), await worker(tb)]
    await tb.attach(await add(tb, 'stale inventory beside'), beside, TARGET.a.targetId)
    const seen = (await tb.read()).unassigned.find((u) => u.sessionId === s)
    assert.equal(seen?.state, SESSION_STATE.idle, 'precondition: seen idle')
    const page = await listPage(tb, count, [beside])
    try {
      const revision = (await tb.read()).revision
      refusedWith(await tb.tryAttach(id, s), code, 'sessionId')
      assert.deepEqual([(await tb.task(id)).status, (await tb.task(id)).sessions, (await tb.read()).revision], [STATUS.inProgress, [], revision])
    } finally { await page.restore() }
  })
})
row(world, 'R3-P1-3:', 'review, 100 listed (a full page)', 'an attached idle session left out of a full page reads unknown after a fresh read, so filing the review is refused SESSION_STATE_UNKNOWN; nothing changes', async (tb) => {
  const [id, s] = [await add(tb, 'stale inventory review'), await worker(tb)]
  await tb.attach(id, s, TARGET.a.targetId)
  const page = await listPage(tb, INVENTORY.pageLimit)
  try {
    await tb.attach(await add(tb, 'stale inventory fresh read'), page.ids[0], TARGET.a.targetId)
    const [before, revision] = [await tb.task(id), (await tb.read()).revision]
    assert.equal(sessionOf(before, s)?.state, SESSION_STATE.unknown, 'not verified idle by the old read (a fresh read saw the page)')
    refused(await tb.tool(TOOL.update, statusChange(id, STATUS.awaitingReview)), CODE.stateUnknown, { taskId: id, from: STATUS.inProgress, to: STATUS.awaitingReview })
    assert.deepEqual([(await tb.task(id)).version, (await tb.read()).revision], [before.version, revision], 'nothing changes')
  } finally { await page.restore() }
})

row(world, 'TBS-ST-02', 'running lock', '(updated, ST31) another session attached to a blocked task records the binding only (still blocked); when it runs it forces the task in_progress, and while it runs every manual change but dropped, done included, is SESSIONS_STILL_RUNNING naming it (allowed [dropped]); stopped, the task stays in_progress and may leave; status "todo" is invalid-input (v4)', async (tb) => {
  const id = await add(tb, 'running')
  await tb.attach(id, await worker(tb), TARGET.a.targetId)
  await tb.ok(TOOL.update, statusChange(id, STATUS.blocked))
  const s = await worker(tb)
  await tb.attach(id, s, TARGET.a.targetId)
  assert.equal((await tb.task(id)).status, STATUS.blocked)
  await setWorker(tb, s, { running: true })
  await tb.taskWhen(id, (t) => t.status === STATUS.inProgress && stateIs(s, SESSION_STATE.running)(t), 'running forces in_progress')
  await assertLocked(tb, id, CODE.stillRunning, [STATUS.blocked, STATUS.awaitingReview, STATUS.watching, STATUS.done], s)
  await setWorker(tb, s, { running: false })
  const idle = await tb.taskWhen(id, stateIs(s, SESSION_STATE.idle), 'the session is idle again')
  assert.equal(idle.status, STATUS.inProgress, 'stopping never rewinds the status')
  refusedWith(await tb.tool(TOOL.update, { id, status: RETIRED_STATUS.todo }), CODE.invalidInput, 'status')
  assert.equal((await tb.finish(id)).task.status, STATUS.done)
})
row(world, 'TBS-DT-02', 'running by subagents', 'RUN: ' + RUN_ROWS.map((r) => r.label + ' → ' + r.state).join('; ') + ': taskboard_read reports that state; the in_progress task stays in_progress either way (v4: attach never starts a task)', async (tb) => {
  await inputs(RUN_ROWS.map((r) => [r.label, r]), async (label, r) => {
    const id = await add(tb, 'run state')
    const s = await worker(tb, { running: r.running, runningSubagents: r.runningSubagents })
    await tb.attach(id, s, TARGET.a.targetId)
    assert.equal((await tb.taskWhen(id, stateIs(s, r.state), 'read reports ' + r.state)).status, STATUS.inProgress, 'in_progress')
  })
})
row(world, 'TBS-ST-03', 'unknown lock', 'a disconnected target makes the session unknown: every manual change but dropped, done included, is SESSION_STATE_UNKNOWN (allowed [dropped]), nothing switches; once its DSH is back and no longer lists the session it may leave', async (tb) => {
  const [id, s] = [await add(tb, 'unknown'), await worker(tb)]
  await tb.attach(id, s, TARGET.a.targetId)
  await tb.call('coreTargets', { targets: [failed(TARGET.a)] })
  assert.equal((await tb.taskWhen(id, stateIs(s, SESSION_STATE.unknown), 'the session is unknown')).status, STATUS.inProgress)
  await assertLocked(tb, id, CODE.stateUnknown, [STATUS.blocked, STATUS.watching, STATUS.done])
  await tb.call('coreTargets', { targets: [connected(TARGET.a)] })
  await letGo(tb, id, s)
  assert.equal((await tb.ok(TOOL.update, statusChange(id, STATUS.blocked))).task.status, STATUS.blocked)
})
row(world, 'TBS-ST-06', 'direct', '(updated, ST31) Fishball\'s in_progress → awaiting_review / blocked with an idle session applies at once (the revision rises, the task\'s version once); the read and the board agree on the review card', async (tb) => {
  await inputs([[STATUS.awaitingReview], [STATUS.blocked]], async (status) => {
    const id = await add(tb, 'direct ' + status)
    await tb.attach(id, await worker(tb), TARGET.a.targetId)
    const [before, version] = [(await tb.read()).revision, (await tb.task(id)).version]
    const out = await tb.ok(TOOL.update, statusChange(id, status))
    assert.deepEqual([out.revision > before, out.task?.status, (await tb.task(id)).version], [true, status, version + 1], json(out))
    for (const view of [await tb.read(), await tb.board()]) {
      const card = view.tasks.find((t) => t.id === id).review
      if (status === STATUS.blocked) { assert.equal(card, undefined); continue }
      assert.ok(card?.id, 'the review is addressable')
      assert.deepEqual([card.whatToReview, card.howToVerify], [AUTHORED.review.whatToReview, AUTHORED.review.howToVerify])
    }
  })
})

row(world, 'TBS-EP-06', 'tz', 'GET board?tz=<valid IANA> stores the owner\'s zone; an invalid one is not stored', async (tb) => {
  assert.equal((await tb.board('?' + ROUTE.tzParam + '=' + encodeURIComponent(FIXTURE.tz))).timeZone, FIXTURE.tz)
  await tb.get(ROUTE.board + '?' + ROUTE.tzParam + '=' + encodeURIComponent(FIXTURE.badTz))
  assert.equal((await tb.board()).timeZone, FIXTURE.tz)
})
row(world, 'TBO-EP-21', 'withdrawn routes', 'the withdrawn whole-board save (a legal in_progress → dropped), routine route (a valid daily routine) and review route (a confirm) answer non-2xx and change nothing', async (tb) => {
  const id = await add(tb, 'withdrawn')
  const before = await tb.read()
  const { version, title } = before.tasks.find((t) => t.id === id)
  await inputs([
    ['POST board', ROUTE.board, { baseRevision: before.revision, tasks: [{ id, title, status: STATUS.dropped }], memos: [] }],
    ['POST routine', ROUTE.routine, { taskId: id, expectedVersion: version, routine: { maxWakesPerDay: ROUTINE.oneADay, unlimited: true } }],
    ['POST review', WITHDRAWN.reviewRoute, { reviewId: WITHDRAWN.reviewId, decision: WITHDRAWN.decision }],
  ], async (label, route, body) => {
    const r = await tb.post(route, body)
    assert.ok(!ROUTE.success(r.status), 'not a write: ' + r.status + ' ' + r.text)
    await unchanged(tb, before, id)
  })
  assert.equal((await tb.task(id)).routine ?? null, null, 'no routine set')
})
const sectionOf = async (tb, sessionId) => (await tb.call('promptSections', { sessionId })).find((s) => s.name === OWNER.guideSection)
row(world, 'TBO-EP-31', 'guide', '(updated, v4) only the manager\'s system prompt has the "fishball-taskboard" section: it names taskboard_read, quotes, id and title, drop and reopen; holds the Approve line verbatim; says "' + NTW.guide.persistent + '…"; names ' + NTW.guide.names.map(([what]) => what).join(' and ') + '; the v3.2 todo lines are gone', async (tb) => {
  const text = (await sectionOf(tb, tb.manager))?.text ?? ''
  assert.deepEqual(OWNER.guide.filter(([, pattern]) => !pattern.test(text)).map(([what]) => what), [], 'the guide: ' + text)
  assert.ok(text.split('\n').some((l) => l.trim() === APPROVE.guideLine), 'the Approve line')
  assert.ok(text.includes(NTW.guide.persistent), 'the line "' + NTW.guide.persistent + '"')
  assert.deepEqual(NTW.guide.names.filter(([, pattern]) => !pattern.test(text)).map(([what]) => what), [], 'the v4 guide: ' + text)
  for (const line of NTW.guide.gone) assert.ok(!text.includes(line), 'no old line "' + line + '"')
  assert.equal(await sectionOf(tb, await tb.session()), undefined, 'another session has no such section')
})