/**
 * One task's own card on main's board (`fishballTaskboardView.openTask`; DESIGN §45.4), from the requirement alone: the page's search
 * opens a closed task there, for the board lists none any more. It shows the one task's card with its details open (last report, note,
 * and Reopen for a closed task); Back leads to the board as it was; an unknown task shows nothing broken. The card's own controls in
 * detail: view/owner-action-cases.mjs, view/card-cases.mjs, u12- and u13-report-*; the sidebar's part (which board opens): taskboard-entry-sidebar.
 * Techniques: EP (the task's status), BVA (what it has to show), DT (where the board is when asked), ST (Back, asked again, reopened, gone).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { textOf } from 'fishball-test-helpers/react-shim'
import { AP, DIR, DISCLOSE, FIXTURE, HARNESS, HOOK, Q, V3, V4 } from './view/constants.mjs'
import { P, actionIn, crumbs, current, detailsToggle, id, inputOf, norm, onHome, openCard, ownBy, rowOf, sectionToggle, show } from './view/board-readers.mjs'
import { board, boardTab, project, session, task } from './view/page.mjs'

const REPORT = 'data-fishball-report'
/** What a card has to show. */
const FACTS = Object.freeze({ note: 'fbtest card note', latestReport: Object.freeze({ text: 'fbtest card report', at: 1 }), sessions: Object.freeze([session('session-fbtest-card-111111')]) })
const LAB = project('p_fbtest_card', 'Card lab')
const [ONE, TWO, ACTIVE, STUCK, UNKNOWN] = [1, 2, 3, 4, 9]
const ORIGIN = Object.freeze({ project: LAB })
const inLab = (n, more) => task(n, { ...ORIGIN, ...more })
/** The lab's tasks: two closed, two open. */
const labTasks = () => [inLab(ONE, { status: 'done', ...FACTS }), inLab(TWO, { status: 'dropped', note: 'fbtest other note' }), inLab(ACTIVE), inLab(STUCK, { status: 'blocked' })]
const LISTED = [ACTIVE, STUCK].map(id)

async function onLab(c, { open = LAB.id, tasks = labTasks() } = {}) {
  const tab = await boardTab(c, { open: null })
  await tab.deliver(board(tasks, [LAB]))
  if (open !== null) await tab.openProject(open)
  return tab
}
const listed = (tab) => tab.byAttr(Q.hook.task).map((row) => row.props[Q.hook.task])
const back = (tab) => tab.press(tab.action(DIR.action.back)[0], 'Back')
const detailsOf = (row) => ownBy(row, DISCLOSE.hook.details)[0]
/** What `row`'s open details show: [note, report, session rows]. */
const factsOf = (row) => { const region = detailsOf(row); const text = region ? norm(textOf(region)) : ''; return [text.includes(FACTS.note), ownBy(row, REPORT).map((n) => norm(textOf(n)).includes(FACTS.latestReport.text)), ownBy(row, Q.hook.sessionRow).length] }
const ALL_FACTS = Object.freeze([true, Object.freeze([true]), FACTS.sessions.length])
function assertClean(tab, label) {
  assert.deepEqual([tab.world.errors, tab.world.failedFibers, tab.lines(Q.role.alert)], [[], [], []], label + ': no page error, failed fiber or alert')
}

