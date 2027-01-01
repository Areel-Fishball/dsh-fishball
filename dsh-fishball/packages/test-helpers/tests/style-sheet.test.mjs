/**
 * fishball-test-helpers ./style-sheet: a constructed style sheet takes what a browser's takes, one top-level rule per
 * `insertRule`. Techniques: EP over the texts that are one rule and the texts that are not (what braces, brackets and
 * semicolons may stand in: strings, comments, escapes, url() and parentheses), BVA for the number of rules in a text and for
 * the index (0, the length, one past it, -1).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { ConstructedStyleSheet } from '../style-sheet.mjs'

const ERROR = Object.freeze({ syntax: 'SyntaxError', index: 'IndexSizeError' })
const A = '.a{color:red}'
const B = '.b{color:blue}'
const C = '.c{}'
const LAYERS = '@layer base,theme;'

const sheetOf = (...rules) => { const sheet = new ConstructedStyleSheet(); for (const rule of rules) sheet.insertRule(rule, sheet.cssRules.length); return sheet }
const textsOf = (sheet) => Array.from(sheet.cssRules, (rule) => rule.cssText)
/** A DOMException of that name, and the sheet as it was. */
const refuses = (sheet, act, name, label) => {
  const before = textsOf(sheet)
  assert.throws(act, (error) => error instanceof DOMException && error.name === name, label)
  assert.deepEqual(textsOf(sheet), before, label + ': a refused call changes nothing')
}

const ONE_RULE = Object.freeze([
  { row: 1, why: 'a style rule', text: A },
  { row: 2, why: 'an empty block', text: C },
  { row: 3, why: 'an @media block with several rules', text: `@media (hover:hover){${A}${B}}` },
  { row: 4, why: 'blocks nested three deep', text: `@supports (display:grid){@media print{${A}${B}}${C}}` },
  { row: 5, why: 'style rules nested in a style rule', text: '.a{color:red;&:hover{color:blue}.b{}>p{margin:0}}' },
  { row: 6, why: 'keyframes', text: '@keyframes spin{from{opacity:0}50%{opacity:.5}to{opacity:1}}' },
  { row: 7, why: 'a statement at-rule', text: LAYERS },
  { row: 8, why: 'a statement at-rule whose url holds a semicolon and a brace', text: '@namespace svg url("http://x.test/;{");' },
  { row: 9, why: 'braces and a semicolon in a string of the selector', text: '[data-x="}{;"]{color:red}' },
  { row: 10, why: 'an escaped quote before a brace, the other quote inside', text: `.a{content:'\\'}"'}` },
  { row: 11, why: 'a string over two lines by an escaped newline', text: '.a{content:"x\\\n}"}' },
  { row: 12, why: 'comments with braces and quotes in selector and block', text: '.a/*{"*/{/*}}*/color:red}' },
  { row: 13, why: 'escaped braces in a name', text: '.a\\{b\\}{color:red}' },
  { row: 14, why: 'an unquoted url with a semicolon, braces, a comment mark and an escaped bracket', text: '.a{background:url( data:image/svg+xml;{}/*\\)} )}' },
  { row: 15, why: 'a quoted url with a bracket and a brace', text: '.a{background:url("a)}b")}' },
  { row: 16, why: 'nested parentheses and brackets', text: ':is(.a,[data-x]):not(:has(>.b)){width:calc((1px + 2px)*2)}' },
  { row: 17, why: 'a semicolon and braces in parentheses', text: '@supports (--a:{;}){.a{--b:(;{}[}])}}' },
  { row: 18, why: 'a function whose name only ends in url', text: '.a{--b:my-url(")}")}' },
])
test('HLP-SHEET-EP-01 insertRule takes each text that is one top-level rule, whatever braces and semicolons stand inside it', () => {
  for (const { row, why, text } of ONE_RULE) {
    const sheet = new ConstructedStyleSheet()
    assert.doesNotThrow(() => sheet.insertRule(text), `row ${row}, ${why}`)
    assert.deepEqual(textsOf(sheet), [text], `row ${row}, ${why}`)
  }
})

test('HLP-SHEET-EP-02 blanks and comments around the rule are no rule of their own and no part of it', () => {
  for (const around of [' \n\t', '/* .x{} */', ' /* a */\r\n/* b */\f']) assert.deepEqual(textsOf(sheetOf(around + A + around)), [A], JSON.stringify(around))
})

