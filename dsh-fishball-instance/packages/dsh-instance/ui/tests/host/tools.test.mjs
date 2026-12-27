/**
 * Fishball's four sidebar calls as the host half answers them (src/host/tools.js, icon.js, state.js). The calls come over
 * the wire, so every argument is checked here, and the browser draws only what passed.
 * Techniques: EP and BVA over each tool's arguments, a decision table of the light, state transitions of the notice.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { CALL, FIXTURE, TOOL } from '../draw/constants.mjs'
import { ICON, INVALID_ICONS, VALID_ICONS, clearOf, iconOf, uncoerced, uncoercedColors } from '../support/icons.mjs'
import { INVALID_COLOR_VALUES, INVALID_ICON_KEYS, INVALID_SHAPES, LOOK, MISMATCHES, NOT_OBJECTS, VALID_COLORS, drawn, lookOf, preset, uncoercedDrawings, uncoercedLooks } from '../support/looks.mjs'
import { hostHalf, json } from './world.mjs'

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
/** `args` is refused with exactly `answer`, changes nothing and publishes nothing. */
function refused(h, tool, args, answer, label) {
  const before = json(h.state.snapshot())
  const published = h.published()
  assert.deepEqual(h.call(tool, args), answer, label)
  assert.equal(json(h.state.snapshot()), before, label + ': the snapshot changed')
  assert.equal(h.published(), published, label + ': something was published')
}
const NO_RECORDS = Object.freeze([['nothing', undefined], ['null', null], ['text', 'x'], ['a list', []]])

test('UIB-TOOLS BVA notify: 1 and 4000 code points are accepted and shown trimmed; 0, 4001 and a non-text message are refused', () => {
  const h = hostHalf()
  const fish = '🐟'
  for (const [message, shown] of [['x', 'x'], [' \t\u00a0\ufeff\u3000\nx y\n', 'x y'], [fish.repeat(CALL.maxMessageChars), fish.repeat(CALL.maxMessageChars)], [FIXTURE.markupMessage, FIXTURE.markupMessage]]) {
    assert.deepEqual(h.call(TOOL.notify, { message }), CALL.accepted)
    assert.equal(h.state.snapshot().notice.message, shown)
  }
  for (const [label, args, answer] of [
    ...NO_RECORDS.map(([label, args]) => [label, args, CALL.invalidArguments]),
    ['no message', {}, CALL.invalidArguments], ['a number', { message: 1 }, CALL.invalidArguments], ['an extra key', { message: 'x', url: 'y' }, CALL.invalidArguments],
    ['important as text', { message: 'x', important: 'true' }, CALL.invalidArguments],
    ['empty', { message: '' }, CALL.messageEmpty], ['white space', { message: ' \u3000\n' }, CALL.messageEmpty],
    ['4001 code points', { message: 'x'.repeat(CALL.maxMessageChars + 1) }, CALL.limitExceeded],
  ]) refused(h, TOOL.notify, args, answer, label)
})

test('UIB-TOOLS EP signal and state: a missing, extra or non-boolean argument is refused', () => {
  const h = hostHalf()
  for (const [label, args] of [...NO_RECORDS, ['no important', {}], ['a number', { important: 1 }], ['an extra key', { important: true, count: 1 }]]) refused(h, TOOL.signal, args, CALL.invalidArguments, 'signal ' + label)
  for (const [label, args] of [...NO_RECORDS, ['an argument', { important: true }]]) refused(h, TOOL.state, args, CALL.invalidArguments, 'state ' + label)
})

test('UIB-DT-01 the light: a latch or a notice puts it on; important while either is; dismiss ends the notice only, opened both', () => {
  const h = hostHalf()
  const light = () => { const { light: { on, important }, attention } = h.state.snapshot(); return [on, important, attention.count] }
  const attention = () => h.call(TOOL.state, {}).data
  assert.deepEqual(light(), [false, false, 0])
  h.call(TOOL.signal, { important: true })
  h.call(TOOL.signal, { important: false })
  assert.deepEqual([light(), attention()], [[true, true, 1], { count: 1, important: true }], 'a later ordinary signal took the importance')
  h.state.opened()
  assert.deepEqual([light(), attention()], [[false, false, 0], { count: 0, important: false }])
  h.call(TOOL.notify, { message: 'a', important: true })
  assert.deepEqual([light(), attention()], [[true, true, 0], { count: 0, important: false }], 'a notice lights the fish without the latch')
  h.call(TOOL.signal, { important: false })
  h.call(TOOL.notify, { message: 'b' })
  assert.deepEqual(h.state.snapshot().notice, { message: 'b', important: false, count: 2 })
  h.state.dismiss()
  assert.deepEqual([light(), h.state.snapshot().notice], [[true, false, 1], null], 'dismiss cleared the latch')
  h.call(TOOL.notify, { message: 'c' })
  assert.equal(h.state.snapshot().notice.count, 1, 'the count went on over a dismiss')
  h.state.opened()
  assert.deepEqual([light(), h.state.snapshot().notice], [[false, false, 0], null])
  const published = h.published()
  h.state.opened(); h.state.dismiss()
  assert.equal(h.published(), published, 'a change that changed nothing was published')
})

