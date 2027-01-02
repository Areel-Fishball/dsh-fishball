/**
 * What a work session gets of the presets (DESIGN §51.4): with its start, and once more after its DSH compacted it: then the general ones as they
 * are by then, and the chosen kind as it was at the start (the owner, 2027-01-02); while those cannot be read, the text it got last.
 * Techniques: EP (general, chosen, other readers'), BVA (65,536 bytes of the message), ST (compacted once, twice, not at all; a record that fails),
 * DT (what became of each preset since the start; why the presets cannot be read).
 */
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { caseTest } from 'fishball-test-helpers/cases'
import { LIMIT, PRESET_RESULT as CODE, SECTION_TEXT } from '../src/presets/constants.js'
import { world } from './presets/world.mjs'

const bytes = (text) => Buffer.byteLength(text)
const WORKER = Object.freeze({ targetId: 'dsh', endpointEpoch: 'e1', sessionId: 's/1' })
const entry = (seq, code) => ({ seq, type: 'note', ...(code === undefined ? {} : { code }) })
/** What stands below the line `heading` in an added text. */
function bodyOf(text, heading) {
  const head = `\n\n${heading}\n\n`
  assert.ok(text.startsWith(head), text.slice(0, 200))
  return text.slice(head.length)
}
/** A record of `entries`, in pages of two. */
const recordOf = (entries) => (after) => {
  const rest = entries.filter(({ seq }) => seq > after)
  const page = rest.slice(0, 2)
  return { ok: true, entries: page, next: page.at(-1)?.seq ?? after, more: rest.length > page.length }
}

test('PRE-START-EP a start gets the general presets for work from the top down, then the chosen kind, each whole', async (t) => {
  const w = await world(t)
  const [main, own] = [await w.main(), await w.project('p_own')]
  await main.save('general', { body: 'Everywhere.' })
  await own.save('general', { body: 'Here.' })
  await own.save('general', { for: 'projects', body: 'How to talk.' })
  await own.save('ui', { title: 'UI work', body: '长'.repeat(5_000), model: 'p/m', effort: 'high', agent: 'claude' })
  await own.save('other', { body: 'Not chosen.' })
  const plain = await w.presets.work.start({ taskId: 't_1', message: 'Do it.' })
  assert.deepEqual([plain.ok, plain.choices], [true, {}])
  const { text, choices } = await w.presets.work.start({ taskId: 't_1', message: 'Do it.', name: 'ui' })
  const held = bodyOf(text, SECTION_TEXT.work)
  const places = ['From Everything:\nEverywhere.', 'From Own:\nHere.', 'UI work', '长'.repeat(5_000)].map((part) => held.indexOf(part))
  assert.ok(places[0] === 0)
  assert.deepEqual(places, places.toSorted((a, b) => a - b))
  for (const other of ['How to talk.', 'Not chosen.']) assert.equal(held.includes(other), false, other)
  assert.deepEqual(choices, { model: 'p/m', reasoningEffort: 'high', agent: 'claude' })
})

test('PRE-START-EP nothing for the task: nothing is added, and a message alone is not judged here', async (t) => {
  const w = await world(t)
  const own = await w.project('p_own')
  await own.save('general', { for: 'projects' })
  await own.save('ui')
  const { ok, text, choices } = await w.presets.work.start({ taskId: 't_1', message: 'm'.repeat(LIMIT.messageBytes + 1) })
  assert.deepEqual([ok, text, choices], [true, '', {}])
})

for (const [part, given, code] of [
  ['a name that nobody has', { name: 'nobody' }, CODE.invalidArguments], ['a name for Project sessions only', { name: 'talk' }, CODE.invalidArguments], ['the general one', { name: 'general' }, CODE.invalidArguments],
  ['a task whose Project cannot be told', { taskId: 't_9' }, CODE.failed],
]) {
  caseTest('PRE-START-EP', part, 'refuses the start', async (t) => {
    const w = await world(t)
    const own = await w.project('p_own')
    await own.save('general')
    await own.save('talk', { for: 'projects' })
    const result = await w.presets.work.start({ taskId: 't_1', message: 'Do it.', ...given })
    assert.deepEqual([result.ok, result.code, result.text], [false, code, undefined])
    if (given.name !== undefined) assert.ok(result.message.includes(given.name))
  })
}

