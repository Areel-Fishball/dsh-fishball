/**
 * The work session reader while its session goes on (session detail, 2026-12): what it reads and when, what stays where
 * the owner is reading, refusals, leaving, the page's one reader id and late answers; on the live page (./support/work-page.mjs).
 * Techniques: ST (following, scrolling, leaving, order of answers), DT (refusal × something read or not), EP (ways out).
 */
import assert from 'node:assert/strict'
import { after } from 'node:test'
import { BROWSER, chromeBinary } from 'fishball-test-helpers/browser'
import { caseTest } from 'fishball-test-helpers/cases'
import { SEAM_WORK_SESSION } from './support/seam.mjs'
import { entry, say, stopWorkPage, tool, workPage } from './support/work-page.mjs'

after(stopWorkPage)
const browserCase = (id, row, title, fn) => caseTest(id, row, title, async (t) => { if (!chromeBinary()) { t.skip(BROWSER.skipNoChrome); return } await fn(t) })
const [ID, OTHER] = ['s-1', 's-2']
const one = (entries, more = {}) => ({ [ID]: { title: 'fbtest first', state: 'running', entries, ...more } })
const lines = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => say(from + i, 'line-' + (from + i) + '.'))
const at = (n) => 'line-' + n + '.'
const LATEST = '回到最新'
const OLDER = '更早的内容'
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1, what + ': ' + a + ' → ' + b)
const buttons = async (p) => (await p.view()).buttons

browserCase('WSF-ST-01', 'a new count', 'a new count reads only what changed (after=<the last next>); a finished call is updated in the row it has, which stays open; a new entry is added after it; counts during a read lead to one more read, not one each', async (t) => {
  const p = await workPage(t, one([say(1, 'hello'), tool(2, 'command', 'call-build', { status: 'running' }), say(3, 'meanwhile')]))
  await p.openFromSide(ID)
  await p.toggle('call-build')
  await p.read('keep', 'call-build')
  let from = await p.read('mark')
  await p.ask('change', ID, [{ ...tool(2, 'command', 'call-build', { status: 'failed', exitCode: 7, output: 'late-output' }), seq: 4 }])
  assert.deepEqual(await p.reads(from), [['after', '3']])
  const row = await p.entry('call-build')
  assert.deepEqual([row.open, row.text.includes('late-output'), row.text.includes('退出码 7')], [true, true, true], row.text)
  assert.ok((await p.read('kept', 'call-build')) !== null, 'the same element is on the page')
  assert.deepEqual((await p.view()).entries.map((e) => /hello|call-build|meanwhile/.exec(e)[0]), ['hello', 'call-build', 'meanwhile'])
  await p.read('hold', ['after'])
  from = await p.read('mark')
  for (const n of [5, 6, 7]) await p.ask('change', ID, [say(n, 'more-' + n)])
  assert.deepEqual(await p.reads(from), [['after', '4']], 'one read at a time')
  await p.read('hold', [])
  await p.ask('release')
  assert.deepEqual(await p.reads(from), [['after', '4'], ['after', '5']])
  assert.deepEqual((await p.view()).entries.slice(-3).map((e) => e.trim()), ['more-5', 'more-6', 'more-7'])
  assert.deepEqual(await p.read('errors'), [])
})

browserCase('WSF-ST-02', 'the end', 'at the end the newest stays in view as entries come; scrolled away nothing moves and 回到最新 is offered, which goes to the end and follows again', async (t) => {
  const p = await workPage(t, one(lines(1, 40)))
  const seen = async (text) => { const [e, pane] = [await p.entry(text), await p.read('scroll')]; return e.top >= pane.upper - 1 && e.bottom <= pane.lower + 1 }
  await p.openFromSide(ID)
  assert.ok(!(await buttons(p)).includes(LATEST))
  await p.ask('change', ID, lines(41, 45))
  assert.ok(await seen(at(45)), 'followed')
  await p.ask('scrollTo', 200)
  assert.ok((await buttons(p)).includes(LATEST))
  const before = (await p.entry(at(10))).top
  await p.ask('change', ID, lines(46, 50))
  near(before, (await p.entry(at(10))).top, 'what is on screen moved')
  assert.ok(!await seen(at(50)))
  await p.button(LATEST)
  assert.deepEqual([await seen(at(50)), (await buttons(p)).includes(LATEST)], [true, false])
  await p.ask('change', ID, lines(51, 52))
  assert.ok(await seen(at(52)), 'follows again')
})

