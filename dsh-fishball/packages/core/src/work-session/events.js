/**
 * A work session's record (its connector's entries, DESIGN §44) as DSH session events (§45.2), so DSH
 * draws it as a conversation of its own. Pure: `append` stores what it is given.
 *
 * DSH's log only grows, while an entry changes until its work is done. So an entry is written when it is
 * final (an answer, a thought), and a call, a question or an approval twice: when it is made and when it has
 * its result, which is `stopped` when its turn ends without one. A plan is written again each time its steps changed.
 *
 * DSH's page draws the last answer of a step, so every answer and every call has a step of its own, also while
 * an earlier call still runs. DSH's reader of stored logs takes no step ended before its calls; nothing reads
 * a relayed session back from the disk but DSH's search, which skips one it cannot read.
 *
 * A turn is told by two entries (a DSH) or by one that changes at its own start's place (this computer's
 * agents), so a turn is closed only after everything of it in the same write.
 */
import { RELAY_EVENT as EVENT, RELAY_LOG as LOG, RELAY_RECORD as RECORD, RELAY_TOOL as TOOL } from './constants.js'

const { type: TYPE, role: ROLE, kind: KIND, status: STATUS } = RECORD
const text = (value) => [{ type: LOG.block.text, text: value }]
const isEnd = ({ type, state }) => type === TYPE.turn && state === RECORD.ended
const objectIn = (json) => {
  try {
    const value = JSON.parse(json)
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined
  } catch { return undefined }
}

/** The arguments DSH's own card of a `kind` reads, from what the entry says of its call. */
const ARGUMENTS = Object.freeze({
  [KIND.command]: ({ title, input, cwd }) => ({ command: title || input || '', ...(cwd === undefined ? {} : { workdir: cwd }) }),
  [KIND.read]: ({ title, startLine }) => ({ file_path: title ?? '', ...(startLine === undefined ? {} : { offset: startLine }) }),
  [KIND.edit]: ({ title, diffs }) => ({ file_path: diffs?.[0]?.path ?? title ?? '' }),
  [KIND.search]: ({ title, input }) => ({ pattern: title || input || '' }),
  [KIND.web]: ({ title, input }) => ({ [TOOL.isUrl.test(title ?? '') ? 'url' : 'query']: title || input || '' }),
  [KIND.agent]: ({ title }) => ({ description: title ?? '' }),
})

/** What a call is in DSH: the tool whose card shows it, and its arguments. Its own name and input where DSH knows the tool, or nobody does. */
function callOf(entry) {
  const { type, kind, name, title, input } = entry
  if (type === TYPE.question) return { name: TOOL.question, args: { questions: entry.questions } }
  if (type === TYPE.approval) return { name: TOOL.approval, args: { summary: entry.summary, ...(entry.reason === undefined ? {} : { reason: entry.reason }) } }
  const own = objectIn(input)
  if (own !== undefined && (TOOL.native.includes(name) || TOOL.ofKind[kind] === undefined)) return { name, args: own }
  if (TOOL.ofKind[kind] === undefined) return { name: name || kind, args: input || title ? { input: input || title } : {} }
  const args = ARGUMENTS[kind](entry)
  return { name: TOOL.native.includes(name) ? name : kind === KIND.web && args.url === undefined ? TOOL.webSearch : TOOL.ofKind[kind], args }
}

/** A command's text as DSH's shell tools end it: the exit marker its card reads. */
function shellText({ output = '', exitCode, signal }) {
  if (typeof signal === 'string') return output + TOOL.exit.signal(signal)
  return Number.isInteger(exitCode) && exitCode !== 0 ? output + TOOL.exit.code(exitCode) : output
}

/** A read file's part as DSH's read tool answers it. */
function readResult({ title, output = '', startLine }) {
  const lines = output.split('\n').map((line, index) => ({ number: startLine + index, text: line }))
  return { text: TOOL.readText(title, output), meta: { path: title, offset: startLine, lines, totalLines: lines.at(-1).number } }
}

/** What a settled call answered: its text, DSH's `meta` for the card, and how it failed. */
function resultOf(entry) {
  if (entry.type === TYPE.question) {
    const answer = entry.answer ?? (entry.answers === undefined ? '' : JSON.stringify(entry.answers))
    return { text: answer }
  }
  if (entry.type === TYPE.approval) return { text: entry.decision ?? '' }
  if (entry.diffs !== undefined) return { text: entry.output ?? '', meta: { diffs: entry.diffs.map(({ path, old, new: next }) => ({ path, oldText: old ?? null, newText: next })) } }
  if (entry.kind === KIND.command) return { text: shellText(entry) }
  if (entry.kind === KIND.read && Number.isInteger(entry.startLine) && entry.title) return readResult(entry)
  return { text: entry.output ?? '' }
}

/** A command that ran and ended badly is a result with its exit code, not a call that failed. */
const failed = (entry) => entry.status === STATUS.failed && !(entry.kind === KIND.command && (Number.isInteger(entry.exitCode) || typeof entry.signal === 'string'))

/** Why a turn ended, for DSH: its reason, or that nobody told (`undefined`). */
function endReason(end) {
  if (end?.outcome === RECORD.outcome.completed) return { kind: LOG.end.completed }
  if (end?.outcome === RECORD.outcome.failed) return { kind: LOG.end.error, error: { code: LOG.failureCode, message: end.reason ?? LOG.failureCode } }
  return { kind: LOG.end.aborted, reason: { kind: LOG.end.cause } }
}

