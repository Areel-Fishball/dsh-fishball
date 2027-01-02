/**
 * An area is told from the pane by its fill or by its outline, never by both, and a field stands out from what it lies on: computed from the
 * board's own sheets over one element per class (view/css-cascade.mjs), so rules that meet on one element count together. What one
 * rule says by itself is scripts/ui-style.mjs's. Technique: EP (the filled areas, the outlined ones, the grounds of a field).
 * EP-04 and EP-05 read the rows and cards that the board itself draws from a frame, with the classes its parts really give them.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { findAll } from 'fishball-test-helpers/react-shim'
import { board, boardTab, task } from './view/page.mjs'
import { FIXTURE, HOME, Q } from './view/constants.mjs'
import { cascadeOf } from './view/css-cascade.mjs'

const WIDTH = 400
const SIDES = Object.freeze(['top', 'right', 'bottom', 'left'])
const GROUND = Object.freeze({ pane: 'var(--dsw-alias-bg-base)', layer: 'var(--dsw-alias-bg-module-platform)' })
const EMPTY = Object.freeze([undefined, 'none', 'transparent'])
const node = (tag, cls, attrs = {}, children = []) => ({ tag, props: { className: 'fb-tb-' + cls, ...attrs }, children })
const field = () => ({ tag: 'input', props: { className: 'fb-field' }, children: [] })
/** The filled areas: [name, the element, whether something is typed in it]. */
const FILLED = Object.freeze([
  ['section', () => node('section', 'section'), true],
  ['folder row', () => node('button', 'folder')],
  ['card', () => node('div', 'card'), true],
  ['memo card', () => node('div', 'card fb-tb-memo'), true],
  ['paused watch card', () => node('div', 'card fb-tb-watch-card', { 'data-fishball-watch-tone': 'paused' }), true],
  ...['done', 'dropped'].map((status) => [status + ' row', () => node('li', 'condensed', { 'data-fishball-status': status }), true]),
  ['step', () => node('div', 'step-node'), true],
  ['Home row', () => node('li', 'home-row')],
  ['next step', () => node('button', 'suggestion')],
  ['project strip', () => node('div', 'project-strip'), true],
  ['archived banner', () => node('div', 'archived-banner'), true],
  ['watch form', () => node('form', 'watch-form'), true],
  ['avatar', () => node('button', 'project-avatar')],
])
const OUTLINED = Object.freeze([
  ['stage', () => node('li', 'stage')],
  ['parallel stage', () => node('li', 'stage', { 'data-fishball-parallel': '' })],
  ['Needs You', () => node('section', 'zone', { 'data-fishball-zone': 'needs' })],
  ['numeral', () => node('button', 'pulse-tile', { 'data-fishball-pulse': 'blocked' })],
  ['pressed numeral', () => node('button', 'pulse-tile', { 'data-fishball-pulse': 'blocked', 'aria-pressed': true })],
])
/** The cascade of the board's sheets over `drawn` in the board's root. */
async function cascade(t, drawn) {
  const tab = await boardTab(t)
  return cascadeOf({ tree: () => [node('div', 'x', { className: 'fb-tb', 'data-fishball-taskboard': '' }, drawn)], sheets: tab.sheets }, WIDTH)
}
/** The sides on which an edge is seen. */
const edges = (css, at) => SIDES.filter((side) => css(at, 'border-' + side + '-style') !== 'none' && Number.parseFloat(css(at, 'border-' + side + '-width')) !== 0 && css(at, 'border-' + side + '-color') !== 'transparent')

test('TBFL-EP-01 a filled area has no visible border, on any side', async (t) => {
  const areas = FILLED.map(([name, draw]) => [name, draw()])
  const css = await cascade(t, areas.map(([, area]) => area))
  const seen = areas.map(([name, area]) => [name, !EMPTY.includes(css(area, 'background-color')), edges(css, area)])
  assert.deepEqual(seen, FILLED.map(([name]) => [name, true, []]))
})
test('TBFL-EP-02 control: an outlined area has its border on every side, and no fill', async (t) => {
  const areas = OUTLINED.map(([name, draw]) => [name, draw()])
  const css = await cascade(t, areas.map(([, area]) => area))
  const seen = areas.map(([name, area]) => [name, EMPTY.includes(css(area, 'background-color')), edges(css, area)])
  assert.deepEqual(seen, OUTLINED.map(([name]) => [name, true, SIDES]))
})
test('TBFL-EP-03 a field is filled as the pane is where it lies on a filled area, and as an area where it lies on the pane or in an outlined one', async (t) => {
  const grounds = [
    ['the pane', undefined, GROUND.layer],
    ...OUTLINED.slice(0, 1).map(([name, draw]) => [name, draw(), GROUND.layer]),
    ...FILLED.filter(([, , typed]) => typed).map(([name, draw]) => [name, draw(), GROUND.pane]),
  ].map(([name, area, fill]) => { const own = field(); return { name, fill, own, drawn: area ? { ...area, children: [own] } : own } })
  const css = await cascade(t, grounds.map(({ drawn }) => drawn))
  assert.deepEqual(grounds.map(({ name, own }) => [name, css(own, 'background-color')]), grounds.map(({ name, fill }) => [name, fill]))
})