test('PRE-START-BVA the presets must fit what the message leaves of 65,536 bytes, counted in bytes', async (t) => {
  const w = await world(t)
  await (await w.project('p_own')).save('general', { body: '长'.repeat(400) })
  const needed = bytes((await w.presets.work.start({ taskId: 't_1', message: '' })).text)
  const fits = '中'.repeat(1_000).padEnd(LIMIT.messageBytes - needed - 2_000, 'x')
  const { ok, text } = await w.presets.work.start({ taskId: 't_1', message: fits })
  assert.deepEqual([ok, bytes(fits + text)], [true, 65_536])
  const refusal = await w.presets.work.start({ taskId: 't_1', message: fits + 'x' })
  assert.deepEqual([refusal.ok, refusal.code, refusal.field], [false, CODE.invalidArguments, 'work_preset'])
  assert.ok(refusal.message.includes(String(needed)) && refusal.message.includes(String(needed - 1)))
})

test('PRE-START-ST an unreadable file stops the starts that need it, and names it; the others go on', async (t) => {
  const w = await world(t)
  const own = await w.project('p_own')
  await own.save('ok')
  await w.place('p_own', 'work', 'ui', 'no front matter')
  await own.call('list')
  assert.equal((await w.presets.work.start({ taskId: 't_1', message: 'Do it.', name: 'ok' })).ok, true)
  const refusal = await w.presets.work.start({ taskId: 't_1', message: 'Do it.', name: 'ui' })
  assert.deepEqual([refusal.ok, refusal.code], [false, CODE.failed])
  assert.ok(refusal.message.includes('fishball/presets/p_own/work/ui/PRESET.md'))
  await w.place('p_default', 'work', 'general', 'no front matter')
  await own.call('list')
  assert.equal((await w.presets.work.start({ taskId: 't_1', message: 'Do it.' })).ok, false)
})

test('PRE-START-ST a library that cannot be read refuses the start', async (t) => {
  const w = await world(t)
  await mkdir(path.dirname(w.root), { recursive: true })
  await symlink(w.home, w.root)
  await (await w.main()).call('list')
  const { ok, code } = await w.presets.work.start({ taskId: 't_1', message: 'Do it.' })
  assert.deepEqual([ok, code], [false, CODE.failed])
})

// ---------------------------------------------------------------- after a compaction

const TASK = 't_1'
/**
 * A work session of t_1 started as the bridge starts one (`name`: the kind chosen for it); `first`: what its first message got. `compact()`: its
 * DSH compacts it; `again(message)`: what a message gets now; `take()`: a message is taken, answers the presets it carried.
 */
async function started(w, { name } = {}) {
  const entries = [entry(1), entry(2), entry(3)]
  w.records.set(encodeURIComponent(WORKER.sessionId), recordOf(entries))
  const { ok, text, kept } = await w.presets.work.start({ taskId: TASK, message: 'Do it.', ...(name === undefined ? {} : { name }) })
  assert.equal(ok, true, 'precondition: started')
  if (kept !== undefined) await w.presets.work.started(WORKER, kept)
  const s = {
    first: text && bodyOf(text, SECTION_TEXT.work), entries,
    compact: () => { entries.push(entry(entries.length + 1, 'compacted')) },
    /** Another run of Fishball over the same home. */
    in: (other) => { w = other; w.records.set(encodeURIComponent(WORKER.sessionId), recordOf(entries)) },
    again: (message = 'Go on.') => w.presets.work.again(WORKER, message),
    async take() {
      const due = await s.again()
      assert.equal(due.ok, true, JSON.stringify(due))
      await due.sent?.()
      return due.text && bodyOf(due.text, SECTION_TEXT.again)
    },
  }
  return s
}

test('PRE-AGAIN-ST the presets go once more after each compaction, with the message that is taken', async (t) => {
  const w = await world(t)
  await (await w.project('p_own')).save('general', { body: 'Here.' })
  const s = await started(w)
  assert.ok(s.first.includes('Here.'))
  const quiet = await s.again()
  assert.deepEqual([quiet.ok, quiet.text], [true, ''])
  s.compact()
  s.entries.push(entry(5))
  const due = await s.again()
  assert.equal(due.text, `\n\n${SECTION_TEXT.again}\n\n${s.first}`)
  assert.equal((await s.again()).text, due.text, 'the message was not taken')
  await due.sent()
  assert.equal((await s.again()).text, '')
  s.entries.push(entry(6, 'compacted'))
  s.in(await world(t, { home: w.home }))
  assert.equal((await s.again()).text, due.text, 'after a restart of Fishball')
})

