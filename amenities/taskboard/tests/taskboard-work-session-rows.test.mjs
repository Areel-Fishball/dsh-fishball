/**
 * The board's work session rows (session detail, 2026-12): where the page has the work session reader (the client service
 * fishballWorkSession), a session row of a card, a procedure step or the unassigned list is a button that opens it there;
 * elsewhere the row is plain text. The published ./client in the scripted page (view/page.mjs); the reader is recorded.
 * Techniques: DT (where the row stands × the page has the reader or not), EP (what the press must not do), ST (the task closes while the reader is open).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { findAll, textOf } from 'fishball-test-helpers/react-shim'
import { FIXTURE, HOOK, Q } from './view/constants.mjs'
import { P, POINTER, clickBubbling, id, norm, onBoard, openCompleted, rowOf, tipTexts } from './view/board-readers.mjs'
import { session } from './view/page.mjs'

const READER = 'fishballWorkSession'
const PAGE_VIEW = 'fishballPageView'
const LOOKUP = '/api/fishball-taskboard/task-session'
const own = session('session-fbtest-own-111111', { state: 'running', title: 'fbtest <b>own</b> session' })
const stepOwn = session('session-fbtest-step-222222', { title: 'fbtest step session' })
const done = session('session-fbtest-done-333333', { title: 'fbtest finished session' })
const loose = session('session-fbtest-free-444444', { state: 'running', title: 'fbtest unassigned session' })
const STEP = Object.freeze({ id: 'ps_fbtest_row', name: 'fbtest step', instruction: '', review: false, status: 'in_progress', sessions: [stepOwn.bindingId] })
const TASKS = () => [
  P(1, 'in_progress', { sessions: [own] }),
  P(2, 'in_progress', { sessions: [{ ...stepOwn, stepId: STEP.id }], procedure: { source: null, name: 'fbtest flow', stage: 0, complete: false, stages: [{ steps: [STEP] }] } }),
  P(3, 'done', { sessions: [done] }),
]
/** [where, its session, the number of its task or none] */
const ROWS = [['a card', own, 1], ['a procedure step', stepOwn, 2], ['a finished card', done, 3], ['the unassigned list', loose, undefined]]

/** The board where session `s` is listed (an unassigned one: main's Home), its row; `opened` records what the reader was asked, or no reader is on the page. */
async function rowIn(c, s, { reader = true } = {}) {
  const tab = await onBoard(c, TASKS(), s === loose ? { open: null } : {}, { unassigned: [loose] })
  const opened = []
  if (reader) tab.world.root.provide(READER, tab.world.services[READER] = { open: (target) => { opened.push(target) } })
  await tab.deliver({ ...tab.view, revision: 2 })
  if (s === done) {
    await openCompleted(tab)
    for (const toggle of findAll([rowOf(tab, 3)], (n) => n.tag === HOOK.button && String(n.props['aria-expanded']) === 'false')) await tab.press(toggle)
  }
  const found = tab.byAttr(Q.hook.sessionRow, s.sessionId)
  assert.equal(found.length, 1, 'rows of ' + s.title + ' in ' + norm(tab.text()))
  return { tab, opened, row: found[0] }
}
const buttonsIn = (row) => findAll([row], (n) => n.tag === HOOK.button || n.props?.role === 'button')

for (const [where, s, n] of ROWS) {
  caseTest('TBWS-DT-01', where, 'the session row of ' + where + ' is one button with its title; pressed it opens the reader with the session\'s target, epoch, id and title' + (n ? ', the task\'s title and a way to open that task' : ' and no task') + ', and neither quotes the card nor asks the server', async (c) => {
    const { tab, opened, row } = await rowIn(c, s)
    const [button, ...more] = buttonsIn(row)
    assert.ok(button && more.length === 0, 'one button: ' + buttonsIn(row).length)
    assert.ok(norm(textOf(button)).includes(s.title), norm(textOf(button)))
    const asked = tab.fetches().length
    await clickBubbling(tab, button, POINTER)
    assert.equal(opened.length, 1)
    const { task, ...target } = opened[0]
    assert.deepEqual({ ...target }, { targetId: s.targetId, endpointEpoch: s.endpointEpoch, sessionId: s.sessionId, title: s.title })
    assert.deepEqual([tab.quotes.calls, tipTexts(tab), tab.fetches().length - asked], [[], [], 0], 'quotes, tips and requests')
    if (n === undefined) { assert.equal(task, undefined); return }
    assert.equal(task.title, FIXTURE.title(n))
    // Opening the task goes the way its report does: the board asks for this task's session.
    task.open()
    await tab.settle()
    const calls = tab.fetches().slice(asked)
    assert.ok(calls.length === 1 && calls[0].path === LOOKUP && String(calls[0].url).includes(encodeURIComponent(id(n))), 'the lookup of this task: ' + JSON.stringify(calls))
  })
  caseTest('TBWS-DT-01', where + ', no reader', 'on a page without the reader service the session row of ' + where + ' is plain text: the same title and state, no button', async (c) => {
    const { row } = await rowIn(c, s, { reader: false })
    assert.deepEqual(buttonsIn(row).map(textOf), [])
    assert.equal(norm(textOf(row)), norm(textOf((await rowIn(c, s)).row)))
  })
}

caseTest('TBWS-ST-01', 'closed meanwhile', 'a task that closed after the reader was opened is told to the page as closed, with its newest version, when Open task is pressed', async (c) => {
  const { tab, opened, row } = await rowIn(c, own)
  await clickBubbling(tab, buttonsIn(row)[0], POINTER)
  await tab.deliver({ ...tab.view, revision: 3, tasks: [P(1, 'done', { sessions: [own], version: 9 }), ...TASKS().slice(1)] })
  const told = []
  tab.world.root.provide(PAGE_VIEW, tab.world.services[PAGE_VIEW] = { openTask: () => true, syncTasks: (tasks) => { told.push(...tasks) }, syncProjects() {} })
  tab.answer(LOOKUP, () => ({ status: 200, json: { ok: true, taskId: id(1), sessionId: 'session-fbtest-task' } }))
  opened[0].task.open()
  await tab.settle()
  assert.deepEqual(told.map(({ taskId, version, status, closed }) => ({ taskId, version, status, closed })), [{ taskId: id(1), version: 9, status: 'done', closed: true }])
})