/** The page of the newest 40 of 100 entries, at its top, 更早的内容 in view. */
async function atTop(t) {
  const p = await workPage(t, one(lines(1, 100), { limit: 40 }))
  await p.openFromSide(ID)
  await p.ask('scrollTo', 0)
  return p
}
browserCase('WSF-ST-03', 'earlier', '更早的内容 reads the page before the first entry and keeps what is on screen in place; it goes with the first entry of the session', async (t) => {
  const p = await atTop(t)
  for (const [first, more] of [[61, true], [21, false]]) {
    await p.ask('scrollTo', 0)
    const [from, before] = [await p.read('mark'), (await p.entry(at(first + 2))).top]
    await p.button(OLDER)
    assert.deepEqual(await p.reads(from), [['before', String(first)]])
    near(before, (await p.entry(at(first + 2))).top, 'line ' + (first + 2) + ' moved')
    assert.equal((await buttons(p)).includes(OLDER), more, 'more before line ' + Math.max(1, first - 40))
  }
  assert.deepEqual((await p.view()).entries.map((e) => e.trim()), lines(1, 100).map((e) => e.text))
})

browserCase('WSF-ST-04', 'earlier × a change', 'the session goes on while the earlier page is on its way: neither the change nor the page moves what is on screen', async (t) => {
  const p = await atTop(t)
  await p.read('hold', ['before'])
  const before = (await p.entry(at(63))).top
  await p.button(OLDER)
  await p.ask('change', ID, lines(101, 110))
  const change = (await p.entry(at(63))).top
  await p.ask('release')
  const page = (await p.entry(at(63))).top
  near(before, change, 'the change moved it')
  near(before, page, 'the earlier page moved it')
})

browserCase('WSF-ST-04', 'earlier refused', 'the earlier page is refused, then the session goes on: what is on screen stays in place in its pane', async (t) => {
  const p = await atTop(t)
  const place = async () => (await p.entry(at(66))).top - (await p.read('scroll')).upper
  await p.read('set', ID, { refusal: 'record-failed' })
  await p.button(OLDER)
  await p.read('set', ID, { refusal: null })
  const before = await place()
  await p.ask('change', ID, lines(101, 110))
  near(before, await place(), 'the change moved it')
})

/** 100 entries whose fifth is a call still running, read 40 at a time: the reader opens on 61–100. */
const OLD = 5
const oldCall = (fields) => tool(OLD, 'command', 'call-old', fields)
const RUNNING = Object.freeze({ status: 'running' })
/** The call as the change that ends it tells it: its old place, the newest seq. */
const ended = (seq) => ({ ...oldCall({ status: 'failed', exitCode: 7, output: 'late-output' }), seq })
const longSession = () => one(lines(1, 100).with(OLD - 1, oldCall(RUNNING)), { limit: 40 })
/** The positions of the shown entries, in the page's order. */
const places = async (p) => (await p.view()).entries.map((text) => (text.includes('call-old') ? OLD : Number(/line-(\d+)\./.exec(text)[1])))
const run = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
/** The old call's row as ended: nothing turns any more, and it says how it went. */
async function assertEnded(p) {
  if (!(await p.entry('call-old')).open) await p.toggle('call-old')
  const row = await p.entry('call-old')
  assert.deepEqual([row.loading, row.text.includes('退出码 7'), row.text.includes('late-output')], [false, true, true], row.text)
}
/** Presses 更早的内容 for the page before `first`: it is asked from there, and what is shown runs on without a gap. */
async function earlier(p, first, press = () => p.button(OLDER)) {
  const from = await p.read('mark')
  await press()
  assert.deepEqual((await p.reads(from)).filter(([part]) => part === 'before'), [['before', String(first)]])
  const start = Math.max(1, first - 40)
  assert.deepEqual([await places(p), (await buttons(p)).includes(OLDER)], [run(start, 100), start > 1], 'after the page before ' + first)
}

