/**
 * What a work session gets of the presets (DESIGN §50.4): with its start, and once more after its DSH compacted it.
 * Techniques: EP (general, chosen, other readers'), BVA (65,536 bytes of the message), ST (compacted once, twice, not at all; a record that fails).
 */
import assert from 'node:assert/strict'
import { mkdir, readdir, symlink } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { caseTest } from 'fishball-test-helpers/cases'
import { LIMIT, PRESET_RESULT as CODE, SECTION_TEXT } from '../src/presets/constants.js'
import { world } from './presets/world.mjs'

const bytes = (text) => Buffer.byteLength(text)
const WORKER = Object.freeze({ targetId: 'dsh', endpointEpoch: 'e1', sessionId: 's/1' })
const entry = (seq, code) => ({ seq, type: 'note', ...(code === undefined ? {} : { code }) })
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
  const { text, kept, choices } = await w.presets.work.start({ taskId: 't_1', message: 'Do it.', name: 'ui' })
  assert.equal(text, `\n\n${SECTION_TEXT.work}\n\n${kept}`)
  const places = ['From Everything:\nEverywhere.', 'From Own:\nHere.', 'UI work', '长'.repeat(5_000)].map((part) => kept.indexOf(part))
  assert.ok(places[0] === 0)
  assert.deepEqual(places, places.toSorted((a, b) => a - b))
  for (const other of ['How to talk.', 'Not chosen.']) assert.equal(kept.includes(other), false, other)
  assert.deepEqual(choices, { model: 'p/m', reasoningEffort: 'high', agent: 'claude' })
})

test('PRE-START-EP nothing for the task: nothing is added, and a message alone is not judged here', async (t) => {
  const w = await world(t)
  const own = await w.project('p_own')
  await own.save('general', { for: 'projects' })
  await own.save('ui')
  assert.deepEqual(await w.presets.work.start({ taskId: 't_1', message: 'm'.repeat(LIMIT.messageBytes + 1) }), { ok: true, text: '', kept: '', choices: {} })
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

test('PRE-AGAIN-ST the same text goes once more after each compaction, with the message that is taken', async (t) => {
  const w = await world(t)
  await w.presets.work.started(WORKER, 'The kept text.')
  const entries = [entry(1), entry(2), entry(3)]
  w.records.set(encodeURIComponent(WORKER.sessionId), recordOf(entries))
  const again = () => w.presets.work.again(WORKER, 'Go on.')
  const quiet = await again()
  assert.deepEqual([quiet.ok, quiet.text], [true, ''])
  entries.push(entry(4, 'compacted'), entry(5))
  const due = await again()
  assert.equal(due.text, `\n\n${SECTION_TEXT.again}\n\nThe kept text.`)
  assert.equal((await again()).text, due.text, 'the message was not taken')
  await due.sent()
  assert.equal((await again()).text, '')
  entries.push(entry(6, 'compacted'))
  const reopened = await world(t, { home: w.home })
  reopened.records.set(encodeURIComponent(WORKER.sessionId), recordOf(entries))
  assert.equal((await reopened.presets.work.again(WORKER, 'Go on.')).text, due.text, 'after a restart of Fishball')
})

test('PRE-AGAIN-EP a session without presets is not looked at, and one of another endpoint has none', async (t) => {
  const w = await world(t)
  await w.presets.work.started(WORKER, '')
  await w.presets.work.started({ ...WORKER, endpointEpoch: 'e2' }, 'Text.')
  const { ok, text } = await w.presets.work.again(WORKER, 'Go on.')
  assert.deepEqual([ok, text, w.reads], [true, '', []])
})

test('PRE-AGAIN-ST a record that cannot be read lets the message go without the text, and is read again next time', async (t) => {
  const w = await world(t)
  await w.presets.work.started(WORKER, 'Text.')
  assert.equal((await w.presets.work.again(WORKER, 'Go on.')).text, '')
  assert.equal(w.warnings.length, 1)
  w.records.set(encodeURIComponent(WORKER.sessionId), recordOf([entry(1, 'compacted')]))
  assert.ok((await w.presets.work.again(WORKER, 'Go on.')).text.includes('Text.'))
})

test('PRE-AGAIN-BVA a message that leaves no room for the text is refused on itself', async (t) => {
  const w = await world(t)
  await w.presets.work.started(WORKER, 'Text.')
  w.records.set(encodeURIComponent(WORKER.sessionId), recordOf([entry(1, 'compacted')]))
  const needed = bytes((await w.presets.work.again(WORKER, '')).text)
  const fits = 'x'.repeat(LIMIT.messageBytes - needed)
  assert.equal((await w.presets.work.again(WORKER, fits)).ok, true)
  const refusal = await w.presets.work.again(WORKER, fits + 'x')
  assert.deepEqual([refusal.ok, refusal.code, refusal.field], [false, CODE.invalidArguments, 'message'])
  assert.equal((await readdir(path.join(w.home, 'fishball', 'presets-sent'))).length, 1)
})
