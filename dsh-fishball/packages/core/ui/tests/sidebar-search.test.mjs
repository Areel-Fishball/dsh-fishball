/**
 * The sidebar's search (DESIGN §45.4): it opens from the magnifier in Everything's row or by the keys of DSH's own search, and finds
 * Projects and tasks by name and sessions by what was said in them; everything active first, then the closed tasks, which nothing
 * else lists. The page at the component level (support/session-page.mjs): DSH's `sessions.searchStream` answers what a case gives
 * it, timers run on a virtual clock, the elements that take the focus are stand-ins. Expected values are the requirements'.
 * Techniques: UC (open, press a result, open a form of the tree), ST (open / closed / typed; a task's work submitted and accepted, several
 * closed at once; a Project archived and restored; a form's text kept; an index still being built; late answers), EP (names, words,
 * languages, what is never found), DT (where a session belongs × found; how the answers ended × the note; key × focus), BVA (blank words).
 */
import assert from 'node:assert/strict'
import { searchDone, searchMatches } from 'fishball-test-helpers/client-context'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/react-shim'
import { MENU_TARGET, contextMenus } from './support/context-services.mjs'
import { NAV_PAGE } from './support/nav-page.mjs'
import {
  ARRIVALS, DEFAULT, LANGS, MAIN, MINUTE, NOW, ROW, STATUS, TOPIC, below, boardFrame, cardOf, closedCards, projectOf, relayId, relayOf, sessionPage, textOf, workOf,
} from './support/session-page.mjs'

const CLASS = Object.freeze({ name: 'fishball-session-name', meta: 'fishball-session-meta', line: 'fishball-search-line' })
const GROUP = Object.freeze({ active: 'active', closed: 'closed' })
const HOOK = Object.freeze({ hit: 'data-fishball-search-hit', note: 'data-fishball-search-note', add: 'data-fishball-session-add', form: 'data-fishball-session-form' })
/** The marks that keep a name's own direction. */
const ISOLATES = /[\u2068\u2069]/g
/** DSH's filter of archived sessions. */
const ASKED = Object.freeze({ active: 'exclude', closed: 'only' })
const WORDS = Object.freeze({
  en: Object.freeze({ open: 'Search', close: 'Close search', label: 'Search sessions and tasks', closed: 'Archived', done: 'Done', dropped: 'Dropped', none: 'Nothing found', busy: 'Searching…', more: 'There are more: add a word to narrow it down', namesOnly: 'Only names were searched: what was said cannot be searched now', cancel: 'Cancel' }),
  zh: Object.freeze({ open: '搜索', close: '关闭搜索', label: '搜索会话和任务', closed: '已归档', done: '已完成', dropped: '已放弃', none: '没有找到', busy: '正在搜索…', more: '还有更多，再加一个词缩小范围', namesOnly: '只搜了名字：说过的话现在搜不了', cancel: '取消' }),
})
const en = WORDS.en
/** Longer than the page waits for more typing, shorter than it waits before it asks an unfinished index again. */
const TYPED_MS = 500
const REASK_MS = 60_000

const alpha = projectOf('alpha', 'Alpha Website')
const beta = projectOf('beta', 'Beta', { parent: alpha })
const old = projectOf('old', 'Old Website', { archived: true })
const work = workOf('build', 'Website work')
const page = cardOf('page', 'Write the start page', { project: alpha, sessions: [work] })
const own = cardOf('own', 'Order paper')
const done = cardOf('done', 'Website moved', { project: alpha, status: STATUS.done, updatedAt: NOW - MINUTE })
const dropped = cardOf('dropped', 'Paper website', { status: STATUS.dropped, updatedAt: NOW - 2 * MINUTE })
const inOld = cardOf('inold', 'Forgotten', { project: old, status: STATUS.dropped, updatedAt: NOW - 3 * MINUTE })
/** Closed, and found by what was said in it alone. */
const quiet = cardOf('quiet', 'Long ago', { project: beta, status: STATUS.done, updatedAt: NOW - 4 * MINUTE })
const BOARD = boardFrame({ projects: [alpha, beta, old], cards: [page, own, done, dropped, inOld, quiet] })
/** DSH's match in a session: `said` with the matched part between two bars. */
function hit(sessionId, said, field = 'assistant') {
  const [before, matched = '', after = ''] = said.split('|')
  return { sessionId, field, snippet: before + matched + after, highlights: matched === '' ? [] : [{ start: before.length, end: before.length + matched.length }] }
}
/** DSH's answers to the two questions of one search: these matches, then its end. */
const finds = (active = [], closed = [], end = {}) => ({ archived }) => [...[archived === ASKED.active ? active : closed].filter((items) => items.length > 0).map((items) => searchMatches(...items)), searchDone(end)]