const MEMO = Object.freeze({ id: 'm_fbtest_fill', text: 'fbtest memo', createdAt: 1, updatedAt: 1 })
const REVIEW = Object.freeze({ id: 'r_fbtest_fill', whatToReview: 'fbtest check the cut', howToVerify: 'fbtest compare the totals', createdAt: 1 })
/** Home's accent, Fishball magenta. */
const ACCENT = '#EC0A6E'
/** One task of each state, by its number. */
const DRAWN = Object.freeze({ in_progress: 1, awaiting_review: 2, done: 3, dropped: 4 })
/** The board with DRAWN's tasks and a memo. */
async function drawnBoard(t) {
  const tab = await boardTab(t)
  const tasks = Object.entries(DRAWN).map(([status, n]) => task(n, { status, ...(status === 'awaiting_review' ? { review: REVIEW } : {}) }))
  await tab.deliver({ ...board(tasks), memos: [MEMO] })
  return tab
}
const withClass = (cls, nodes) => findAll(nodes, (n) => (n.props?.className ?? '').split(' ').includes(cls))
/** The one node of `nodes`. */
function only(nodes, what) { assert.equal(nodes.length, 1, what + ' is drawn once'); return nodes[0] }
/** The row of DRAWN's task in `status`; a closed task's is drawn only once it is opened. */
async function rowOf(tab, status) {
  const id = FIXTURE.id(DRAWN[status])
  if (Q.closed.includes(status)) await tab.openTask(id)
  return only(tab.byAttr(Q.hook.task, id).filter((n) => n.tag === 'li'), status + ' row')
}
/** color-mix() of a tone's small share over the filled area's colour. */
const TINT = /^color-mix\(in srgb,(.+) [\d.]+%,(.+)\)$/
const tintOf = (fill) => { const [, tone, over] = TINT.exec(fill) ?? []; return tone ? { tone, over } : { plain: fill } }

test("TBFL-EP-04 a dropped task's drawn title is struck through, in the tertiary label colour and cut with an ellipsis on one line; a done one's is cut but not struck", async (t) => {
  const tab = await drawnBoard(t)
  const ONE_LINE = { 'white-space': 'nowrap', 'overflow-x': 'hidden', 'text-overflow': 'ellipsis' }
  const seen = {}
  for (const status of ['dropped', 'done']) {
    const row = await rowOf(tab, status)
    const title = only(findAll([row], (n) => n.tag === 'span' && n.children.length === 1 && n.children[0] === FIXTURE.title(DRAWN[status])), status + ' title')
    const css = cascadeOf(tab, WIDTH)
    seen[status] = Object.fromEntries(['text-decoration', 'color', ...Object.keys(ONE_LINE)].map((name) => [name, css(title, name)]))
  }
  assert.deepEqual(seen, {
    dropped: { 'text-decoration': 'line-through', color: 'var(--dsw-alias-label-tertiary)', ...ONE_LINE },
    done: { 'text-decoration': undefined, color: undefined, ...ONE_LINE },
  })
})
test('TBFL-EP-05 a drawn memo, a task awaiting review and a done row each keep their own tint over the fill of an area; an open card has the plain fill', async (t) => {
  const tab = await drawnBoard(t)
  const fillOf = (node) => tintOf(cascadeOf(tab, WIDTH)(node, 'background-color'))
  const cardOf = async (status) => only(withClass('fb-tb-card', [await rowOf(tab, status)]), status + ' card')
  const seen = { open: fillOf(await cardOf('in_progress')), review: fillOf(await cardOf('awaiting_review')), done: fillOf(await rowOf(tab, 'done')) }
  await tab.goHome()
  const memo = only(tab.byAttr(HOME.hook.memo, MEMO.id), 'memo')
  assert.deepEqual({ ...seen, memo: fillOf(memo) }, {
    open: { plain: GROUND.layer },
    review: { tone: 'var(--dsw-alias-state-done-primary)', over: GROUND.layer },
    done: { tone: 'var(--dsw-alias-state-success-primary)', over: GROUND.layer },
    memo: { tone: ACCENT, over: GROUND.layer },
  })
})
