/**
 * The panel of the presets (DESIGN §51.5, client.presets.js): the list, each rule's page, and what can be done there. On the scripted
 * page (./support/presets-page.mjs); expected values are the requirements'.
 * Techniques: EP (readers, states of the list), BVA (none, one), DT (whose rule × what it offers), ST (where Back goes, late answers), UC.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred, findAll } from 'fishball-test-helpers/react-shim'
import { P, PRESETS, ok, preset, presetsPage, refused } from './support/presets-page.mjs'
import { UI } from './support/ui-page.mjs'

const CHAIN = [P.own, P.top, P.main]
const PRESETS_OF = Object.freeze([
  preset(P.own, 'own-work'), preset(P.own, 'own-talk', { reader: 'project' }), preset(P.own, 'general'),
  preset(P.top, 'top-work'), preset(P.main, 'main-work'), preset(P.main, 'main-talk', { reader: 'project' }),
])
const library = (presets = PRESETS_OF, projects = CHAIN) => ({ read: () => ok(projects, presets) })
const WORDS = Object.freeze({
  zh: Object.freeze({ filters: ['全部', '项目会话', '工作会话'], date: '3月5日', general: ['通用', '始终生效'] }),
  en: Object.freeze({ filters: ['All', 'Project Sessions', 'Work Sessions'], date: 'March 5', general: ['General', 'Always applies'] }),
})

/* ---- The list ---- */

for (const lang of ['zh', 'en']) {
  caseTest('PAN-UC-01', lang, 'the Project\'s own presets stand open; each level above it, nearest first, is folded with its number until it is pressed', async (t) => {
    const p = await presetsPage(t, { ...library(), lang })
    await p.open()
    assert.deepEqual([p.panelNow(), p.reads], [PRESETS.panel, [P.own.id]])
    const levels = p.levels()
    assert.deepEqual(levels.map(({ id, folds, open, presets }) => [id, folds, open, presets]), [
      [P.own.id, false, undefined, ['work own-work', 'project own-talk', 'work general']], [P.top.id, true, false, []], [P.main.id, true, false, []],
    ])
    for (const [i, [project, count]] of [[P.own, 3], [P.top, 1], [P.main, 2]].entries()) assert.ok(levels[i].head.includes(project.name) && levels[i].head.includes(String(count)), levels[i].head)
    await p.pressLevel(P.main)
    assert.deepEqual(p.levels().map(({ presets }) => presets.length), [3, 0, 2], 'that level alone')
    await p.pressLevel(P.main)
    assert.deepEqual(p.levels().map(({ presets }) => presets.length), [3, 0, 0])
  })
}

for (const lang of ['zh', 'en']) caseTest('PAN-EP-01', lang, 'a row says the preset\'s title, when it is chosen and whom it is for, but not its text; a general one says that it always holds', async (t) => {
  const p = await presetsPage(t, { ...library(), lang })
  await p.open()
  for (const word of ['title of own-talk', 'about own-talk', WORDS[lang].filters[1]]) assert.ok(p.row(P.own, 'own-talk', 'project').toLowerCase().includes(word.toLowerCase()), word)
  const general = p.row(P.own, 'general')
  for (const word of WORDS[lang].general) assert.ok(general.includes(word), general)
  assert.ok(!p.text().includes('body of') && !general.includes('title of'))
})

caseTest('PAN-EP-08', 'unreadable files', 'are named above the list, which shows the others', async (t) => {
  const p = await presetsPage(t, { read: () => ok(CHAIN, PRESETS_OF, ['fishball/presets/p_own/work/a/PRESET.md', 'b']) })
  await p.open()
  assert.deepEqual(p.alerts(), ['Unreadable: fishball/presets/p_own/work/a/PRESET.md, b'])
  assert.equal(p.levels().length, 3)
})

const LONG = [preset(P.own, 'own-one', { title: 'Alpha title' }), preset(P.top, 'top-one', { when: 'The Beta occasion' }), preset(P.main, 'main-one', { body: 'line\nthe Gamma body' }), preset(P.main, 'main-two')]
for (const [words, found] of [
  ['alpha', ['work own-one']], ['BETA', ['work top-one']], ['gamma BODY', ['work main-one']], ['  gamma ', ['work main-one']], ['body of', ['work own-one', 'work top-one', 'work main-two']],
]) {
  caseTest('PAN-EP-02', JSON.stringify(words), 'the search looks in title, occasion and text whatever the case, and shows what it finds in the folded levels too', async (t) => {
    const p = await presetsPage(t, library(LONG))
    await p.open()
    await p.search(words)
    assert.deepEqual(p.shown(), found)
  })
}

