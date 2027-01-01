/**
 * Presets in Project sessions on a real DSH and a real board (DESIGN §50.2, §50.6, §50.7), over a restart.
 * Techniques: ST (created with a preset, which is then changed and removed; restarted; opened by DSH itself), EP (main, Project and task session).
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import test from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'
import { callTool, waitFor, waitIdle } from './project/p4-world.mjs'
import { PS1, waitProjectSettled, withPs1Restart } from './project/ps1-world.mjs'

const { createSessionText, SESSION_TEXT } = await importBound(path.join(import.meta.dirname, '..', 'src', 'session-text', 'index.js'))
/** One owner turn on `agent`, until it rests. */
async function runTurn(raw, agent, text) {
  const before = systemsOf(raw, agent.id).length
  agent.followup({ id: randomUUID(), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
  await waitFor(() => systemsOf(raw, agent.id).length > before, { label: 'a request' })
  await waitIdle(agent)
}
const count = (text, part) => text.split(part).length - 1
const systemsOf = (raw, sessionId) => raw.requests.filter((request) => request.sessionId === sessionId).map((request) => request.messages)

async function save(agent, args) {
  const { value, text } = await callTool(agent, 'fishball_preset_save', { for: 'projects', ...args })
  assert.equal(value?.ok, true, text)
}

test('PRE-LIVE-ST a Project created with a preset starts with its text, keeps it, and follows a general preset at once', { timeout: 180_000 }, async (t) => {
  await withPs1Restart(t, { taskSessions: false }, async (w) => {
    const { raw, mainAgent } = w
    await save(mainAgent, { name: 'research', title: 'Research', when: 'For research.', body: 'PRESET-ONE {{kept as it is}}.' })
    const refusal = await callTool(mainAgent, 'taskboard_project', { action: 'create', name: 'Other', ...PS1.brief, preset: 'nobody' })
    assert.deepEqual([refusal.value.ok, refusal.value.field], [false, 'preset'])
    const { value, text } = await callTool(mainAgent, 'taskboard_project', { action: 'create', name: 'Trip', ...PS1.brief, preset: 'research' })
    assert.equal(value?.ok, true, text)
    const { id: projectId, projectSessionId: sessionId } = value.project
    const agent = await waitFor(() => raw.ctx.agents.get(sessionId), { label: 'Project agent' })
    await waitFor(() => systemsOf(raw, sessionId).length > 0, { label: 'first request' })
    await waitIdle(agent)
    await waitProjectSettled(w, projectId)
    assert.equal(count(systemsOf(raw, sessionId)[0], 'PRESET-ONE {{kept as it is}}.'), 1, 'the very first request has it once')
    assert.match(agent.session.header.agentPreset, /^fishball-preset-/)
    const system = await raw.systemOf(agent)
    assert.ok(system.includes('You are a Fishball Project manager session'), 'it is a Project session in every other way')
    assert.ok(system.indexOf('PRESET-ONE') > system.indexOf('Kinds of work that have a preset'), 'the presets come last')

    // A change of the kind is for new sessions; a wish is for all at once.
    await save(mainAgent, { name: 'research', body: 'PRESET-TWO.' })
    await runTurn(raw, mainAgent, 'Always answer in one line.')
    await save(mainAgent, { name: 'general', body: 'WISH-ONE.', quote: 'Always answer in one line.' })
    await runTurn(raw, agent, 'Go on.')
    const last = systemsOf(raw, sessionId).at(-1)
    assert.ok(last.includes('PRESET-ONE') && !last.includes('PRESET-TWO'))
    assert.ok(last.includes('WISH-ONE.'))
    assert.equal((await callTool(mainAgent, 'fishball_preset_remove', { name: 'research', for: 'projects' })).value?.ok, true)

    // The same text for a session that an agent would run.
    const { sessionText } = raw.instance
    const { parts, text: whole } = await sessionText.of(sessionId)
    assert.deepEqual(parts.map(({ name }) => name), ['fishball', 'preset:general', 'preset:kind'])
    assert.ok(whole.includes('WISH-ONE.') && whole.indexOf('PRESET-ONE') > whole.indexOf('WISH-ONE.'))
    await assert.rejects(sessionText.of('session-of-someone-else'))
    return { projectId, sessionId }
  }, async (w, { projectId, sessionId }) => {
    const { raw } = w
    await waitFor(() => raw.ctx.agentPresets.list().then((list) => list.some(({ id }) => id.startsWith('fishball-preset-'))), { label: 'the removed preset is declared again' })
    const { agentPreset } = await raw.ctx.sessionPersistence.open(sessionId, 'read').then(async (handle) => { try { return handle.header } finally { await handle.close() } })
    const { installModelSelection } = await raw.sdk.host('dsh-agent')
    const { provider, model } = raw.ctx.agentDefaultModel.currentSelection()
    const { agent } = await raw.ctx.agents.resume({
      resumeSessionId: sessionId, agentOptions: { provider, model },
      setup: async (agentCtx) => { installModelSelection(agentCtx); await raw.ctx.agentPresets.mount(agentCtx, agentPreset) },
    })
    await runTurn(raw, agent, 'And now?')
    const last = systemsOf(raw, sessionId).at(-1)
    assert.ok(last.includes('PRESET-ONE') && !last.includes('PRESET-TWO'), 'the text that the session started with')
    assert.ok(last.includes('WISH-ONE.'))
    assert.equal(typeof projectId, 'string')
  })
})

test('PRE-TEXT-ST the session text goes whole once, then only what changed, and whole again after a compaction or to another agent', { timeout: 60_000 }, async (t) => {
  const { TempDirsHelper } = await import('fishball-test-helpers/temp-dirs')
  const temp = new TempDirsHelper()
  const home = temp.make('session-text-')
  t.after(() => temp.remove(home))
  const sections = [
    { name: 'role', text: 'You are {{who}}.' }, { name: 'fishball:wishes', text: 'Wish one.', interpolate: false }, { name: 'fishball:preset', text: 'Kind {{x}}.', interpolate: false },
  ]
  const agent = { id: 's', session: {}, ctx: { get: () => ({ assemble: async () => ({ sections, variables: { who: 'Fishball' } }) }) } }
  const make = () => createSessionText({ get: (name) => (name === 'agents' ? { get: (id) => (id === 's' ? agent : undefined) } : { home }) }, { isOwn: (id) => id === 's' })
  let text = make()
  const [one, two] = [{ agentSession: 'a1' }, { agentSession: 'a2' }]
  const { full, changed, none } = SESSION_TEXT.kind
  const first = await text.pending('s', one)
  assert.deepEqual([first.kind, first.text], [full, 'You are Fishball.\n\nWish one.\n\nKind {{x}}.'])
  assert.equal((await text.pending('s', one)).kind, full, 'reading delivers nothing')
  await text.delivered('s', { ...one, mark: first.mark })
  text = make() // a restart
  assert.deepEqual([(await text.pending('s', one)).kind, (await text.pending('s', one)).text], [none, ''])
  sections[1].text = 'Wish two.'
  const second = await text.pending('s', one)
  assert.deepEqual([second.kind, second.text.includes('Wish two.'), second.text.includes('You are'), second.text.includes('preset:general')], [changed, true, false, true])
  await text.delivered('s', { ...one, mark: second.mark })
  sections[1].text = ''
  const third = await text.pending('s', one)
  assert.deepEqual([third.kind, third.text], [changed, SESSION_TEXT.gone('preset:general')])
  assert.equal((await text.pending('s', two)).kind, full)
  await text.compacted('s', two)
  assert.equal((await text.pending('s', one)).kind, changed, 'another agent\'s compaction is not this one\'s')
  await text.compacted('s', one)
  assert.equal((await text.pending('s', one)).kind, full)
  await text.delivered('s', { ...one, mark: third.mark })
  await text.forget('s')
  assert.equal((await text.pending('s', one)).kind, full)
  await assert.rejects(text.pending('other', one))
})
