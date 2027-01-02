/**
 * The world of the step-*.test.mjs files (fishball-core's DESIGN §53): ../ps1-worker/world.mjs with a DSH that takes the board's own starts and
 * messages, as core passes them on (bridge/index.js startTask, workTask: the board's port is asked first, and a started session is attached), with
 * work sessions whose turns end as a case says, and a model that answers as a case says. The board's waits pass when a case lets them.
 * Test data is marked as such; expected values come from the requirements.
 */
import assert from 'node:assert/strict'
import { TB2A } from '../tb2a/world.mjs'
import { P, TARGET, W1, accepted, clone, fixture, json, next, refused, settle, world } from '../ps1-worker/world.mjs'

export { P, TARGET, TB2A, W1, accepted, fixture, json, next, refused, settle }
/** DESIGN §53's own values. */
export const SPEC = Object.freeze({
  tries: 3, backs: 3, retryMs: 10_000, quietMs: 45_000, stops: Object.freeze({ own: 3, project: 3, owner: 7 }), titleBytes: 80,
  done: 'Done', notDone: 'Not done', zh: Object.freeze({ done: '已完成', notDone: '未完成' }),
  status: Object.freeze({ pending: 'pending', inProgress: 'in_progress', blocked: 'blocked', review: 'awaiting_review', done: 'done', skipped: 'skipped' }),
  action: Object.freeze({ place: 'place', done: 'done', skip: 'skip', redo: 'redo', block: 'block', revise: 'revise' }),
  code: Object.freeze({ byBoard: 'STEP_BY_BOARD', notOpen: 'STEP_NOT_OPEN', notFound: 'STEP_NOT_FOUND', ownersReview: 'OWNER_REVIEW_REQUIRED', ownersQuestion: 'OWNER_QUESTION_PENDING' }),
})
export const S = SPEC.status
export const A = SPEC.action
/** Test data: where the steps run, and a model. */
export const PLACE = Object.freeze({ folder: '/fbtest/repo' })
export const MODEL = Object.freeze({ provider: 'fbtest-provider', model: 'fbtest-model' })

/** Waits of at least a second stand still until a case lets them pass; the clock moves with them. */
export function holdTimers(t) {
  const [real, realClear, now] = [globalThis.setTimeout, globalThis.clearTimeout, Date.now]
  const held = new Set()
  let passed = 0
  Date.now = () => now() + passed
  globalThis.setTimeout = Object.assign((fn, ms, ...args) => {
    if (!(ms >= 1000)) return real(fn, ms, ...args)
    const entry = { at: Date.now() + ms, fire: () => fn(...args), unref() { return entry }, ref() { return entry }, hasRef: () => false, [Symbol.toPrimitive]: () => 0 }
    held.add(entry)
    return entry
  }, real)
  globalThis.clearTimeout = (timer) => { if (!held.delete(timer)) realClear(timer) }
  t.after(() => { globalThis.setTimeout = real; globalThis.clearTimeout = realClear; Date.now = now })
  return {
    /** The next `ms`, each wait in its own turn. */
    async pass(ms) {
      const end = passed + ms
      for (;;) {
        const due = [...held].filter((entry) => entry.at <= now() + end).sort((a, b) => a.at - b.at)[0]
        if (due === undefined) break
        held.delete(due)
        passed = Math.max(passed, due.at - now())
        due.fire()
        await settle(4)
      }
      passed = end
      await settle(4)
    },
  }
}

/** DSH's model service whose judge answers `answer(data)`: the one call's arguments, or it throws. */
const modelService = (answer) => ({
  listProviders: () => [{ id: MODEL.provider, name: MODEL.provider }], listModels: async () => [{ id: MODEL.model }],
  prepareCall: async (route) => ({
    config: { ...route }, context: {},
    async* stream({ messages }) {
      const given = await answer(JSON.parse(messages[0].content[0].text))
      yield { type: 'block-end', index: 0, block: { type: 'tool-call', name: 'step_transition', arguments: json(given) } }
      yield { type: 'finish', reason: { kind: 'tool-calls' } }
    },
  }),
})

/** What a start's answer tells of its task's worktree (DESIGN §47). */
const treeOf = (taskId) => ({ name: taskId, repository: PLACE.folder, branch: 'fishball/' + taskId, path: `${PLACE.folder}/.agents/worktrees/${taskId}` })