caseTest('PAN-ST-01', 'an emptied search', 'folds the levels above again', async (t) => {
  const p = await presetsPage(t, library(LONG))
  await p.open()
  await p.search('title')
  assert.equal(p.shown().length, 4)
  await p.search('')
  assert.deepEqual(p.shown(), ['work own-one'])
})

for (const lang of ['zh', 'en']) for (const [i, [value, shown]] of [
  ['null', ['work own-work', 'project own-talk', 'work general', 'work top-work', 'work main-work', 'project main-talk']], ['project', ['project own-talk', 'project main-talk']], ['work', ['work own-work', 'work general', 'work top-work', 'work main-work']],
].entries()) {
  caseTest('PAN-DT-01', lang + ' ' + WORDS[lang].filters[i], 'the filter shows the presets for those sessions', async (t) => {
    const p = await presetsPage(t, { ...library(), lang })
    await p.open()
    await p.filter(value)
    assert.deepEqual(p.filters(), WORDS[lang].filters.map((label, at) => [label, at === i]))
    for (const { id, folds } of p.levels()) if (folds) await p.pressLevel({ id })
    assert.deepEqual(p.shown(), shown)
  })
}

/** [what the list is like, the page's answer, what the owner does, the words] */
for (const [what, presets, act, zh, en] of [
  ['no preset at all', [], async () => {}, '暂无预设', 'No Presets'],
  ['a search that finds none', PRESETS_OF, (p) => p.search('nowhere'), '没有找到', 'Not Found'],
  ['a filter that leaves none', [preset(P.own, 'one')], (p) => p.filter('project'), '没有找到', 'Not Found'],
]) for (const [lang, words] of [['zh', zh], ['en', en]]) {
  caseTest('PAN-EP-03', lang + ' ' + what, 'says so, with no level', async (t) => {
    const p = await presetsPage(t, { ...library(presets), lang })
    await p.open()
    await act(p)
    assert.ok(p.text().includes(words), p.text())
    assert.deepEqual(p.levels(), [])
  })
}

for (const [what, failure] of [['a refusal', () => refused(404)], ['no connection', () => 'reject']]) {
  caseTest('PAN-ST-02', what, 'loading is said until the answer is there; after a failure, which is said, Retry reads again', async (t) => {
    const answers = [deferred(), deferred()]
    let asked = 0
    const p = await presetsPage(t, { read: () => answers[asked++].promise })
    await p.open()
    assert.ok(p.text().includes('Loading…'), p.text())
    answers[0].resolve(failure())
    await p.ui.settle()
    assert.deepEqual([p.alerts().length, p.actions(), p.levels()], [1, ['retry'], []])
    await p.act('retry')
    assert.equal(asked, 2)
    answers[1].resolve(ok(CHAIN, PRESETS_OF))
    await p.ui.settle()
    assert.deepEqual([p.alerts(), p.levels().length], [[], 3])
  })
}

/* ---- A rule's page ---- */

const FACTS = { zh: { project: '给项目会话', work: '给工作会话' }, en: { project: 'For project sessions', work: 'For work sessions' } }
for (const lang of ['zh', 'en']) for (const [reader, more, facts] of [['project', {}, []], ['work', { agent: 'claude', model: 'p/m', effort: 'high' }, ['claude', 'p/m', 'high']]]) {
  caseTest('PAN-EP-04', lang + ' ' + reader, 'a preset\'s page has its title, whom it is for, what it chooses for a start, when it was changed, and its whole text', async (t) => {
    const body = '# Always\n\n- `npm test`\n\n' + 'long '.repeat(400)
    const p = await presetsPage(t, { ...library([preset(P.own, 'one', { reader, body, ...more })]), lang })
    await p.open()
    await p.pressPreset(P.own, 'one', reader)
    assert.equal(p.title(), 'title of one')
    const text = p.text()
    for (const word of [FACTS[lang][reader], WORDS[lang].date, ...facts]) assert.ok(text.includes(word), word + ': ' + text.slice(0, 200))
    assert.deepEqual(p.body(), [body])
  })
}

caseTest('PAN-EP-05', 'HTML in a text', 'goes to DSH\'s Markdown as the text it is; nothing is set as HTML', async (t) => {
  const body = 'a <img src=x onerror="fbtest()"> b'
  const p = await presetsPage(t, library([preset(P.own, 'one', { title: '<b>title</b>', body })]))
  await p.open()
  await p.pressPreset(P.own, 'one')
  assert.deepEqual([p.title(), p.body()], ['<b>title</b>', [body]])
  assert.deepEqual(findAll(p.ui.tree(), (n) => n.props.dangerouslySetInnerHTML !== undefined || n.tag === 'img'), [])
})