/** A page with its search open; `words` typed and searched when given. */
async function searching(t, { words, ...options } = {}) {
  const p = await sessionPage(t, { board: BOARD, ...options })
  await p.press(p.opener())
  const byClass = (node, name) => below(node).find((n) => String(n.props.className ?? '').split(' ').includes(name))
  const s = Object.assign(p, {
    /** Types `words` and waits until the page has asked for them. */
    async find(typed) { await p.type(typed); await p.tick(TYPED_MS) },
    /** The results in order: `{group, name, meta, line}`. */
    results: () => p.hits().map((node) => {
      const line = byClass(node, CLASS.line)
      return { group: node.props[HOOK.hit], name: textOf(byClass(node, CLASS.name)), meta: textOf(byClass(node, CLASS.meta)), line: line === undefined ? null : textOf(line).replace(ISOLATES, '') }
    }),
    names: (group) => s.results().filter((one) => group === undefined || one.group === group).map(({ name }) => name),
    note: () => { const node = p.nodes().find((n) => n.props[HOOK.note] !== undefined); return node === undefined ? null : textOf(node) },
    result: (name) => p.hits().find((node) => textOf(byClass(node, CLASS.name)) === name),
    /** Whether the tree stands, by one of its rows. */
    tree: () => p.row(alpha.id) !== undefined,
    asks: () => p.search.asked.map(({ query, archived, continuation }) => ({ query, archived, again: continuation === true })),
  })
  if (words !== undefined) await s.find(words)
  return s
}

// ------------------------------------------------------------------------------------------------ open and closed
for (const lang of LANGS) {
  caseTest('SEARCH-OPEN-UC-01', lang, `the magnifier in Everything's row ("${WORDS[lang].open}") opens a field under it that has the cursor, the tree staying; pressed again ("${WORDS[lang].close}") it closes`, async (t) => {
    const p = await sessionPage(t, { board: BOARD, lang })
    assert.deepEqual([p.opener().props['aria-label'], p.field()], [WORDS[lang].open, undefined])
    await p.press(p.opener())
    assert.deepEqual([p.focused(), p.field().props['aria-label'], p.field().props.value], ['field', WORDS[lang].label, ''])
    assert.ok(p.row(alpha.id), 'the tree stays')
    assert.equal(p.opener().props['aria-label'], WORDS[lang].close)
    await p.press(p.opener())
    assert.equal(p.field(), undefined)
  })
}
for (const [row, close] of [
  ['Escape in the field', (p) => p.key('Escape')],
  ['Escape on a result', async (p) => { await p.key('ArrowDown'); await p.key('Escape') }],
  ['the close button', (p) => p.press(p.nodes().find((n) => n.tag === 'button' && n.props['aria-label'] === en.close && n !== p.opener() && n.props['aria-expanded'] === undefined))],
]) {
  caseTest('SEARCH-CLOSE-DT-01', row, `${row} closes the search: no field, no result, the tree is back`, async (t) => {
    const p = await searching(t, { words: 'website' })
    assert.ok(p.hits().length > 0 && !p.tree(), 'precondition: results in the tree\'s place')
    await close(p)
    assert.deepEqual([p.field(), p.hits(), p.tree()], [undefined, [], true])
    if (row.startsWith('Escape')) assert.equal(p.focused(), 'open', 'the cursor is not lost')
  })
}
const { native, id: COMMAND } = NAV_PAGE.search
const flags = (modifiers) => ({ altKey: modifiers.includes('alt'), metaKey: modifiers.includes('meta'), ctrlKey: modifiers.includes('control'), shiftKey: modifiers.includes('shift') })
const keysOf = ({ code, modifiers }) => ({ code, ...flags(modifiers) })
const OWN_KEYS = Object.freeze({ code: 'KeyJ', modifiers: Object.freeze(['alt', 'meta']) })
for (const [row, options, keys, opens] of [
  ['DSH\'s own keys', {}, keysOf(native), true],
  ['the keys the owner gave it', { saved: { [COMMAND]: OWN_KEYS } }, keysOf(OWN_KEYS), true],
  ['DSH\'s own keys after the owner changed them', { saved: { [COMMAND]: OWN_KEYS } }, keysOf(native), false],
  ['the same key without its modifiers', {}, { code: native.code }, false],
  ['one modifier more', {}, { ...keysOf(native), shiftKey: true }, false],
]) {
  caseTest('SEARCH-KEYS-DT-02', row, `${row} ${opens ? 'open Fishball\'s search and never reach DSH' : 'are left alone'}`, async (t) => {
    const p = await sessionPage(t, { board: BOARD, ...options })
    const event = p.windowKey(keys)
    await p.settle()
    assert.deepEqual([event.defaultPrevented, event.stopped, p.field() !== undefined], [opens, opens, opens])
    assert.equal(p.focused(), opens ? 'field' : null)
  })
}
caseTest('SEARCH-KEYS-ST-01', 'while it is open', 'the keys with the search open, the cursor on a result: back in the field, its words kept', async (t) => {
  const p = await searching(t, { words: 'website' })
  await p.key('ArrowDown')
  assert.equal(p.focused(), 0, 'precondition')
  p.windowKey(keysOf(native))
  await p.settle()
  assert.deepEqual([p.focused(), p.field().props.value], ['field', 'website'])
})
caseTest('SEARCH-KEYS-ST-02', 'from the rail', 'in the narrow sidebar the keys widen it, once; there the field stands', async (t) => {
  const p = await sessionPage(t, { board: BOARD, wide: false })
  p.windowKey(keysOf(native))
  await p.settle()
  assert.deepEqual([p.page.log.toggles, p.field()], [1, undefined])
  await p.page.setOwner('sidebar.footer.action', { wide: true })
  await p.settle()
  assert.deepEqual([p.page.log.toggles, p.focused(), p.field() !== undefined], [1, 'field', true])
})
for (const [row, kind, opens] of [['a dialog', null, false], ['the sidebar as a drawer', 'sidebar', true]]) {
  caseTest('SEARCH-KEYS-EP-01', row, `under ${row} the keys ${opens ? 'open the search' : 'are the dialog\'s'}`, async (t) => {
    const p = await sessionPage(t, { board: BOARD })
    const modal = p.dom.createElement('div')
    modal.setAttribute('aria-modal', 'true')
    if (kind !== null) modal.dataset.shortcutModal = kind
    p.dom.body.append(modal)
    const event = p.windowKey(keysOf(native))
    await p.settle()
    assert.deepEqual([event.defaultPrevented, p.field() !== undefined], [opens, opens])
  })
}
for (const [row, blank] of [['nothing', ''], ['spaces', '   ']]) {
  caseTest('SEARCH-BLANK-BVA-01', row, `with ${row} in the field the tree stands and DSH is asked nothing; with a word the results stand in its place; without it again the tree`, async (t) => {
    const p = await searching(t, { words: blank })
    assert.deepEqual([p.tree(), p.hits(), p.note(), p.asks()], [true, [], null, []])
    await p.find('website')
    assert.deepEqual([p.tree(), p.hits().length > 0], [false, true])
    await p.find(blank)
    assert.deepEqual([p.tree(), p.hits(), p.note()], [true, [], null])
  })
}

