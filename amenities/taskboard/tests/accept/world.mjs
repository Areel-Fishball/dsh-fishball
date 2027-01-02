/**
 * The world of the accept-*.test.mjs rows (DESIGN §46): the board's real store, service, scheduler, panels and role tools over
 * an in-memory domain with an injected clock. Core is restated at its published boundary only: a queue with one lane per
 * session (main, each Project session, each task session) that hands a record over once and settles it, the turn ends, whether a
 * task's own session still moves (`taskMoving`), and DSH's archive. Expected values live in the rows, never here.
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { importBound } from 'fishball-test-helpers/bind'
import { NAMESPACE } from '../../src/constants/host.js'
import { registerPanels } from '../../src/panels.js'
import { bindProjectRuntime } from '../../src/project-handoff.js'
import { registerProjectPrompt } from '../../src/project-prompt.js'
import { registerPrompt } from '../../src/prompt.js'
import { createScheduler } from '../../src/scheduler.js'
import { createService } from '../../src/service.js'
import { emptyDoc } from '../../src/store.js'
import { ids, importFacts } from '../unit/scheduler.mjs'
import { SESSION_STATE, START, STATUS, WITHDRAWING_CORE, answer, json, memoryBoardStore, refused } from '../v4-support.mjs'
import { projectRecord } from '../tb2b/world.mjs'
import { WORK_BRIEF } from '../work-brief.mjs'

// The role tools load DSH's own packages.
const tools = (name) => importBound(path.join(import.meta.dirname, '..', '..', 'src', name))
const { projectEntries } = await tools('project-entries.js')
const { taskEntries } = await tools('task-entries.js')

export { SESSION_STATE, START, STATUS, answer, json, refused }

/** DESIGN §46's own values: the bounds, codes and words the rows measure against. */
export const SPEC = Object.freeze({
  checked: 2000, needs: 10, needChars: 500, awaited: 20, sendBacks: 3, tells: 3, stills: 3, refusals: 3,
  code: Object.freeze({
    replaced: 'REVIEW_REPLACED', changed: 'REVIEW_STATUS_CHANGED', busy: 'REVIEW_SESSION_BUSY', settled: 'REQUEST_SETTLED',
    ownerStopped: 'TASK_STOPPED_BY_OWNER', ownerAccepts: 'OWNER_ACCEPTS_TASKS', ownerQuestion: 'OWNER_QUESTION_PENDING',
    stepRequired: 'STEP_REQUIRED', running: 'SESSIONS_STILL_RUNNING', cycle: 'DEPENDENCY_CYCLE', invalid: 'invalid-input',
    notInProject: 'task-not-in-project', closed: 'TASK_CLOSED', notAllowed: 'STATUS_TRANSITION_NOT_ALLOWED', waiting: 'SESSIONS_WAITING_FOR_OWNER',
    unknown: 'SESSION_STATE_UNKNOWN', incomplete: 'PROCEDURE_INCOMPLETE', ownersStep: 'OWNER_REVIEW_REQUIRED',
  }),
})
/** Everything (main), a chain of three Projects below it, and one beside them. */
export const P = Object.freeze({
  main: 'p_default',
  top: 'p_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', mid: 'p_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', low: 'p_cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  side: 'p_dddddddd-dddd-4ddd-8ddd-dddddddddddd',
})
export const NAME = Object.freeze({ [P.main]: 'Everything', [P.top]: 'fbtest Top', [P.mid]: 'fbtest Mid', [P.low]: 'fbtest Low', [P.side]: 'fbtest Side' })
const PARENT = Object.freeze({ [P.top]: null, [P.mid]: P.top, [P.low]: P.mid, [P.side]: null })
const MAIN = 'session-fbtest-accept-main'
const sessionOfProject = (id) => 'session-fishball-project-' + NAME[id].split(' ')[1].toLowerCase()
const TARGET = Object.freeze({ targetId: 't-fbtestacceptaaaaaaaa', endpointEpoch: 'e-fbtestacceptaaaaaaaa', name: 'fbtest-accept' })
const CAPS = Object.freeze({ openTasks: 500, closedTasks: 500, watchHooks: 500 })
const TURN_MS = 30_000

