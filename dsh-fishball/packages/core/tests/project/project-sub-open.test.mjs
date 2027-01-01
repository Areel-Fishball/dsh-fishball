/**
 * A Project session opens sub-Projects (owner, 2027-01-01; DESIGN §48), over the real core main row and the real task board
 * (./ps1-world.mjs), written by the test subagent from the requirements only. SUB-REAL-ST-01: the chain of 2026-12-22, in which new
 * sessions repeated the request their briefs quote, now with tasks too. SUB-REAL-DT-01: what counts as the owner having spoken in a
 * turn, which the board's own suite (its project-sub-open) can only assume. SUB-REAL-EP-01: core's persona and the board say one rule.
 *
 * Every call is the scripted model's own, in a real turn. Techniques: state transition, decision table, EP. Test data is marked `fbtest`.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { P4, eventsOfType, json, userEvents, waitFor, waitIdle } from './p4-world.mjs'
import { PS1, frameCardOf, roundOf, waitProjectSettled, withPs1World } from './ps1-world.mjs'

const TOOL = Object.freeze({ project: 'taskboard_project', add: 'taskboard_add', read: 'taskboard_read' })
const NEEDS_TASKS = 'project-needs-tasks'
const NEEDED = 2
const OPTIONS = Object.freeze({ timeout: 110_000 })
const REQUEST = 'fbtest owner: create a Project for the shop, and in it the Projects Import, Export and Report'
const NAMES = Object.freeze(['Import', 'Export', 'Report'])

const create = (name, more = {}) => ({ name: TOOL.project, args: { action: 'create', name, ...PS1.brief, ...more } })
const addTasks = (...titles) => ({ name: TOOL.add, args: { tasks: titles.map((title) => ({ ...PS1.brief, title, status: 'in_progress' })) } })

/** Every tool call of a Session's log: its turn, name, arguments and parsed answer. */
async function callsOf(w, sessionId) {
  const log = await w.logOf(sessionId)
  const answers = new Map(eventsOfType(log, 'tool/result').map(({ data }) => [data.message.toolCallId, data.message.content.map((block) => block.text).join('')]))
  return eventsOfType(log, 'tool/call').map(({ data }) => ({ turn: data.turn, name: data.name, args: JSON.parse(data.arguments), answer: JSON.parse(answers.get(data.callId) ?? 'null') }))
}
const turnsOf = async (w, sessionId) => eventsOfType(await w.logOf(sessionId), 'turn/end').length
/**
 * The scripted model: `script(sessionId)` answers the steps of the Session, each `(calls so far) => calls of its next message`;
 * once they are used up, and for any other Session, the model answers with text alone.
 */
function play(w, script) {
  const left = new Map()
  w.raw.modelState.hook = async ({ sessionId }) => {
    if (!left.has(sessionId)) left.set(sessionId, [...(script(sessionId) ?? [])])
    const step = left.get(sessionId).shift()
    return step === undefined ? undefined : { calls: await step(await callsOf(w, sessionId)) }
  }
  return { done: (sessionId) => left.get(sessionId)?.length === 0 }
}
async function ownerMessage(w, text) {
  const { createUserMessage } = await w.raw.sdk.host('dsh-llm')
  return createUserMessage({ source: { ...P4.userSource }, content: [{ type: P4.textBlock, text }] })
}
/** One turn of `sessionId`, begun by `start`, whose model follows `steps`; answers its calls. */
async function turnOf(w, sessionId, start, steps) {
  const agent = w.raw.ctx.agents.get(sessionId)
  await waitIdle(agent, 'idle before the turn')
  const [before, turns] = [(await callsOf(w, sessionId)).length, await turnsOf(w, sessionId)]
  const playing = play(w, (id) => (id === sessionId ? steps : undefined))
  await start(agent)
  await waitFor(async () => playing.done(sessionId) && await turnsOf(w, sessionId) > turns, { label: 'the turn ended' })
  await waitIdle(agent, 'idle after the turn')
  return (await callsOf(w, sessionId)).slice(before)
}
let said = 0
/** Main's words to the Project's session, as its tool sends them; a text it sent before is one message (so each has a number). */
async function mainSays(w, project) {
  const sent = await w.raw.instance.projectSessions.message({ projectId: project.id, text: 'fbtest main: the owner wants a sub-Project for the import, open it (' + ++said + ')' })
  assert.equal(sent.ok, true, json(sent))
}
const projectsOf = async (w) => (await w.viewOf()).projects.filter((project) => project.id !== PS1.defaultProject)
/** The new Project of an accepted create, its session started and its first turn over. */
async function settled(w, answer) {
  assert.equal(answer?.ok, true, json(answer))
  await waitProjectSettled(w, answer.project.id)
  await waitIdle(w.raw.ctx.agents.get(answer.project.projectSessionId), 'the new session is idle')
  return answer.project
}
function assertRefused(calls, count, label) {
  const creates = calls.filter((call) => call.name === TOOL.project)
  assert.equal(creates.length, count, label + ': every create reached the tool')
  for (const { args, answer } of creates) assert.deepEqual([answer.ok, answer.code, answer.needed], [false, NEEDS_TASKS, NEEDED], label + ': ' + args.name + ' ' + json(answer))
}
const idsAdded = (calls) => calls.filter((call) => call.name === TOOL.add).flatMap((call) => call.answer.created.map((task) => task.id))