// ------------------------------------------------------------------------------------------------ names
for (const [row, words, active, closed] of [
  ['one word', 'website', [alpha.name], [done.title, dropped.title]],
  ['part of a word, other case', 'WEBS', [alpha.name], [done.title, dropped.title]],
  ['two words in any order', 'website alpha', [alpha.name], []],
  ['a task', 'start page', [page.title], []],
  ['a child Project', 'beta', [beta.name], []],
  ['main', 'every', ['Everything'], []],
  ['spaces around', '  paper  ', [own.title], [dropped.title]],
  ['one word of two that fits', 'alpha paper', [], []],
]) {
  caseTest('SEARCH-NAME-EP-01', row, `"${words}" finds by name ${active.length} active and ${closed.length} closed: no archived Project, no relayed session`, async (t) => {
    const p = await searching(t, { words, relays: { [relayId(work)]: relayOf(work, page) } })
    assert.deepEqual([p.names(GROUP.active), p.names(GROUP.closed)], [active, closed])
  })
}

// ------------------------------------------------------------------------------------------------ what was said
caseTest('SEARCH-SAID-UC-01', 'asked twice', 'DSH is asked for the typed words among the sessions that are not archived and then among those alone; quick typing asks for the last words only', async (t) => {
  const p = await searching(t)
  for (const typed of ['i', 'in', 'invoice']) await p.type(typed)
  await p.tick(TYPED_MS)
  assert.deepEqual(p.asks(), [{ query: 'invoice', archived: ASKED.active, again: false }, { query: 'invoice', archived: ASKED.closed, again: false }])
})
caseTest('SEARCH-ORDER-DT-01', 'groups and ranks', 'everything active stands before every closed task; in each group those found by name come first, then those found by what was said, in DSH\'s order; one found both ways stands once, with what was said; the closed task of an archived Project is not among them', async (t) => {
  const p = await searching(t, {
    words: 'website',
    search: finds(
      [hit(own.taskSessionId, 'the |website| of the shop'), hit(MAIN, 'our |website|'), hit(alpha.projectSessionId, 'a new |website| please')],
      [hit(inOld.taskSessionId, 'the old |website|'), hit(quiet.taskSessionId, 'the first |website|'), hit(done.taskSessionId, '|website| is moved')],
    ),
  })
  assert.deepEqual(p.results().map(({ group, name, line }) => [group, name, line]), [
    [GROUP.active, alpha.name, 'a new website please'], [GROUP.active, own.title, 'the website of the shop'], [GROUP.active, 'Everything', 'our website'],
    [GROUP.closed, done.title, 'website is moved'], [GROUP.closed, dropped.title, null], [GROUP.closed, quiet.title, 'the first website'],
  ])
})
caseTest('SEARCH-SAID-EP-01', 'the words are marked', 'the excerpt is shown as the text it is, with the matched words marked', async (t) => {
  const said = 'use <b>bold</b> for |the total| & more'
  const p = await searching(t, { words: 'total', search: finds([hit(own.taskSessionId, said)]) })
  const row = p.result(own.title)
  assert.equal(p.results()[0].line, said.replaceAll('|', ''))
  assert.deepEqual(below(row).filter((n) => n.tag === 'mark').map(textOf), ['the total'])
  assert.deepEqual(below(row).filter((n) => n.tag === 'b'), [])
})
for (const [row, sessionId, field] of [
  ['a relayed work session', relayId(work), 'assistant'],
  ['an archived Project\'s session', old.projectSessionId, 'assistant'],
  ['the session of an archived Project\'s closed task', inOld.taskSessionId, 'assistant'],
  ['a session of no task or Project', 'session-elsewhere', 'assistant'],
  ['a title that only DSH shows', own.taskSessionId, 'title'],
]) {
  caseTest('SEARCH-NEVER-EP-01', row, `a match in ${row} is not a result, in either answer of DSH`, async (t) => {
    const found = [hit(sessionId, 'an |invoice|', field)]
    const p = await searching(t, { words: 'invoice', relays: { [relayId(work)]: relayOf(work, page) }, search: finds(found, found) })
    assert.deepEqual([p.names(), p.note()], [[], en.none])
  })
}
for (const [row, closed] of [
  ['cannot be read', () => new Response('', { status: 503 })],
  ['is not JSON', () => new Response('<html>', { status: 200 })],
]) {
  caseTest('SEARCH-CLOSED-ST-01', row, `which closed task had which session ${row} → closed tasks are found by their names alone, and the active ones as ever`, async (t) => {
    const p = await searching(t, { words: 'website', closed, search: finds([hit(own.taskSessionId, 'a |website|')], [hit(quiet.taskSessionId, 'a |website|')]) })
    assert.deepEqual([p.names(GROUP.active), p.names(GROUP.closed)], [[alpha.name, own.title], [done.title, dropped.title]])
  })
}
for (const [row, again] of [['the field cleared first', ['', 'invoice']], ['other words typed over them', ['invoices']]]) caseTest('SEARCH-CLOSED-ST-02', row, `a task found by what was said closes: it is no active result any more, and asked again, ${row}, it is found among the closed ones`, async (t) => {
  let closed = false
  const p = await searching(t, { words: 'invoice', search: ({ archived }) => [...(archived === (closed ? ASKED.closed : ASKED.active) ? [searchMatches(hit(own.taskSessionId, 'an |invoice|'))] : []), searchDone()] })
  assert.deepEqual([p.names(GROUP.active), p.names(GROUP.closed)], [[own.title], []])
  closed = true
  await p.setBoard(boardFrame({ projects: [alpha, beta, old], cards: [page, { ...own, status: STATUS.done }, done, dropped, inOld] }))
  assert.deepEqual(p.names(GROUP.active), [])
  for (const words of again) await p.find(words)
  assert.deepEqual([p.names(GROUP.active), p.names(GROUP.closed)], [[], [own.title]])
})

