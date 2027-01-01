/**
 * Black-box steps for this computer's coding agents: a real DSH with core, whose settings switch the engines on, and a fake coding
 * agent as a real program (fake/). The sessions are used only as a plugin, main, the owner and a program use them: the tools through
 * core's bridge, an allow through the owner's card, the reports as core's ledger and its task's own log hold them.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { caseName } from 'fishball-test-helpers/cases'
import { allowed } from '../asks/approval-port.mjs'
import { answerRoute, frame, waitAdmitted, waitIdle } from '../c06/fixture.mjs'
import { bootPs1w, createTaskSession, nameOf } from '../project/ps1-worker/fixture.mjs'
import { C as CHILD } from '../wire/constants.mjs'
import { childRow } from '../wire/world.mjs'
import { CANARY, EVENT_TYPE, LISTED, LOCAL, TIME, TOOL, heart } from './constants.mjs'
import { installAgent, isAlive } from './fake/install.mjs'

export { isAlive }
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
/** A setting that nobody has made. */
export const UNSET = Symbol('unset')
const TASK_TOOLS = Object.freeze([TOOL.sessionStart, TOOL.sessionMessage, TOOL.sessionRedirect, TOOL.sessionStop, TOOL.sessionRead, TOOL.approvalAnswer, TOOL.questionAnswer])
const OPTIONS = Object.freeze({ timeout: 240_000 })
/** One tool of the engines' target, as a plugin of Fishball calls it. */
export const call = async (client, name, args = {}) => (await client(name, args)).result
export async function okCall(client, name, args) {
  const answer = await call(client, name, args)
  assert.equal(answer?.ok, true, `${name}: ${JSON.stringify(answer)}`)
  return answer
}

/** Waits until `check()` answers something truthy and returns it; fails with `what` otherwise. */
export async function until(check, what, ms = TIME.waitMs, pollMs = TIME.pollMs) {
  for (const end = Date.now() + ms; ;) {
    const value = await check()
    if (value) return value
    if (Date.now() > end) assert.fail(`${typeof what === 'function' ? await what() : what} (waited ${ms} ms)`)
    await sleep(pollMs)
  }
}
/** Waiting on the program's own journal costs nothing, so it is read often. */
export const untilTold = (check, what, ms) => until(check, what, ms, 25)

/**
 * One DSH with `engine` switched on and its fake installed; answers the steps on it.
 * @param engine - engines.mjs: `{id, name, fake, …}`
 * @param options.env - more of DSH's own environment, or `(agent) => env`; `options.config` - the fake's; `options.enabled`, `options.program` - the settings
 * @param options.hosted - run as an instance runs Fishball: with the instance's child row and a private home
 * @param options.highRisk - the owner's switch for a DSH's high-risk requests
 */
export async function engineWorld(t, engine, label, { env = {}, config = {}, enabled = true, program, home, highRisk, hosted = false } = {}) {
  const agent = installAgent({ ...engine.fake, config: { ...engine.fake.config, ...config } })
  const userHome = path.join(agent.dir, 'home')
  fs.mkdirSync(userHome, { recursive: true })
  home?.(userHome)
  const boot = (at) => bootPs1w(at, {
    engines: { [engine.id]: { ...(enabled === UNSET ? {} : { enabled }), program: program ?? agent.program } }, ...(highRisk === undefined ? {} : { approvals: { highRiskNeedsUser: highRisk } }),
  }, { HOME: userHome, FBTEST_PRIVATE: CANARY.environment, ...engine.env, ...(typeof env === 'function' ? env(agent) : env), ...(w.board === undefined ? {} : { FBTEST_PS1W_BOARD: JSON.stringify(w.board) }) }, hosted ? [childRow({ [CHILD.childField]: '' })] : [])
  const w = { dsh: undefined, output: '', home: undefined, lead: undefined, board: undefined }
  w.up = async () => {
    w.dsh = await boot(w.home)
    w.home ??= w.dsh.home
    await w.dsh.call('ensure')
    if (w.board === undefined) await w.dsh.call('ps1wTask', { taskId: LOCAL.taskId, open: true, closing: false })
    // After a restart the board loads itself, as the real one does: core has a report to hand over before anybody could call it.
    if (w.board === undefined) assert.deepEqual(await w.dsh.call('ps1wPortRegister', {}), { ok: true }, 'harness: the board stand-in')
    w.lead ??= await createTaskSession(w.dsh, LOCAL.taskId)
  }
  w.call = (op, args) => w.dsh.call(op, args)
  t.after(async () => { await w.dsh?.stop().catch(() => {}); agent.remove() })
  await w.up()
  return stepsOn({ w, engine, agent, userHome })
}