// When the old call ends: how many earlier pages were read before, and whether the next one is asked before it ends and arrives after.
for (const [when, pages, late] of [['on the newest page', 0, false], ['while the page next to it is on its way', 0, true], ['with one earlier page read', 1, false], ['while its own page is on its way', 1, true]]) {
  browserCase('WSF-ST-07', 'an old call ends ' + when, 'a call before every entry shown ends ' + when + ': it is not shown out of its place and 更早的内容 stays; pressing that reaches every entry between, once each and in order, and the call is shown as ended', async (t) => {
    const p = await workPage(t, longSession())
    await p.openFromSide(ID)
    let first = 61
    for (let n = 0; n < pages; n += 1, first -= 40) await earlier(p, first)
    const end = async () => {
      const from = await p.read('mark')
      await p.ask('change', ID, [ended(101)])
      assert.deepEqual(await p.reads(from), [['after', '100']], 'the change was read')
      assert.deepEqual(await places(p), run(first, 100), 'only what is next to each other is shown')
    }
    if (late) {
      await earlier(p, first, async () => {
        await p.read('hold', ['before'])
        await p.button(OLDER)
        assert.equal(await p.read('held'), 1, 'precondition: the earlier page is on its way')
        await end()
        await p.read('hold', [])
        await p.ask('release')
      })
      first -= 40
    } else {
      await end()
      assert.ok((await buttons(p)).includes(OLDER))
    }
    for (; first > 1; first -= 40) await earlier(p, first)
    await assertEnded(p)
    assert.deepEqual(await p.read('errors'), [])
  })
}

browserCase('WSF-ST-07', 'an old call ends, nothing older left', 'every entry of the session read: a call at its beginning that ends is updated at once in the row it has, asking for no earlier page', async (t) => {
  const p = await workPage(t, longSession())
  await p.openFromSide(ID)
  for (const first of [61, 21]) await earlier(p, first)
  await p.toggle('call-old')
  assert.equal((await p.entry('call-old')).loading, true, 'precondition: shown as running')
  await p.read('keep', 'call-old')
  const from = await p.read('mark')
  await p.ask('change', ID, [ended(101)])
  assert.deepEqual(await p.reads(from), [['after', '100']])
  assert.ok((await p.read('kept', 'call-old')) !== null, 'the same element is on the page')
  await assertEnded(p)
  assert.deepEqual([await places(p), await p.read('errors')], [run(1, 100), []])
})

const REFUSALS = [
  ['disconnected', { zh: /断开/, en: /disconnected/i }], ...['forbidden', 'not-managed', 'unknown-session', 'unknown-target'].map((code) => [code, { zh: /不再管理/, en: /no longer manages/i }]),
  ['record-unsupported', { zh: /更新.*连接器/, en: /update.*connector/i }], ['record-failed', { zh: /读取失败/, en: /failed/i }], ['network', { zh: /读取失败/, en: /failed/i }],
]
const RETRY = Object.freeze({ zh: '重试', en: 'Retry' })
for (const lang of ['zh', 'en']) {
  browserCase('WSF-DT-01', 'refused later, ' + lang, 'a session that was read and then refuses (each code) keeps what was read under a sentence of its own; only a failed read has ' + RETRY[lang] + ', and pressing it reads again; a good read takes the sentence away', async (t) => {
    const p = await workPage(t, one([say(1, 'kept-text')]), { lang })
    await p.openFromSide(ID)
    for (const [code, says] of REFUSALS) {
      await p.read('set', ID, { refusal: code })
      await p.ask('count', ID)
      const view = await p.view()
      assert.equal(view.status.length, 1, code + ': ' + JSON.stringify(view.status))
      assert.match(view.status[0], says[lang], code)
      assert.ok(view.text.includes('kept-text'), code + ' keeps what was read')
      const failed = ['record-failed', 'network'].includes(code)
      assert.equal(view.buttons.includes(RETRY[lang]), failed, code + ' offers a retry')
      await p.read('set', ID, { refusal: null })
      if (failed) await p.button(RETRY[lang])
      else await p.ask('count', ID)
      assert.deepEqual((await p.view()).status, [], code + ', then a good read')
    }
  })
}
browserCase('WSF-DT-01', 'refused from the start', 'a session that refuses its first read shows the code\'s sentence and no entry; a disconnected one does not say something is kept; once it can be read it is drawn', async (t) => {
  for (const [code, says] of REFUSALS) {
    const p = await workPage(t, one([say(1, 'first-text')], { refusal: code }))
    await p.openFromSide(ID)
    const view = await p.view()
    assert.deepEqual([view.entries, view.status.length], [[], 1], code)
    if (code === 'disconnected') { assert.match(view.status[0], /没有连接|断开/); assert.doesNotMatch(view.status[0], /以下|之前|断开前/) } else assert.match(view.status[0], says.zh, code)
    await p.read('set', ID, { refusal: null })
    await p.ask('count', ID)
    const next = await p.view()
    assert.deepEqual([next.status, next.entries.map((e) => e.trim())], [[], ['first-text']], code)
  }
})