// ================================================================ the card by the task's status (EP)
for (const [label, status, more] of [['done', 'done', {}], ['dropped', 'dropped', {}], ['a dropped watch', 'dropped', { kind: V4.kind.watching }]]) {
  caseTest('TBTC-EP-01', label, 'the own card of a closed task (' + label + ') is alone on the screen, headed by its title, its details open with its last report, its note and its sessions; it offers Reopen, neither Drop nor Approve', async (c) => {
    const tab = await onLab(c, { tasks: [inLab(ONE, { status, ...FACTS, ...more }), inLab(ACTIVE)] })
    const row = await openCard(tab, ONE)
    assert.equal(current(tab), FIXTURE.title(ONE))
    assert.equal(row.props[Q.hook.status], status)
    assert.equal(String(detailsToggle(row)?.props[DISCLOSE.hook.expanded]), 'true', 'its details are open')
    assert.deepEqual(factsOf(row), ALL_FACTS, 'note, report, sessions')
    assert.deepEqual([Q.action.reopen, Q.action.drop, AP.action].map((name) => actionIn(row, name).length), [1, 0, 0])
    assertClean(tab, label)
  })
}
for (const [status, controls] of [['in_progress', [Q.action.drop]], ['blocked', [Q.action.drop]], ['awaiting_review', [Q.action.drop, AP.action]], ['watching', [Q.action.drop]]]) {
  caseTest('TBTC-EP-02', status, 'the own card of an open task (' + status + ') is alone on the screen with its report and note, and the controls its section gives it (' + controls.join(', ') + '), no Reopen', async (c) => {
    const tab = await onLab(c, { tasks: [inLab(ONE, { status, ...FACTS }), inLab(TWO)] })
    const row = await openCard(tab, ONE)
    const text = norm(textOf(row))
    assert.ok(text.includes(FACTS.note) && text.includes(FACTS.latestReport.text), text)
    assert.deepEqual([Q.action.drop, AP.action, Q.action.reopen].filter((name) => actionIn(row, name).length > 0), controls)
    assertClean(tab, status)
  })
}

// ================================================================ what a closed task has to show (BVA: nothing, one fact, all are EP-01's)
const NOTHING = Object.freeze([false, Object.freeze([]), 0])
for (const [label, more, facts] of [
  ['nothing', {}, NOTHING], ['a note alone', { note: FACTS.note }, [true, [], 0]],
  ['a report alone', { latestReport: FACTS.latestReport }, [false, [true], 0]], ['a session alone', { sessions: FACTS.sessions }, [false, [], 1]],
]) {
  caseTest('TBTC-BVA-01', label, 'a done task with ' + label + ': its card shows exactly that, with Reopen' + (facts === NOTHING ? ', and no details' : ', in open details'), async (c) => {
    const tab = await onLab(c, { tasks: [inLab(ONE, { status: 'done', ...more })] })
    const row = await openCard(tab, ONE)
    assert.deepEqual([Boolean(detailsOf(row)), Boolean(detailsToggle(row)), factsOf(row), actionIn(row, Q.action.reopen).length], [facts !== NOTHING, facts !== NOTHING, facts, 1])
    assertClean(tab, label)
  })
}

// ================================================================ from the board and back to it (ST)
caseTest('TBTC-ST-01', 'back to its Project', 'on the task\'s Project page with one section closed by the owner: the card, then Back: the same page, the same tasks, that section still closed; again by the Project\'s crumb', async (c) => {
  const tab = await onLab(c)
  const sections = () => ['in_progress', 'blocked'].map((status) => String(sectionToggle(tab, status)?.props[V3.hook.expanded]))
  await tab.press(sectionToggle(tab, 'blocked'), 'the Blocked section')
  const before = ['true', 'false']
  assert.deepEqual([current(tab), sections()], [LAB.name, before], 'precondition')
  for (const [way, leave] of [['Back', back], ['the crumb', () => tab.press(tab.byAttr(V3.hook.crumb, LAB.id)[0], 'the Project\'s crumb')]]) {
    await openCard(tab, ONE)
    assert.deepEqual(crumbs(tab), [V3.home, LAB.id], 'its directory')
    await leave(tab)
    assert.deepEqual([current(tab), sections(), listed(tab)], [LAB.name, before, LISTED.slice(0, 1)], way)
    assertClean(tab, way)
  }
})
caseTest('TBTC-ST-02', 'back to Home', 'a Default task\'s card asked for on Home: Back leads to Home', async (c) => {
  const tab = await onLab(c, { open: null, tasks: [P(ONE, 'done', FACTS), ...labTasks().slice(1)] })
  assert.ok(onHome(tab), 'precondition')
  await openCard(tab, ONE)
  await back(tab)
  assert.ok(onHome(tab), 'Home')
  assertClean(tab, 'Home')
})
/** Where the board is when the card is asked for, and how it got there. */
const PLACES = Object.freeze([
  ['Home', () => {}], ['its own Project', (tab) => tab.openProject(LAB.id)], ['another Project', (tab) => tab.openProject(V3.defaultId)],
  ['the settings', (tab) => tab.press(tab.action(HOOK.settingsAction)[0], 'Settings')], ['the procedure library', (tab) => tab.press(tab.action(DIR.action.procedures)[0], 'Procedures')],
  ['another task\'s card', (tab) => openCard(tab, TWO)],
])
for (const [label, go] of PLACES) {
  caseTest('TBTC-DT-01', 'from ' + label, 'the board at ' + label + ': the asked card shows at once, alone, its details open', async (c) => {
    const tab = await onLab(c, { open: null })
    await go(tab)
    assert.deepEqual(factsOf(await openCard(tab, ONE)), ALL_FACTS)
    assert.equal(current(tab), FIXTURE.title(ONE))
    assertClean(tab, label)
  })
}
caseTest('TBTC-ST-03', 'asked again', 'details the owner closed on the card are open again the next time the task is asked for', async (c) => {
  const tab = await onLab(c)
  await tab.press(detailsToggle(await openCard(tab, ONE)), 'details toggle')
  assert.equal(String(detailsToggle(rowOf(tab, ONE)).props[DISCLOSE.hook.expanded]), 'false', 'precondition: closed by the owner')
  await back(tab)
  const row = await openCard(tab, ONE)
  assert.equal(String(detailsToggle(row).props[DISCLOSE.hook.expanded]), 'true')
  assert.deepEqual(factsOf(row), ALL_FACTS)
})