caseTest('PAN-EP-06', 'a preset without a date', 'its page is shown without one', async (t) => {
  const p = await presetsPage(t, library([preset(P.own, 'one', { updatedAt: null })]))
  await p.open()
  await p.pressPreset(P.own, 'one')
  assert.ok(p.text().includes(FACTS.en.work) && !/changed|Invalid|1970/.test(p.text()), p.text())
})

/** [whose rule, the Project at rest, what the page offers] */
const SLEEPING = { ...P.own, archived: true, sessionId: null }
for (const [what, project, chain, offered] of [
  ['its own', P.own, CHAIN, ['edit', 'remove']], ['one from above', P.top, CHAIN, ['edit']], ['Everything\'s, from above', P.main, CHAIN, ['edit']],
  ['its own, archived', SLEEPING, [SLEEPING, P.top, P.main], []],
  ['its own, without a conversation', P.own, [{ ...P.own, sessionId: null }, P.top, P.main], ['remove']],
]) {
  caseTest('PAN-DT-02', what, 'the page offers ' + (offered.join(' and ') || 'neither edit nor delete'), async (t) => {
    const p = await presetsPage(t, library([preset(project, 'one')], chain))
    await p.open()
    if (project.id !== P.own.id) await p.pressLevel(project)
    await p.pressPreset(project, 'one')
    assert.deepEqual(p.actions(), offered)
  })
}

/* ---- Deleting ---- */

caseTest('PAN-UC-02', 'delete', 'one question first, which names the preset; then the preset is deleted, the others are told, and the list is read again', async (t) => {
  let presets = PRESETS_OF
  const p = await presetsPage(t, { read: () => ok(CHAIN, presets), post: () => { presets = PRESETS_OF.slice(1); return { status: 200, json: { ok: true } } } })
  await p.open()
  await p.pressPreset(P.own, 'own-work')
  await p.act('remove')
  assert.deepEqual([p.posts, p.actions()], [[], ['cancel', 'confirm']])
  assert.ok(p.alerts()[0].includes('title of own-work'))
  await p.act('confirm')
  assert.deepEqual([p.posts, p.sent], [[{ projectId: P.own.id, reader: 'work', remove: 'own-work' }], [PRESETS.changed]])
  assert.deepEqual([p.levels()[0].presets, p.reads.length], [['project own-talk', 'work general'], 2])
})

caseTest('PAN-DT-03', 'Cancel', 'sends nothing and leaves the page as it was', async (t) => {
  const p = await presetsPage(t, library())
  await p.open()
  await p.pressPreset(P.own, 'own-work')
  await p.act('remove')
  await p.act('cancel')
  assert.deepEqual([p.posts, p.sent, p.alerts(), p.actions(), p.title()], [[], [], [], ['edit', 'remove'], 'title of own-work'])
})

for (const [what, post] of [['a refusal', () => refused()], ['no connection', () => 'reject']]) {
  caseTest('PAN-DT-04', what, 'a deletion that failed is said on the preset\'s page, tells nobody, and can be tried again', async (t) => {
    const p = await presetsPage(t, { ...library(), post })
    await p.open()
    await p.pressPreset(P.own, 'own-work')
    await p.act('remove')
    await p.act('confirm')
    assert.deepEqual([p.alerts(), p.sent, p.title(), p.actions()], [['Deleting Failed'], [], 'title of own-work', ['edit', 'remove']])
    await p.act('remove')
    assert.equal(p.alerts().length, 1)
    assert.ok(p.alerts()[0].includes('title of own-work'), 'the question, not the old failure')
  })
}

/* ---- Edit in Chat ---- */

for (const [what, project] of [['its own', P.own], ['one from above', P.top], ['Everything\'s', P.main]]) {
  caseTest('PAN-UC-03', what, 'Edit in Chat opens the conversation of the Project that holds the preset and writes into its empty composer which preset is meant', async (t) => {
    const p = await presetsPage(t, library([preset(project, 'one')]))
    await p.open()
    if (project !== P.own) await p.pressLevel(project)
    await p.pressPreset(project, 'one')
    await p.act('edit')
    // The conversation takes the page's centre, and its composer comes a moment later.
    await p.leave(null)
    await p.pass(300)
    const typed = await p.composer(project.sessionId)
    await p.pass(500)
    assert.deepEqual([p.opened.map(({ projectId, sessionId }) => [projectId, sessionId]), p.homePresses()], project === P.main ? [[], 1] : [[[project.id, project.sessionId]], 0])
    assert.equal(typed.length, 1)
    assert.ok(typed[0].includes('title of one') && typed[0].includes('(one, Work sessions)'), typed[0])
    assert.deepEqual([p.alerts(), p.posts], [[], []])
  })
}

