/**
 * A DSH session's log as record entries (mcp-schema README "Session record"). Pure.
 *
 * `entriesOf` folds the whole log: a call and its result are one entry, whose `seq` moves to the
 * result, and a call whose turn ended without a result is `stopped`. The texts are the log's own;
 * `shownEntry` masks and cuts them, and it alone makes an entry that may leave the device, so a page
 * and the uncut read of one entry pass through the same masking.
 */
import { RECORD } from '../../mcp-schema/index.js'
import { SESSION_INFO } from '../constants.js'
import { cutToBytes } from '../text.js'
import {
  BLOCK, COMPACTED_CODE, DSH_TOOLS, EXIT_MARK, KEY_CHARACTER, LOG_EVENT, MASK_LOOKAHEAD_BYTES, PLAN_TOOL, POS_STEP, QUESTION_TOOL, REMINDER, TERMINAL, TURN_REASON,
} from './constants.js'
import { maskSecrets } from './mask.js'

const { type: TYPE, role: ROLE, kind: KIND, status: STATUS, outcome: OUTCOME, turnState: TURN } = RECORD

const listOf = (value) => (Array.isArray(value) ? value : [])
const textIn = (content) => listOf(content).filter((block) => block?.type === BLOCK.text).map((block) => block.text).join('\n')
const objectOf = (json) => {
  if (typeof json !== 'string') return json ?? {}
  try { return JSON.parse(json) ?? {} } catch { return {} }
}

/** The role words of a message, from who wrote it (session-info.js `senderOf`). */
const ROLE_OF = Object.freeze({
  [SESSION_INFO.roles.fishball]: ROLE.principal, [SESSION_INFO.roles.user]: ROLE.user, [SESSION_INFO.roles.agent]: ROLE.agent, [SESSION_INFO.roles.context]: ROLE.context,
})

function messageOf(data, writerOf) {
  const role = ROLE_OF[writerOf(data.source)]
  const text = textIn(role === ROLE.context ? listOf(data.content).map((block) => ({ ...block, text: REMINDER.exec(block?.text)?.[1] ?? block?.text })) : data.content)
  const images = listOf(data.content).filter((block) => block?.type === BLOCK.image).length
  return { type: TYPE.message, role, text, ...(images > 0 ? { images } : {}) }
}

/** What a call is, before its result: a plan, a question, or a tool of a kind. */
function callOf(name, input, shortPath) {
  const args = objectOf(input)
  const common = { status: STATUS.running }
  if (name === PLAN_TOOL.name) {
    return { type: TYPE.plan, ...common, steps: listOf(args[PLAN_TOOL.argument]).map((step) => ({ text: String(step?.content ?? ''), status: String(step?.status ?? '') })) }
  }
  if (name === QUESTION_TOOL.name) {
    return { type: TYPE.question, ...common, questions: listOf(args[QUESTION_TOOL.argument]).map((item) => String(item?.question ?? '')) }
  }
  const [kind, argument] = DSH_TOOLS[name] ?? [KIND.other]
  const raw = typeof input === 'string' ? input : JSON.stringify(input ?? {})
  // No title falls back to the input on the page, not here: a cut-down copy could hold half a secret.
  const about = typeof args[argument] === 'string' ? args[argument] : ''
  const title = kind === KIND.read || kind === KIND.edit ? shortPath(about) : about
  return { type: TYPE.tool, ...common, name, kind, title, input: raw }
}

const diffsOf = (meta, shortPath) => listOf(meta?.diffs).filter((diff) => typeof diff?.path === 'string' && typeof diff.newText === 'string').map((diff) => {
  const old = typeof diff.oldText === 'string' ? diff.oldText : null
  return { path: shortPath(diff.path), change: old === null ? RECORD.change.add : RECORD.change.edit, old, new: diff.newText }
})

/** A shell result's text without DSH's exit marker, and what the marker said. */
function exitOf(text) {
  const signal = EXIT_MARK.signal.exec(text)
  if (signal !== null) return { output: text.slice(0, signal.index), signal: signal[1] }
  const code = EXIT_MARK.code.exec(text)
  if (code === null) return { output: text, exitCode: 0 }
  return { output: text.slice(0, code.index), ...(code[1] === EXIT_MARK.none ? {} : { exitCode: Number(code[1]) }) }
}