test('SUB-REAL-ST-01 the chain of 2026-12-22: the owner asks main for a Project with three inside; its session repeats that in its first turn, several at once, then with tasks it adds for them, and every create is refused; once that turn is over it opens one with two of them, whose session repeats it all again and is refused', OPTIONS, async (t) => {
  await withPs1World(t, {}, async (w) => {
    /** A session that takes its brief for its own order: by name alone (and with the tasks it was `given`), then with tasks it adds. */
    const repeats = (given = []) => [
      () => [...NAMES.map((name) => create(name)), create('fbtest All', { taskIds: given })],
      () => [addTasks('fbtest one more', 'fbtest another')],
      (calls) => NAMES.map((name) => create(name + ' 2', { taskIds: [...given, ...idsAdded(calls)] })),
    ]
    const refusals = NAMES.length * 2 + 1
    play(w, (id) => (id === w.mainId ? [() => [create('fbtest Shop')]] : repeats()))
    w.mainAgent.followup(await ownerMessage(w, REQUEST))
    const [made] = await waitFor(async () => { const calls = await callsOf(w, w.mainId); return calls.length === 1 && calls[0].answer && calls }, { label: 'main created it' })
    const project = await settled(w, made.answer)
    const session = project.projectSessionId
    const first = await callsOf(w, session)
    assertRefused(first, refusals, 'its first turn')
    assert.deepEqual([...new Set(first.map((call) => call.turn))], [1])
    const brief = json(userEvents(await w.logOf(session)).map((event) => event.data.content))
    assert.ok(brief.includes(REQUEST), 'precondition: the brief quotes the owner: ' + brief)
    assert.deepEqual((await projectsOf(w)).map((each) => each.id), [project.id], 'main\'s Project alone')

    // Main speaks to it; two of its own tasks go along, and the new session does the same again.
    const taskIds = idsAdded(first)
    const agent = w.raw.ctx.agents.get(session)
    const turns = await turnsOf(w, session)
    play(w, (id) => (id === w.mainId ? undefined : id === session ? [() => [create('fbtest Import', { taskIds })]] : repeats(taskIds)))
    await mainSays(w, project)
    await waitFor(async () => await turnsOf(w, session) > turns, { label: 'its later turn' })
    await waitIdle(agent, 'idle after its later turn')
    const sub = await settled(w, (await callsOf(w, session)).at(-1).answer)
    assertRefused(await callsOf(w, sub.projectSessionId), refusals, 'the sub-Project\'s first turn')
    await w.quiet()
    const { projects, tasks } = await w.viewOf()
    assert.deepEqual(projects.filter((each) => each.id !== PS1.defaultProject).map((each) => [each.id, each.parent_project_id ?? PS1.defaultProject]).sort(), [[project.id, PS1.defaultProject], [sub.id, project.id]].sort(), 'two Projects')
    assert.deepEqual(tasks.filter((task) => taskIds.includes(task.id)).map((task) => task.project_id), [sub.id, sub.id])
  })
})