for (const [what, held, writes] of [
  ['empty', {}, 1], ['only spaces', { draft: '  \n' }, 1], ['words of the owner', { draft: 'fbtest my words' }, 0], ['a file', { attachmentIds: ['a_1'] }, 0],
]) {
  caseTest('PAN-DT-05', what, 'the draft is written only into a composer that holds nothing', async (t) => {
    const p = await presetsPage(t, library())
    const typed = await p.composer(P.own.sessionId, held)
    await p.open()
    await p.pressPreset(P.own, 'own-work')
    await p.act('edit')
    await p.pass(500)
    assert.deepEqual([typed.length, p.opened.length], [writes, 1])
  })
}

for (const [what, opens] of [['the conversation does not open', false], ['its composer never comes', true]]) {
  caseTest('PAN-DT-06', what, 'the page says that opening failed, and no other conversation gets the draft', async (t) => {
    const p = await presetsPage(t, { ...library(), opens })
    const other = await p.composer(P.main.sessionId)
    await p.open()
    await p.pressPreset(P.own, 'own-work')
    await p.act('edit')
    await p.pass(4000)
    assert.deepEqual([p.alerts(), other], [['Opening Failed'], []])
  })
}

/* ---- Where Back goes, and answers that come late ---- */

for (const before of [null, 'plugins']) {
  caseTest('PAN-ST-03', String(before), 'Back on a preset\'s page goes to the list with its search and filter kept; on the list, to the panel that was open before', async (t) => {
    const p = await presetsPage(t, { ...library(), panel: before })
    await p.open()
    await p.filter('work')
    await p.search('own-')
    await p.pressPreset(P.own, 'own-work')
    await p.act('back')
    assert.deepEqual([p.panelNow(), p.field().props.value, p.shown()], [PRESETS.panel, 'own-', ['work own-work']])
    await p.act('back')
    assert.equal(p.panelNow(), before)
  })
}

caseTest('PAN-ST-04', 'opened twice', 'opened for another Project while it is shown, it starts there anew and Back still goes to what was open before both', async (t) => {
  const p = await presetsPage(t, { read: (id) => ok([Object.values(P).find((project) => project.id === id)], [preset({ id }, 'one')]), panel: 'plugins' })
  await p.open(P.own)
  await p.search('one')
  await p.open(P.main)
  assert.deepEqual([p.levels().map(({ id }) => id), p.field().props.value], [[P.main.id], ''])
  await p.act('back')
  assert.equal(p.panelNow(), 'plugins')
})

caseTest('PAN-ST-05', 'the owner goes elsewhere', 'closes it: back on the panel without being opened it shows nothing, and an answer on its way changes nothing', async (t) => {
  const late = deferred()
  const p = await presetsPage(t, { read: () => late.promise })
  await p.open()
  await p.leave('plugins')
  late.resolve(ok(CHAIN, PRESETS_OF))
  await p.ui.settle()
  await p.leave(PRESETS.panel)
  assert.deepEqual([p.text().trim(), p.levels()], ['', []])
})

caseTest('PAN-ST-06', 'a slow answer', 'for the Project that was shown before is dropped, whether it comes before or after the other\'s', async (t) => {
  for (const order of [[P.own, P.main], [P.main, P.own]]) await t.test('first ' + order[0].name, async (one) => {
    const answers = { [P.own.id]: deferred(), [P.main.id]: deferred() }
    const p = await presetsPage(one, { read: (id) => answers[id].promise })
    await p.open(P.own)
    await p.open(P.main)
    for (const { id } of order) { answers[id].resolve(ok([{ ...P.own, id }], [preset({ id }, 'one')])); await p.ui.settle() }
    assert.deepEqual(p.levels().map(({ id }) => id), [P.main.id])
  })
})

/* ---- The words ---- */

/** Every text of `words` by its key, those that take something filled in. */
const texts = (words, at = '') => Object.entries(words).flatMap(([key, value]) => (typeof value === 'object' ? texts(value, at + key + '.')
  : [[at + key, typeof value === 'function' ? value(key === 'joined' ? ['x', 'y'] : 'x', { name: 'n' }, 'x') : value]]))
caseTest('PAN-EP-07', 'zh, en', 'both languages have the same texts, each says something, and none ends with a full stop', () => {
  const source = fs.readFileSync(UI.file('client.presets.js'), 'utf8')
  const found = /const TEXT = (Object\.freeze\(\{[\s\S]*?\n {4}\}\))\n/.exec(source)
  assert.ok(found, 'precondition: the texts are found')
  const { en, zh } = new Function('return ' + found[1])()
  assert.deepEqual(texts(zh).map(([key]) => key), texts(en).map(([key]) => key))
  for (const [key, text] of [...texts(zh), ...texts(en)]) assert.ok(text.trim() !== '' && !/[.。]$/.test(text.trim()), key + ': ' + text)
})