test('PRE-AGAIN-DT the general presets go as they are by then (changed, added, removed), the chosen kind as it was at the start, changed or removed since', async (t) => {
  for (const kindNow of ['changed', 'removed']) {
    const w = await world(t)
    const [main, near, own] = [await w.main(), await w.project('p_near'), await w.project('p_own')]
    await main.save('general', { body: 'Old everywhere.' })
    await near.save('general', { body: 'Near, to go.' })
    await own.save('ui', { title: 'UI work', body: 'The kind at the start.' })
    const s = await started(w, { name: 'ui' })
    for (const part of ['Old everywhere.', 'Near, to go.', 'The kind at the start.']) assert.ok(s.first.includes(part), 'precondition: ' + part)
    await main.save('general', { body: 'New everywhere.' })
    await own.save('general', { body: 'Added here.' })
    await rm(path.dirname(w.fileOf('p_near', 'work', 'general')), { recursive: true })
    if (kindNow === 'changed') await own.save('ui', { title: 'UI work', body: 'The kind later.' })
    else await rm(path.dirname(w.fileOf('p_own', 'work', 'ui')), { recursive: true })
    await near.call('list')
    assert.equal(await s.take(), '', 'nothing before a compaction')
    s.compact()
    const again = await s.take()
    const places = ['From Everything:\nNew everywhere.', 'From Own:\nAdded here.', 'UI work', 'The kind at the start.'].map((part) => again.indexOf(part))
    assert.ok(places[0] === 0 && places.every((at, i) => i === 0 || at > places[i - 1]), again)
    for (const old of ['Old everywhere.', 'Near, to go.', 'The kind later.']) assert.equal(again.includes(old), false, old)
    assert.equal(await s.take(), '', 'once per compaction')
  }
})

test('PRE-AGAIN-ST no preset at the start: one written since goes after a compaction, and only then; all removed again, nothing goes', async (t) => {
  const w = await world(t)
  const s = await started(w)
  assert.equal(s.first, '')
  s.compact()
  assert.equal(await s.take(), '', 'still none')
  const own = await w.project('p_own')
  await own.save('general', { body: 'Since then.' })
  assert.equal(await s.take(), '', 'no compaction since')
  s.compact()
  assert.equal(await s.take(), 'From Own:\nSince then.')
  await rm(path.dirname(w.fileOf('p_own', 'work', 'general')), { recursive: true })
  await own.call('list')
  s.compact()
  assert.equal(await s.take(), '')
})

test('PRE-AGAIN-EP a task that was moved gets the general presets of its Project by then', async (t) => {
  const w = await world(t)
  await (await w.project('p_own')).save('general', { body: 'Here.' })
  await (await w.project('p_side')).save('general', { body: 'Beside.' })
  const s = await started(w)
  w.board.tasks[TASK] = 'p_side'
  s.compact()
  assert.equal(await s.take(), 'From Side:\nBeside.')
})

