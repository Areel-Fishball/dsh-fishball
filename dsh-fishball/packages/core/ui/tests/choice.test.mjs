/**
 * The one choice from a list (src/choice.js), alone: drawn with the React shim and dsh-test-support's stand-in of DSH's Menu, over a page that
 * has the open menu's enabled rows and the focus. Techniques: EP (what it says and what it offers), ST (closed, open, disabled meanwhile), DT (key × open or
 * closed × what is held), BVA (799 / 800 ms between two letters). Its copies are its source's: the runner and tests/client-stamps.test.mjs.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { primitivesFor } from 'fishball-test-helpers/dsh-primitives'
import { createReactShim, findAll, textOf } from 'fishball-test-helpers/react-shim'
import { settle } from 'fishball-test-helpers/wait'
import { createChoice } from '../src/choice.js'

const WORD_MS = 800
const item = (label, more = {}) => ({ id: label.toLowerCase(), label, ...more })
const ITEMS = Object.freeze([{ type: 'label', id: 'heading', text: 'Dots' }, item('Delta', { disabled: true }), item('Alpha'), item('Beta'), item('Bravo'), item('New York'), item('New Zealand'), item('Rho')])
const enabled = ITEMS.filter(({ type, disabled }) => !type && !disabled).map(({ label }) => label)

/** The choice drawn with `props`. `focused()` is the text of the row that has the focus; `chosen` what `onSelect` was called with. */
function drawn(t, props = {}) {
  const shim = createReactShim()
  const { Menu, IconChevronDownOutlineRegular: Chevron } = primitivesFor(shim.React)
  const Choice = createChoice({ React: shim.React, Menu, Chevron })
  const chosen = []
  let now = { label: 'Letters', value: 'beta', items: ITEMS, onSelect: (id) => chosen.push(id), ...props }
  const find = (test) => findAll(shim.tree(), test)
  const rows = new Map()
  const page = {
    activeElement: null,
    querySelectorAll(selector) {
      const [, list] = /^\.([\w-]+) \[role=menuitem\]:not\(:disabled\)$/.exec(selector)
      return findAll(find((n) => n.props.className === list), (n) => n.props.role === 'menuitem' && !n.props.disabled).map(textOf)
        .map((text) => rows.get(text) ?? rows.set(text, { textContent: text, focus() { page.activeElement = this } }).get(text))
    },
  }
  const before = globalThis.document
  globalThis.document = page
  t.after(() => { globalThis.document = before })
  shim.mount('choice', () => shim.React.createElement(Choice, now))
  let clock = WORD_MS * 2
  const face = {
    find, chosen,
    button: () => find((n) => n.tag === 'button' && n.props.role === undefined)[0],
    says: () => textOf(find((n) => n.props.id === face.button().props['aria-describedby'])[0]),
    menu: () => find((n) => n.props.role === 'menu')[0],
    /** Whether the menu is open, by the page and by the button, which must agree. */
    open() { const open = face.menu() !== undefined; assert.equal(face.button().props['aria-expanded'], open); return open },
    rows: () => find((n) => n.props.role === 'menuitem').map((n) => [textOf(n), !n.props.disabled]),
    focused: () => page.activeElement?.textContent,
    async press(node = face.button()) { node.props.onClick(); await settle() },
    pick: (text) => face.press(find((n) => n.props.role === 'menuitem' && textOf(n) === text)[0]),
    async gets(next) { now = { ...now, ...next }; shim.rerender(); await settle() },
    /** A key, `after` ms after the one before; answers whether the choice took it. */
    async key(key, init = {}, after = WORD_MS) {
      clock += after
      const event = { key, timeStamp: clock, nativeEvent: { isComposing: false }, defaultPrevented: false, preventDefault() { event.defaultPrevented = true }, ...init }
      shim.tree()[0].props.onKeyDown(event)
      await settle()
      return event.defaultPrevented
    },
  }
  return face
}