// ================================================================ the task moves on while its card shows (ST)
caseTest('TBTC-ST-04', 'reopened from the card', 'Reopen on the card with a line sends the task, its version and the line once; the next frame draws the task open on the same screen, with Drop and no Reopen; Back: its Project lists it', async (c) => {
  const tasks = labTasks()
  const tab = await onLab(c, { tasks })
  const calls = []
  tab.answer(Q.route.reopen, (call) => { calls.push(call.json()); return { status: HARNESS.ok, json: { ok: true, revision: 2, task: { ...tasks[0], status: 'in_progress', version: 2 } } } })
  await tab.press(actionIn(await openCard(tab, ONE), Q.action.reopen)[0], 'Reopen')
  await tab.type(inputOf(tab, ONE), Q.copy.instruction)
  await tab.keyBubbling(inputOf(tab, ONE), Q.key.enter)
  assert.deepEqual(calls, [{ taskId: id(ONE), expectedVersion: 1, instruction: Q.copy.instruction }])
  await tab.deliver({ ...board([{ ...tasks[0], status: 'in_progress', version: 2 }, ...tasks.slice(1)], [LAB]), revision: 2 })
  assert.deepEqual([listed(tab), rowOf(tab, ONE).props[Q.hook.status], current(tab)], [[id(ONE)], 'in_progress', FIXTURE.title(ONE)])
  assert.deepEqual([Q.action.drop, Q.action.reopen].map((name) => actionIn(rowOf(tab, ONE), name).length), [1, 0])
  assert.ok(tab.lines(Q.role.status).some((line) => line.includes(Q.copy.reopened)), show(tab.lines(Q.role.status)))
  await back(tab)
  assert.deepEqual([current(tab), listed(tab)], [LAB.name, [id(ONE), ...LISTED]])
  assertClean(tab, 'reopened')
})
caseTest('TBTC-ST-05', 'gone', 'the task leaves the board while its card shows (the board keeps a bounded number of closed tasks): its Project\'s page shows, nothing is broken', async (c) => {
  const tasks = labTasks()
  const tab = await onLab(c, { tasks })
  await openCard(tab, ONE)
  await tab.deliver({ ...board(tasks.slice(1), [LAB]), revision: 2 })
  assert.deepEqual([current(tab), listed(tab)], [LAB.name, LISTED])
  assertClean(tab, 'gone')
})

// ================================================================ a task the board does not have (EP)
for (const [label, taskId] of [['an unknown id', id(UNKNOWN)], ['no id', undefined]]) {
  caseTest('TBTC-EP-03', label, 'asked for ' + label + ': the board itself shows, no card, no error; its places and a known task\'s card still open', async (c) => {
    const tab = await onLab(c)
    await tab.openTask(taskId)
    assert.ok(onHome(tab) || current(tab) === LAB.name, 'a board place: ' + norm(tab.text()).slice(0, 200))
    assertClean(tab, label)
    await tab.openProject(LAB.id)
    assert.deepEqual(listed(tab), LISTED)
    assert.deepEqual(factsOf(await openCard(tab, ONE)), ALL_FACTS)
    assertClean(tab, label + ', then a known task')
  })
}
