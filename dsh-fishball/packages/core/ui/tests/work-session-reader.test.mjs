/**
 * The work session reader (session detail, 2026-12): how one session's record is drawn, on the live page
 * (./support/work-page.mjs: DSH's React and primitives, Chromium). Expected values are the requirements'.
 * Techniques: UC (open from the sidebar), DT (kind of entry × folded / open × mouse / Enter / Space; a call's state × what
 * its folded row says), EP (where a text with HTML in it stands).
 */
import assert from 'node:assert/strict'
import { after } from 'node:test'
import { BROWSER, chromeBinary } from 'fishball-test-helpers/browser'
import { caseTest } from 'fishball-test-helpers/cases'
import { stopFrameEnvironment } from './package/narrow-frame.mjs'
import { TARGET, entry, say, stopWorkPage, tool, workPage } from './support/work-page.mjs'
import { TREE, defaultProject, treePage } from './support/tree-page.mjs'

after(stopWorkPage)
after(stopFrameEnvironment)
const browserCase = (id, row, title, fn) => caseTest(id, row, title, async (t) => { if (!chromeBinary()) { t.skip(BROWSER.skipNoChrome); return } await fn(t) })
const ID = 's-1'
const one = (entries, more = {}) => ({ [ID]: { title: 'fbtest fix the build', state: 'running', entries, ...more } })
const WORDS = Object.freeze({
  zh: Object.freeze({ running: '运行中', waiting: '等你处理', openAll: '全部展开', foldAll: '全部收起', whole: '看全部', exit: (n) => '退出码 ' + n, failed: '失败', agent: '子代理的过程暂不显示', back: '返回' }),
  en: Object.freeze({ running: 'Running', waiting: 'Waiting for you', openAll: 'Open all', foldAll: 'Fold all', whole: 'Show all', exit: (n) => 'Exit code ' + n, failed: 'Failed', agent: 'Its steps are not shown yet', back: 'Back' }),
})
const zh = WORDS.zh
const flat = (text) => text.replace(/\s+/g, ' ')
/** Asserts on a page with nothing thrown or logged on the way. */
const clean = async (p) => assert.deepEqual(await p.read('errors'), [], 'the page\'s errors')

for (const lang of ['zh', 'en']) {
  browserCase('WSR-UC-01', lang, 'a press on a session in the sidebar opens it in the centre: its title, state and target name, its entries in order with the newest in view; its sidebar row is the current one; nothing there can be typed into or sent; only the record is read, by GET', async (t) => {
    const w = WORDS[lang]
    const texts = Array.from({ length: 40 }, (_, i) => 'fbtest line ' + (i + 1) + '.')
    const p = await workPage(t, { ...one(texts.map((text, i) => say(i + 1, text))), 's-2': { title: 'fbtest waits', state: 'waiting', entries: [say(1, 'fbtest other')] } }, { lang })
    await p.openFromSide(ID)
    const view = await p.view()
    assert.equal(view.title, 'fbtest fix the build')
    for (const word of [w.running, TARGET.name]) assert.ok(view.text.includes(word), 'shows ' + word + ': ' + view.text.slice(0, 200))
    assert.deepEqual(view.entries.map((e) => e.trim()), texts)
    const [last, pane] = [await p.entry('fbtest line 40.'), await p.read('scroll')]
    assert.ok(last.bottom <= pane.lower + 1 && last.top >= pane.upper, 'the newest is in view: ' + JSON.stringify([last, pane]))
    assert.deepEqual((await p.read('side')).map(({ id, current }) => [id, current]), [[ID, true], ['s-2', false]])
    assert.deepEqual([await p.read('elsewhere'), await p.read('fields')], [null, 0])
    await p.openFromSide('s-2')
    assert.ok((await p.view()).text.includes(w.waiting))
    assert.deepEqual((await p.read('side')).map(({ id, current }) => [id, current]), [[ID, false], ['s-2', true]])
    assert.deepEqual([...new Set((await p.read('calls')).map((c) => c.method + ' ' + c.path))], ['GET /api/fishball/work-session'])
    await clean(p)
  })
}

