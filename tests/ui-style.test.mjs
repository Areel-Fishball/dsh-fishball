/** The check of the shared look (scripts/ui-style.mjs): each rule, what it lets through, counts that only fall, and the repository itself. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WHOLE_COPIES } from '../scripts/client-stamps.mjs'
import { check, checkRepository, lowered, problemsIn, raisedUnsaid, RULE, withoutCopies } from '../scripts/ui-style.mjs'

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
  ['a style for one element', '#one{color:var(--ink)}', [RULE.own]], ['an inline style with a value', 'style={{ width: 20 }}', [RULE.own]], ['a colour function in an inline style', "style={{ color: 'rgb(0 0 0 / .1)' }}", [RULE.own]], ['a colour inside a longer value of an inline style', "style={{ background: 'linear-gradient(#fff, #000)' }}", [RULE.own]], ['a variable of a colour in an inline style', "style={{ color: 'var(--ink, #000)' }}", []], ['an inline style from data', 'style={{ width }}', []],
  ['the same rule twice', '.a{top:0;left:0;color:var(--ink)} .b{left:0;color:var(--ink);top:0}', [RULE.repeat]], ['two small ones alike', '.a{top:0;left:0} .b{top:0;left:0}', []],
  ['a named colour', '.a{color:red}', [RULE.color]], ['a longer named colour', '.a{background:dimgray}', [RULE.color]], ['a word that is no colour', '.a{color:transparent;background:url(red.png);animation-name:red}', []],
  ['a name in a variable', '.a{color:var(--red-strong)}', []], ['a line height', '.a{line-height:20px}', [RULE.size]], ['a line height without a unit', '.a{line-height:1.5}', []],
  ['a letter spacing', '.a{letter-spacing:.2px}', [RULE.size]], ['an inset', '.a{inset:4px 0}', [RULE.size]],
  ['a border on one side of a filled area', '.a{border-left:2px solid var(--line);background:var(--fill)}', [RULE.edge]], ['a border nobody sees', '.a{border:1px solid transparent;background:var(--fill)}', []],
  ['hidden at once by a second class', '.a.shut{display:none}', [RULE.motion]], ['hidden by a second class, with a transition', '.a{transition:var(--soft)} .a.shut{opacity:0}', []],
  ['an inserted value', '`.a{color:${INK};padding:${gap(4)}}`', []], ['beside an inserted value', '`.a{color:${INK};padding:4px}`', [RULE.size]],
  ['after inserted declarations', '`.a{${SHARED}color:#fff}`', [RULE.color]], ['in an insertion inside an insertion', '`${open ? `.a{color:${INK};top:0;gap:3px}` : ``}`', [RULE.size]],
  ['an inserted class that moves', '`.${C.a}{transition:var(--soft)} .${C.a}[data-shut]{opacity:0}`', []], ['an inserted class beside another that moves', '`.${C.b}{transition:var(--soft)} .${C.a}[data-shut]{opacity:0}`', [RULE.motion]],
  ['a style set from a script', "row.style.padding = '4px'", [RULE.own]], ['a style set by name', "row.style.setProperty('color', '#fff')", [RULE.own]], ['a named colour inline', "style: { color: 'red' }", [RULE.own]],
  ['a style text from a script', "row.style.cssText = 'top:0;color:#fff'", [RULE.own]], ['a style attribute', "row.setAttribute('style', 'padding:4px')", [RULE.own]], ['a style attribute in a text', '<p style="color:red">', [RULE.own]],
  ['a script that sets a variable, measures or compares', "row.style.setProperty('--at', '4px'); row.style.height = `${high}px`; row.style.opacity = 1; if (row.style.width === '4px') go()", []],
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
test('UI-STYLE what is told names the insertion as it is written, on its own line', () => {
  assert.deepEqual(problemsIn('`.${C.a}{\ncolor:${x(\n1)}}\n.${C.b}{gap:${n} 4px}`'), [{ rule: RULE.size, line: 4, text: '.${C.b} { gap: ${n} 4px }' }])
})
/** Line 2 to 4 of a file: the region `look` with one breach. */
const region = (indent = '', value = '4px') => ['before', '// #region look', `.a{gap:${value}}`, '// #endregion look', 'after'].map((line) => indent + line).join('\n')
const blanked = (indent) => `${indent}before\n\n\n\n${indent}after`
test('UI-STYLE a region that was read in an earlier file is left out, also with another indentation, and keeps its lines', () => {
  const regions = new Map()
  const texts = [region(), region('  '), region('  ', '5px'), region('', '5px'), region().replaceAll('look', 'other')].map((text) => [text, withoutCopies(text, 'a.js', { regions })])
  assert.deepEqual(texts.map(([, left]) => left), [region(), blanked('  '), region('  ', '5px'), blanked(''), texts[4][0]])
})
test('UI-STYLE a whole copy is left out because the stamps list it, whatever a heading says', () => {
  const copy = `// Generated from src/a.js; run it\n${region()}`
  assert.equal(withoutCopies(copy, 'b.js', { copies: ['b.js'] }), '\n'.repeat(5))
  assert.equal(withoutCopies(copy, 'c.js', { copies: ['b.js'] }), copy)
  assert.equal(withoutCopies(copy, WHOLE_COPIES[0]), '\n'.repeat(5))
})
test('UI-STYLE a line that stands further out than its region keeps its letters', () => {
  const regions = new Map()
  withoutCopies('// #region look\nx{gap:4px}\n// #endregion look', 'a.js', { regions })
  const other = '    // #region look\nABCDx{gap:4px}\n    // #endregion look'
  assert.equal(withoutCopies(other, 'b.js', { regions }), other)
})
test('UI-STYLE a false alarm is named by its file, rule and selector with a reason; one that is gone has to go', () => {
  const alarm = { file: 'a.js', rule: RULE.size, selector: '.a', why: 'a shape' }
  const told = (falseAlarms, css = '.a{gap:4px}.ab{gap:5px}') => check({ ...config({}), falseAlarms }, () => css, ['a.js']).told.join('\n')
  assert.doesNotMatch(told([alarm]), /gap: 4px/)
  assert.match(told([alarm]), /gap: 5px/, 'only that selector')
  for (const wrong of [{ why: '' }, { file: 'b.js' }, { rule: RULE.color }, { selector: '.b' }]) assert.match(told([{ ...alarm, ...wrong }]), /gap: 4px[\s\S]*falseAlarms/)
  assert.match(told([alarm], '.ab{gap:5px}'), /no raw-size at a\.js: \.a\./)
})
test('UI-STYLE a breach in a copied region is one breach, told at the source; one in a changed copy is told there', () => {
  const texts = { 'src/a.js': region(), 'b.js': region('  '), 'c.js': region('  ', '5px') }
  const { told, known } = check(config({}), (file) => texts[file], Object.keys(texts))
  assert.deepEqual(known, { 'src/a.js': { [RULE.size]: 1 }, 'c.js': { [RULE.size]: 1 } })
  assert.match(told.join('\n'), /src\/a\.js:3[\s\S]*c\.js:3/)
})
const { size, color, repeat } = RULE
test('UI-STYLE --update never raises a count', () => {
  assert.deepEqual(lowered({ f: { [size]: 2, [color]: 2 } }, { f: { [size]: 2, [color]: 3 }, g: { [size]: 1 } }), { f: { [size]: 2, [color]: 2 } })
  assert.deepEqual(lowered({ f: { [size]: 2 }, g: { [size]: 1 } }, { f: {}, g: { [size]: 3 } }), { g: { [size]: 1 } }, 'a clean-up pays for new ones in another old file')
})
test('UI-STYLE --update lets a file be moved, renamed or split with its counts, and no more', () => {
  assert.deepEqual(lowered({ f: { [size]: 3 } }, { moved: { [size]: 3 } }), { moved: { [size]: 3 } })
  assert.deepEqual(lowered({ f: { [size]: 3 } }, { f: { [size]: 1 }, part: { [size]: 2 } }), { f: { [size]: 1 }, part: { [size]: 2 } })
  assert.deepEqual(lowered({ f: { [size]: 3 } }, { moved: { [size]: 4, [color]: 1 } }), { moved: { [size]: 3 } })
  assert.deepEqual(lowered({ f: { [repeat]: 1 }, g: {} }, { a: {}, g: { [repeat]: 1 } }), { g: { [repeat]: 1 } }, 'the other of two equal rules counts now')
})
test('UI-STYLE a count raised by hand is refused until `raised` says how much and why', () => {
  const before = { known: { f: { [size]: 2 }, g: { [color]: 3 } }, raised: [{ by: 9, why: 'long ago' }] }
  const now = (known, ...raised) => raisedUnsaid(before, { known, raised: [...before.raised, ...raised] })
  const more = { f: { [size]: 4 }, g: { [color]: 1 } }
  assert.match(now(more)[0], /allows 2 more than before, and `raised` explains 0/)
  assert.equal(now(more, { by: 1, why: 'agreed' }).length, 1)
  assert.equal(now(more, { by: 2 }).length, 1, 'without a reason')
  assert.deepEqual(now(more, { by: 2, why: 'agreed' }), [])
  assert.deepEqual(now({ moved: { [size]: 2 }, g: { [color]: 3 } }), [], 'a move')
  assert.match(check({ known: { f: { [color]: 2 } } }, read, ['f'], [{ known: { f: { [color]: 1 } } }]).told[0], /allows 1 more than before/)
})
test('UI-STYLE the repository, against the earlier states of its counts', () => assert.deepEqual(checkRepository().told, []))
