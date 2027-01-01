/** The check of the shared look (scripts/ui-style.mjs): each rule, what it lets through, counts that only fall, and the repository itself. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { check, lowered, problemsIn, RULE } from '../scripts/ui-style.mjs'

const rules = (css) => problemsIn(css).map(({ rule }) => rule)

for (const [what, css, found] of [
  ['a colour by hand', '.a{color:#fff}', [RULE.color]], ['a colour function', '.a{background:rgb(0 0 0 / .1)}', [RULE.color]],
  ['a colour inside a mix of variables', '.a{color:light-dark(#000,var(--ink))}', [RULE.color]], ['a colour variable', '.a{color:var(--ink)}', []],
  ['a fallback inside a variable', '.a{color:var(--ink,#000)}', []], ['where a variable is defined', '.a{--ink:#000;--gap:4px}', []],
  ['a text size', '.a{font-size:14px}', [RULE.size]], ['a corner', '.a{border-radius:.5rem}', [RULE.size]], ['a distance', '.a{margin:0 auto 1px}', [RULE.size]],
  ['no distance', '.a{margin:0 auto;padding:0px}', []], ['a distance from a variable', '.a{padding:calc(var(--gap) * 2)}', []], ['a width', '.a{width:20px}', []],
  ['a border on a filled area', '.a{border:1px solid var(--line);background:var(--fill)}', [RULE.edge]], ['a border alone', '.a{border:1px solid var(--line);background:none}', []],
  ['a filled area alone', '.a{border:0;background:var(--fill)}', []],
  ['hidden at once', '.a[data-shut]{display:none}', [RULE.motion]], ['hidden with a transition of its own', '.a[data-shut]{opacity:0;transition:var(--soft)}', []],
  ['hidden with a transition of its class', '.a{transition:var(--soft)} .a[data-shut]{opacity:0}', []], ['never shown', '.a{display:none}', []],
  ['a style for one element', '#one{color:var(--ink)}', [RULE.own]], ['an inline style with a value', 'style={{ width: 20 }}', [RULE.own]], ['an inline style from data', 'style={{ width }}', []],
  ['the same rule twice', '.a{top:0;left:0;color:var(--ink)} .b{left:0;color:var(--ink);top:0}', [RULE.repeat]], ['two small ones alike', '.a{top:0;left:0} .b{top:0;left:0}', []],
  ['code that is no CSS', "const a = { color: '#fff', padding: '4px' }; if (a) { run: 1 }", []],
]) test(`UI-STYLE ${what}`, () => assert.deepEqual(rules(css), found))

const config = (known) => ({ known })
const read = () => '.a{color:#fff}.b{color:#000}'
test('UI-STYLE a count that rises is refused, with the line and how to mend it', () => {
  const { told } = check(config({ f: { [RULE.color]: 1 } }), read, ['f'])
  assert.equal(told.length, 1)
  assert.match(told[0], /2, at most 1\. Use a colour variable[\s\S]*f:1 {2}\.a/)
})
test('UI-STYLE a count that stays is fine, one that fell has to be lowered, and so has one of a file that is gone', () => {
  assert.deepEqual(check(config({ f: { [RULE.color]: 2 } }), read, ['f']).told, [])
  assert.match(check(config({ f: { [RULE.color]: 3 } }), read, ['f']).told[0], /--update/)
  assert.match(check(config({ f: { [RULE.color]: 2 }, g: {} }), read, ['f']).told[0], /g is gone/)
})
test('UI-STYLE --update never raises a count', () => {
  assert.deepEqual(lowered({ f: { a: 2, b: 2 } }, { f: { a: 1, b: 3 }, g: { a: 1 } }), { f: { a: 1, b: 2 } })
})
test('UI-STYLE the repository', () => assert.deepEqual(check().told, []))