/** Why the presets cannot be told by then; each gives what makes them readable again. */
const UNREAD = Object.freeze({
  'the task\'s Project cannot be told': async ({ board }) => { const { tasks } = board; board.tasks = {}; return () => { board.tasks = tasks } },
  'the board cannot be read': async ({ board }) => { const { projects, tasks } = board; Object.assign(board, { projects: [], tasks: {} }); return () => { Object.assign(board, { projects, tasks }) } },
  'a general preset cannot be read': async (w) => { await w.place('p_near', 'work', 'general', 'no front matter'); return () => rm(path.dirname(w.fileOf('p_near', 'work', 'general')), { recursive: true }) },
  'the library cannot be read': async (w) => {
    const aside = w.root + '-aside'
    await mkdir(w.root, { recursive: true })
    await rename(w.root, aside)
    await symlink(aside, w.root)
    return async () => { await rm(w.root); await rename(aside, w.root) }
  },
})
/** Spoils `w` by `spoil`, seen by the library; the answer undoes it, seen too. */
async function spoiled(w, spoil) {
  const seen = async () => { await (await w.main()).call('list') }
  const undo = await spoil(w)
  await seen()
  return async () => { await undo(); await seen() }
}
for (const [why, spoil] of Object.entries(UNREAD)) {
  caseTest('PRE-AGAIN-DT', why, 'the text it got last goes, that of the start or of a later compaction; the message is never refused for it', async (t) => {
    const w = await world(t)
    const own = await w.project('p_own')
    await own.save('general', { body: 'First.' })
    await own.save('ui', { body: 'The kind.' })
    const s = await started(w, { name: 'ui' })
    await own.save('general', { body: 'Second.' })
    const mend = await spoiled(w, spoil)
    s.compact()
    assert.equal(await s.take(), s.first, 'that of the start')
    await mend()
    s.compact()
    const second = await s.take()
    assert.ok(second.includes('Second.') && second.includes('The kind.'), second)
    await spoiled(w, spoil)
    s.compact()
    assert.equal(await s.take(), second, 'that of the compaction before')
  })
  caseTest('PRE-AGAIN-DT', why + ', none at the start', 'the message goes alone', async (t) => {
    const w = await world(t)
    const s = await started(w)
    await spoiled(w, spoil)
    s.compact()
    assert.equal(await s.take(), '')
  })
}

test('PRE-AGAIN-EP a record kept by an earlier build (only its text and where it was read) gives that text, and the same one after the next compaction', async (t) => {
  const w = await world(t)
  const own = await w.project('p_own')
  await own.save('general', { body: 'First.' })
  const s = await started(w)
  const folder = path.join(w.home, 'fishball', 'presets-sent')
  const [file, ...others] = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((each) => each.isFile())
  assert.deepEqual(others, [], 'precondition: one record')
  const at = path.join(file.parentPath, file.name)
  const { after } = JSON.parse(await readFile(at, 'utf8'))
  assert.equal(typeof after, 'number', 'precondition')
  await writeFile(at, JSON.stringify({ text: 'What 1.6.0 sent before.', after }))
  await own.save('general', { body: 'Second.' })
  s.in(await world(t, { home: w.home }))
  assert.equal(await s.take(), '')
  for (let i = 0; i < 2; i += 1) {
    s.compact()
    assert.equal(await s.take(), 'What 1.6.0 sent before.')
    assert.equal(await s.take(), '')
  }
})

test('PRE-AGAIN-EP a session of another endpoint has none', async (t) => {
  const w = await world(t)
  await (await w.project('p_own')).save('general', { body: 'Text.' })
  const { kept } = await w.presets.work.start({ taskId: TASK, message: 'Do it.' })
  await w.presets.work.started({ ...WORKER, endpointEpoch: 'e2' }, kept)
  const { ok, text } = await w.presets.work.again(WORKER, 'Go on.')
  assert.deepEqual([ok, text, w.reads], [true, '', []])
})

test('PRE-AGAIN-ST a record that cannot be read lets the message go without the text, and is read again next time', async (t) => {
  const w = await world(t)
  await (await w.project('p_own')).save('general', { body: 'Text.' })
  const s = await started(w)
  w.records.clear()
  assert.equal((await s.again()).text, '')
  assert.equal(w.warnings.length, 1)
  s.compact()
  s.in(w)
  assert.ok((await s.again()).text.includes('Text.'))
})

/** [the general preset at the start, by then]: its text grew or shrank, so the two would not fit the same messages. */
for (const [part, before, now] of [['grown since', 'Short.', 'x'.repeat(4_000)], ['shrunk since', 'x'.repeat(4_000), 'Short.']]) {
  caseTest('PRE-AGAIN-BVA', part, 'a message that leaves no room for the text that really goes is refused on itself; one byte less goes', async (t) => {
    const w = await world(t)
    const own = await w.project('p_own')
    await own.save('general', { body: before })
    const s = await started(w)
    await own.save('general', { body: now })
    s.compact()
    const added = (await s.again('')).text
    assert.ok(added.includes(now), 'precondition')
    const fits = 'x'.repeat(LIMIT.messageBytes - bytes(added))
    const due = await s.again(fits)
    assert.deepEqual([due.ok, due.text], [true, added])
    const refusal = await s.again(fits + 'x')
    assert.deepEqual([refusal.ok, refusal.code, refusal.field], [false, CODE.invalidArguments, 'message'])
  })
}