for (const [part, props, says, offered] of [
  ['an item', {}, 'Beta', undefined], ['other words for it', { shown: 'Beta (used)' }, 'Beta (used)', undefined],
  ['a hidden item', { value: 'gone', items: [item('Gone', { hidden: true }), item('Alpha')] }, 'Gone', [['Alpha', true]]],
]) {
  caseTest('CHOICE-EP-01', part, `${part} is chosen → the button says "${says}", is named by its label and has the other props; its menu offers what is not hidden`, async (t) => {
    const choice = drawn(t, { ...props, id: 'fbtest-id', 'data-fbtest': 'hook' })
    const { type, value, id, 'aria-haspopup': popup, 'aria-label': label, 'data-fbtest': hook } = choice.button().props
    assert.deepEqual([type, value, id, popup, label, hook, choice.says(), choice.open()], ['button', props.value ?? 'beta', 'fbtest-id', 'menu', 'Letters', 'hook', says, false])
    await choice.press()
    assert.deepEqual(choice.rows(), offered ?? [['Delta', false], ...enabled.map((text) => [text, true])])
  })
}
for (const [part, act, chosen] of [
  ['the button', (choice) => choice.press(), []], ['Escape', async (choice) => { choice.menu().props.onKeyDown({ key: 'Escape' }); await settle() }, []],
  ['another item', (choice) => choice.pick('Rho'), ['rho']], ['the chosen item', (choice) => choice.pick('Beta'), []],
]) {
  caseTest('CHOICE-ST-02', part, `open, then ${part} → closed; onSelect is called ${chosen.length} times`, async (t) => {
    const choice = drawn(t)
    await choice.press()
    assert.equal(choice.open(), true)
    await act(choice)
    assert.deepEqual([choice.open(), choice.chosen], [false, chosen])
  })
}
caseTest('CHOICE-ST-03', 'disabled', 'disabled while it is open → no menu; the button cannot be pressed and no key opens it', async (t) => {
  const choice = drawn(t)
  await choice.press()
  await choice.gets({ disabled: true })
  assert.deepEqual([choice.open(), choice.button().props.disabled, await choice.key('ArrowDown'), choice.open()], [false, true, false, false])
  await choice.gets({ disabled: false })
  assert.equal(choice.open(), false, 'it opened again by itself')
  const closed = drawn(t, { disabled: true })
  assert.deepEqual([await closed.key('ArrowDown'), closed.open()], [false, false])
})
caseTest('CHOICE-ST-04', 'an item that cannot be chosen', 'its row is disabled, and pressing it changes nothing', async (t) => {
  const choice = drawn(t)
  await choice.press()
  await choice.pick('Delta')
  assert.deepEqual([choice.chosen, choice.open()], [[], true])
})
for (const [key, init, opens] of [
  ['ArrowDown', {}, true], ['ArrowUp', {}, true], ['Home', {}, false], ['b', {}, false], ['Enter', {}, false],
  ...['ctrlKey', 'metaKey', 'altKey'].map((held) => ['ArrowDown', { [held]: true }, false]), ['ArrowDown', { nativeEvent: { isComposing: true } }, false],
]) {
  caseTest('CHOICE-DT-05', [...Object.keys(init), key].join(' '), `closed → ${opens ? 'it opens with the focus at the chosen row' : 'the key is left alone'}`, async (t) => {
    const choice = drawn(t)
    assert.deepEqual([await choice.key(key, init), choice.open(), choice.focused()], opens ? [true, true, 'Beta'] : [false, false, undefined])
  })
}
/** From Beta: each typed letter as [letter, ms after the one before, the row that then has the focus]. */
for (const [part, ...typed] of [
  ['one letter again and again', ['b', WORD_MS, 'Bravo'], ['b', WORD_MS, 'Beta'], ['B', WORD_MS, 'Bravo']],
  ['a word, just in time', ['b', WORD_MS, 'Bravo'], ['e', WORD_MS - 1, 'Beta'], ['r', WORD_MS - 1, 'Beta']], ['a new word, just too late', ['b', WORD_MS, 'Bravo'], ['r', WORD_MS, 'Rho']],
  ['a word with a space', ['n', WORD_MS, 'New York'], ['e', 1, 'New York'], ['w', 1, 'New York'], [' ', 1, 'New York'], ['z', 1, 'New Zealand']],
  ['only a disabled row has it', ['d', WORD_MS, 'Beta']], ['no row has it', ['x', WORD_MS, 'Beta']],
]) {
  caseTest('CHOICE-DT-06', part, 'open at Beta, ' + typed.map(([letter, ms, row]) => `"${letter}" after ${ms} ms → ${row}`).join(', '), async (t) => {
    const choice = drawn(t)
    await choice.press()
    for (const [letter, ms, row] of typed) assert.deepEqual([await choice.key(letter, {}, ms), choice.focused()], [true, row], letter)
    assert.deepEqual([choice.open(), choice.chosen], [true, []])
  })
}
for (const [key, init] of [[' ', {}], ['ArrowDown', {}], ['Enter', {}], ['r', { ctrlKey: true }], ['r', { metaKey: true }], ['r', { altKey: true }], ['r', { nativeEvent: { isComposing: true } }]]) {
  caseTest('CHOICE-DT-07', [...Object.keys(init), key === ' ' ? 'space' : key].join(' '), 'open, no word begun → the key is left alone and the focus stays', async (t) => {
    const choice = drawn(t)
    await choice.press()
    assert.deepEqual([await choice.key(key, init), choice.focused()], [false, 'Beta'])
  })
}
