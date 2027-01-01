/**
 * What the cases about relayed work sessions share (../work-session.test.mjs, ../work-session-queue.test.mjs): the task board's
 * stand-in, what the owner writes, and what a page is told of it.
 */
import assert from 'node:assert/strict'
import { ACTION, K1, untilTrue } from './world.mjs'

export const OTHER = 's-2'
/** Two pages. */
export const [R1, R2] = ['r-1', 'r-2']
export const TASK = 't-fbtest'
export const TASK_SESSION = 'session-fbtest-task'
export const OWNER_TEXT = 'fbtest owner words'
export const [SUBMISSION, SUBMISSION_2] = ['sub-1', 'sub-2']
export const TOOL = Object.freeze({ message: K1.TOOL.sessionMessage, stop: K1.TOOL.sessionStop })
/** How long "nothing more happens" is watched, and how long a change may take. */
export const QUIET_MS = 150
const WAIT_MS = 3_000
export const refused = (code) => ({ ok: false, code })
export const OK = Object.freeze({ ok: true })

export const seen = async (predicate, what) => { assert.ok(await untilTrue(predicate, WAIT_MS), what()) }

/** A member of the relay's frame comes to be `value`. */
export async function shows(w, relayId, name, value, what = '') {
  const now = () => w.frame()[relayId]?.[name]
  await seen(() => JSON.stringify(now()) === JSON.stringify(value), () => `${what} ${name} is ${JSON.stringify(now())}, not ${JSON.stringify(value)}`)
}
/** What the page is told of the owner's texts that are queued or lost. */
export const pendingOf = (w, relayId) => w.frame()[relayId].pending
/** Nothing of a relay is there: no session, no key, no stream on the target. */
export async function nothing(w, what) {
  await seen(() => w.store.here.size === 0 && w.fake.sessionStreams().length === 0, () => `${what}: still there: ${[...w.store.here.keys()]}, streams ${w.fake.sessionStreams()}`)
  assert.deepEqual(w.frame(), {}, what)
}
/** The task board's port as the relay asks it: `TASK` holds the session, its own session is `TASK_SESSION`. */
export function boardOf({ owner = TASK, session = TASK_SESSION, answer = async () => OK } = {}) {
  const board = {
    open: true, told: [],
    workOwner: () => (owner === null ? null : { taskId: owner, stepId: null, bindingId: 'b-1' }),
    taskSessionIdFor: () => session,
    taskStanding: () => ({ taskSessionId: session, generation: 1, open: board.open }),
    ownerTold: (args) => { board.told.push(JSON.parse(JSON.stringify(args))); return answer(args) },
  }
  return board
}
/** The board's statuses: only `closed` ones close a task; work that is submitted waits for the owner's consent, and its task is open. */
export const TASK_STATUS = Object.freeze({ open: 'in_progress', submitted: 'awaiting_review', done: 'done', dropped: 'dropped' })
const CLOSED_STATUSES = Object.freeze([TASK_STATUS.done, TASK_STATUS.dropped])
export const taskOf = (sessionId) => 't-of-' + sessionId
/** The same board with a task of its own for each of these sessions; `status[taskId]` is how it stands. A closed task holds no session. */
export function boardOfTasks(...sessionIds) {
  const status = Object.fromEntries(sessionIds.map((sessionId) => [taskOf(sessionId), TASK_STATUS.open]))
  const sessionOf = (taskId) => 'session-of-' + taskId
  const isOpen = (taskId) => !CLOSED_STATUSES.includes(status[taskId])
  return Object.assign(boardOf(), {
    status, taskSessionIdFor: sessionOf,
    workOwner: ({ sessionId }) => (isOpen(taskOf(sessionId)) ? { taskId: taskOf(sessionId), stepId: null, bindingId: 'b-' + sessionId } : null),
    taskStanding: (taskId) => ({ taskSessionId: sessionOf(taskId), generation: 1, open: isOpen(taskId) }),
  })
}

/** The texts that reached the target, sent twice or refused ones included. */
export const sends = (w) => w.fake.told.filter(({ name }) => name === TOOL.message)
/** The owner sends `OWNER_TEXT` as `SUBMISSION`, or what `more` says instead. */
export const send = (w, relayId, more = {}) => w.ask(ACTION.send, { relayId, text: OWNER_TEXT, submissionId: SUBMISSION, ...more })

const LONG = 'fbtest long '.repeat(3_000)
/** Texts the owner sends: [what was typed, how the record words it]. */
export const TYPED = [
  ['one line', OWNER_TEXT, OWNER_TEXT], ['lines, spaces around, other scripts', '  第一行\n\n\tsecond – “line” 🐟 \n', '  第一行\n\n\tsecond – “line” 🐟 \n'],
  ['a key the record hides', 'use password=fbtestcanary1 now', 'use password=[redacted] now'], ['longer than a page shows', LONG, LONG],
]