test('ICON-EP-02 every valid drawing is stored as sent and published once', () => {
  for (const [label, icon] of VALID_ICONS) {
    const h = hostHalf()
    assert.deepEqual(h.call(TOOL.identity, { icon }), CALL.accepted, label)
    assert.deepEqual(h.state.snapshot().identity, { icon, appearance: null }, label)
    assert.deepEqual(h.call(TOOL.identity, { icon: structuredClone(icon) }), CALL.accepted, label)
    assert.equal(h.published(), 1, label + ': the same drawing again')
  }
})
test('ICON-EP-03 every invalid drawing is refused; the stored one stays', () => {
  const h = hostHalf()
  h.call(TOOL.identity, { icon: iconOf() })
  // A value that is no object breaks the call's shape; any other is no icon.
  for (const [label, icon] of INVALID_ICONS) refused(h, TOOL.identity, { icon }, isRecord(icon) ? CALL.invalidIcon : CALL.invalidArguments, label)
  for (const [label, args] of [...NO_RECORDS, ['no icon', {}], ['an extra key', { icon: null, name: 'x' }]]) refused(h, TOOL.identity, args, CALL.invalidArguments, label)
})
test('ICON-EP-04 nothing is coerced: a value of another type that converts to a valid one is refused', () => {
  const h = hostHalf()
  for (const [label, icon] of uncoerced({ revision: ICON.revision.first })) refused(h, TOOL.identity, { icon }, CALL.invalidIcon, label)
  for (const [label, iconColor] of uncoercedColors()) {
    refused(h, TOOL.identity, { icon: iconOf({ iconColor }) }, CALL.invalidIcon, 'iconColor as ' + label)
    refused(h, TOOL.identity, { icon: { ...clearOf(1), iconColor } }, CALL.invalidIcon, 'a clear\'s iconColor as ' + label)
  }
})
test('ICON-ST-01 the last identity counts: a drawing, a lower revision of another, a versioned clear, null', () => {
  const h = hostHalf()
  const icon = () => h.state.snapshot().identity.icon
  h.call(TOOL.identity, { icon: iconOf({ revision: ICON.clearing.b }) })
  h.call(TOOL.identity, { icon: iconOf({ revision: ICON.clearing.a, iconColor: 'mint' }) })
  assert.equal(icon().iconColor, 'mint', 'Fishball sends its look on one ordered channel: a restarted one may count from 1 again')
  h.call(TOOL.identity, { icon: clearOf(ICON.clearing.clear) })
  assert.equal(icon(), null)
  const published = h.published()
  h.call(TOOL.identity, { icon: null })
  assert.equal(h.published(), published, 'cleared twice')
})

test('LOOK-EP-01 every icon and colour is stored, a custom colour in lower case', () => {
  const h = hostHalf()
  const appearance = () => h.state.snapshot().identity.appearance
  for (const icon of LOOK.icons) { assert.deepEqual(h.call(TOOL.identity, preset(icon, 'coral')), CALL.accepted, icon); assert.deepEqual(appearance(), lookOf(icon, 'coral')) }
  for (const [label, sent, stored] of VALID_COLORS) { assert.deepEqual(h.call(TOOL.identity, preset('rocket', sent)), CALL.accepted, label); assert.deepEqual(appearance(), lookOf('rocket', stored), label) }
  const args = drawn('mint', 3)
  assert.deepEqual(h.call(TOOL.identity, args), CALL.accepted)
  assert.deepEqual(h.state.snapshot().identity, args)
  h.call(TOOL.identity, preset('flag', 'leaf', 4))
  assert.deepEqual(h.state.snapshot().identity, { icon: null, appearance: lookOf('flag', 'leaf') }, 'a preset beside a versioned clear')
})
test('LOOK-EP-02 an unknown icon or colour, another shape, a look that does not match its drawing: refused, the stored look stays', () => {
  const h = hostHalf()
  h.call(TOOL.identity, preset('book', 'blue'))
  for (const [label, icon] of INVALID_ICON_KEYS) refused(h, TOOL.identity, preset(icon, 'violet'), CALL.invalidAppearance, 'icon ' + label)
  for (const [label, color] of INVALID_COLOR_VALUES) refused(h, TOOL.identity, preset('rocket', color), CALL.invalidAppearance, 'color ' + label)
  for (const [label, appearance] of INVALID_SHAPES) refused(h, TOOL.identity, { icon: null, appearance }, CALL.invalidAppearance, label)
  for (const [label, appearance] of NOT_OBJECTS) refused(h, TOOL.identity, { icon: null, appearance }, CALL.invalidArguments, label)
  for (const [label, args] of MISMATCHES) refused(h, TOOL.identity, args, CALL.invalidAppearance, label)
  for (const [label, args] of uncoercedLooks()) refused(h, TOOL.identity, args, CALL.invalidAppearance, label)
  for (const [label, args] of uncoercedDrawings(1)) refused(h, TOOL.identity, args, CALL.invalidIcon, label)
})