/** How a terminal's program ended; nothing while it still runs, or when that is not told (a call in the background). */
function terminalExit(status) {
  if (status?.kind !== TERMINAL.exited) return {}
  return { ...(Number.isInteger(status.exitCode) ? { exitCode: status.exitCode } : {}), ...(typeof status.signal === 'string' ? { signal: status.signal } : {}), status: status.exitCode === 0 ? STATUS.done : STATUS.failed }
}

/** What a result adds to its call's entry. */
function resultOf(entry, { content, isError, meta, error }, shortPath) {
  const text = [textIn(content), isError && typeof error?.reason === 'string' ? error.reason : ''].filter(Boolean).join('\n')
  const status = isError ? STATUS.failed : STATUS.done
  if (entry.type === TYPE.plan) return { status }
  if (entry.type === TYPE.question) return { status, answer: text }
  const cwd = typeof meta?.cwd === 'string' ? { cwd: meta.cwd } : {}
  if (entry.name === TERMINAL.name) return { status, output: text, ...(isError ? {} : terminalExit(meta?.sessionStatus)) }
  if (entry.kind === KIND.command && !isError) {
    const exit = exitOf(text)
    return { ...exit, ...cwd, status: exit.exitCode === 0 ? STATUS.done : STATUS.failed }
  }
  if (entry.kind === KIND.read && Array.isArray(meta?.lines)) {
    return { status, output: meta.lines.map((line) => line?.text ?? '').join('\n'), ...(Number.isSafeInteger(meta.lines[0]?.number) ? { startLine: meta.lines[0].number } : {}) }
  }
  const diffs = diffsOf(meta, shortPath)
  // The diffs say all an edit's input said, and the input says it twice as long.
  return { status, output: text, ...cwd, ...(diffs.length > 0 ? { diffs, input: undefined } : {}) }
}

function endOf(reason) {
  const kind = reason?.kind
  const outcome = TURN_REASON.completed.includes(kind) ? OUTCOME.completed : TURN_REASON.failed.includes(kind) ? OUTCOME.failed : OUTCOME.stopped
  const detail = [reason?.error?.code, reason?.error?.message].filter((part) => typeof part === 'string' && part !== '').join(': ')
  return { outcome, ...(outcome === OUTCOME.completed ? {} : { reason: detail || String(kind) }) }
}

/**
 * @param {ReadonlyArray<{type: string, seq: number, time: number, data: object}>} events the session's log, in order
 * @param {(source: object | undefined) => string} writerOf who wrote a message, from its source (session-info.js `senderOf`)
 * @param {string} [folder] the session's folder; a path inside it is given from there
 * @returns the entries in `pos` order, their texts as the log has them
 */