const REFUSED = Object.freeze([
  { row: 1, why: 'an empty text', text: '' },
  { row: 2, why: 'blanks only', text: ' \n\t' },
  { row: 3, why: 'a comment only, a rule inside it', text: `/* ${A} */` },
  { row: 4, why: 'two rules', text: A + B },
  { row: 5, why: 'three rules', text: '.ask>p{margin:0}.ask>p:first-child{color:red}.ask>div{display:flex}' },
  { row: 6, why: 'two rules with a comment between', text: `${A}/* and */${B}` },
  { row: 7, why: 'two statements', text: '@layer a;@layer b;' },
  { row: 8, why: 'a statement and a rule', text: LAYERS + A },
  { row: 9, why: 'a name left over', text: A + ' b' },
  { row: 10, why: 'a closing brace left over', text: A + '}' },
  { row: 11, why: 'a semicolon left over after a block', text: A + ';' },
  { row: 12, why: 'a semicolon left over after a statement', text: LAYERS + ';' },
  { row: 13, why: 'a block never closed', text: '.a{color:red' },
  { row: 14, why: 'an outer block never closed', text: `@media print{${A}` },
  { row: 15, why: 'a parenthesis never closed', text: '.a{width:calc(1px}' },
  { row: 16, why: 'an unquoted url never closed', text: '.a{background:url(x}' },
  { row: 17, why: 'a string never closed', text: '.a{content:"x}' },
  { row: 18, why: 'a string closed by an escaped quote only', text: '.a{content:"\\"}' },
  { row: 19, why: 'a string broken by a newline', text: '.a{content:"x\n"}' },
  { row: 20, why: 'a comment never closed', text: A + '/* x' },
  { row: 21, why: 'a selector without a block', text: '.a' },
  { row: 22, why: 'a declaration without a rule', text: 'color:red;' },
  { row: 23, why: 'a statement without its semicolon', text: '@layer a' },
  { row: 24, why: 'an empty selector', text: '{color:red}' },
  { row: 25, why: 'a comment for a selector', text: '/* .a */ {color:red}' },
  { row: 26, why: 'a closing brace first', text: '}' + A },
  { row: 27, why: 'a semicolon first', text: ';' + A },
])
test('HLP-SHEET-EP-03 insertRule refuses none, more than one and broken text with a SyntaxError that names the text, and inserts nothing', () => {
  for (const { row, why, text } of REFUSED) {
    const sheet = sheetOf(C)
    refuses(sheet, () => sheet.insertRule(text), ERROR.syntax, `row ${row}, ${why}`)
    assert.throws(() => sheet.insertRule(text), (error) => error.message.includes(text), `row ${row}, ${why}: the message names the text`)
  }
})

const INDEX_ROWS = Object.freeze([
  { row: 1, why: 'no index: the front', rules: [A, B], args: [], at: 0, then: [C, A, B] },
  { row: 2, why: '0', rules: [A, B], args: [0], at: 0, then: [C, A, B] },
  { row: 3, why: 'between', rules: [A, B], args: [1], at: 1, then: [A, C, B] },
  { row: 4, why: 'the length: the end', rules: [A, B], args: [2], at: 2, then: [A, B, C] },
  { row: 5, why: 'one past the length', rules: [A, B], args: [3] },
  { row: 6, why: '-1', rules: [A, B], args: [-1] },
  { row: 7, why: 'an empty sheet, its length', rules: [], args: [0], at: 0, then: [C] },
  { row: 8, why: 'an empty sheet, one past it', rules: [], args: [1] },
])
test('HLP-SHEET-BVA-01 insertRule inserts at the index, 0 by default, and answers it; past the length it is an IndexSizeError', () => {
  for (const { row, why, rules, args, at, then } of INDEX_ROWS) {
    const sheet = sheetOf(...rules)
    const label = `row ${row}, ${why}`
    if (then === undefined) { refuses(sheet, () => sheet.insertRule(C, ...args), ERROR.index, label); continue }
    assert.equal(sheet.insertRule(C, ...args), at, label)
    assert.deepEqual(textsOf(sheet), then, label)
  }
})

const DELETE_ROWS = Object.freeze([
  { row: 1, why: 'the first', rules: [A, B, C], index: 0, then: [B, C] },
  { row: 2, why: 'the last', rules: [A, B, C], index: 2, then: [A, B] },
  { row: 3, why: 'the length', rules: [A, B, C], index: 3 },
  { row: 4, why: '-1', rules: [A, B, C], index: -1 },
  { row: 5, why: 'an empty sheet', rules: [], index: 0 },
])
test('HLP-SHEET-BVA-02 deleteRule takes the one rule at the index away; an index without a rule is an IndexSizeError', () => {
  for (const { row, why, rules, index, then } of DELETE_ROWS) {
    const sheet = sheetOf(...rules)
    if (then === undefined) refuses(sheet, () => sheet.deleteRule(index), ERROR.index, `row ${row}, ${why}`)
    else { sheet.deleteRule(index); assert.deepEqual(textsOf(sheet), then, `row ${row}, ${why}`) }
  }
})

const TEXT_ROWS = Object.freeze([
  { row: 1, why: 'none', text: ' /* nothing */ ', then: [] },
  { row: 2, why: 'one', text: A, then: [A] },
  { row: 3, why: 'several, of every kind', text: `${LAYERS}\n${A} /* and */ @media print{${A}${B}}\n${C}`, then: [LAYERS, A, `@media print{${A}${B}}`, C] },
  { row: 4, why: 'one that cannot be read between two', text: `${A}{color:red}${B}`, then: [A, B] },
])
test('HLP-SHEET-EP-04 replaceSync and replace take any number of rules in place of the ones there, each in cssRules by itself; what is no rule is left out, as in a browser', async () => {
  for (const { row, why, text, then } of TEXT_ROWS) {
    const sheet = sheetOf(C, C)
    const live = sheet.cssRules
    assert.equal(sheet.replaceSync(text), undefined)
    assert.deepEqual(textsOf(sheet), then, `replaceSync row ${row}, ${why}`)
    assert.equal(sheet.cssRules, live, 'cssRules stays the one live list')
    const other = sheetOf(C, C)
    assert.equal(await other.replace(text), other, 'replace answers the sheet')
    assert.deepEqual(textsOf(other), then, `replace row ${row}, ${why}`)
  }
})