/** Test data. */
export const REVIEW = Object.freeze({ whatToReview: 'fbtest the result', howToVerify: 'fbtest compare it' })
export const QUESTION = Object.freeze({ question: 'fbtest which one?' })
export const FAR = START + 30 * 24 * 3_600_000
export const PAUSE = Object.freeze({
  time: (at = FAR, reason = 'fbtest wait for the night') => ({ reason, hook: { kind: 'time', at } }),
  needs: (needs = ['fbtest the design'], reason = 'fbtest nothing to build yet') => ({ reason, hook: { kind: 'prerequisites', needs } }),
})
/** A procedure of `names` (one array of step names per stage); a name ending in "!" is a step marked for the owner's review. */
export const procedure = (...stages) => ({ name: 'fbtest procedure', stages: stages.map((names) => ({ steps: names.map((name) => (name.endsWith('!') ? { name: name.slice(0, -1), review: true } : { name })) })) })

/**
 * How a turn that takes what waits for its session ends, as core reports it (`w.fails`): it read that, or the queue settles it as not
 * read, which core marks `failed` when the turn ended in an error, before or after the turn's end is told to the board.
 */
export const HOW = Object.freeze({
  'read, then failed': Object.freeze({ settled: 'admitted', ends: 'interrupted' }),
  'failed before it read': Object.freeze({ settled: 'dismissed', failed: true, ends: 'interrupted' }),
  'failed before it read, its end told first': Object.freeze({ settled: 'dismissed', failed: true, ends: 'interrupted', endsFirst: true }),
  'stopped before it read': Object.freeze({ settled: 'dismissed', ends: 'stopped' }),
})

const clone = (value) => (value === undefined ? undefined : JSON.parse(json(value)))
/** The calls of core that end something: a work session's stop and release, a task's cards, its session's input, turn and archive. */
const ENDS = /^(session_(stop|release)|withdraw.*|stop.*|archive.*)$/
/** `members` of core, each ending call noted in `ended` with the session or task it is about. */
const logged = (members, ended) => Object.fromEntries(Object.entries(members).map(([name, run]) => [name, typeof run !== 'function' ? run : (about, ...rest) => {
  if (ENDS.test(name)) ended.push([name, about?.sessionId ?? about?.taskId ?? about])
  return run(about, ...rest)
}]))

/**
 * `records(projects)`: the stored Project records of a case (one that never started, say); `stored`: a whole board document
 * instead, as an earlier version left it; `after`: the world a restart goes on from (its ids and its clock); `waiting`: what core's
 * queue still holds then; `language`: the owner's, `en` or `zh` (unset: English); `members`: more members of core, over the ones here.
 */
