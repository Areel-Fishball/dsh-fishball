/**
 * RECORD-READ: pages, access, state and hints of a session's record (requirements 7 to 10).
 * Boundary values on every limit, a decision table for access and state, state transitions for hints.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'dsh-connector-test-helpers/cases'
import { RECORD, RESOURCE } from '../../mcp-schema/index.js'
import { KIB, Log, text, thought, words } from './fixtures.mjs'
import { ME, OTHER, ROOT, recordWorld } from './world.mjs'

const ID = 'RECORD-READ'
const { pageEntries: PAGE, pageBytes: PAGE_BYTES, textBytes: CUT, entryBytes: WHOLE } = RECORD.limits
/** "at most about 256 KB": the entries' separators and the page's own members are the slack. */
const ABOUT = PAGE_BYTES + 2 * KIB
const messages = (count) => { const log = new Log(); for (let i = 0; i < count; i++) log.user(`m${i}`); return log }
const byPos = (a, b) => a.pos - b.pos

/** A log with every kind of change: long calls finished late, several entries per event, noise between. */
function busyLog(turns) {
  const log = new Log()
  for (let i = 0; i < turns; i++) {
    log.turn()
    log.user(`do ${i}`)
    log.says(thought(`think ${i}`), text(`say ${i}`), text(`more ${i}`))
    const slow = log.call('bash', { command: `slow ${i}` })
    log.add('job/registered', { label: 'x' })
    const asked = log.asked(`ap-${i}`, 'edit')
    log.ran('grep', { pattern: `p${i}` }, 'hit')
    log.decided(asked.data.id, 'allowed-once')
    if (i % 3) log.result(slow, 'ok')
    log.add('step/end', {})
    log.end()
  }
  log.add('job/settled', {})
  return log
}
/** Every page from the newest back, joined in order. */
async function walkBack(w) {
  let page = await w.read()
  let all = page.entries
  for (let guard = 0; page.more; guard++) {
    assert.ok(guard < 100, 'paging back never ends')
    page = await w.read(`?before=${all[0].pos}`)
    assert.ok(page.entries.length > 0, '`more` promised older entries')
    all = [...page.entries, ...all]
  }
  return all
}
/** What a reader that knows `known` up to `next` holds after following `after`. */
async function follow(w, known, next, eachPage = () => {}) {
  const held = new Map(known.map((entry) => [entry.id, entry]))
  for (let guard = 0; ; guard++) {
    assert.ok(guard < 100, 'following never ends')
    const page = await w.read(`?after=${next}`)
    eachPage(page)
    for (const entry of page.entries) held.set(entry.id, entry)
    assert.ok(!page.more || page.next > next, '`next` must move on')
    next = page.next
    if (!page.more) return { entries: [...held.values()].sort(byPos), next }
  }
}

