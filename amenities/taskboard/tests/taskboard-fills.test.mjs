/**
 * An area is told from the pane by its fill or by its outline, never by both, and a field stands out from what it lies on: computed from the
 * board's own sheets over one element per class (view/css-cascade.mjs), so rules that meet on one element count together. What one
 * rule says by itself is scripts/ui-style.mjs's. Technique: EP (the filled areas, the outlined ones, the grounds of a field).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { boardTab } from './view/page.mjs'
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
  ['Needs you', () => node('section', 'zone', { 'data-fishball-zone': 'needs' })],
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