caseTest('SEARCH-CLOSED-ST-03', 'submitted, then accepted', 'a task whose work is submitted waits for the owner and is not closed: found by its name and by what was said it is an active result, and a press opens its session; accepted, it is an archived one', async (t) => {
  const boardWith = (next) => boardFrame({ projects: [alpha, beta, old], cards: [page, next, done, dropped, inOld] })
  let closed = false
  const p = await searching(t, {
    board: boardWith({ ...own, status: STATUS.submitted }),
    search: ({ archived }) => [...(archived === (closed ? ASKED.closed : ASKED.active) ? [searchMatches(hit(own.taskSessionId, 'an |invoice|'))] : []), searchDone()],
  })
  for (const words of ['order', 'invoice']) {
    await p.find(words)
    assert.deepEqual([p.names(GROUP.active), p.names(GROUP.closed)], [[own.title], []], words)
  }
  await p.press(p.result(own.title))
  assert.deepEqual([p.current(), p.kind(), p.state.boardAsks.filter(([name]) => name === 'openTask')], [own.taskSessionId, 'task', []])
  closed = true
  await p.setBoard(boardWith(...closedCards([own])))
  await p.press(p.opener())
  for (const words of ['order', 'invoice']) {
    await p.find(words)
    assert.deepEqual([p.names(GROUP.active), p.names(GROUP.closed)], [[], [own.title]], words + ', accepted')
  }
})
for (const [order, arrival] of ARRIVALS) caseTest('SEARCH-CLOSED-ST-04', 'three at once, ' + order, `one board frame closes three tasks whose names are searched (${order}) → all three go from the active results to the archived ones at once, the newest first, each Done; the tree has none of them, and what was said in them finds all three`, async (t) => {
  const three = ['one', 'two', 'three'].map((key, at) => cardOf(key, 'Receipt ' + key, { project: alpha, status: STATUS.submitted, updatedAt: NOW - at * MINUTE }))
  const titles = three.map(({ title }) => title)
  const frame = (cards) => boardFrame({ projects: [alpha, beta, old], cards: [page, own, ...cards] })
  let closed = false
  const p = await searching(t, {
    board: frame(three), words: 'receipt',
    search: ({ query, archived }) => [...(query === 'invoice' && archived === (closed ? ASKED.closed : ASKED.active) ? [searchMatches(...three.map(({ taskSessionId }) => hit(taskSessionId, 'an |invoice|')))] : []), searchDone()],
  })
  assert.deepEqual([p.names(GROUP.active).toSorted(), p.names(GROUP.closed)], [titles.toSorted(), []], 'precondition')
  closed = true
  await p.setBoard(frame(closedCards(three)), arrival)
  assert.deepEqual(p.results().map(({ group, name, meta }) => [group, name, meta]), titles.map((title) => [GROUP.closed, title, en.done]))
  await p.find('invoice')
  assert.deepEqual([p.names(GROUP.active), p.names(GROUP.closed)], [[], titles])
  await p.key('Escape')
  await p.openRow(alpha.id)
  assert.ok(p.row(page.id), 'precondition: the tree shows the Project\'s tasks')
  assert.deepEqual(three.filter(({ id }) => p.row(id) !== undefined), [])
})