export function registerResourceCases(sdk) {
  const row = (part, title, fn) => caseTest(sdk, ID, part, title, fn)

  for (const count of [0, 1, PAGE - 1, PAGE, PAGE + 1]) {
    row(`BVA ${count} entries`, 'the newest page, whether older ones exist, and the log\'s last seq', async (t) => {
      const log = messages(count)
      log.add('job/settled', {})
      const page = await (await recordWorld(t, sdk, { log })).read()
      assert.deepEqual([page.ok, page.entries.length, page.more, page.next], [true, Math.min(count, PAGE), count > PAGE, log.events.at(-1).seq])
      if (count > 0) assert.equal(page.entries.at(-1).text, `m${count - 1}`)
      assert.equal(page.title, `Title of ${ROOT}`)
    })
  }
  row('UC back', 'walking back reaches every entry once, in order', async (t) => {
    const w = await recordWorld(t, sdk, { log: busyLog(40) })
    const all = await walkBack(w)
    assert.equal(all.length, 40 * 9, 'nine entries a turn')
    assert.equal(new Set(all.map((e) => e.id)).size, all.length)
    assert.deepEqual(all, all.toSorted(byPos))
  })
  row('BVA before', 'gives only what stands before; the first entry\'s place gives nothing; no `next`', async (t) => {
    const w = await recordWorld(t, sdk, { log: messages(5) })
    const { entries } = await w.read()
    const page = await w.read(`?before=${entries[3].pos}`)
    assert.deepEqual([page.entries.map((e) => e.text), page.more, page.next], [['m0', 'm1', 'm2'], false, undefined])
    assert.deepEqual((await w.read(`?before=${entries[0].pos}`)).entries, [])
  })
  row('BVA page bytes', 'large texts: every page stays near 256 KB and none is lost', async (t) => {
    const log = new Log()
    for (let i = 0; i < 40; i++) log.user(`${i} ${words(CUT - 10)}`)
    const w = await recordWorld(t, sdk, { log })
    const first = await w.read()
    assert.ok(first.entries.length > 1 && first.more)
    assert.ok(Buffer.byteLength(JSON.stringify(first)) <= ABOUT)
    assert.equal((await walkBack(w)).length, 40)
    const seen = await follow(w, [], 0, (page) => assert.ok(Buffer.byteLength(JSON.stringify(page)) <= ABOUT))
    assert.equal(seen.entries.length, 39, 'all but seq 0')
  })
  row('BVA one huge entry', 'at least one entry is sent', async (t) => {
    const log = new Log()
    log.user('first')
    log.ran('apply_patch', { input: 'x' }, 'ok', { meta: { diffs: Array.from({ length: 30 }, (_, i) => ({ path: `f${i}`, oldText: words(CUT), newText: words(CUT) })) } })
    const page = await (await recordWorld(t, sdk, { log })).read()
    assert.deepEqual([page.entries.length, page.more], [1, true])
  })

  row('ST after', 'a call that finished is sent again, and nothing that did not change', async (t) => {
    const log = new Log()
    log.user('go')
    const call = log.call('bash', { command: 'x' })
    log.says(text('meanwhile'))
    const w = await recordWorld(t, sdk, { log })
    const { next } = await w.read()
    assert.deepEqual([(await w.read(`?after=${next}`)).entries, (await w.read(`?after=${next}`)).more], [[], false])
    const result = log.result(call, 'ok')
    const page = await w.read(`?after=${next}`)
    assert.deepEqual([page.entries.map((e) => [e.id, e.status]), page.next, page.more], [[[call.data.callId, 'done']], result.seq, false])
  })
  row('ST after, every start', 'from any earlier moment, following `next` gives the record as it is now', async (t) => {
    const full = busyLog(30)
    const now = await walkBack(await recordWorld(t, sdk, { log: full }))
    for (let length = 1; length <= full.events.length; length += 7) {
      const past = new Log()
      past.events = full.events.slice(0, length)
      const w = await recordWorld(t, sdk, { log: past })
      const known = await walkBack(w)
      const { next } = await w.read()
      past.events = full.events
      const held = await follow(w, known, next)
      assert.deepEqual(held.entries, now, `started after ${length} events`)
      assert.equal(held.next, full.events.at(-1).seq)
    }
  })
  row('BVA after, one event', 'entries of one event are never split over pages', async (t) => {
    for (const before of [PAGE - 2, 0]) {
      const log = messages(before + 1)
      const blocks = before === 0 ? PAGE + 20 : 5
      log.says(...Array.from({ length: blocks }, (_, i) => text(`b${i}`)))
      log.user('last')
      const w = await recordWorld(t, sdk, { log })
      const pageOf = new Map()
      let pages = 0
      const held = await follow(w, [], 0, (page) => { pages++; for (const e of page.entries) (pageOf.get(e.seq) ?? pageOf.set(e.seq, new Set()).get(e.seq)).add(pages) })
      assert.equal(held.entries.length, before + blocks + 1)
      assert.ok([...pageOf.values()].every((set) => set.size === 1))
    }
  })

  for (const [size, cut] of [[CUT - 1, false], [CUT, false], [CUT + 1, true]]) {
    row(`BVA text ${size}`, cut ? 'is cut and says so; its entry read gives it whole' : 'is whole', async (t) => {
      const log = new Log()
      log.user(words(size))
      const w = await recordWorld(t, sdk, { log })
      const [entry] = (await w.read()).entries
      assert.equal(entry.truncated, cut ? true : undefined)
      if (cut) assert.ok(Buffer.byteLength(entry.text) <= CUT)
      else assert.equal(entry.text, words(size))
      const one = await w.read(`?entry=${entry.id}`)
      assert.deepEqual([one.entries.length, one.entries[0].text, one.entries[0].truncated, one.next, one.more], [1, words(size), undefined, undefined, false])
    })
  }
  for (const [size, cut] of [[WHOLE, undefined], [WHOLE + 1, true]]) {
    row(`BVA entry ${size}`, 'whole up to 1 MB', async (t) => {
      const log = new Log()
      log.user(words(size))
      const [entry] = (await (await recordWorld(t, sdk, { log })).read('?entry=0')).entries
      assert.equal(entry.truncated, cut)
      if (!cut) assert.equal(entry.text.length, size)
    })
  }
  row('BVA cut in a character', 'a cut never breaks a character', async (t) => {
    for (const pad of ['', 'a', 'ab', 'abc']) {
      const log = new Log()
      log.user(pad + '总🙂 '.repeat(4000))
      const [entry] = (await (await recordWorld(t, sdk, { log })).read()).entries
      assert.ok(entry.text.isWellFormed() && !entry.text.includes('\ufffd'))
      assert.ok(Buffer.byteLength(entry.text) <= CUT)
    }
  })
  row('EP cut output and diff', 'a cut output and a cut diff are given whole by the entry read', async (t) => {
    const log = new Log()
    const long = words(CUT * 2)
    log.ran('bash', { command: 'x' }, long)
    log.ran('edit', { file_path: 'a' }, 'ok', { meta: { diffs: [{ path: 'a', oldText: long, newText: 'n' }] } })
    const w = await recordWorld(t, sdk, { log })
    const { entries } = await w.read()
    assert.deepEqual(entries.map((e) => e.truncated), [true, true])
    assert.equal((await w.read(`?entry=${entries[0].id}`)).entries[0].output, long)
    assert.equal((await w.read(`?entry=${entries[1].id}`)).entries[0].diffs[0].old, long)
  })
  for (const id of ['nothing', '', '999.9']) {
    row(`EP entry ${JSON.stringify(id)}`, 'an unknown id gives no entries', async (t) => {
      const page = await (await recordWorld(t, sdk, { log: messages(2) })).read(`?entry=${id}`)
      assert.deepEqual([page.ok, page.entries], [true, []])
    })
  }
  for (const value of ['', '-1', '1.5', 'abc', '1e3', '0x1', '%201', '9007199254740992']) for (const name of ['after', 'before']) {
    row(`EP ${name}=${value}`, 'is refused invalid-arguments', async (t) => {
      assert.deepEqual(await (await recordWorld(t, sdk, { log: messages(2) })).read(`?${name}=${value}`), { ok: false, code: 'invalid-arguments' })
    })
  }
  for (const view of ['other', '', 'record/more', 'Record', 'records']) {
    row(`EP view ${JSON.stringify(view)}`, 'is refused invalid-arguments', async (t) => {
      assert.deepEqual(await (await recordWorld(t, sdk, { log: messages(2) })).read('', { view }), { ok: false, code: 'invalid-arguments' })
    })
  }

  // Decision table: who manages the session (or its root) × whether DSH knows it.
  const CHILD = 'session-child'
  for (const [name, options, sessionId, code] of [
    ['mine', {}, ROOT, undefined],
    ['another manager\'s', { managers: { [ROOT]: OTHER } }, ROOT, 'forbidden'],
    ['nobody\'s', { managers: {} }, ROOT, 'forbidden'],
    ['unknown', {}, 'session-none', 'unknown-session'],
    ['my root\'s live child', { sessions: { [CHILD]: { log: messages(1), parent: ROOT } } }, CHILD, undefined],
    ['my root\'s stopped child', { sessions: { [CHILD]: { log: messages(1), parent: ROOT, attached: false } } }, CHILD, undefined],
    ['another manager\'s child', { managers: { [ROOT]: OTHER }, sessions: { [CHILD]: { log: messages(1), parent: ROOT, attached: false } } }, CHILD, 'forbidden'],
  ]) {
    row(`DT access ${name}`, code ?? 'readable', async (t) => {
      const w = await recordWorld(t, sdk, { log: messages(1), ...options })
      for (const query of ['', '?after=0', '?before=9', '?entry=0']) {
        const page = await w.read(query, { sessionId })
        if (code === undefined) assert.equal(page.ok, true)
        else assert.deepEqual(page, { ok: false, code })
      }
    })
  }
  for (const [name, to] of [['another manager', OTHER], ['nobody', undefined]]) {
    row(`ST access → ${name}`, 'management that changes while the log is read gives a refusal and no entries', async (t) => {
      const w = await recordWorld(t, sdk, { log: messages(3), whileReading: () => w.manage(ROOT, to) })
      assert.deepEqual(await w.read(), { ok: false, code: 'forbidden' })
    })
  }

  for (const pendingInteraction of [true, false]) for (const running of [true, false]) for (const runningSubagents of [0, 1]) {
    const want = pendingInteraction ? 'waiting' : running || runningSubagents ? 'running' : 'idle'
    row(`DT state ${+pendingInteraction}${+running}${runningSubagents}`, want, async (t) => {
      const w = await recordWorld(t, sdk, { log: messages(1), summary: { pendingInteraction, running, runningSubagents } })
      assert.equal((await w.read()).state, want)
    })
  }

  const talk = () => messages(1).events[0]
  const mine = [ME, RESOURCE.record.subscription(ROOT)]
  row('ST hint burst', 'at most one hint per interval, and one after the last event', async (t) => {
    const w = await recordWorld(t, sdk)
    const step = RECORD.hintIntervalMs / 10
    const burst = 35
    let atLast
    for (let i = 0; i < burst; i++) { w.emit(talk()); atLast = w.hints.length; w.timers.advance(step) }
    w.tick()
    assert.ok(w.hints.length > atLast, 'the last event was never told')
    assert.ok(w.hints.length <= burst / 10 + 1, `${w.hints.length} hints in ${burst / 10} intervals`)
    assert.ok(w.hints.every((hint) => assert.deepEqual(hint, mine) === undefined))
    const settled = w.hints.length
    w.timers.advance(RECORD.hintIntervalMs * 10)
    assert.equal(w.hints.length, settled, 'a hint without an event')
  })
  row('EP hint events', 'every conversation event tells; other events do not', async (t) => {
    const log = busyLog(1)
    const program = log.call('run_code', {})
    log.nestedResult(log.nested(program, 'bash', {}, 'n'), 'x')
    log.compacted('s')
    const w = await recordWorld(t, sdk)
    const told = new Map()
    for (const event of [...log.events, { type: 'step/start' }, { type: 'request/header' }, { type: 'system/message' }, { type: 'plugin/x' }]) {
      const before = w.hints.length
      w.emit(event)
      w.tick()
      told.set(event.type, w.hints.length > before)
    }
    const silent = [...told].filter(([, yes]) => !yes).map(([type]) => type).sort()
    assert.deepEqual(silent, ['job/registered', 'job/settled', 'plugin/x', 'request/header', 'step/end', 'step/start', 'system/message'])
  })
  row('EP hint child', 'a child\'s event tells its root\'s manager, naming the child', async (t) => {
    const w = await recordWorld(t, sdk, { sessions: { [CHILD]: { log: messages(1), parent: ROOT } } })
    w.emit(talk(), CHILD)
    w.tick()
    assert.deepEqual(w.hints, [[ME, RESOURCE.record.subscription(CHILD)]])
  })
  row('EP hint unmanaged', 'an unmanaged session tells nobody', async (t) => {
    const w = await recordWorld(t, sdk, { managers: {} })
    w.emit(talk())
    w.tick()
    assert.deepEqual(w.hints, [])
  })
  row('ST hint two sessions', 'each session has its own interval', async (t) => {
    const w = await recordWorld(t, sdk, { sessions: { 'session-two': { log: messages(1) } }, managers: { [ROOT]: ME, 'session-two': OTHER } })
    w.emit(talk())
    w.emit(talk(), 'session-two')
    w.tick()
    assert.deepEqual(w.hints.toSorted(), [mine, [OTHER, RESOURCE.record.subscription('session-two')]].toSorted())
  })
  for (const to of [undefined, OTHER]) {
    row(`ST hint lost to ${to ?? 'nobody'}`, 'the manager that lost the session is told', async (t) => {
      const w = await recordWorld(t, sdk)
      w.manage(ROOT, to)
      w.tick()
      assert.ok(w.hints.some(([principalKey, uri]) => principalKey === ME && uri === mine[1]))
    })
  }
  row('ST hint handed over within the interval', 'an event after the hand-over tells the new manager', async (t) => {
    const w = await recordWorld(t, sdk)
    w.emit(talk())
    w.manage(ROOT, OTHER)
    w.emit(talk())
    w.tick()
    assert.ok(w.hints.some(([principalKey]) => principalKey === OTHER), JSON.stringify(w.hints))
  })
  row('ST hint close', 'nothing fires after close()', async (t) => {
    const w = await recordWorld(t, sdk)
    w.emit(talk())
    w.records.close()
    w.emit(talk())
    w.manage(ROOT, OTHER)
    w.tick()
    assert.deepEqual(w.hints, [])
  })
}