/**
 * One booted board whose DSH is `w.dsh`: `starts` and `messages` as it got them, `titles` of its sessions, `plan(call)` how it takes the next one
 * (undefined: at once; `{refuse, message?}`; `lost`: it does it, and its answer never comes; `hold`: a promise it waits for first; `empty`, of a start: it
 * answers ok, and no session is attached).
 * `others`: more DSHs beside TARGET, as core lists them; `homes`: the DSH of each session started on one.
 * `gone`: the ids of the DSHs whose owner removed them, which core lists no more and calls gone for good (calls still come through, so that a start on one
 * shows); `unlisted`: those it only does not list at the moment.
 * `judge(data)`: what the board's model answers; a board without it has none. `trees(payload, {operations, target})`: what the DSH answers to worktree_close
 * (`dsh.closes`), and the handle it came through; with it every start works in its task's worktree, or in what `tree(taskId)` gives (undefined: in none).
 * `options`: ../ps1-worker/world.mjs.
 */
export async function stepWorld(t, { judge, trees, tree = treeOf, doc = fixture(), ...options } = {}) {
  const clock = holdTimers(t)
  const dsh = { starts: [], messages: [], stops: [], closes: [], titles: new Map(), plan: () => undefined, model: [], others: [], homes: new Map(), gone: new Set(), unlisted: new Set() }
  let made = 0
  let w
  const homeOf = (sessionId) => dsh.homes.get(sessionId) ?? TARGET.targetId
  /** The DSH that a return of `sessionId` comes from. */
  function sourceOf(sessionId) {
    const far = dsh.others.find(({ targetId }) => targetId === homeOf(sessionId))
    if (far === undefined) return { ...TARGET, endpointEpoch: w.io.epoch }
    const { targetId, endpointEpoch, serverName, name } = far
    return { targetId, endpointEpoch, serverName, name }
  }
  const member = (instance) => ({
    ...instance,
    ui: {
      ...instance.ui,
      targets: {
        ...instance.ui.targets,
        list() {
          const { targets, ...rest } = instance.ui.targets.list()
          const running = targets.flatMap(({ runningSessions }) => runningSessions)
          return {
            ...rest,
            targets: [...targets, ...dsh.others].filter(({ targetId }) => !dsh.gone.has(targetId) && !dsh.unlisted.has(targetId))
              .map((item) => ({ ...item, runningSessions: running.filter(({ sessionId }) => homeOf(sessionId) === item.targetId) })),
          }
        },
        gone: (targetId) => dsh.gone.has(targetId),
      },
    },
    bridge(namespace, operations, target) {
      const client = instance.bridge(namespace, operations, target)
      const port = () => w.port()
      const refusal = (code, message) => ({ ok: false, code, ...(message === undefined ? {} : { message }) })
      /** The call itself, under the case's plan; `act` is what the DSH does. */
      async function take(kind, payload, act) {
        const plan = dsh.plan({ kind, ...payload })
        if (plan?.hold) await plan.hold
        if (plan?.refuse) return refusal(plan.refuse, plan.message)
        if (plan === 'empty') return { ok: true, sessionId: 'session-fbtest-nobody', isEmpty: true }
        const out = act()
        if (plan === 'lost') throw new Error('fbtest the answer never came')
        return out
      }
      return {
        ...client, supports: (name) => (operations ?? []).includes(name),
        async call(name, payload) {
          assert.ok((operations ?? []).includes(name), 'harness: ' + name + ' is in the handle the board opened')
          if (name === 'sessions_list' && w?.io.connected !== false) {
            const { sessions } = await client.call(name, payload)
            return { ok: true, sessions: sessions.filter(({ sessionId }) => homeOf(sessionId) === target.targetId).map((item) => ({ ...item, title: dsh.titles.get(item.sessionId) ?? item.title })) }
          }
          if (name === 'worktree_close' && trees !== undefined) { await client.call(name, payload); dsh.closes.push(clone(payload)); return trees(payload, { operations, target: clone(target) }) }
          if (name !== 'session_start' && name !== 'session_message') { if (name === 'session_stop') dsh.stops.push(payload.sessionId); return client.call(name, payload) }
          const { taskId, stepId, ...sent } = clone(payload)
          if (w.io.connected === false) { await client.call(name, payload); return undefined }
          if (name === 'session_message') {
            const admitted = await port().workSession({ taskId, stepId, ...target, sessionId: sent.sessionId, order: true })
            if (admitted.ok !== true) return admitted
            return take('message', payload, () => { dsh.messages.push({ taskId, stepId, ...sent }); w.io.workers.set(sent.sessionId, 'running'); return { ok: true } })
          }
          const checked = await port().check({ taskId, stepId })
          if (checked.ok !== true) return checked
          const started = await take('start', payload, () => {
            const sessionId = 'session-fbtest-step-' + ++made
            dsh.titles.set(sessionId, sent.title)
            dsh.homes.set(sessionId, target.targetId)
            dsh.starts.push({ taskId, stepId, sessionId, ...sent, target: clone(target) })
            w.io.workers.set(sessionId, 'running')
            return { ok: true, sessionId }
          })
          if (started.ok !== true) return started
          if (started.isEmpty) return { ok: true, sessionId: started.sessionId }
          const worktree = trees === undefined ? undefined : tree(taskId)
          const attached = await port().attach({ taskId, stepId, targetId: target.targetId, endpointEpoch: target.endpointEpoch, sessionId: started.sessionId, ...(worktree === undefined ? {} : { worktree }) })
          return attached.ok === true ? started : attached
        },
      }
    },
  })
  const services = judge === undefined ? {} : { llm: modelService(async (data) => { dsh.model.push(data); return judge(data) }) }
  const base = await world(t, { ...options, doc: judge === undefined ? doc : { ...doc, updater: { ...doc.updater, model: MODEL } }, member, services })
  w = Object.assign(base, {
    dsh, clock,
    steps: (id) => w.task(id).procedure.stages.flatMap(({ steps }) => steps),
    /** The step of `id` at `at`, as `[name, status]` rows for all of them without one. */
    standing: (id) => w.steps(id).map(({ name, status }) => [name, status]),
    step: (id, name) => w.steps(id).find((step) => step.name === name),
    /** The session at work on step `name`, undefined when none is. */
    on: (id, name) => w.doc().bindings.find((item) => item.taskId === id && item.endedAt === null && item.stepId === w.step(id, name).id)?.sessionId,
    startsOf: (id, name) => dsh.starts.filter((item) => item.taskId === id && item.stepId === w.step(id, name).id),
    messagesOf: (id, name) => dsh.messages.filter((item) => item.taskId === id && item.stepId === w.step(id, name).id),
    /** Everything on its way has come. */
    async quiet() { await settle(12); await w.observe(); await settle(12) },
    /**
     * `sessionId`'s turn ends with `text` as its last reply, or as `outcome` and DSH's `stop` say. `older`: what the connector gives as the session's last
     * message when that is an older turn's.
     */
    async ends(sessionId, text, { outcome = 'completed', stop, older } = {}) {
      assert.equal(w.io.workers.get(sessionId), 'running', 'precondition: ' + sessionId + ' is at work')
      w.io.workers.set(sessionId, 'idle')
      const turnId = next('turn')
      const event = {
        source: sourceOf(sessionId), eventId: next('event'), mailboxGeneration: 'mbx-fbtest', sequence: 1, type: 'turn-finished', at: Date.now(), sourceSessionId: sessionId, correlationId: null,
        payload: {
          sessionId, outcome, ...(text === undefined && older === undefined ? {} : { finalMessage: { text: older ?? text, truncated: false } }), ...(stop === undefined ? {} : { stop }),
          assignment: { id: 'asg-fbtest', purpose: 'work' }, turnFinal: { version: 1, turnId, sequence: 1, reason: outcome, ...(text === undefined ? {} : { message: { text, truncated: false } }) },
        },
        payloadDigest: 'digest-fbtest',
      }
      return w.offer(event)
    },
    /** `event` offered to the board as core does; answers whether the board released it, and the event for a second offer. */
    async offer(event) {
      const taking = w.state.intercepts.find(({ registration }) => registration.types.includes(event.type) && registration.filter(event) === true)
      assert.ok(taking, 'precondition: the board takes this return')
      const released = []
      await taking.handler(clone(event), { accept: async () => true, release: async (...args) => { released.push(args); return true } })
      await w.quiet()
      return { released: released.length > 0, event }
    },
    /** The one at work on step `name` hands it in. */
    handsIn: (id, name, text = SPEC.done + '\nfbtest did ' + name) => w.ends(w.on(id, name), text),
    /** The task session's own step tool, and its manager's. */
    ownStep: (id, action, more = {}) => w.own(id, W1.step, { taskId: id, action, ...more }),
    managerStep: (id, action, more = {}, manager = P.own) => w.manage(manager, W1.step, { taskId: id, action, ...more }),
    /** What the task session is woken with and reads in its next turn, and what its manager does. */
    wokenWith: async (id) => (await w.taskTurn(id)).filter(({ wake }) => wake).map(({ text }) => text),
    managerWokenWith: async (id, manager = P.own) => (await w.projectTurn(manager)).filter(({ wake, text }) => wake && text.includes(id)).map(({ text }) => text),
    /** The owner answers `item` of `w.questions()` with its option `label`, and the words `custom` beside it. */
    async answers(item, label, custom) {
      assert.ok(item.question.options.some((option) => option.label === label), 'precondition: the card offers ' + label + ': ' + json(item.question))
      const provider = [...w.io.waiting.values()].find(({ questions }) => (questions?.list?.() ?? []).some(({ cardId }) => cardId === item.cardId))
      assert.ok(provider, 'precondition: the card is open')
      await provider.questions.onAnswer({ cardId: item.cardId, questionId: item.question.id, selected: [label], ...(custom === undefined ? {} : { custom }) })
      await w.quiet()
    },
    /** The task session submits `id`'s result and its Project session passes it. */
    async passes(id, manager = P.own) {
      accepted(await w.own(id, 'taskboard_submit_own', { taskId: id, review: { whatToReview: 'fbtest what', howToVerify: 'fbtest how' } }), 'precondition: submitted')
      accepted(await w.act(manager, 'pass', { taskId: id, reviewId: w.task(id).review.id, checked: 'fbtest looked at it' }), 'precondition: passed')
      await w.quiet()
    },
    /** The task session sends its work session back to work, as core passes its message on. */
    async sendsOn(id, name, sessionId = w.on(id, name)) {
      accepted(await w.port().workSession({ taskId: id, ...(name === undefined ? {} : { stepId: w.step(id, name).id }), targetId: TARGET.targetId, endpointEpoch: w.io.epoch, sessionId, order: true }), 'the message')
      w.io.workers.set(sessionId, 'running')
      await w.quiet()
      return sessionId
    },
    /** The same through core's bridge, with its words; answers what the task session gets. */
    async tells(id, name, sessionId, message) {
      const out = await w.core.instance.bridge(TB2A.pluginId, ['session_message'], { targetId: TARGET.targetId, endpointEpoch: w.io.epoch })
        .call('session_message', { taskId: id, stepId: w.step(id, name).id, sessionId, message, attachments: [] })
      await w.quiet()
      return out
    },
    /** What would wake the task session now, without a turn of it. */
    waking: (id) => w.deliverable(w.io.task, (record) => record.wake && record.delivery.taskId === id),
    /** The board stops and starts again over what it stored; `meanwhile` happens while it is away. */
    async restart(meanwhile) { await w.unload(); await meanwhile?.(); await w.reload(false); await w.quiet() },
    card: async (id, manager = P.own) => accepted(await w.manage(manager, W1.read, { taskIds: [id] })).tasks.find((task) => task.id === id),
  })
  return w
}

const stepOf = (step) => (typeof step === 'string' ? { name: step } : step)
/** Stages of a procedure from rows of step names or steps. */
export const stagesOf = (...rows) => rows.map((steps) => ({ steps: [steps].flat().map(stepOf) }))
/** A task of Own with its own session on the procedure of `rows` (and `after`), its steps running in PLACE unless `place` is null. */
export async function flow(w, rows, { after, place = PLACE, task = {}, status = 'in_progress' } = {}) {
  const item = { title: next('flow'), goal: 'fbtest goal', criteria: 'fbtest criteria', background: 'fbtest background', status, procedure: { name: 'fbtest inline', stages: stagesOf(...rows), ...(after === undefined ? {} : { after }) }, ...task }
  const { created: [{ id }] } = accepted(await w.manage(P.own, TB2A.tool.add, { tasks: [item] }), 'precondition: add')
  accepted(await w.act(P.own, W1.action.start, { taskId: id }), 'precondition: start')
  await w.quiet()
  if (place !== null) { accepted(await w.ownStep(id, A.place, { place }), 'precondition: place'); await w.quiet() }
  return id
}