// ------------------------------------------------------------------------------------------------ closed tasks of archived Projects
const heir = projectOf('heir', 'Heir', { parent: old })
const buried = projectOf('buried', 'Buried', { parent: alpha, archived: true })
const SAID = 'receipt'
/** A search by a closed task's name, and one by what was said in its session. */
const WAYS = Object.freeze([['by its name', 'forgotten'], ['by what was said', SAID]])
const saidIn = ({ taskSessionId }) => ({ query, archived }) => [...(query === SAID && archived === ASKED.closed ? [searchMatches(hit(taskSessionId, 'the |receipt|'))] : []), searchDone()]
for (const [row, project, status, found] of [
  ['Default', null, STATUS.done, true],
  ['a live Project', alpha, STATUS.dropped, true],
  ['a live child of an archived Project', heir, STATUS.done, true],
  ['an archived Project, done', old, STATUS.done, false],
  ['an archived Project, dropped', old, STATUS.dropped, false],
  ['an archived child of a live Project', buried, STATUS.done, false],
]) {
  for (const [way, words] of WAYS) {
    caseTest('SEARCH-ARCHIVED-DT-01', `${row}, ${way}`, `a closed task of ${row} is ${found ? 'found' : 'not found'} ${way}`, async (t) => {
      const card = cardOf('closed', 'Forgotten', { project, status })
      const p = await searching(t, { board: boardFrame({ projects: [alpha, old, heir, buried], cards: [card, page] }), search: saidIn(card), words })
      assert.deepEqual([p.names(GROUP.active), p.names(GROUP.closed), p.note()], [[], found ? [card.title] : [], found ? null : en.none])
    })
  }
}
for (const [way, words] of WAYS) {
  caseTest('SEARCH-ARCHIVED-ST-01', way, `a closed task found ${way}: its Project is archived → it goes from the results at once; restored → it stands under "${en.closed}" again; searched anew each time it is the same`, async (t) => {
    const card = cardOf('closed', 'Forgotten', { project: alpha, status: STATUS.done })
    const frame = (archived) => boardFrame({ projects: [{ ...alpha, archived }, beta], cards: [card, own] })
    const p = await searching(t, { board: frame(false), search: saidIn(card), words })
    const seen = () => [p.names(), p.nodes().filter((n) => n.tag === 'h3').map(textOf)]
    const [there, gone] = [[[card.title], [en.closed]], [[], []]]
    assert.deepEqual(seen(), there, 'precondition')
    for (const archived of [true, false, true]) {
      await p.setBoard(frame(archived))
      assert.deepEqual(seen(), archived ? gone : there, `archived ${archived}: the next frame`)
      await p.find('')
      await p.find(words)
      assert.deepEqual(seen(), archived ? gone : there, `archived ${archived}: searched anew`)
    }
  })
}

// ------------------------------------------------------------------------------------------------ what a result says
for (const lang of LANGS) {
  caseTest('SEARCH-CLOSED-EP-01', lang, `closed tasks stand under "${WORDS[lang].closed}", each with ${WORDS[lang].done} or ${WORDS[lang].dropped}`, async (t) => {
    const p = await searching(t, { words: 'website', lang })
    assert.deepEqual(p.results().filter(({ group }) => group === GROUP.closed).map(({ name, meta }) => [name, meta]), [[done.title, WORDS[lang].done], [dropped.title, WORDS[lang].dropped]])
    assert.deepEqual(p.nodes().filter((n) => n.tag === 'h3').map(textOf), [WORDS[lang].closed])
  })
}
caseTest('SEARCH-CLOSED-EP-02', 'dimmed', 'the page dims a closed task\'s name and icon, and no active one\'s', async (t) => {
  const p = await searching(t)
  const rules = p.page.styles().flatMap((text) => text.split('}')).filter((rule) => rule.includes(`[${HOOK.hit}`))
  const closed = rules.filter((rule) => rule.includes(`[${HOOK.hit}="${GROUP.closed}"]`))
  assert.ok(closed.some((rule) => rule.includes(CLASS.name) && /color:/.test(rule)), 'the name: ' + closed)
  assert.ok(closed.some((rule) => /opacity:0?\.\d+/.test(rule)), 'the icon: ' + closed)
  assert.equal(rules.length, closed.length, 'a rule of the others')
})
caseTest('SEARCH-RESULT-EP-01', 'where and when', 'an active result says when its last message was; one inside another Project says where it stands', async (t) => {
  const p = await searching(t, { words: 'beta', last: { [beta.projectSessionId]: NOW - MINUTE } })
  assert.deepEqual(p.results(), [{ group: GROUP.active, name: beta.name, meta: '15:29', line: alpha.name }])
})

