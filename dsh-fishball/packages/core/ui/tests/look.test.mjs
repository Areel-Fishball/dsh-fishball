/**
 * The shared look (src/look.js) on fishball-page, without a browser: its real client drawn by ./support/project-form.mjs, the style rules it put into the
 * document, and what they declare for an element under its ancestors (`styleOf`). Expected values come from the requirements (2027-01-02):
 *  L1 The question under a kept icon has its two buttons in one row at the end with a gap; each class of `FB` that the choice and the icon picker use has a rule.
 *  L2 The name above Fishball's message begins where the bubble below it begins, by one variable of the message itself.
 *  L3 In the sidebar a field (the Project form's, its choice, the search box) has the fill that shows there; elsewhere it keeps the usual one.
 *  L5 A field has a transparent edge inside its box and is at least 36px high.
 * The settings card's question is fishball-core's tests/settings/appearance-kept.mjs, the instance's card its own settings.test.mjs.
 * Techniques: EP (each kind of field, main and Project view), DT (field x place).
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { caseTest } from 'fishball-test-helpers/cases'
import { CHOICE } from '../src/choice.js'
import { FB, LOOK_RULES } from '../src/look.js'
import { HOOK, iconId, kept, pid, project, projectPage } from './support/project-form.mjs'

const FILL = Object.freeze({ usual: 'var(--dsw-alias-bg-module-platform)', sidebar: 'var(--dsw-alias-interactive-bg-hover)' })
const EDGE = Object.freeze({ border: '1px solid transparent', 'box-sizing': 'border-box' })
const LEAST_PX = 36
const SIDES = Object.freeze(['top', 'right', 'bottom', 'left'])

// ------------------------------------------------------------------------------------------------ what the rules declare
/** Text cut at the top-level places `sep` names. */
function cut(text, sep) {
  const parts = ['']
  let depth = 0
  for (const ch of text) {
    if ('(['.includes(ch)) depth++
    if (')]'.includes(ch)) depth--
    if (depth === 0 && sep.test(ch)) parts.push('')
    else parts[parts.length - 1] += ch
  }
  return parts.map((part) => part.trim()).filter(Boolean)
}
const RULE = /([^{}]+)\{([^{}]*)\}/g
/** `[{selector, decls: [[name, value]]}]` of a page's rules in order, each a text of its own; one in an at-rule (a pointer, a narrow page, less motion) is left out. */
const rulesOf = (styles) => styles.flatMap((text) => text.trimStart().startsWith('@') ? [] : [...text.matchAll(RULE)].flatMap(([, list, body]) => {
  const decls = cut(body, /;/).map((one) => [one.slice(0, one.indexOf(':')).trim(), one.slice(one.indexOf(':') + 1).trim()])
  return cut(list, /,/).map((selector) => ({ selector, decls }))
}))
const PART = /^(?:\.([\w-]+)|\[([\w-]+)(?:([$*]?)="?([^"\]]*)"?)?\]|::?([\w-]+)|([a-z][\w-]*|\*))/
const RESTING = new Set(['hover', 'focus', 'focus-visible', 'focus-within', 'active', 'checked'])
const IMPORTANT = /\s*!important$/
const WEIGHT = Object.freeze({ important: 1e6, cls: 1000, tag: 1 })
/** A selector as `[[combinator, compound]]`, left to right. */
function compounds(selector) {
  const spaced = []
  let depth = 0
  for (const ch of selector) {
    if ('(['.includes(ch)) depth++
    if (')]'.includes(ch)) depth--
    spaced.push(depth === 0 && '>+~'.includes(ch) ? ` ${ch} ` : ch)
  }
  const out = []
  let by = ' '
  for (const word of cut(spaced.join(''), /\s/)) if ('>+~'.includes(word)) by = word; else { out.push([by, word]); by = ' ' }
  return out
}
/** The attribute `name` of a drawn node as the document has it, or undefined. */
const attribute = (node, name) => {
  const value = node.props[{ class: 'className' }[name] ?? name]
  return value === undefined || value === null || (value === false && !/^(aria|data)-/.test(name)) ? undefined : value === true && !/^(aria|data)-/.test(name) ? '' : String(value)
}
/** The elements beside the last one of `path`, itself among them. */
const around = (path) => (path.at(-2)?.children ?? []).filter((one) => typeof one !== 'string')
/**
 * The weight with which `selector` takes the last element of `path` (the outermost first), or its pseudo-element; null when it does not.
 * A pseudo-class that this does not know throws once all the rest of the selector holds.
 */