function stepsOn({ w, engine, agent, userHome }) {
  /** One tool of the engines' target: the work tools as the task's own session has them, any other (a release, as the board makes it) as a plugin of Fishball calls it. */
  async function client(name, args) {
    if (!TASK_TOOLS.includes(name)) return w.call('bridgeCall', { pluginId: LOCAL.plugin, names: [name], target: { targetId: LOCAL.targetId }, name, args })
    const view = (await w.call('targets')).targets.find(({ targetId }) => targetId === LOCAL.targetId)
    if (view === undefined) return { result: { ok: false, code: 'unknown-target' } }
    const out = await w.call('call', { sessionId: w.lead, name: nameOf(view, name), via: 'definition', args: { ...args, taskId: LOCAL.taskId } })
    return { result: out.value ?? { ok: false, code: out.code ?? 'no-tool', message: out.message } }
  }
  let folders = 0
  const x = {
    w, engine, agent, userHome, client,
    async folder(name = 'fbtest-eng') {
      const folder = path.join(agent.dir, 'folders', `${name}-${++folders}`)
      fs.mkdirSync(folder, { recursive: true })
      return fs.realpathSync(folder)
    },
    /** session_start on the engine, as given; answers the tool's own answer. */
    async tryStart({ steps, message, ...rest } = {}) {
      return call(client, TOOL.sessionStart, { folder: rest.folder ?? await x.folder(), title: 'fbtest engine', message: message ?? agent.does(steps ?? []), attachments: [], engine: engine.id, ...rest })
    },
    /** A running session on the engine: its id. */
    async start(given) {
      const answer = await x.tryStart(given)
      assert.equal(answer.ok, true, 'session_start: ' + JSON.stringify(answer))
      return answer.sessionId
    },
    /** A session whose first turn has ended and was told. */
    async idle(given) {
      const sessionId = await x.start(given)
      await x.reports(sessionId, 1)
      return sessionId
    },
    send: (sessionId, message, tool = TOOL.sessionMessage) => call(client, tool, { sessionId, message, attachments: [] }),
    stop: (sessionId) => call(client, TOOL.sessionStop, { sessionId }),
    release: (sessionId) => call(client, TOOL.sessionRelease, { sessionId, reason: 'fbtest: no longer needed' }),
    async summary(sessionId) { return (await okCall(client, TOOL.sessionsList, { limit: LISTED })).sessions.find((row) => row.sessionId === sessionId) },
    read: async (sessionId, bounds = { maxMessages: 12, maxBytes: 12_288 }) => okCall(client, TOOL.sessionRead, { sessionId, ...bounds }),
    /** Every event core took in from this computer's engines, oldest first, read from core's own ledger; an offer once core knows whose it is. */
    async events() {
      const { records } = storeOf(w.home, LOCAL.ledger)
      return records.filter(({ event, workOwner }) => event.source.targetId === LOCAL.targetId && (event.offer === undefined || workOwner !== undefined)).sort((one, other) => one.sequence - other.sequence).map(({ event }) => event)
    },
    /** What the engines' own table holds of a session. */
    record: (sessionId) => storeOf(w.home, LOCAL.sessions).records.find((row) => row.sessionId === sessionId),
    /** How often DSH's logs have each of the session's events, handed to its task's session or to main: `{eventId: times}`. */
    async admitted(sessionId) {
      const { id: main } = await w.call('ensure')
      const deliveries = (await Promise.all([w.lead, main].map((id) => w.call('w03Deliveries', { sessionId: id })))).flatMap((told) => told.deliveries)
      const of = new Map((await x.events()).filter(({ sourceSessionId }) => sourceSessionId === sessionId).map(({ eventId }) => [eventId, 0]))
      for (const { ref } of deliveries.flatMap(({ items }) => items)) for (const eventId of of.keys()) if (JSON.stringify(ref).includes(JSON.stringify(eventId))) of.set(eventId, of.get(eventId) + 1)
      return Object.fromEntries(of)
    },
    /** What became of the session's events in core's ledger, for a failed case. */
    ledger(sessionId) {
      return storeOf(w.home, LOCAL.ledger).records.filter(({ event }) => event.sourceSessionId === sessionId).map(({ eventId, state, reason, acked }) => ({ eventId, state, reason, acked }))
    },
    /** Every turn-finished of the session so far. */
    told: async (sessionId) => (await x.events()).filter(({ type, sourceSessionId }) => type === EVENT_TYPE.turnFinished && sourceSessionId === sessionId).map(({ payload }) => payload),
    /** Waits for the session's `n`th report, then a quiet moment: exactly `n` came. */
    async reports(sessionId, n, quietMs = 0) {
      await until(async () => (await x.told(sessionId)).length >= n, async () => `report ${n} of the session, has ${JSON.stringify(await x.told(sessionId))}`)
      if (quietMs > 0) await sleep(quietMs)
      const told = await x.told(sessionId)
      assert.equal(told.length, n, 'the session was reported more often than its turns ended: ' + JSON.stringify(told))
      return told
    },
    /** The offer (`permission` or `question`) whose payload holds `needle`. */
    async offer(sessionId, needle, type = EVENT_TYPE.permission) {
      return until(async () => (await x.events()).find((event) => event.type === type && event.sourceSessionId === sessionId && JSON.stringify(event.payload).includes(needle)), `a ${type} offer naming ${needle}`)
    },
    offers: async (sessionId, type = EVENT_TYPE.permission) => (await x.events()).filter((event) => event.type === type && event.sourceSessionId === sessionId),
    /** The answer tool as it is called, without the owner. */
    decide: (sessionId, event, answer, more) => call(client, TOOL.approvalAnswer, { sessionId, approvalId: event.payload.approvalId, offerId: event.offer.offerId, answer, ...more }),
    /** The task's session files the owner's card for the request; answers its id. */
    async card(event) {
      const out = await w.call('call', { sessionId: w.lead, name: 'ask_user', via: 'definition', args: { taskId: LOCAL.taskId, approval: { requestRef: event.offer.offerId, reason: 'fbtest: needed' } } })
      assert.equal(typeof out.value?.cardId, 'string', 'the card is filed: ' + JSON.stringify(out))
      return out.value.cardId
    },
    /** The card as the owner sees it. */
    shown: async (cardId) => (await frame(w.dsh)).cards.find((card) => card.cardId === cardId),
    /** The owner presses a button of the card. */
async press(cardId, answer = allowed()) {
      const { json } = await answerRoute(w.dsh, { sessionId: w.lead, cardId, answers: [answer], asSent: true })
      if (json?.ok === true) {
        await waitAdmitted(w.dsh, w.lead, cardId, 'the owner\'s answer')
        await waitIdle(w.dsh, w.lead, 'the owner\'s answer')
      }
      return json
    },
    /** The manager's answer; an allow goes to the owner's card first, as it must. */
    async answer(sessionId, event, answer) {
      if (answer.decision !== 'allow') {
        // `offer` reads core's ledger on the disk, a moment before core itself has the request open; its manager hears of it only then.
        for (const end = Date.now() + TIME.slackMs; ;) {
          const said = await x.decide(sessionId, event, answer)
          if (said.ok || said.code !== 'expired' || Date.now() > end) return said
          await sleep(TIME.pollMs)
        }
      }
      const cardId = await x.card(event)
      const pressed = await x.press(cardId)
      assert.equal(pressed?.ok, true, 'the owner\'s allow: ' + JSON.stringify(pressed))
      return x.decide(sessionId, event, answer, { userApproval: { cardId, questionId: LOCAL.approval } })
    },
    listed: async (sessionId) => (await okCall(client, TOOL.approvalsList, { sessionId })).approvals,
    /** DSH ends (`how`: 'stop' in order, 'kill' at once) and starts again on the same home. */
    async restart(how = 'stop', whileDown) {
      if (!w.dsh.exited) w.board = await w.call('ps1wDump').catch(() => w.board)
      if (how === 'kill') await w.dsh.kill()
      else await w.dsh.stop()
      w.output += w.dsh.output
      await whileDown?.()
      await w.up()
    },
    /** All that DSH logged since its last start, on its own log and its console. */
    log: async () => w.output + w.dsh.output + JSON.stringify(await w.call('logs')),
    /** Whether DSH still serves; one that is on its way out no longer does, though its process may still be there. */
    async lives() {
      if (w.dsh.exited) return false
      return Promise.race([w.call('now').then(() => true, () => false), sleep(TIME.slackMs).then(() => false)])
    },
    /** DSH as it should be, whatever the case before did to it. */
    async revive() {
      if (!await x.lives()) await x.restart('kill')
    },
    async setting(field, value) {
      const at = ['engines', engine.id, field]
      const answer = await w.call('mutate', { ns: LOCAL.row, ops: [value === undefined ? { op: 'unset', path: at } : { op: 'set', path: at, value }] })
      assert.equal(answer.ok, true, JSON.stringify(answer))
    },
    // ------------------------------------------------------------------ what the program itself saw
    /** The pid of the program that serves sessions now (its `--version` runs left out), newest last. */
    programs: () => agent.journal('start').filter(({ argv }) => !argv.includes('--version')).map(({ pid }) => pid),
    atGate: (gate) => untilTold(() => agent.journal('at-gate').some((entry) => entry.gate === gate), 'the program never came to ' + gate),
    ran: (id) => agent.journal('ran').filter((entry) => entry.id === id).length,
    decision: (id) => untilTold(() => agent.journal('decision').find((entry) => entry.id === id), 'no answer to ' + id),
    /** The newest program dies while its session rests, and DSH has had time to see it. */
    async killProgram() {
      const pid = x.programs().at(-1)
      process.kill(pid, 'SIGKILL')
      await x.gone(pid)
      await sleep(TIME.seenMs)
      return pid
    },
    gone: (pid, ms = TIME.waitMs) => untilTold(() => !isAlive(pid), `process ${pid} still runs`, ms),
    /** Everything the vendor's schema does not allow, either way. */
    assertProtocol() {
      const wrong = agent.journal('invalid').map(({ where, problems, message }) => `${where}: ${problems.slice(0, 2).join('; ')} in ${JSON.stringify(message)?.slice(0, 400)}`)
      assert.deepEqual([...new Set(wrong)], [], 'lines that the vendor\'s schema does not allow')
    },
  }
  return x
}