// ------------------------------------------------------------------------------------------------ how the answers ended
const never = () => new Promise(() => {})
const failing = () => { throw new Error('fbtest: the search failed') }
const NOTES = [
  ['nothing', finds(), (w) => w.none],
  ['DSH answers nothing yet', never, (w) => w.busy],
  ['one of the two does not answer yet', ({ archived }) => (archived === ASKED.active ? [searchDone()] : never()), (w) => w.busy],
  ['no index of what was said', finds([], [], { available: false }), (w) => w.namesOnly],
  ['the search fails', failing, (w) => w.namesOnly],
]
for (const lang of LANGS) {
  for (const [row, search, note] of NOTES) {
    caseTest('SEARCH-NOTE-DT-01', `${row}, ${lang}`, `${row} → "${note(WORDS[lang])}"`, async (t) => {
      const p = await searching(t, { words: 'zebra', lang, search })
      assert.deepEqual([p.hits(), p.note()], [[], note(WORDS[lang])])
    })
  }
  caseTest('SEARCH-NOTE-DT-01', `more than it gives, ${lang}`, `DSH has more matches than it gives → what it gave, and "${WORDS[lang].more}"`, async (t) => {
    const p = await searching(t, { words: 'invoice', lang, search: finds([hit(own.taskSessionId, 'an |invoice|')], [], { hasMore: true }) })
    assert.deepEqual([p.names(), p.note()], [[own.title], WORDS[lang].more])
  })
}
for (const [row, search] of NOTES.slice(1)) {
  caseTest('SEARCH-NOTE-EP-01', row, `${row}: names are found all the same`, async (t) => {
    const p = await searching(t, { words: 'website', search })
    assert.deepEqual([p.names(GROUP.active), p.names(GROUP.closed)], [[alpha.name], [done.title, dropped.title]])
  })
}
caseTest('SEARCH-NOTE-EP-02', 'found', 'with results and nothing left to say no line stands under them', async (t) => {
  const p = await searching(t, { words: 'website' })
  assert.equal(p.note(), null)
})
caseTest('SEARCH-INDEX-ST-01', 'still being built', 'while DSH\'s index is still being built the page says that it searches and shows what there is; it asks again by itself, as the same search, until the answer is whole', async (t) => {
  let whole = false
  const p = await searching(t, { words: 'invoice', search: ({ archived }) => (archived !== ASKED.active ? [searchDone()]
    : whole ? [searchMatches(hit(own.taskSessionId, 'an |invoice|'), hit(MAIN, 'the |invoice|')), searchDone()]
      : [searchMatches(hit(own.taskSessionId, 'an |invoice|')), searchDone({ complete: false, progress: { state: 'indexing' } })]) })
  assert.deepEqual([p.names(), p.note()], [[own.title], en.busy])
  whole = true
  await p.tick(REASK_MS)
  assert.deepEqual([p.names(), p.note()], [[own.title, 'Everything'], null])
  const again = p.asks().slice(2)
  assert.ok(again.length > 0 && again.every((one) => one.again && one.query === 'invoice' && one.archived === ASKED.active), JSON.stringify(again))
  await p.tick(REASK_MS)
  assert.equal(p.asks().length, 2 + again.length, 'asked on after the whole answer')
})
caseTest('SEARCH-INDEX-ST-02', 'incomplete for good', 'an index that is not whole and not being built (settled) is not asked again, and nothing says that it searches', async (t) => {
  const p = await searching(t, { words: 'invoice', search: finds([], [], { complete: false, progress: { state: 'settled' } }) })
  await p.tick(REASK_MS)
  assert.deepEqual([p.asks().length, p.note()], [2, en.none])
})
caseTest('SEARCH-LATE-ST-01', 'an older search', 'what comes for words that are no longer in the field is dropped, and DSH is told to stop looking for them', async (t) => {
  const late = deferred()
  const p = await searching(t, { search: ({ query, archived }) => (archived !== ASKED.active ? [searchDone()] : query === 'invoice' ? late.promise : [searchMatches(hit(MAIN, 'a |receipt|')), searchDone()]) })
  await p.find('invoice')
  await p.find('receipt')
  assert.deepEqual(p.search.asked.map(({ query, signal }) => [query, signal.aborted]), [['invoice', true], ['invoice', true], ['receipt', false], ['receipt', false]])
  late.resolve([searchMatches(hit(own.taskSessionId, 'an |invoice|')), searchDone()])
  await p.settle()
  assert.deepEqual([p.results().map(({ name, line }) => [name, line]), p.note()], [[['Everything', 'a receipt']], null])
})
caseTest('SEARCH-LATE-ST-02', 'closed meanwhile', 'the search is closed before its answer comes → nothing of it shows, and DSH is told to stop', async (t) => {
  const late = deferred()
  const p = await searching(t, { words: 'invoice', search: () => late.promise })
  await p.key('Escape')
  late.resolve([searchMatches(hit(own.taskSessionId, 'an |invoice|')), searchDone()])
  await p.settle()
  assert.deepEqual([p.hits(), p.tree(), p.search.asked.every(({ signal }) => signal.aborted)], [[], true, true])
})