export async function acceptWorld(t, { records = (projects) => projects, stored, after, waiting = [], language, members = {} } = {}) {
  const doc = emptyDoc()
  const projects = records(Object.keys(PARENT).map((id) => projectRecord({ id, name: NAME[id], sessionId: sessionOfProject(id), parent: PARENT[id] })))
  const store = await memoryBoardStore(stored ?? { ...doc, projects: [...doc.projects, ...projects] }, () => CAPS)
  const newId = after?.newId ?? ids()
  const states = {}
  const archived = new Set()
  const moving = new Set()
  const held = new Set()
  // How the next turns of a session end that take what waits for it: `w.fails`.
  const failing = new Map()
  const openCards = new Set()
  const queued = [...waiting]
  // What happens once in the middle of the next close, which core then refuses: `w.refusedClose`.
  let closing
  const notices = []
  // What the board had core stop, release, withdraw or archive, as [what, of what].
  const ended = []
  // What the board logged instead of throwing: an evaluation that failed writes nothing at all, so no row may cause one.
  const warnings = []
  const logger = { warn: (...args) => { warnings.push(args.map(String).join(' ')) } }
  let at = after?.now() ?? START
  let seq = Math.max(0, ...queued.map((record) => record.seq))
  let reads = 0
  let source
  const stateOf = (binding) => states[binding.sessionId] ?? SESSION_STATE.idle
  const taskOf = (id) => store.read().tasks.find((task) => task.id === id)
  const projectOf = (id) => store.read().projects.find((project) => project.id === id)
  const sessionOf = (lane) => (lane === P.main ? MAIN : projectOf(lane)?.projectSessionId ?? taskOf(lane)?.taskSessionId)

  // Core's queue: one record per key and lane, `lane` the Project id (main's is Everything's) or the task id.
  function queue(lane, kind, delivery, input) {
    for (const event of clone([input].flat())) {
      if (queued.some((record) => record.lane === lane && record.key === event.key)) continue
      queued.push({ ...event, lane, seq: ++seq, timeMs: at, target: { kind, sessionId: sessionOf(lane) }, delivery })
    }
  }
  const manager = { async enqueueWake(input) { queue(P.main, 'main', {}, input) } }
  const endTurn = (lane, outcome) => scheduler.evaluate({ sessionId: sessionOf(lane), seq: ++seq, outcome, ...(lane === P.main ? {} : projectOf(lane) ? { projectId: lane } : { taskId: lane }) })
  /** Hands over every record that is due, one input each (`reader` tells what a session read); a failing session takes them in one turn, which ends. */
  async function deliver() {
    const turns = new Map()
    for (const record of queued.filter(({ over }) => over === undefined)) {
      if (!source) return
      const how = [failing.get(record.lane)].flat()[0] ?? {}
      const over = source.isObsolete(record) ? 'discarded' : !held.has(record.lane) && source.isCurrent(record) ? how.settled ?? 'admitted' : undefined
      if (over === undefined) continue
      record.over = over
      record.readAt = ++reads
      if (over !== 'discarded') record.text = source.present(record, [record]).map((part) => part.text).join('\n')
      const settle = () => source.settle(record, over, how.failed)
      if (!turns.has(record.lane) && over !== 'discarded') turns.set(record.lane, { ...how, late: [] })
      if (how.endsFirst && over !== 'discarded') turns.get(record.lane).late.push(settle)
      else await settle()
    }
    for (const [lane, { ends, late }] of turns) {
      const hows = failing.get(lane)
      if (Array.isArray(hows)) hows.shift()
      if (ends !== undefined) await endTurn(lane, ends)
      for (const settle of late) await settle()
    }
  }
  const core = Object.freeze({
    manager: Object.freeze({ sessionId: () => MAIN }),
    bridge: () => Object.freeze({
      call: async (name, args) => {
        // No work session starts or returns in this world.
        if (/^session_(start|message)$/.test(name)) return { ok: false, code: 'fbtest-no-sessions' }
        if (args?.message !== undefined) notices.push(args)
        else if (ENDS.test(name)) ended.push([name, args.sessionId])
        return { ok: true }
      },
    }),
    ui: { targets: { list: () => ({ targets: [{ ...TARGET, state: 'connected', kind: 'remote' }] }) } },
    taskCards: {
      ...logged({
        ...WITHDRAWING_CORE.taskCards,
        async withdrawTask(taskId) {
          const during = closing
          closing = undefined
          if (during === undefined) return WITHDRAWING_CORE.taskCards.withdrawTask(taskId)
          await during()
          return { ok: false }
        },
      }, ended),
      isOpen: ({ cardId, questionId }) => openCards.has(cardId + '/' + questionId),
    },
    // The archive of a task's own session: the owner's acceptance asks for `archive`, every other close for `archiveTask`.
    taskSessions: logged({
      ...WITHDRAWING_CORE.taskSessions,
      archiveTask: async (taskId) => ({ ok: true, taskId, sessionId: taskOf(taskId).taskSessionId, generation: taskOf(taskId).generation ?? 1, cleared: { pending: 0, continuation: false }, archive: { attempted: true, archived: true } }),
    }, ended),
    projectSessions: Object.freeze({ archived: (id) => archived.has(id) }),
    ...members,
  })
  bindProjectRuntime({ core: () => core, agents: () => ({ get: () => undefined }), archivedIds: () => [...archived].map(sessionOf) })
  await importFacts(store, stateOf, manager)
  const scheduler = createScheduler({
    store, stateOf, manager, now: () => at, newId, logger, changed: (current) => { source = current },
    enqueueForTask: async (taskId, input) => queue(taskId, 'task', { taskId, generation: taskOf(taskId)?.generation ?? 1 }, input),
    enqueueForProject: async (projectId, input, taskId) => queue(projectId, projectId === P.main ? 'main' : 'project', { projectId, taskId: taskId ?? null }, input),
    taskMoving: (taskId) => moving.has(taskId),
    ...(language === undefined ? {} : { language: { read: () => language, onChange: () => () => {} } }),
  })
  const sessions = {
    targets: () => [{ ...TARGET, state: 'connected' }], listed: () => [], refresh: async () => true, stateOf,
    memberTitle: () => 'fbtest worker', complete: () => true, listedCount: () => 0,
  }
  const service = createService({ store, sessions, stateOf, scheduler, instance: () => core, cards: () => core.taskCards, model: { has: async () => false }, now: () => at, limits: () => CAPS, taskSessions: () => false })
  // The owner's deck, and a second set of panels without one, which sends its notices instead.
  const deck = new Map()
  const panels = (instance) => registerPanels({ instance, current: () => core, store, onBoard: () => () => {}, stateOf, now: () => at, logger, owner: () => service })
  const disposers = [...panels({ waiting: { register(key, provider) { deck.set(key, provider); return () => deck.delete(key) } } }), ...panels({})]
  t.after(() => {
    scheduler.dispose()
    for (const dispose of disposers) dispose?.()
    assert.deepEqual(warnings, [], 'the board failed at nothing')
  })

  const flush = async () => {
    for (let round = 0; round < 6; round += 1) {
      for (let i = 0; i < 4; i += 1) await setImmediate()
      await deliver()
    }
  }
  const exec = (agent) => ({ agent, signal: new AbortController().signal })
  async function call(entries, name, args, agent) {
    const entry = entries.find((item) => item.name === name)
    assert.ok(entry, name + ' is a tool here: ' + entries.map((item) => item.name))
    // As a model sends them: a field without a value is not there.
    const out = await entry.execute(clone(args), exec(agent))
    await flush()
    return out
  }
  const identityOf = (projectId) => (projectId === P.main ? { role: 'main', sessionId: MAIN } : { role: 'project', projectId, sessionId: sessionOfProject(projectId) })
  let made = 0
  const w = {
    service, store, notices, warnings, ended, newId, moving, states,
    now: () => at, doc: () => store.read(), task: taskOf, flush,
    /** The whole card, as taskboard_read with its id gives it. */
    card: (id) => service.read({ taskIds: [id] }).tasks[0],
    /** The open requests of a task, about what (`undefined`: its question). */
    open: (id, about) => (taskOf(id).exchanges ?? []).filter((item) => item.kind === 'request' && item.state === 'open' && item.about === about),
    exchange: (id, exchangeId) => taskOf(id).exchanges.find((item) => item.id === exchangeId),
    /** One evaluation, as core asks for when a session's state changed or a deadline came. */
    async tick(ms = 0) { at += ms; await scheduler.evaluate(); await flush() },
    /** `lane`'s session ends a turn: a Project id, or a task id for its own session. */
    async turn(lane, outcome = 'completed') {
      at += TURN_MS
      await endTurn(lane, outcome)
      await flush()
    },
    async turns(lane, count) { for (let i = 0; i < count; i += 1) await w.turn(lane) },
    /**
     * What `lane`'s session was woken with and read from now on: `const read = w.reader(lane); …; read()`. `given`: also what it was
     * given in a turn that failed before it read it; `from` 0: since this board started.
     */
    reader(lane, { waking = true, given = false, from = reads } = {}) {
      return () => queued.filter((record) => record.readAt > from && record.lane === lane && (record.over === 'admitted' || (given && record.over === 'dismissed')) && record.wake === waking)
        .sort((a, b) => a.readAt - b.readAt).map(({ text }) => text)
    },
    /** Every turn of `lane` that takes what waits for it ends at once as `how` (one of HOW) says; a list: its next ones, one by one (undefined: that one goes on until `w.turn`). */
    fails(lane, how) { failing.set(lane, Array.isArray(how) ? [...how] : how) },
    /** The manager drops the task; `during()` runs in the middle of that close, which core then refuses: the task goes on. */
    async refusedClose(projectId, id, during) {
      closing = during
      const out = await w.lead(projectId, 'taskboard_update', { id, status: STATUS.dropped })
      assert.deepEqual([out.ok, closing, taskOf(id).status === STATUS.dropped], [false, undefined, false], 'precondition: the close was refused: ' + json(out))
    },
    /** A lane whose session takes nothing now: what is queued for it stays on its way. */
    async hold(lane, on = true) { if (on) held.add(lane); else held.delete(lane); await flush() },
    /** A Project session's (or main's) tool, and a task session's. */
    async lead(projectId, tool, args) {
      const agent = Object.freeze({ id: sessionOf(projectId), session: { id: sessionOf(projectId) } })
      return call(projectEntries({ service, agent, identity: identityOf(projectId), ownerWords: async () => [] }), tool, args, agent)
    },
    act: (projectId, action, args) => w.lead(projectId, 'taskboard_task', { action, ...args }),
    async own(taskId, tool, args = {}) {
      const agent = Object.freeze({ id: sessionOf(taskId) })
      return call(taskEntries({ service, agent, identity: { role: 'task', sessionId: agent.id, taskId } }), tool, { taskId, ...args }, agent)
    },
    /** The owner lets a task they stopped go on, with an answer or a message in its own session. */
    async ownerContinues(taskId) {
      const out = await service.taskPort.ownerContinued({ taskId, sessionId: sessionOf(taskId) })
      assert.deepEqual([out.ok, out.resumed], [true, true], 'precondition: it was stopped, and goes on: ' + json(out))
      await flush()
    },
    /** What the owner does on their page. */
    async owner(action, body) { const out = await answer(() => service[action](body)); await flush(); return out },
    /** The owner lets Project sessions mark tasks as finished, or not any more (§46.2: on unless they switched it off). */
    async mayFinish(projectMayFinish) { const out = await w.owner('settings', { projectMayFinish }); assert.equal(out.ok, true, 'precondition: the setting: ' + json(out)) },
    /**
     * The board as it is stored now and after every write from now on, each with what the owner has at that moment: the cards of
     * their deck, the notices sent and the board their page draws; and with what core had ended by then.
     */
    writes() {
      const frame = (doc) => ({ doc: clone(doc), deck: [...w.reviews(), ...w.questions()], notices: [...notices], ended: [...ended], view: service.view() })
      const seen = [frame(store.read())]
      t.after(store.onChange((doc) => seen.push(frame(doc))))
      return seen
    },
    /**
     * A board started again on `doc`, what was stored when this one was cut off, with its writes: it finishes a close first, as its
     * start does. Cut off now (no `doc`), core's queue keeps its records, over or not.
     */
    async restart(doc, more = {}) {
      const waiting = doc === undefined ? clone(queued).map(({ readAt: _before, ...record }) => record) : []
      const next = await acceptWorld(t, { stored: clone(doc ?? w.doc()), after: w, waiting, members, ...more })
      const writes = next.writes()
      await next.service.recoverClose()
      await next.tick()
      return { next, writes }
    },
    /** An open task of `project` whose own session (unless `led` is false) has read its brief. */
    async add({ project = P.top, led = true, title = 'fbtest task ' + ++made, ...more } = {}) {
      // Its manager hears of it only once it is clear whether it leads itself.
      held.add(project)
      const out = await w.lead(project, 'taskboard_add', { tasks: [{ ...WORK_BRIEF, title, status: STATUS.inProgress, ...more }] })
      assert.equal(out.ok, true, 'precondition: added: ' + json(out))
      const { id } = out.created[0]
      if (led) {
        const bound = await service.taskPort.bindTaskSession({ taskId: id, taskSessionId: 'session-fbtest-accept-task-' + id })
        assert.equal(bound?.ok, true, 'precondition: bound: ' + json(bound))
      }
      await flush()
      await w.hold(project, false)
      return id
    },
    stepsOf: (id) => taskOf(id).procedure.stages.flatMap(({ steps }) => steps),
    /**
     * Step `stepId` was handed in as done. No work session returns in this world (../steps/world.mjs has them), so the step gets what the board stores
     * on it by then (the contract's §9 "The board's run": its `place`, `report` and `drive.todo`), and the board carries that out as after a restart.
     */
    async handsIn(id, stepId) {
      const handedIn = (step) => (step.id === stepId ? { ...step, place: { targetId: TARGET.targetId, folder: '/fbtest/repo' }, report: { at, text: 'Done\nfbtest did ' + step.name }, drive: { todo: { kind: 'finish' } } } : step)
      await store.change((doc) => ({ doc: { ...doc, tasks: doc.tasks.map((task) => (task.id === id ? { ...task, procedure: { ...task.procedure, stages: task.procedure.stages.map((stage) => ({ ...stage, steps: stage.steps.map(handedIn) })) } } : task)) } }))
      service.settle()
      await flush()
      const step = w.stepsOf(id).find((item) => item.id === stepId)
      assert.equal(step.status, step.review ? STATUS.awaitingReview : STATUS.done, 'precondition: the board took the step as handed in: ' + json(step))
    },
    /** `projectId`'s session wants step `stepId` left out, and the owner lets it on the card that asks them (§53.4). */
    async leftOut(projectId, id, stepId) {
      const out = await w.lead(projectId, 'taskboard_step', { taskId: id, stepId, action: 'skip', note: 'fbtest it can go' })
      assert.equal(out.ok, true, 'precondition: asked: ' + json(out))
      await w.picks('Skip This Step')
      assert.equal(w.stepsOf(id).find((item) => item.id === stepId).status, 'skipped', 'precondition: skipped')
    },
    /** A work session of the task (or of its step) in `state`. */
    async work(taskId, state = SESSION_STATE.idle, stepId) {
      const sessionId = 'session-fbtest-accept-work-' + ++seq
      const out = await service.taskPort.attach({ taskId, sessionId, targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch, ...(stepId === undefined ? {} : { stepId }) })
      assert.equal(out?.ok, true, 'precondition: attached: ' + json(out))
      await w.see(sessionId, state)
      return sessionId
    },
    async see(sessionId, state) { states[sessionId] = state; await w.tick() },
    /** The task submits its result; answers the review's id on the whole card. */
    async submit(taskId, review = REVIEW) {
      const out = await w.own(taskId, 'taskboard_submit_own', { review })
      assert.equal(out.ok, true, 'precondition: submitted: ' + json(out))
      return w.card(taskId).review.id
    },
    /** The task asks to pause; answers the request's id. */
    async pause(taskId, block = PAUSE.needs()) {
      const out = await w.own(taskId, 'taskboard_block_own', { block })
      assert.equal(out.ok, true, 'precondition: asked to pause: ' + json(out))
      return out.requestId
    },
    async ask(taskId, question = 'fbtest may I?', extra = {}) {
      const out = await w.own(taskId, 'taskboard_ask_project', { question, ...extra })
      assert.equal(out.ok, true, 'precondition: asked: ' + json(out))
      return out.requestId
    },
    /** The cards of the owner's deck: reviews and questions. */
    reviews: () => deck.get(NAMESPACE + ':review').questions.list(),
    questions: () => deck.get(NAMESPACE + ':feedback').questions.list(),
    /** The owner answers the one question of `taskId` the deck shows. */
    async answerOwner(taskId, custom) {
      const card = w.questions().find((item) => item.cardId === blockOf(taskId)?.hook.requestId)
      assert.ok(card, 'precondition: a question card of the task: ' + json(w.questions()))
      await deck.get(NAMESPACE + ':feedback').questions.onAnswer({ cardId: card.cardId, questionId: card.cardId, selected: [], custom })
      await flush()
    },
    /** The owner picks `label` on the card of their deck that offers it. */
    async picks(label) {
      const offers = ({ question }) => question.options?.some((option) => option.label === label)
      const list = [...deck.values()].map(({ questions }) => questions).find((item) => item.list().some(offers))
      assert.ok(list, 'precondition: the owner has a card with ' + label + ': ' + json(w.questions()))
      const { cardId, question } = list.list().find(offers)
      await list.onAnswer({ cardId, questionId: question.id, selected: [label] })
      await flush()
    },
    openCard: (cardId, questionId) => openCards.add(cardId + '/' + questionId),
    async archive(projectId, on = true) { if (on) archived.add(projectId); else archived.delete(projectId); await w.tick() },
    /** A session's live snapshot, as its prompt gives it. */
    snapshot(projectId) {
      const texts = []
      const ctx = { on() {}, logger: () => ({ warn() {} }), systemPrompt: { section() {}, getSectionOrder: () => 0, context: ({ text }) => texts.push(text) } }
      if (projectId === P.main) registerPrompt(ctx, { session: { snapshotEvents: () => [] } }, store, () => false)
      else registerProjectPrompt(ctx, service, { role: 'project', projectId }, () => false, store)
      return texts[0]({})
    },
  }
  const blockOf = (taskId) => [taskOf(taskId), ...(taskOf(taskId).procedure ? w.stepsOf(taskId) : [])].find((unit) => unit.block?.hook.kind === 'userFeedback' && unit.block.unlockedAt === undefined)?.block
  return w
}

/** `texts` that name the task. */
export const about = (texts, taskId) => texts.filter((text) => text.includes(taskId))
/** What a refused call may not do: `run` is refused with `code` (and `field`), the board document stays as it was, and nothing was stopped, withdrawn or archived. */
export async function refusedCall(w, run, code, field, label = code) {
  const [before, ended] = [json(w.doc()), w.ended.length]
  const out = await run()
  refused(out, code, field)
  assert.equal(json(w.doc()), before, label + ': nothing written')
  assert.deepEqual(w.ended.slice(ended), [], label + ': nothing stopped')
  return out
}