/** One case with its own title; the protocol is checked at the end of every one. */
export function engineCase(id, part, title, fn, options = {}) {
  test(caseName(id, part, title), { ...OPTIONS, ...options }, fn)
}

/** The rows of one of core's own stores, as they stand on the disk. */
function storeOf(home, name) {
  let text
  try { text = fs.readFileSync(path.join(home, 'storages', name + '.json'), 'utf8') } catch { return { records: [] } }
  const rows = []
  const walk = (value) => {
    if (value === null || typeof value !== 'object') return
    if (name === LOCAL.ledger ? value.event !== undefined && value.eventId !== undefined : value.sessionId !== undefined && value.outbox !== undefined) rows.push(value)
    else for (const item of Object.values(value)) walk(item)
  }
  walk(JSON.parse(text))
  return { records: rows }
}

/** `text` is the manager's first message `message` with core's note about the task's worktree after it (../bridge/task-worktree.mjs), and nothing else. */
export function assertFirstMessage(text, message) {
  assert.equal(text.slice(0, message.length), message)
  assert.match(text.slice(message.length), /^\s*\(From Fishball: [^()]*worktree[^()]*\)$/)
}

/** Every file under `dir` that holds `needle`, with a little of what is around it. */
export function filesWith(dir, needle) {
  const found = []
  for (const name of fs.readdirSync(dir, { recursive: true })) {
    const file = path.join(dir, String(name))
    let stat
    try { stat = fs.lstatSync(file) } catch { continue }
    if (!stat.isFile()) continue
    const text = fs.readFileSync(file, 'latin1')
    const at = text.indexOf(needle)
    if (at >= 0) found.push(`${name}: …${text.slice(Math.max(0, at - 60), at + 40)}…`)
  }
  return found
}

/** No canary in anything DSH keeps, logs, reports or shows. */
export async function assertNoSecrets(x, secrets, { except = [] } = {}) {
  const { w } = x
  const places = {
    'the log': await x.log(), 'the settings': JSON.stringify(await w.call('settings', { ns: LOCAL.row })),
    'the manager\'s inbox': JSON.stringify(await x.events()), 'sessions_list': JSON.stringify(await okCall(x.client, TOOL.sessionsList, { limit: LISTED })),
  }
  for (const [name, secret] of Object.entries(secrets)) {
    const needle = heart(secret)
    for (const [place, text] of Object.entries(places)) {
      if (except.includes(place)) continue
      const at = text.indexOf(needle)
      assert.ok(at < 0, `the ${name} secret is in ${place}: …${text.slice(Math.max(0, at - 80), at + 40)}…`)
    }
    assert.deepEqual(filesWith(w.home, needle), [], `the ${name} secret is in DSH's files`)
  }
}

export const A = Object.freeze({
  allow: (risk = 'high') => ({ decision: 'allow', risk, reason: 'fbtest: allowed in this test' }),
  reject: (reason = 'fbtest: not this one') => ({ decision: 'reject', risk: 'high', reason }),
})
