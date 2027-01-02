/**
 * Fishball's choices from a list (core's ui/src/choice.js) as the owner uses them in a scripted page: a button that says what is chosen and
 * opens DSH's Menu (drawn by dsh-test-support's stand-in). What is offered is read from the open menu, which is then closed again.
 */
import assert from 'node:assert/strict'
import { STAND_IN } from './dsh-primitives.mjs'
import { findAll, textOf } from './react-shim.mjs'

const ROLE = Object.freeze({ menu: 'menu', item: 'menuitem' })
/** Whether `node` is the button of a choice. */
export const isChoice = (node) => node.tag === 'button' && node.props['aria-haspopup'] === ROLE.menu && node.props['aria-describedby'] !== undefined

/**
 * @param page.nodes - what is drawn now.
 * @param page.press - presses a node and settles the page.
 * @returns `{offered, chosen, choose}`, each for a choice's button, also one drawn before the last render.
 */
export function menuChoices({ nodes, press }) {
  /** The button as it is drawn now, and whether its menu is open, by the button and by the page, which must agree. */
  function drawn(choice) {
    const found = findAll(nodes(), (n) => isChoice(n) && n.props['aria-describedby'] === choice?.props['aria-describedby'])
    assert.equal(found.length, 1, 'choices drawn')
    const menus = findAll(nodes(), (n) => n.props.role === ROLE.menu)
    assert.deepEqual([menus.length, found[0].props['aria-expanded']], [menus.length > 0 ? 1 : 0, menus.length > 0], 'open menus, aria-expanded')
    return { button: found[0], rows: menus.flatMap((menu) => findAll([menu], (n) => n.props.role === ROLE.item)) }
  }
  async function toggle(choice, open) {
    const { button } = drawn(choice)
    assert.ok(!button.props.disabled, 'the choice cannot be pressed')
    await press(button)
    const { rows } = drawn(choice)
    assert.equal(rows.length > 0, open, 'the press ' + (open ? 'opens' : 'closes') + ' the menu')
    return rows
  }
  /** The words of the button: what it shows as chosen. */
  const chosen = (choice) => textOf(drawn(choice).button)
  return Object.freeze({
    chosen,
    /** What can be chosen, in order, as [text, whether it can be chosen]. The row marked as chosen, if there is one, says what the button says. */
    async offered(choice) {
      const rows = await toggle(choice, true)
      const marked = rows.filter((row) => row.props[STAND_IN.selected] !== undefined).map(textOf)
      assert.deepEqual(marked, marked.map(() => chosen(choice)), 'the marked row')
      await toggle(choice, false)
      return rows.map((row) => [textOf(row), !row.props.disabled])
    },
    /** Chooses the one enabled item that says `text`. */
    async choose(choice, text) {
      const rows = (await toggle(choice, true)).filter((row) => textOf(row) === text && !row.props.disabled)
      assert.equal(rows.length, 1, 'enabled items that say ' + text)
      await press(rows[0])
      assert.deepEqual(drawn(choice).rows, [], 'a choice closes the menu')
    },
  })
}
