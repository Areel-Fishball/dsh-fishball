/**
 * The board's work session rows (session detail, 2026-12; DESIGN §45.2): where the page can show a work session (the client
 * service fishballWorkSession), a session row of a card, a procedure step or the unassigned list is a button that opens the
 * session there; elsewhere the row is plain text. A finished task's rows are on its own card. The published ./client in the
 * scripted page (view/page.mjs); the service is recorded.
 * Techniques: DT (where the row stands × the page has the service or not), EP (what the press must not do).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { findAll, textOf } from 'fishball-test-helpers/react-shim'
import { HOOK, Q } from './view/constants.mjs'
import { P, POINTER, clickBubbling, norm, onBoard, openCard, tipTexts } from './view/board-readers.mjs'
import { session } from './view/page.mjs'

const WORK = 'fishballWorkSession'
const own = session('session-fbtest-own-111111', { state: 'running', title: 'fbtest <b>own</b> session' })
const stepOwn = session('session-fbtest-step-222222', { title: 'fbtest step session' })
const done = session('session-fbtest-done-333333', { title: 'fbtest finished session' })
const loose = session('session-fbtest-free-444444', { state: 'running', title: 'fbtest unassigned session' })
const STEP = Object.freeze({ id: 'ps_fbtest_row', name: 'fbtest step', instruction: '', review: false, status: 'in_progress', sessions: [stepOwn.bindingId] })
const FINISHED = 3
const TASKS = () => [
  P(1, 'in_progress', { sessions: [own] }),
  P(2, 'in_progress', { sessions: [{ ...stepOwn, stepId: STEP.id }], procedure: { source: null, name: 'fbtest flow', stage: 0, complete: false, stages: [{ steps: [STEP] }] } }),
  P(FINISHED, 'done', { sessions: [done] }),
]
const ROWS = [['a card', own], ['a procedure step', stepOwn], ['a finished task\'s own card', done], ['the unassigned list', loose]]

/** The board where session `s` is listed (an unassigned one: main's Home), its row; `opened` records what the service was asked, or the page has none. */
async function rowIn(c, s, { service = true } = {}) {
  const tab = await onBoard(c, TASKS(), s === loose ? { open: null } : {}, { unassigned: [loose] })
  const opened = []
  if (service) tab.world.root.provide(WORK, tab.world.services[WORK] = { open: (target) => { opened.push(target) } })
  await tab.deliver({ ...tab.view, revision: 2 })
  if (s === done) await openCard(tab, FINISHED)
  const found = tab.byAttr(Q.hook.sessionRow, s.sessionId)
  assert.equal(found.length, 1, 'rows of ' + s.title + ' in ' + norm(tab.text()))
  return { tab, opened, row: found[0] }
}
const buttonsIn = (row) => findAll([row], (n) => n.tag === HOOK.button || n.props?.role === 'button')

for (const [where, s] of ROWS) {
  caseTest('TBWS-DT-01', where, 'the session row of ' + where + ' is one button with its title; pressed it opens the session by its target, epoch, id and title, and neither quotes the card nor asks the server', async (c) => {
    const { tab, opened, row } = await rowIn(c, s)
    const [button, ...more] = buttonsIn(row)
    assert.ok(button && more.length === 0, 'one button: ' + buttonsIn(row).length)
    assert.ok(norm(textOf(button)).includes(s.title), norm(textOf(button)))
    const asked = tab.fetches().length
    await clickBubbling(tab, button, POINTER)
    assert.deepEqual(opened.map(({ targetId, endpointEpoch, sessionId, title }) => ({ targetId, endpointEpoch, sessionId, title })), [{ targetId: s.targetId, endpointEpoch: s.endpointEpoch, sessionId: s.sessionId, title: s.title }])
    assert.deepEqual([tab.quotes.calls, tipTexts(tab), tab.fetches().length - asked], [[], [], 0], 'quotes, tips and requests')
  })
  caseTest('TBWS-DT-01', where + ', no service', 'on a page that cannot show a work session the session row of ' + where + ' is plain text: the same title and state, no button', async (c) => {
    const { row } = await rowIn(c, s, { service: false })
    assert.deepEqual(buttonsIn(row).map(textOf), [])
    assert.equal(norm(textOf(row)), norm(textOf((await rowIn(c, s)).row)))
  })
}