for (const [way, leave, elsewhere] of [
  ['返回', (p) => p.button('返回'), 'the main conversation'],
  ['the main conversation', (p) => p.ask('select', null), 'the main conversation'],
  ['another panel', (p) => p.ask('select', 'fbtest-other'), 'another panel'],
]) {
  browserCase('WSF-ST-05', way, 'open, the session is read again within its lease; left by ' + way + ' the reader closes, no sidebar row is current and nothing is read any more; it opens anew', async (t) => {
    const p = await workPage(t, one([say(1, 'some-text')]))
    await p.openFromSide(ID)
    const beats = await p.read('beats')
    assert.ok(beats.some((ms) => ms < SEAM_WORK_SESSION.leaseMs), 'a repeated read within the lease: ' + beats)
    let from = await p.read('mark')
    await p.ask('beat')
    assert.deepEqual(await p.reads(from), [['after', '1']])
    await leave(p)
    assert.deepEqual([await p.view(), await p.read('elsewhere'), (await p.read('side')).map((s) => s.current)], [null, elsewhere, [false]])
    from = await p.read('mark')
    await p.ask('beat')
    await p.ask('count', ID)
    assert.deepEqual(await p.reads(from), [])
    await p.openFromSide(ID)
    assert.deepEqual([(await p.view()).entries.length, (await p.reads(from))[0]], [1, ['newest', null]])
    assert.deepEqual(await p.read('errors'), [])
  })
}

browserCase('WSF-ST-06', 'late answers', 'an answer (newest, earlier or whole) of a session no longer open is dropped, whether another one is open or none is', async (t) => {
  const p = await workPage(t, { ...one([say(1, 'mine-old'), say(2, 'mine-cut', { truncated: true })], { limit: 1 }), [OTHER]: { title: 'fbtest second', state: 'waiting', entries: [say(1, 'theirs')] } })
  await p.read('hold', ['newest'])
  await p.openFromSide(ID)
  await p.openFromSide(OTHER)
  await p.ask('release', OTHER)
  await p.ask('release', ID)
  let view = await p.view()
  assert.deepEqual([view.title, view.entries.map((e) => e.trim())], ['fbtest second', ['theirs']], 'the first answer after the second')
  await p.read('hold', ['before', 'entry'])
  await p.openFromSide(ID)
  await p.button(OLDER)
  await p.button('看全部')
  assert.equal(await p.read('held'), 2, 'precondition: both are on their way')
  await p.openFromSide(OTHER)
  await p.ask('release')
  view = await p.view()
  assert.deepEqual([view.title, view.entries.map((e) => e.trim()), view.status], ['fbtest second', ['theirs'], []])
  await p.openFromSide(ID)
  await p.button(OLDER)
  await p.ask('select', null)
  await p.ask('release')
  assert.equal(await p.view(), null)
  assert.deepEqual(await p.read('errors'), [])
})

browserCase('WSF-EP-01', 'opened for a task', 'opened with a task the reader shows the task\'s title and 打开任务, which opens it; opened without one it has neither; the language changes in place', async (t) => {
  const p = await workPage(t, one([entry(1, { type: 'reasoning', text: 'think-head\nthink-deep' })]))
  await p.ask('openWithTask', p.target(ID), 'fbtest the task')
  assert.ok((await p.view()).text.includes('fbtest the task'))
  await p.button('打开任务')
  assert.equal(await p.read('taskOpened'), 1)
  await p.toggle('think-head')
  await p.ask('language', 'en')
  const view = await p.view()
  assert.ok(view.buttons.includes('Open task') && view.text.includes('Thinking') && view.text.includes('think-deep'), view.text)
  assert.doesNotMatch(view.text, /[\u4e00-\u9fff]/, 'no Chinese word is left')
  await p.ask('open', p.target(ID))
  assert.deepEqual([(await p.view()).text.includes('fbtest the task'), (await buttons(p)).includes('Open task')], [false, false])
})

const two = () => ({ ...one([say(1, 'first-text')]), [OTHER]: { title: 'fbtest second', state: 'running', entries: [say(1, 'second-text')] } })
/** The one reader id of the page's following reads, all of which carry it. */
async function readerOf(p) {
  const ids = [...new Set((await p.follows()).map(([, reader]) => reader))]
  assert.equal(ids.length, 1, 'reader ids of one page: ' + JSON.stringify(ids))
  assert.ok(typeof ids[0] === 'string' && ids[0] !== '', 'a reader id: ' + ids[0])
  return ids[0]
}