function weightOf(selector, path, pseudo = '') {
  const words = compounds(selector)
  const unsure = []
  /** The weight of one compound on `node`, or null. */
  const one = (text, to, last) => {
    const node = to.at(-1)
    let [rest, weight, element] = [text, 0, '']
    const later = []
    while (rest) {
      const found = PART.exec(rest)
      assert.ok(found, 'cannot read the selector ' + selector)
      const [all, cls, name, how, value, colon, tag] = found
      rest = rest.slice(all.length)
      let args = null
      if (colon !== undefined && rest.startsWith('(')) { let depth = 0; const end = [...rest].findIndex((ch) => { depth += ch === '(' ? 1 : ch === ')' ? -1 : 0; return depth === 0 }); args = rest.slice(1, end); rest = rest.slice(end + 1) }
      if (cls !== undefined) { if (!(attribute(node, 'class') ?? '').split(/\s+/).includes(cls)) return null; weight += WEIGHT.cls }
      else if (name !== undefined) {
        const own = attribute(node, name)
        if (own === undefined || (value !== undefined && !(how === '$' ? own.endsWith(value) : how === '*' ? own.includes(value) : own === value))) return null
        weight += WEIGHT.cls
      } else if (tag !== undefined) { if (tag !== '*' && node.tag !== tag) return null; weight += tag === '*' ? 0 : WEIGHT.tag }
      else if (all.startsWith('::')) element = all
      else later.push([colon, args])
    }
    if (element !== (last ? pseudo : '')) return null
    for (const [name, args] of later) {
      if (RESTING.has(name)) return null
      if (name === 'root') { if (to.length !== 1) return null; weight += WEIGHT.cls }
      else if (name === 'disabled' || name === 'enabled') { if ((attribute(node, 'disabled') !== undefined) !== (name === 'disabled')) return null; weight += WEIGHT.cls }
      else if (name === 'first-child' || name === 'last-child') {
        if (around(to).at(name === 'first-child' ? 0 : -1) !== node) return null
        weight += WEIGHT.cls
      } else if (!['is', 'where', 'not'].includes(name)) unsure[words.findIndex(([, word]) => word === text)] = ':' + name
      else {
        const held = cut(args, /,/).map((inner) => weightOf(inner, to)).filter((found) => found !== null)
        if ((held.length > 0) === (name === 'not')) return null
        if (name === 'is') weight += Math.max(...held)
      }
    }
    return weight
  }
  const from = (word, to) => {
    const own = to.length === 0 ? null : one(words[word][1], to, word === words.length - 1)
    if (own === null || word === 0) return own
    const [by] = words[word]
    const older = around(to).slice(0, around(to).indexOf(to.at(-1))).toReversed().map((other) => [...to.slice(0, -1), other])
    const places = { ' ': to.slice(1).map((_, i) => to.slice(0, -1 - i)), '>': [to.slice(0, -1)], '+': older.slice(0, 1), '~': older }[by]
    for (const place of places) { const before = from(word - 1, place); if (before !== null) return own + before }
    return null
  }
  const weight = from(words.length - 1, path)
  assert.ok(weight === null || unsure.length === 0, 'does not know ' + unsure.filter(Boolean) + ' in ' + selector)
  return weight
}
/** One declaration with its margin or padding as sides of a left-to-right page. */
function longhands([name, value]) {
  const [, box, side] = /^(margin|padding)(?:-([\w-]+))?$/.exec(name) ?? []
  if (box === undefined) return [[name, value]]
  const [first, second = first, third = first, fourth = second] = cut(value, /\s/)
  const sides = { undefined: [first, second, third, fourth], inline: [, second, , first], block: [first, , second], 'inline-start': [, , , first], 'inline-end': [, first], 'block-start': [first], 'block-end': [, , first] }[side]
  return sides === undefined ? [[name, value]] : SIDES.flatMap((one, i) => (sides[i] === undefined ? [] : [[box + '-' + one, sides[i]]]))
}
/** What `styles` declare for the last element of `path` or its pseudo-element: `own` the values as written, `value(name)` with Fishball's variables put in. */
function styleOf(styles, path, pseudo) {
  const rules = rulesOf(styles)
  const declared = (to, element) => {
    const won = new Map()
    for (const { selector, decls } of rules) {
      const weight = weightOf(selector, to, element)
      if (weight === null) continue
      for (const [property, said] of decls) {
        const rank = weight + (IMPORTANT.test(said) ? WEIGHT.important : 0)
        for (const [name, text] of longhands([property, said.replace(IMPORTANT, '')])) if (!(won.get(name)?.rank > rank)) won.set(name, { rank, text })
      }
    }
    return Object.fromEntries([...won].map(([name, { text }]) => [name, text]))
  }
  const own = declared(path, pseudo)
  const chain = [own, ...(pseudo ? [declared(path)] : []), ...path.slice(0, -1).map((_, i) => declared(path.slice(0, i + 1))).toReversed()]
  /** The value of a variable of Fishball, from the element or the nearest one around it; DSH's own stay as they are. */
  const put = (text) => text.replace(/var\((--fb-[\w-]+)(?:,((?:[^()]|\([^()]*\))*))?\)/g, (all, name, other) => { const at = chain.find((one) => one[name] !== undefined); return at ? put(at[name]) : other === undefined ? all : put(other) })
  return { own, value: (name) => (own[name] === undefined ? undefined : put(own[name])) }
}