/**
 * @param {(type: string, data: object, options: {at?: number, surfaceOp?: string, sourceEventSeqs?: number[]}) => {seq: number}} append
 *   stores one event; `at` is when the work session did it
 */
export function createRelayLog(append) {
  let count = 0
  let turn = 0
  let step = 0
  let spoke = false
  /** The record's number of the turn that is open here. */
  let open
  const closed = new Set()
  /** Entries that need no more events. */
  const done = new Set()
  /** entry id → where its call stands, while it has no result */
  const calls = new Map()
  /** entry id → the steps last written of a plan */
  const plans = new Map()

  const nextId = () => LOG.id(count += 1)
  const message = (role, content, source) => ({ id: nextId(), role, content, source })

  function say(content, at) {
    if (spoke) {
      append(EVENT.stepEnd, { turn, step }, { at })
      step += 1
      append(EVENT.stepStart, { turn, step }, { at })
    }
    spoke = true
    append(EVENT.assistant, { turn, step, message: message(LOG.role.assistant, content, LOG.model), stream: [] }, { at, surfaceOp: LOG.append })
  }
  function tell(content, source, at) { append(EVENT.user, message(LOG.role.user, content, source), { at, surfaceOp: LOG.append }) }

  function leave(end) {
    if (open === undefined) return
    for (const [id, seat] of calls) settle({ id, status: STATUS.stopped }, seat, { text: '' })
    calls.clear()
    append(EVENT.stepEnd, { turn, step }, { at: end?.at })
    append(EVENT.turnEnd, { turn, reason: endReason(end) }, { at: end?.at })
    closed.add(open)
    open = undefined
  }
  /** Opens the turn of `source`; something late of a turn already closed stays in the one that is open. */
  function enter(source, ends, at) {
    if (open === source || (open !== undefined && closed.has(source))) return
    leave(ends.get(open))
    open = source
    turn += 1
    step = 1
    spoke = false
    append(EVENT.turnStart, { turn }, { at })
    append(EVENT.stepStart, { turn, step }, { at })
    if (turn === 1) append(EVENT.system, { turn, step, message: message(LOG.role.system, [], LOG.system) }, { at, surfaceOp: LOG.append })
  }

  function call(entry, { name, args }) {
    const callId = nextId()
    const json = JSON.stringify(args)
    say([{ type: LOG.block.call, id: callId, name, arguments: json }], entry.at)
    const { seq } = append(EVENT.call, { turn, step, callId, name, arguments: json }, { at: entry.at })
    return { turn, step, callId, seq }
  }
  function settle(entry, { turn: atTurn, step: atStep, callId, seq }, { text: answer, meta }) {
    const stopped = entry.status === STATUS.stopped
    append(EVENT.result, {
      turn: atTurn, step: atStep,
      message: { ...message(LOG.role.tool, text(answer), { kind: LOG.toolSource, callId }), isError: stopped || failed(entry), toolCallId: callId },
      ...(meta === undefined ? {} : { meta }), ...(stopped ? { error: LOG.interrupted } : {}),
    }, { surfaceOp: LOG.append, sourceEventSeqs: [seq] })
    done.add(entry.id)
  }

  function writeCall(entry, ends) {
    let seat = calls.get(entry.id)
    if (seat === undefined) {
      enter(entry.turn, ends, entry.at)
      seat = call(entry, callOf(entry))
      calls.set(entry.id, seat)
    }
    if (entry.status === STATUS.running) return
    calls.delete(entry.id)
    settle(entry, seat, resultOf(entry))
  }
  function writePlan(entry, ends) {
    const todos = entry.steps.map((item) => ({ content: item.text, status: TOOL.stepStatus[item.status] ?? TOOL.stepStatus.pending }))
    const steps = JSON.stringify(todos)
    if (plans.get(entry.id) === steps) return
    plans.set(entry.id, steps)
    enter(entry.turn, ends, entry.at)
    settle({ status: STATUS.done }, call(entry, { name: TOOL.plan, args: { todos } }), { text: '' })
  }
  function writeText(entry, ends) {
    enter(entry.turn, ends, entry.at)
    done.add(entry.id)
    const content = text([entry.text, entry.images ? LOG.images(entry.images) : ''].filter(Boolean).join('\n'))
    if (entry.type === TYPE.reasoning) return say([{ type: LOG.block.reasoning, text: entry.text }], entry.at)
    if (entry.role === ROLE.assistant) return say(content, entry.at)
    const context = entry.type === TYPE.note ? entry.code : entry.role === ROLE.context ? LOG.context : undefined
    return tell(content, context === undefined ? LOG.owner : { kind: context }, entry.at)
  }
  const isText = ({ type }) => type === TYPE.message || type === TYPE.reasoning || type === TYPE.note

  return Object.freeze({
    /**
     * Writes `entries`, in the record's own order (`pos`).
     * @param options.idle - the work session runs no turn now, so one nobody ended was cut
     */
    write(entries, { idle = false } = {}) {
      const ends = new Map(entries.filter(isEnd).map((entry) => [entry.turn, entry]))
      for (const entry of entries) {
        if (done.has(entry.id)) continue
        if (entry.type === TYPE.turn) { if (!closed.has(entry.turn)) enter(entry.turn, ends, isEnd(entry) ? undefined : entry.at) }
        else if (entry.type === TYPE.plan) writePlan(entry, ends)
        else if (!isText(entry)) writeCall(entry, ends)
        // A text that still grows is written once it is whole.
        else if (entry.status !== STATUS.running) writeText(entry, ends)
      }
      if (open !== undefined && (idle || ends.has(open) || closed.has(open))) leave(ends.get(open))
    },
  })
}