export function entriesOf(events, writerOf, folder) {
  const shortPath = (path) => {
    const inside = typeof folder === 'string' && path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : path
    // A path that climbs out again is not inside.
    return inside.split('/').includes('..') ? path : inside
  }
  const entries = []
  /** Calls and approvals by id: what a later event completes. */
  const open = new Map()
  /** callId → the entry of its latest call. A model server may use an id again, so an entry's own id is its place in the log. */
  const entryIdOf = new Map()
  let turn = 0
  const add = (event, index, id, fields) => {
    const entry = { id, pos: event.seq * POS_STEP + index, seq: event.seq, at: event.time, turn, ...fields }
    entries.push(entry)
    return entry
  }
  const settle = (event, id, fields) => {
    const entry = open.get(id)
    if (entry === undefined) return
    open.delete(id)
    Object.assign(entry, { seq: event.seq }, fields(entry))
  }
  const call = (event, id, name, input, parent) => {
    const entry = add(event, 0, String(event.seq), { ...callOf(name, input, shortPath), ...(parent === undefined ? {} : { parent }) })
    open.set(id, entry)
    entryIdOf.set(id, entry.id)
  }
  const read = {
    [LOG_EVENT.turnStart]: (event) => {
      turn = event.data.turn
      add(event, 0, `turn-${turn}`, { type: TYPE.turn, state: TURN.started })
    },
    [LOG_EVENT.turnEnd]: (event) => {
      for (const id of [...open.keys()]) settle(event, id, () => ({ status: STATUS.stopped }))
      add(event, 0, `turn-${event.data.turn}-end`, { type: TYPE.turn, state: TURN.ended, ...endOf(event.data.reason) })
    },
    [LOG_EVENT.user]: (event) => {
      const message = messageOf(event.data, writerOf)
      if (message.text.trim() !== '' || message.images) add(event, 0, String(event.seq), message)
    },
    [LOG_EVENT.assistant]: (event) => {
      listOf(event.data.message?.content).forEach((block, index) => {
        if (typeof block?.text !== 'string' || block.text.trim() === '') return
        const id = `${event.seq}.${index}`
        if (block.type === BLOCK.reasoning) add(event, index, id, { type: TYPE.reasoning, text: block.text })
        if (block.type === BLOCK.text) add(event, index, id, { type: TYPE.message, role: ROLE.assistant, text: block.text })
      })
    },
    [LOG_EVENT.call]: (event) => call(event, event.data.callId, event.data.name, event.data.arguments),
    [LOG_EVENT.nestedCall]: (event) => call(event, event.data.subCallId, event.data.name, event.data.arguments, entryIdOf.get(event.data.parentCallId)),
    [LOG_EVENT.result]: ({ data, ...event }) => settle(event, data.message.toolCallId, (entry) => resultOf(entry, { ...data.message, meta: data.meta, error: data.error }, shortPath)),
    [LOG_EVENT.nestedResult]: ({ data, ...event }) => settle(event, data.subCallId, (entry) => resultOf(entry, data, shortPath)),
    [LOG_EVENT.approvalAsked]: (event) => {
      const { id, toolName, callId, reason } = event.data
      open.set(id, add(event, 0, id, {
        type: TYPE.approval, status: STATUS.running, requestId: id, summary: toolName, ...(typeof reason === 'string' ? { reason } : {}), ...(entryIdOf.has(callId) ? { parent: entryIdOf.get(callId) } : {}),
      }))
    },
    [LOG_EVENT.approvalDecided]: (event) => settle(event, event.data.id, () => ({ status: STATUS.done, decision: event.data.outcome })),
    [LOG_EVENT.compacted]: (event) => add(event, 0, String(event.seq), { type: TYPE.note, level: RECORD.level.info, code: COMPACTED_CODE, text: textIn(event.data.summary) }),
  }
  for (const event of events) read[event.type]?.(event)
  return entries
}

/** The members of an entry that hold a session's text; every other member is a word, a number or an id of ours. */
const TEXTS = Object.freeze(['text', 'title', 'input', 'output', 'cwd', 'summary', 'reason', 'answer', 'signal', 'name'])

/** The stretch of `text` that is masked: beyond the cut, and never ending inside what may be a key, since masking makes it shorter and its end could show. */
function maskedStretch(text, textBytes) {
  const head = cutToBytes(text, textBytes + MASK_LOOKAHEAD_BYTES, '')
  if (head === text) return head
  let end = head.length
  while (end > 0 && KEY_CHARACTER.test(head[end - 1])) end -= 1
  // One single run is an opaque one, which is masked whole.
  return end === 0 ? head : head.slice(0, end)
}

/**
 * An entry as it may leave the device: every text masked, then cut to `textBytes`.
 * @returns a new entry, `truncated: true` when a text was cut
 */
export function shownEntry(entry, textBytes) {
  let truncated = false
  const shown = (text) => {
    // Masked first, with a stretch beyond the cut, so a secret across the cut never shows its start.
    const head = maskedStretch(text, textBytes)
    const masked = maskSecrets(head)
    const cut = cutToBytes(masked, textBytes, SESSION_INFO.ellipsis)
    if (head !== text || cut !== masked) truncated = true
    return cut
  }
  const out = { ...entry }
  for (const key of TEXTS) if (typeof out[key] === 'string') out[key] = shown(out[key])
  if (out.questions !== undefined) out.questions = out.questions.map(shown)
  if (out.steps !== undefined) out.steps = out.steps.map((step) => ({ ...step, text: shown(step.text), status: shown(step.status) }))
  if (out.diffs !== undefined) out.diffs = out.diffs.map((diff) => ({ ...diff, path: shown(diff.path), old: diff.old === null ? null : shown(diff.old), new: shown(diff.new) }))
  return truncated ? { ...out, truncated: true } : out
}