// ------------------------------------------------------------------------------------------------ keys
caseTest('SEARCH-FOCUS-DT-01', 'arrows', 'Down goes from the field through the results, over both groups, and stays on the last; Up goes back and stays in the field', async (t) => {
  const p = await searching(t, { words: 'website' })
  assert.equal(p.hits().length, 3, 'precondition')
  const walk = async (key, times) => { const at = []; for (let i = 0; i < times; i += 1) { await p.key(key); at.push(p.focused()) } return at }
  assert.deepEqual(await walk('ArrowDown', 4), [0, 1, 2, 2])
  assert.deepEqual(await walk('ArrowUp', 4), [1, 0, 'field', 'field'])
})
caseTest('SEARCH-FOCUS-DT-01', 'Enter in the field', 'Enter in the field opens the first result; without one it does nothing', async (t) => {
  const p = await searching(t, { words: 'zebra' })
  await p.key('Enter')
  assert.deepEqual([p.current(), p.field() !== undefined], [MAIN, true])
  await p.find('website')
  await p.key('Enter')
  assert.deepEqual([p.current(), p.field()], [alpha.projectSessionId, undefined])
})
for (const key of ['Enter', 'Escape', 'ArrowDown']) {
  caseTest('SEARCH-FOCUS-EP-01', key, `${key} while an input method composes belongs to that: the search stays as it is`, async (t) => {
    const p = await searching(t, { words: 'website' })
    for (const composing of [{ isComposing: true }, { keyCode: 229 }]) {
      const event = await p.key(key, composing)
      assert.equal(event.defaultPrevented, false)
    }
    assert.deepEqual([p.focused(), p.field()?.props.value, p.current()], ['field', 'website', MAIN])
  })
}
caseTest('SEARCH-FOCUS-EP-02', 'other keys', 'a key that is a letter, Home or Tab is the field\'s own', async (t) => {
  const p = await searching(t, { words: 'website' })
  for (const key of ['a', 'Home', 'Tab']) assert.equal((await p.key(key)).defaultPrevented, false, key)
})

// ------------------------------------------------------------------------------------------------ a press on a result
for (const [row, words, target, shown, kind] of [
  ['a Project', 'alpha', alpha.name, alpha.projectSessionId, 'project'],
  ['a task', 'start page', page.title, page.taskSessionId, 'task'],
]) {
  caseTest('SEARCH-PRESS-UC-01', row, `a press on ${row} opens its session and closes the search`, async (t) => {
    const p = await searching(t, { words })
    await p.press(p.result(target))
    assert.deepEqual([p.current(), p.kind(), p.field(), p.state.boardAsks.filter(([name]) => name === 'openTask')], [shown, kind, undefined, []])
  })
}
caseTest('SEARCH-PRESS-UC-01', 'main', 'from a Project, a press on Everything opens main and closes the search', async (t) => {
  const p = await sessionPage(t, { board: BOARD })
  await p.openRow(alpha.id)
  assert.equal(p.kind(), 'project', 'precondition')
  await p.press(p.opener())
  await p.type('every')
  await p.press(p.hits()[0])
  assert.deepEqual([p.current(), p.kind(), p.field()], [MAIN, 'main', undefined])
})
for (const [row, from] of [['with main shown', null], ['with a Project shown', alpha.id]]) {
  caseTest('SEARCH-PRESS-UC-02', row, `${row}, a press on a closed task shows main and opens the task's card on its board, once; DSH is asked for no archived session`, async (t) => {
    const p = await sessionPage(t, { board: BOARD })
    if (from !== null) await p.openRow(from)
    await p.press(p.opener())
    await p.type('moved')
    await p.press(p.hits()[0])
    assert.deepEqual([p.current(), p.kind(), p.field()], [MAIN, 'main', undefined])
    assert.deepEqual(p.state.boardAsks.filter(([name]) => name === 'openTask'), [['openTask', { sessionId: MAIN, taskId: done.id }]])
    assert.equal(p.state.opens.includes(done.taskSessionId), false)
  })
}

