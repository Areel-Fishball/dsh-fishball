/**
 * Presets through the sessions' own tools (DESIGN §51.3): who may write, what a general preset rests on, and what a write may say.
 * Techniques: EP (roles, sources of the words, fields of each sort), BVA (text lengths, passages found), ST (changed, removed, ended, edited by hand).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { caseTest } from 'fishball-test-helpers/cases'
import { LIMIT, PRESET_RESULT as CODE, TOOL_TEXT } from '../src/presets/constants.js'
import { answered, document, fields, general, refused, ROOT, RULE, world, wrote } from './presets/world.mjs'

const ALL = ['fishball_preset_list', 'fishball_preset_read', 'fishball_preset_remove', 'fishball_preset_save']
const READING = ['fishball_preset_list', 'fishball_preset_read']
const SECTIONS = ['fishball:presets-guide', 'fishball:wishes', 'fishball:preset-list']
const save = (session, name, given) => session.call('save', { name, ...given })

for (const [role, tools] of [['main', ALL], ['project', ALL], ['task', READING]]) {
  caseTest('PRE-ROLE-EP', role, `a ${role} session has exactly ${tools.length} tools and the three sections`, async (t) => {
    const w = await world(t)
    const session = await (role === 'main' ? w.main() : role === 'project' ? w.project('p_own') : w.task())
    assert.deepEqual(session.ops(), tools)
    assert.deepEqual(session.sections.map(({ name }) => name), SECTIONS)
  })
}

test('PRE-ROLE-EP main writes Everything\'s presets and a Project session its own Project\'s, each for both kinds of session', async (t) => {
  const w = await world(t)
  const own = await w.project('p_own')
  await (await w.main()).save('general')
  await own.save('ui')
  await own.save('ui', { for: 'projects' })
  await own.save('general', { for: 'projects' })
  assert.deepEqual(await w.files(), ['p_default/work/general', 'p_own/project/general', 'p_own/project/ui', 'p_own/work/ui'])
})

test('PRE-ROLE-DT a task\'s tools refuse another task\'s id, no id and another agent', async (t) => {
  const w = await world(t)
  const task = await w.task('t_1')
  const other = await w.task('t_2')
  for (const op of ['list', 'read']) {
    const args = { name: 'a', for: 'work' }
    await assert.rejects(task.call(op, { ...args, taskId: 't_2' }), { code: 'task-not-owned' })
    await assert.rejects(task.call(op, { ...args, taskId: undefined }), { code: 'task-id-required' })
    await assert.rejects(task.call(op, args, other.live), { code: 'task-not-owned' })
  }
  assert.equal((await task.call('list')).ok, true)
})

test('PRE-ROLE-ST a writer\'s tools refuse another agent, and everyone once the session has ended', async (t) => {
  const w = await world(t)
  const [main, project] = [await w.main(), await w.project('p_own')]
  refused(await main.call('save', { name: 'a', ...fields() }, project.live), CODE.notOwnScope)
  project.dispose()
  refused(await save(project, 'a', fields()), CODE.notOwnScope)
  assert.deepEqual(await w.files(), [])
})

for (const [row, op, args, field] of [
  ['a Project', 'list', { projectId: 'p_side' }, 'projectId'], ['a path', 'read', { name: 'a', for: 'work', path: '/etc' }, 'path'], ['a Project to write to', 'save', { name: 'a', ...fields(), projectId: 'p_side' }, 'projectId'],
  ['a quote for a kind', 'save', { name: 'a', ...fields(), quote: RULE }, 'quote'], ['a title of a general one', 'save', { name: 'general', ...general(), title: 'T' }, 'title'],
  ['a model of a general one', 'save', { name: 'general', ...general(), model: 'p/m' }, 'model'], ['a model for Project sessions', 'save', { name: 'a', ...fields({ for: 'projects' }), model: 'p/m' }, 'model'],
  ['a text and a passage', 'save', { name: 'a', ...fields(), replace: { old: 'a', new: 'b' } }, 'replace'], ['a new one without an occasion', 'save', { name: 'a', ...fields({ when: undefined }) }, 'when'],
  ['a new one without a text', 'save', { name: 'general', ...general({ body: undefined }) }, 'body'],
]) {
  caseTest('PRE-ARGS-EP', row, 'is refused by its name, and nothing is written', async (t) => {
    const w = await world(t)
    refused(await (await w.project('p_own')).call(op, args), CODE.invalidArguments, field)
    assert.deepEqual(await w.files(), [])
  })
}

test('PRE-ARGS-BVA a title has at most 60 characters and an occasion 120, each on one line', async (t) => {
  const w = await world(t)
  const main = await w.main()
  for (const [field, max] of [['title', 60], ['when', 120]]) {
    for (const bad of ['x'.repeat(max + 1), ' ', 'two\nlines', 'two\rlines']) refused(await save(main, 'a', fields({ [field]: bad })), CODE.invalidArguments, field)
    await main.save(field, { [field]: 'x'.repeat(max) })
  }
  refused(await save(main, 'a', fields({ body: ' \n' })), CODE.invalidArguments, 'body')
  refused(await save(main, 'a', fields({ for: 'tasks' })), CODE.invalidArguments)
})

for (const [name, max, given] of [['general', 8_000, general], ['ui', 16_000, fields]]) {
  caseTest('PRE-ARGS-BVA', `${name}: ${max}`, 'a text is at most so long, whole or after a passage was replaced, and the refusal says both numbers', async (t) => {
    const w = await world(t)
    const main = await w.main()
    const result = await save(main, name, given({ body: 'x'.repeat(max + 1) }))
    refused(result, CODE.invalidArguments, 'body')
    assert.equal(result.message, TOOL_TEXT.tooLong(max, max + 1))
    await main.save(name, { body: 'y' + 'x'.repeat(max - 1) })
    refused(await save(main, name, { for: 'work', replace: { old: 'y', new: 'yy' }, ...(name === 'general' ? { quote: RULE } : {}) }), CODE.invalidArguments, 'body')
    assert.equal((await main.found(name))[0].body.length, max)
  })
}

// What counts as the owner's own words. `say` adds to the log of the session `id`; then `quote` is what the write rests on.
const LATER = 'Always ask before you deploy.'
const card = (answer, options) => (id) => answered('m_card', id, answer, options)
const SAID = [
  ['a whole message', () => wrote('m_1', LATER), LATER, 'm_1'],
  ['a part of a message', () => wrote('m_1', `Thanks. ${LATER}`), 'ask before you deploy', undefined],
  ['nothing of it', () => wrote('m_1', 'Thanks.'), LATER, undefined],
  ['no quote', () => wrote('m_1', LATER), undefined, undefined],
  ['a blank quote', () => wrote('m_1', LATER), ' ', undefined],
  ['a line the owner quoted', () => wrote('m_1', `> ${LATER}\nno`), LATER, undefined],
  ['another program\'s message', () => wrote('m_1', LATER, { kind: 'user', principal: { kind: 'app' } }), LATER, undefined],
  ['main\'s message to a Project', () => wrote('m_1', LATER, { kind: 'fishball-project-message', projectId: 'p_own', fromSessionId: 's_main' }), LATER, undefined],
  ['a tool result', () => ({ type: 'tool/result', surfaceOp: 'append', data: { id: 'm_1', role: 'user', content: [{ type: 'text', text: LATER }] } }), LATER, undefined],
  ['a copy that is not in the chat', () => ({ ...wrote('m_1', LATER), surfaceOp: 'replace' }), LATER, undefined],
  ['a picked option', card({ selected: ['Ask every time'] }), 'Ask every time', 'm_card'],
  ['the second of two picked options', card({ selected: ['Yes', 'Ask every time'] }), 'ask every time', undefined],
  ['both picked options', card({ selected: ['Yes', 'Ask every time'] }), 'Yes, Ask every time', 'm_card'],
  ['a whole message over other line breaks', () => wrote('m_1', `Thanks.\n\n${LATER} `), `Thanks. ${LATER}`, 'm_1'],
  ['a part of a picked option', card({ selected: ['Do not ask every time'] }), 'ask every time', undefined],
  ['a part of the own text on a card', card({ custom: `No. ${LATER}` }), 'ask before you deploy', undefined],
  ['a line quoted in the own text on a card', card({ custom: `> ${LATER}\nno` }), LATER, undefined],
  ['an answer that is not as the page sent it', card({ selected: ['Ask every time'] }, { key: 'made-up' }), 'Ask every time', undefined],
  ['an answer on another session\'s card', () => answered('m_card', 's_other', { selected: ['Ask every time'] }), 'Ask every time', undefined],
]
for (const [part, say, quote, messageId] of SAID) {
  caseTest('PRE-QUOTE-EP', part, messageId === undefined ? 'is no evidence: nothing is saved' : 'is evidence, kept as the message\'s id', async (t) => {
    const w = await world(t)
    const main = await w.main()
    main.events.push(say(main.id))
    const result = await save(main, 'general', general({ quote }))
    if (messageId === undefined) {
      refused(result, CODE.noEvidence, 'quote')
      return assert.deepEqual(await w.files(), [])
    }
    assert.deepEqual(result, { ok: true, name: 'general', for: 'work', created: true })
    const file = await w.read(ROOT, 'work', 'general')
    assert.ok(file.includes(messageId))
    assert.equal(file.includes(quote), false, 'the owner\'s words are not stored')
  })
}

test('PRE-QUOTE-ST a change and a removal of a general preset need the words too; a kind needs none', async (t) => {
  const w = await world(t)
  const main = await w.main()
  await main.save('general')
  await main.save('ui')
  for (const op of ['save', 'remove']) refused(await main.call(op, { name: 'general', for: 'work', quote: 'never said', ...(op === 'save' ? { body: 'x' } : {}) }), CODE.noEvidence, 'quote')
  refused(await main.call('remove', { name: 'ui', for: 'work', quote: RULE }), CODE.invalidArguments, 'quote')
  assert.equal((await main.call('remove', { name: 'ui', for: 'work' })).ok, true)
  assert.equal((await main.call('remove', { name: 'general', for: 'work', quote: RULE })).ok, true)
  refused(await main.call('remove', { name: 'general', for: 'work', quote: RULE }), 'not-found')
  refused(await main.call('read', { name: 'ui', for: 'work' }), 'not-found')
  assert.deepEqual(await w.files(), [])
})

test('PRE-SAVE-EP a Project session changes and removes only its own, not the one of that name above it', async (t) => {
  const w = await world(t)
  await (await w.main()).save('a')
  const project = await w.project('p_own')
  refused(await save(project, 'a', { for: 'work', replace: { old: 'Body.', new: 'x' } }), 'not-found')
  refused(await project.call('remove', { name: 'a', for: 'work' }), 'not-found')
  assert.deepEqual(await w.files(), ['p_default/work/a'])
})

test('PRE-SAVE-ST a change keeps what it does not name, and an emptied choice goes', async (t) => {
  const w = await world(t)
  const main = await w.main()
  await main.save('a', { agent: 'claude', model: 'p/m', effort: 'high' })
  assert.deepEqual(await save(main, 'a', { for: 'work', title: 'Other', effort: '' }), { ok: true, name: 'a', for: 'work', created: false })
  const [{ updatedAt, ...preset }] = await main.found('a')
  assert.ok(Date.parse(updatedAt) > 0)
  assert.deepEqual(preset, { name: 'a', for: 'work', project: 'Everything', title: 'Other', when: 'When it applies.', agent: 'claude', model: 'p/m', body: 'Body.' })
})

test('PRE-SAVE-BVA a passage is replaced when it stands there once, never when it is absent, twice or empty', async (t) => {
  const w = await world(t)
  const main = await w.main()
  const body = 'Use red. Use blue.\n\nKeep it short.'
  await main.save('a', { body })
  const replace = (old, next) => save(main, 'a', { for: 'work', replace: { old, new: next } })
  for (const [old, found] of [['green', 0], ['', 0], ['Use', 2]]) assert.deepEqual(await replace(old, 'x'), { ok: false, code: CODE.passage, found })
  assert.equal((await main.found('a'))[0].body, body, 'a refusal changes nothing')
  assert.equal((await replace('Use blue.', 'Costs $& or $1, $$.')).ok, true)
  assert.equal((await main.found('a'))[0].body, 'Use red. Costs $& or $1, $$.\n\nKeep it short.')
  refused(await replace(body, ''), CODE.passage)
})

test('PRE-SAVE-ST a text that the owner changed by hand is not written over whole, only by a passage', async (t) => {
  const w = await world(t)
  const main = await w.main()
  await main.save('a', { body: 'Old.' })
  await w.place(ROOT, 'work', 'a', document({ name: 'a', body: 'By hand.' }))
  refused(await save(main, 'a', { for: 'work', body: 'New.' }), CODE.edited, 'body')
  assert.equal((await main.found('a'))[0].body, 'By hand.')
  await w.place(ROOT, 'work', 'a', document({ name: 'a', body: 'By hand again.' }))
  assert.equal((await save(main, 'a', { for: 'work', replace: { old: 'again', new: 'still' } })).ok, true)
  assert.equal((await main.found('a'))[0].body, 'By hand still.')
  assert.equal((await save(main, 'a', { for: 'work', body: 'New.' })).ok, true, 'after it was seen')
})

test('PRE-LIMIT the limits are the ones of the design', () => {
  assert.deepEqual([LIMIT.generalChars, LIMIT.kindChars, LIMIT.messageBytes], [8_000, 16_000, 65_536])
})