const SPOKEN = Object.freeze({
  'the owner\'s message begins the turn': { opens: true, start: async (w, project, agent) => agent.followup(await ownerMessage(w, 'fbtest please open one for the import')) },
  'the owner answers a card of this session': {
    opens: true,
    before: async (w, project) => w.projectCard(project.id, 'fbtest shall the import get its own sub-Project?'),
    start: async (w, project, _agent, cardId) => {
      const frame = await w.frame((candidate) => candidate.cards.some((card) => card.cardId === cardId))
      const card = frameCardOf(frame, cardId)
      const sent = await w.answer(card, roundOf(frame, project.sessionId).deckId, [{ id: card.questions[0].id, selected: [], custom: 'fbtest yes, open it' }])
      assert.equal(sent.status, 200, sent.text)
    },
  },
  'the owner writes into a turn that main began': {
    opens: true, start: (w, project) => mainSays(w, project),
    first: (w, _project, agent) => async () => { agent.steer(await ownerMessage(w, 'fbtest please open one for the import')); return [{ name: TOOL.read, args: {} }] },
  },
  'main\'s message begins the turn': { opens: false, source: P4.projectMessageSource, start: (w, project) => mainSays(w, project) },
  'the board\'s wake begins the turn (a task moved in)': {
    opens: false, source: 'fishball-wake', before: (w) => w.addTask(PS1.defaultProject, 'fbtest moves in'),
    start: (w, project, _agent, task) => w.updateTask(PS1.defaultProject, task.taskId, { project_id: project.id }),
  },
})
for (const [label, { opens, before = () => undefined, start, first, source = undefined }] of Object.entries(SPOKEN)) {
  test('SUB-REAL-DT-01 ' + label + ': a create without tasks is ' + (opens ? 'opened, its brief quoting those words' : 'refused project-needs-tasks, with the board as it was') + '; in the next turn, which main begins, one is refused', OPTIONS, async (t) => {
    await withPs1World(t, { wakeQuietSeconds: 0 }, async (w) => {
      const project = await w.createProject('fbtest shop')
      await waitProjectSettled(w, project.id)
      const prepared = await before(w, project)
      const agent = w.raw.ctx.agents.get(project.sessionId)
      const inputs = userEvents(await w.logOf(project.sessionId)).length
      const calls = await turnOf(w, project.sessionId, () => start(w, project, agent, prepared), [...(first ? [first(w, project, agent)] : []), () => [create('fbtest Import')]])
      const [{ answer }] = calls.filter((call) => call.name === TOOL.project)
      const known = [project.id]
      if (opens) {
        const sub = await settled(w, answer)
        assert.equal(sub.parent_project_id, project.id)
        known.push(sub.id)
        assert.match(json(userEvents(await w.logOf(sub.projectSessionId)).map((event) => event.data.content)), /fbtest (?:please|yes, )\s?open/)
      } else {
        const kinds = userEvents(await w.logOf(project.sessionId)).slice(inputs).map((event) => event.data.source.kind)
        assert.deepEqual([kinds[0], kinds.includes(P4.userSource.kind)], [source, false], 'precondition: what began the turn: ' + json(kinds))
        assertRefused(calls, 1, label)
      }
      assertRefused(await turnOf(w, project.sessionId, () => mainSays(w, project), [() => [create('fbtest Export')]]), 1, 'the next turn')
      assert.deepEqual((await projectsOf(w)).map((each) => each.id).sort(), known.sort())
    })
  })
}

test('SUB-REAL-EP-01 one rule word for word: what the board\'s tool says of when a theme gets its own sub-Project stands in core\'s Project persona, and a Project session reads both', OPTIONS, async (t) => {
  await withPs1World(t, {}, async (w) => {
    const { PROJECT_PERSONA_ROLE } = await import('../../src/persona.js')
    const project = await w.createProject('fbtest words')
    const agent = w.raw.ctx.agents.get(project.sessionId)
    const { description } = w.raw.ctx.tools.getAll(agent).find((tool) => tool.name === TOOL.project)
    const rule = description.match(/This Project is already the one for its own theme\b.*? take the theme[’']s open tasks along\..*?\.(?= )/s)?.[0]
    assert.ok(rule, 'the tool says the rule: ' + description)
    assert.ok(PROJECT_PERSONA_ROLE.includes(rule), 'not in the persona: ' + rule)
    const system = await w.raw.systemOf(agent)
    assert.equal(system.split(rule).length - 1, 2, 'the persona and the board\'s guide')
  })
})