/** [what folds, its entry with `head` in what it says folded and `deep` only in its detail] */
const FOLDED = [
  ['a thought', entry(1, { type: 'reasoning', text: 'head-1\ndeep-1' })],
  ['a command', tool(2, 'command', 'head-2', { output: 'deep-2', exitCode: 0 })],
  ['another call', tool(3, 'other', 'head-3', { output: 'deep-3' })],
  ['a text the system added', entry(4, { type: 'message', role: 'context', text: 'head-4\ndeep-4' })],
  ['a plan', entry(5, { type: 'plan', steps: [{ text: 'head-5', status: 'in_progress' }, { text: 'deep-5', status: 'pending' }] })],
  ['a question', entry(6, { type: 'question', questions: ['head-6'], answer: 'deep-6' })],
  ['an approval', entry(7, { type: 'approval', requestId: 'r-7', summary: 'head-7', reason: 'deep-7', decision: 'allowed-once' })],
]
browserCase('WSR-DT-01', FOLDED.map(([label]) => label).join(', '), 'each is a folded row without its detail; a mouse press, Enter and Space each open and fold it alone; 全部展开 opens all, 全部收起 folds all', async (t) => {
  const p = await workPage(t, one(FOLDED.map(([, e]) => e), { state: 'waiting' }))
  await p.openFromSide(ID)
  const deep = async () => { const { text } = await p.view(); return FOLDED.map((_, i) => i + 1).filter((n) => text.includes('deep-' + n)) }
  const all = FOLDED.map((_, i) => i + 1)
  assert.deepEqual(await deep(), [], 'details shown at first')
  for (const [i, [label]] of FOLDED.entries()) {
    const text = 'head-' + (i + 1)
    for (const [way, press] of [['mouse', () => p.toggle(text)], ['Enter', () => p.key('enter')], ['Space', () => p.key('space')]]) {
      if (way !== 'mouse') assert.ok(await p.read('focusEntry', text), label + ' takes the keyboard')
      await press()
      assert.deepEqual([await deep(), (await p.entry(text)).open], [[i + 1], true], label + ' opened by ' + way)
      await press()
      assert.deepEqual([await deep(), (await p.entry(text)).open], [[], false], label + ' folded by ' + way)
    }
  }
  await p.toggle('head-3')
  await p.button(zh.openAll)
  assert.deepEqual(await deep(), all)
  await p.toggle('head-2')
  assert.deepEqual(await deep(), all.filter((n) => n !== 2), 'one row folded after 全部展开')
  await p.button(zh.foldAll)
  assert.deepEqual(await deep(), [])
  await clean(p)
})

/** Red: its first channel far over the others. */
const isRed = ([r, g, b] = []) => r > 150 && r > g + 60 && r > b + 60
for (const lang of ['zh', 'en']) {
  browserCase('WSR-DT-02', lang, 'folded calls: a failed command says its exit code in red, another failed call that it failed, in red; a finished one neither; a subagent\'s says, folded and open, that its steps are not shown yet', async (t) => {
    const w = WORDS[lang]
    const p = await workPage(t, one([
      tool(1, 'command', 'call-one', { status: 'failed', exitCode: 1, output: 'x' }), tool(2, 'command', 'call-255', { status: 'failed', exitCode: 255 }),
      tool(3, 'search', 'call-search', { status: 'failed', output: 'x' }), tool(4, 'command', 'call-good', { exitCode: 0 }), tool(5, 'agent', 'call-agent', { input: 'look around', output: 'found' }),
    ]), { lang })
    await p.openFromSide(ID)
    for (const [text, word] of [['call-one', w.exit(1)], ['call-255', w.exit(255)], ['call-search', w.failed]]) {
      assert.ok((await p.entry(text)).text.includes(word), text + ' says ' + word + ': ' + (await p.entry(text)).text)
      assert.ok(isRed(await p.read('colour', text, word)), word + ' is red: ' + (await p.read('colour', text, word)))
    }
    const good = (await p.entry('call-good')).text
    assert.ok(![w.exit(0), w.failed].some((word) => good.includes(word)), good)
    assert.ok((await p.entry('call-agent')).text.includes(w.agent))
    await p.toggle('call-agent')
    assert.deepEqual([(await p.entry('call-agent')).open, (await p.entry('call-agent')).text.includes(w.agent)], [true, true])
    await clean(p)
  })
}

/** [the call, the session's state, whether it shows a sign of work] */
for (const [row, status, state, works] of [
  ['running call, running session', 'running', 'running', true],
  ['call of a stopped turn, running session', 'stopped', 'running', false],
  ['call left running, idle session', 'running', 'idle', false],
]) {
  browserCase('WSR-DT-03', row, row + ' → ' + (works ? 'a sign of work' : 'no spinner nor any other sign of work') + ', folded and open', async (t) => {
    const p = await workPage(t, { ...one([tool(1, 'command', 'call-slow', { status })]) }, { still: false })
    await p.openFromSide(ID)
    if (state !== 'running') await p.ask('change', ID, [], { state })
    const working = async () => { const { moving, loading } = await p.entry('call-slow'); return moving || loading }
    const folded = await working()
    await p.toggle('call-slow')
    assert.deepEqual({ folded, open: await working() }, { folded: works, open: works })
  })
}

browserCase('WSR-DT-04', 'terminal', 'a call that is done without an exit code (a terminal that still runs) reads as done, not as failed; a failed one without it says so', async (t) => {
  const p = await workPage(t, one([tool(1, 'command', 'call-open', { output: 'shown' }), tool(2, 'command', 'call-broken', { status: 'failed', output: 'shown' })]))
  await p.openFromSide(ID)
  await p.button(zh.openAll)
  assert.ok(!(await p.entry('call-open')).text.includes('没有退出码'), (await p.entry('call-open')).text)
  assert.ok((await p.entry('call-broken')).text.includes('没有退出码'), (await p.entry('call-broken')).text)
})