// ------------------------------------------------------------------------------------------------ the page
const HTML = Object.freeze({ tag: 'html', props: {}, children: [] })
/** Elements one in the other, each `[tag, props]`, the outermost first. */
const nested = (...elements) => elements.reduceRight(([child, ...below], [tag, props = {}]) => [{ tag, props, children: child ? [child] : [] }, ...(child ? [child, ...below] : [])], [])
/** Core's answer with one preset of Project sessions, which gives the form its choice. */
const PRESETS = Object.freeze({ route: '/api/fishball/presets', body: { ok: true, presets: [{ name: 'fbtest-preset', title: 'fbtest preset', reader: 'project' }] } })

async function lookPage(t) {
  const p = await projectPage(t, {
    projects: [project('a')], icons: [kept(1)],
    prepare: (page) => { const before = page.sandbox.fetch; page.sandbox.fetch = async (input, init) => (new URL(String(input?.url ?? input), page.document.baseURI).pathname === PRESETS.route ? Response.json(PRESETS.body) : before(input, init)) },
  })
  /** The elements that `test` holds for, each with the elements around it, `<html>` first. */
  const paths = (test) => {
    const found = []
    const walk = (nodes, above) => { for (const one of nodes) if (typeof one !== 'string') { const at = [...above, one]; if (test(one)) found.push(at); walk(one.children, at) } }
    walk(p.page.composed(), [HTML])
    return found
  }
  return Object.assign(p, { paths, styles: p.page.styles(), style: (path, pseudo) => styleOf(p.page.styles(), path, pseudo) })
}
const isField = ({ props }) => String(props.className ?? '').split(/\s+/).includes(FB.field)
const inForm = (path) => path.some(({ props }) => props[HOOK.form] !== undefined)
/** The elements of each place that hold a field's look, by name. */
const PLACES = Object.freeze({
  form: async (p) => { await p.create(); await p.settle(); const found = p.paths(isField).filter(inForm); assert.deepEqual(found.map((path) => path.at(-1).tag), ['input', 'textarea', 'button'], 'the name, the purpose and the choice'); return found },
  search: async (p) => {
    const [opener] = p.paths(({ props }) => props['data-fishball-search-open'] !== undefined)
    opener.at(-1).props.onClick({ preventDefault() {}, stopPropagation() {} })
    await p.settle()
    const found = p.paths(({ props }) => props['data-fishball-search'] !== undefined)
    assert.equal(found.length, 1, 'the search box')
    assert.ok(isField(found[0].at(-1)))
    return found
  },
  // As in a settings dialog, which hangs on the page beside the sidebar.
  elsewhere: async () => [['input', { className: FB.field }], ['textarea', { className: FB.field }], ['button', { className: FB.field + ' ' + CHOICE.button }]].map((one) => nested(['html'], ['body'], ['div', { role: 'dialog' }], one)),
})
const assertRowAtEnd = (style) => {
  assert.deepEqual([style.value('display'), style.value('justify-content')], ['flex', 'flex-end'])
  assert.match(style.value('gap') ?? 'no gap', /^[1-9]\d*px$/)
  assert.ok(!/column/.test(style.value('flex-direction') ?? ''), 'a row')
}