// ------------------------------------------------------------------------------------------------ a form of the tree
/** The plus of a row (Everything's adds to Default), the last row New Project, and the form that shows: what it is for, and its texts. */
const plus = (key) => (p) => p.press(p.nodes().find((n) => n.props[HOOK.add] === key))
const newProject = (p) => p.openRow(ROW.create)
const formOf = (p) => p.nodes().find((n) => n.props[HOOK.form] !== undefined)
const fieldsOf = (p) => below(formOf(p)).filter((n) => ['input', 'textarea'].includes(n.tag) && n.props.type !== 'radio')
const shownForm = (p) => { const form = formOf(p); return form === undefined ? null : [form.props[HOOK.form], fieldsOf(p).map((n) => n.props.value)] }
for (const [row, words, open, form] of [
  ['Everything\'s plus over the results', 'website', plus(DEFAULT), [DEFAULT, ['']]],
  ['Everything\'s plus over "nothing found"', 'zebra', plus(DEFAULT), [DEFAULT, ['']]],
  ['Everything\'s plus, no words yet', undefined, plus(DEFAULT), [DEFAULT, ['']]],
  ['a Project\'s plus, no words yet', undefined, plus(alpha.id), [alpha.id, ['']]],
  ['New Project, no words yet', undefined, newProject, [ROW.create, ['', '']]],
]) {
  caseTest('SEARCH-FORM-DT-01', row, `${row} → its form shows at once in the tree, and the search is closed: no field, no result, no note`, async (t) => {
    const p = await searching(t, { words })
    assert.deepEqual([p.tree(), shownForm(p)], [words === undefined, null], 'precondition')
    await open(p)
    assert.deepEqual([shownForm(p), p.tree()], [form, true])
    assert.deepEqual([p.field(), p.hits(), p.note(), p.opener().props['aria-label']], [undefined, [], null, en.open])
  })
}
for (const [row, leave] of [
  ['closed before the search', (p) => p.press(below(formOf(p)).find((n) => n.tag === 'button' && textOf(n) === en.cancel))],
  ['still open behind it', () => {}],
]) {
  caseTest('SEARCH-FORM-ST-01', row, `a form with a text in it, ${row}; the search shows its results; the plus → the form with that text; searched again → the results; the plus again → the text is still there`, async (t) => {
    const p = await sessionPage(t, { board: BOARD })
    const typed = 'Order more paper'
    await plus(DEFAULT)(p)
    fieldsOf(p)[0].props.onChange({ target: { value: typed } })
    await p.settle()
    assert.deepEqual(shownForm(p), [DEFAULT, [typed]], 'precondition')
    await leave(p)
    for (const time of ['first', 'again']) {
      await p.press(p.opener())
      assert.deepEqual([p.focused(), p.field().props.value], ['field', ''], time + ': the search opens, empty')
      await p.type('website')
      await p.tick(TYPED_MS)
      assert.deepEqual([p.hits().length > 0, shownForm(p)], [true, null], time + ': the results')
      await plus(DEFAULT)(p)
      assert.deepEqual([shownForm(p), p.field(), p.row(alpha.id) !== undefined], [[DEFAULT, [typed]], undefined, true], time + ': the form')
    }
    assert.deepEqual(p.state.boardAsks, [], 'nothing was added')
  })
}
caseTest('SEARCH-MENU-DT-01', 'a hit\'s own menu', 'a Project found by the search has the menu of its row (DESIGN §42.10); a task found beside it has none', async (t) => {
  const p = await searching(t, { words: 'website', listOwner: contextMenus().owner(() => null) })
  const targets = p.nodes().filter((n) => n.props[HOOK.hit] !== undefined).map((n) => [textOf(n).startsWith(alpha.name), n.props[MENU_TARGET]])
  assert.ok(targets.some(([project]) => project) && targets.some(([project]) => !project), 'precondition: both kinds are found')
  for (const [project, target] of targets) assert.equal(target === undefined ? undefined : JSON.parse(target).value.projectId, project ? alpha.id : undefined)
})
caseTest('SEARCH-LIVE-ST-01', 'the board moves on', 'a task that is added or renamed while its words are searched is found at once', async (t) => {
  const p = await searching(t, { words: 'website' })
  await p.frame(TOPIC.board, boardFrame({ projects: [alpha, beta, old], cards: [page, { ...own, title: 'Paper for the website' }, done, dropped] }))
  assert.deepEqual(p.names(GROUP.active), [alpha.name, 'Paper for the website'])
})
caseTest('SEARCH-ROW-EP-01', 'the magnifier\'s place', 'the magnifier stands in Everything\'s row beside its plus, and in no other row', async (t) => {
  const p = await sessionPage(t, { board: BOARD })
  const openers = p.nodes().filter((n) => n.props['data-fishball-search-open'] !== undefined)
  assert.equal(openers.length, 1)
  const holder = p.nodes().filter((n) => below(n).includes(openers[0]) && below(n).some((one) => one.props[ROW.kind] === ROW.main)).at(-1)
  assert.deepEqual(below(holder).filter((n) => n.props[ROW.kind] !== undefined).map((n) => n.props[ROW.kind]), [ROW.main])
  assert.ok(below(holder).some((n) => n.props[HOOK.add] !== undefined), 'the plus')
})