browserCase('WSR-EP-01', 'details', 'an edit\'s diff (a changed and a new file), a read with the file\'s own line numbers and a command\'s output with its exit code are drawn; an entry with a parent is indented', async (t) => {
  const p = await workPage(t, one([
    tool(1, 'edit', 'call-edit', { diffs: [{ path: 'src/a.js', change: 'edit', old: 'was-this', new: 'is-this' }, { path: 'src/new.js', change: 'add', old: null, new: 'all-new' }] }),
    tool(2, 'read', 'call-read', { startLine: 41, output: 'alpha\nbeta' }), tool(3, 'command', 'call-run', { status: 'failed', exitCode: 3, output: 'boom-1\nboom-2' }),
    tool(4, 'agent', 'call-agent'), say(5, 'of-the-agent', { parent: 'e4' }), tool(6, 'read', 'agent-read', { parent: 'e4' }),
  ]))
  await p.openFromSide(ID)
  const left = Object.fromEntries(await Promise.all(['call-run', 'call-agent', 'of-the-agent', 'agent-read'].map(async (text) => [text, (await p.entry(text)).left])))
  assert.equal(left['call-run'], left['call-agent'])
  assert.ok(left['agent-read'] > left['call-agent'] + 8 && left['of-the-agent'] > left['call-agent'] + 8, JSON.stringify(left))
  await p.button(zh.openAll)
  const read = async (text) => flat((await p.entry(text)).text)
  for (const word of ['src/a.js', 'was-this', 'is-this', 'src/new.js', 'all-new']) assert.ok((await read('call-edit')).includes(word), 'the diff shows ' + word + ': ' + await read('call-edit'))
  assert.match(await read('call-read'), /41 alpha 42 beta/)
  assert.match(await read('call-run'), /boom-1 boom-2/)
  assert.ok((await read('call-run')).includes(zh.exit(3)))
  await clean(p)
})

browserCase('WSR-ST-01', 'cut entries', 'a cut answer and a cut output each have 看全部, which reads that entry alone and replaces it by the whole: the button goes, the row stays open and the others stay as they are', async (t) => {
  const p = await workPage(t, one([say(1, 'answer-start', { truncated: true }), tool(2, 'command', 'call-long', { output: 'out-start', truncated: true }), say(3, 'uncut')], { wholes: { e1: { text: 'answer-start answer-end' }, e2: { output: 'out-start\nout-end' } } }))
  await p.openFromSide(ID)
  assert.equal((await p.view()).buttons.filter((b) => b === zh.whole).length, 1, 'the open text\'s own')
  let from = await p.read('mark')
  await p.button(zh.whole)
  assert.deepEqual(await p.reads(from), [['entry', 'e1']])
  assert.ok((await p.entry('answer-start')).text.includes('answer-end'))
  await p.toggle('call-long')
  from = await p.read('mark')
  await p.button(zh.whole)
  assert.deepEqual(await p.reads(from), [['entry', 'e2']])
  const call = await p.entry('call-long')
  assert.deepEqual([call.open, call.text.includes('out-end')], [true, true])
  const view = await p.view()
  assert.deepEqual([view.buttons.includes(zh.whole), view.entries.length], [false, 3])
  await clean(p)
})

browserCase('WSR-EP-02', 'HTML in a text', 'HTML in a title, the owner\'s and the agent\'s words, a thought, a command, its output, a diff, a plan and an answer is shown as the text it is; nothing of it becomes an element or runs', async (t) => {
  const planted = (n) => 'n' + n + ' <img data-planted src=x onerror="window.fbtestHit=true"><script>window.fbtestHit=true</script>'
  const p = await workPage(t, one([
    entry(1, { type: 'message', role: 'principal', text: planted(1) }), say(2, planted(2)), entry(3, { type: 'reasoning', text: planted(3) }),
    tool(4, 'command', planted(4), { output: planted(5), exitCode: 0 }), tool(6, 'edit', 'file', { diffs: [{ path: planted(6), change: 'edit', old: planted(7), new: planted(8) }] }),
    entry(9, { type: 'plan', steps: [{ text: planted(9), status: 'completed' }] }), entry(10, { type: 'question', questions: [planted(10)], answer: planted(11) }),
  ], { title: planted(0) }))
  await p.openFromSide(ID)
  await p.button(zh.openAll)
  const { text, title } = await p.view()
  assert.equal(title, planted(0))
  for (let n = 1; n <= 11; n += 1) assert.ok(flat(text).includes('n' + n + ' <img data-planted src=x'), 'text ' + n + ' is shown as it is: ' + text)
  assert.deepEqual(await p.read('hit'), { ran: false, elements: 0 })
})

browserCase('WSR-ST-02', 'the page\'s own sessions', 'while DSH\'s centre shows the reader no conversation row of the sidebar is the current one; back on the conversation its row is again', async (t) => {
  const p = await treePage(t, [defaultProject()])
  const current = async () => (await p.rows()).filter((r) => r.current).map((r) => r.kind)
  assert.deepEqual(await current(), [TREE.kind.main], 'precondition: main is shown')
  await p.tab.evaluate('__lite.showPanel("fishball-work-session")')
  assert.deepEqual(await current(), [])
  await p.tab.evaluate('__lite.showPanel(null)')
  assert.deepEqual(await current(), [TREE.kind.main])
})