// ------------------------------------------------------------------------------------------------ L1
caseTest('LOOK-ASK-EP-01', 'the Project form', 'the two buttons of the question before a kept icon is removed stand in one element with the shared class, a row at the end with a gap', async (t) => {
  const p = await lookPage(t)
  await p.edit(pid('a'))
  await p.cross(iconId(1))
  const buttons = p.paths(({ tag }) => tag === 'button').filter((path) => path.some(({ props }) => props[HOOK.ask] !== undefined))
  assert.equal(buttons.length, 2)
  const [parent, other] = buttons.map((path) => path.slice(0, path.findLastIndex(({ props }, i) => i < path.length - 1 && props.className !== undefined) + 1))
  assert.equal(parent.at(-1), other.at(-1))
  assert.ok(String(parent.at(-1).props.className).split(/\s+/).includes(FB.acts), 'the class of a row of buttons, not ' + parent.at(-1).props.className)
  assertRowAtEnd(p.style(parent))
})
for (const file of ['saved-icons.js', 'choice.js']) {
  caseTest('LOOK-CLASS-EP-01', file, 'each class of FB that src/' + file + ' uses is one, and a rule of the look styles an element with it', () => {
    const used = [...new Set([...readFileSync(new URL('../src/' + file, import.meta.url), 'utf8').matchAll(/\bFB\.(\w+)/g)].map(([, name]) => name))]
    assert.ok(used.length > 0)
    for (const name of used) {
      assert.equal(typeof FB[name], 'string', 'FB.' + name)
      assert.ok(Object.keys(styleOf(LOOK_RULES, nested(['html'], ['div', { className: FB[name] }])).own).length > 0, 'a rule for FB.' + name)
    }
  })
}

// ------------------------------------------------------------------------------------------------ L2
const START = '--fb-message-start'
/** What `<html>` has while the page shows a conversation of Fishball. */
const VIEWS = Object.freeze({ main: 'data-fishball-main-view', Project: 'data-fishball-project-view' })
for (const [view, mark] of Object.entries(VIEWS)) {
  caseTest('LOOK-MESSAGE-EP-01', view, view + ' conversation: the name above a message and the bubble below it begin at the same place, which the message itself sets; they move together', async (t) => {
    const p = await lookPage(t)
    const bubble = nested(['html', { 'data-fishball-page': '', 'data-fishball-session': '', [mark]: '' }], ['div', { 'data-slot': 'main.conversation' }],
      ['div', { 'data-chat-flow-kind': 'fishball-message' }], ['div', { 'data-slot': 'conversation.chat.node' }], ['div', { 'data-fishball-message': '' }])
    const [message, seat] = [bubble.slice(0, -2), bubble.slice(0, -1)]
    const begins = (styles) => {
      const [row, name] = [styleOf(styles, message), styleOf(styles, message, '::after')]
      assert.deepEqual([row.value('position'), name.value('position')], ['relative', 'absolute'])
      assert.ok(row.own[START], 'the variable is the message\u2019s own')
      // Nothing else moves the name or the bubble sideways.
      for (const one of [row, name, styleOf(styles, seat), styleOf(styles, bubble)]) for (const moved of ['border', 'border-left', 'text-indent', 'transform', 'translate']) assert.equal(one.own[moved], undefined, moved)
      for (const moved of ['margin-left', 'padding-left', 'inset-inline-start']) assert.equal(name.own[moved], undefined, 'the name\u2019s ' + moved)
      for (const one of [styleOf(styles, seat), styleOf(styles, bubble)]) for (const moved of ['margin-left', 'left']) assert.equal(one.own[moved], undefined, moved)
      return { bubble: row.value('padding-left'), name: name.value('left') }
    }
    const { bubble: at, name } = begins(p.styles)
    assert.match(at, /^[1-9]\d*px$/)
    assert.equal(name, at)
    const moved = p.styles.map((text) => text.replace(new RegExp(START + ':[^;}]+'), START + ':77px'))
    assert.deepEqual(begins(moved), { bubble: '77px', name: '77px' })
  })
}

// ------------------------------------------------------------------------------------------------ L3, L5
for (const [place, fill] of [['form', FILL.sidebar], ['search', FILL.sidebar], ['elsewhere', FILL.usual]]) {
  caseTest('LOOK-FIELD-DT-01', place, 'each field (' + place + ') is filled with ' + fill + ', with a transparent edge inside its box, at least ' + LEAST_PX + 'px high', async (t) => {
    const p = await lookPage(t)
    for (const path of await PLACES[place](p)) {
      const style = p.style(path)
      const what = path.at(-1).tag
      assert.equal(style.value('background'), fill, what)
      assert.equal(style.own['background-color'], undefined, what)
      for (const [name, value] of Object.entries(EDGE)) assert.equal(style.value(name), value, what + ' ' + name)
      for (const name of Object.keys(style.own)) assert.doesNotMatch(name, /^border-(?!radius)/, what)
      assert.ok(Number.parseFloat(style.value('min-height')) >= LEAST_PX, what + ' min-height ' + style.value('min-height'))
      assert.match(style.value('min-height'), /px$/)
    }
  })
}