browserCase('WSF-ST-08', 'one reader', 'every following read of a page (opened, renewed, a new count, another session, opened anew) carries its one id, another page has its own; another session opened sends no POST, and the last one is not read any more', async (t) => {
  const p = await workPage(t, two())
  await p.openFromSide(ID)
  await p.ask('beat')
  await p.ask('change', ID, [say(2, 'more-text')])
  const from = await p.read('mark')
  await p.openFromSide(OTHER)
  await p.ask('count', ID)
  await p.ask('beat')
  await p.ask('open', p.target(ID))
  await p.ask('openWithTask', p.target(OTHER), 'fbtest the task')
  assert.deepEqual((await p.follows(from)).map(([id]) => id).filter((id, i, all) => id !== all[i - 1]), [OTHER, ID, OTHER])
  assert.deepEqual(await p.posts(), [])
  await p.button('返回')
  await p.openFromSide(ID)
  const reader = await readerOf(p)
  assert.deepEqual(await p.posts(), [{ reader }])
  const q = await workPage(t, two())
  await q.openFromSide(ID)
  assert.notEqual(await readerOf(q), reader)
  assert.deepEqual([await p.read('errors'), await q.read('errors')], [[], []])
})

for (const [way, leave] of [
  ['返回', (p) => p.button('返回')], ['the main conversation', (p) => p.ask('select', null)],
  ['another panel', (p) => p.ask('select', 'fbtest-other')], ['the plugin stopping', (p) => p.ask('stop')],
]) {
  browserCase('WSF-DT-02', 'left by ' + way, 'the reader left by ' + way + ' sends one POST with its id alone; hidden or stopped after that, the page sends no other', async (t) => {
    const p = await workPage(t, two())
    await p.openFromSide(ID)
    await p.openFromSide(OTHER)
    const reader = await readerOf(p)
    assert.deepEqual(await p.posts(), [])
    await leave(p)
    assert.deepEqual(await p.posts(), [{ reader }])
    const from = await p.read('mark')
    await p.ask('transition', 'pagehide')
    await p.ask('transition', 'pageshow')
    await p.ask('stop')
    assert.deepEqual(await p.read('mark'), from, 'nothing is sent any more')
  })
}

for (const persisted of [true, false]) {
  browserCase('WSF-DT-02', 'pagehide, persisted ' + persisted, 'the page hidden with a session open sends one POST with its id alone, which outlives the page (keepalive or a beacon)', async (t) => {
    const p = await workPage(t, two())
    await p.openFromSide(ID)
    const reader = await readerOf(p)
    await p.ask('transition', 'pagehide', persisted)
    assert.deepEqual(await p.posts(), [{ reader }])
    assert.equal((await p.read('calls')).find((c) => c.method === 'POST').keepalive, true)
  })
}

browserCase('WSF-DT-02', 'nothing open', 'no session was ever opened: another panel, the main conversation, the page hidden and shown again and the plugin stopping send nothing', async (t) => {
  const p = await workPage(t, two())
  for (const [name, ...args] of [['select', 'fbtest-other'], ['select', null], ['transition', 'pagehide'], ['transition', 'pageshow'], ['stop']]) {
    await p.ask(name, ...args)
    assert.deepEqual(await p.read('calls'), [], name + ' ' + args)
  }
})

browserCase('WSF-ST-09', 'back from the cache', 'shown again from the back/forward cache, the page reads its session again at once under the same id, shows what came meanwhile and follows on; it can be hidden again', async (t) => {
  const p = await workPage(t, two())
  await p.openFromSide(ID)
  for (let n = 2; n <= 3; n += 1) {
    await p.ask('transition', 'pagehide')
    await p.ask('change', ID, [say(n, 'meanwhile-' + n)], { quiet: true })
    const from = await p.read('mark')
    await p.ask('transition', 'pageshow')
    const reader = await readerOf(p)
    assert.deepEqual([await p.follows(from), (await p.posts()).length], [[[ID, reader]], n - 1])
    assert.ok((await p.view()).text.includes('meanwhile-' + n))
  }
  await p.ask('change', ID, [say(4, 'after-it')])
  assert.deepEqual((await p.view()).entries.map((e) => e.trim()), ['first-text', 'meanwhile-2', 'meanwhile-3', 'after-it'])
  assert.deepEqual(await p.read('errors'), [])
})
