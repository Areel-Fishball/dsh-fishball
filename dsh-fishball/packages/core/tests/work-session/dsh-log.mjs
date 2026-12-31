/**
 * A DSH session log as a case reads it: what `createRelayLog` or a stored session holds, checked by DSH's own rules and folded
 * into turns. The rules are DSH's (dsh-session `checkSessionLog`, `validateSessionEventData`, `validateSurfaceMetadata`,
 * `interruptedTurnClosers`; dsh-session-format-v3-to-v4 `assertReleasedV4Relationships`, which DSH's store runs on every log it
 * reads; dsh-shell `parseExitStatus`), never restated.
 */
import assert from 'node:assert/strict'
import { importDsh } from 'fishball-test-helpers/dsh'

const session = await importDsh('dsh-session')
const { assertReleasedV4Relationships } = await importDsh('dsh-session-format-v3-to-v4')
const { parseExitStatus } = await importDsh('dsh-shell')

/** DSH's words in a log (dsh-session `SessionEventMap`, dsh-llm's blocks). */
export const DSH = Object.freeze({
  event: Object.freeze({
    turnStart: 'turn/start', turnEnd: 'turn/end', stepStart: 'step/start', stepEnd: 'step/end',
    system: 'system/message', user: 'user/message', assistant: 'assistant/message', call: 'tool/call', result: 'tool/result',
  }),
  block: Object.freeze({ text: 'text', reasoning: 'reasoning', call: 'tool-call' }),
  end: Object.freeze({ completed: 'completed', aborted: 'aborted', error: 'error' }),
  owner: 'user',
  header: Object.freeze({ version: 4, id: 'fbtest-log', createdAt: 0, isSeeded: false }),
  mode: 'snapshot',
})
/** What an item of a turn is. */
export const ITEM = Object.freeze({ told: 'told', said: 'said', thought: 'thought', call: 'call' })
/** The time of an event nobody gave one. */
export const NOW = 1_800_000_000_000

const textOf = (content) => content.filter(({ type }) => type === DSH.block.text).map(({ text }) => text).join('\n')

/** DSH takes `events` as a session's log. */
export function assertDshLog(events) {
  session.checkSessionLog(DSH.header.id, DSH.header, events, undefined, DSH.mode)
  for (const event of events) {
    session.validateSessionEventData(event, `${event.type} at ${event.seq}`)
    session.validateSurfaceMetadata(event)
  }
}
/** DSH's store reads `events` back: how turns, steps, answers, calls and results stand to each other. */
export const assertDshReads = (events) => assertReleasedV4Relationships({ header: DSH.header, events, inheritedEventCount: 0 }, session.KNOWN_SESSION_EVENT_TYPES)
/** How DSH would close what `events` left open: nothing for a log at rest. */
export const leftOpen = (events) => session.interruptedTurnClosers(events).map(({ type }) => type)

/**
 * The conversation in `events`: `[{end, items}]`, one per turn; `end` is why it ended (undefined while it runs). An item is
 * `{is: told, text, by}` (`by` the source's kind), `{is: said | thought, text, at}` or `{is: call, name, args, at, result}`, its `result`
 * `{text, failed, stopped, meta}` or undefined. Fails where a turn, a step or a call is not nested or paired as DSH's own are.
 */
export function storyOf(events) {
  const turns = []
  const calls = new Map()
  let open
  let step
  const at = (event) => `${event.type} at ${event.seq}`
  const here = (event, { turn, step: in_ } = {}) => {
    assert.ok(open !== undefined && step !== undefined, at(event) + ': outside a step')
    if (turn !== undefined) assert.deepEqual([turn, in_], [turns.length, step], at(event) + ': its turn and step')
  }
  const { event: E } = DSH
  const read = {
    [E.turnStart]: (event) => { assert.equal(open, undefined, at(event) + ': the last turn is open'); turns.push(open = { end: undefined, items: [] }); assert.equal(event.data.turn, turns.length, 'turns count up from 1'); step = undefined },
    [E.stepStart]: (event) => { assert.ok(open !== undefined && step === undefined, at(event) + ': no turn, or a step in a step'); step = event.data.step },
    [E.stepEnd]: (event) => { here(event, event.data); step = undefined },
    [E.turnEnd]: (event) => { assert.ok(open !== undefined && step === undefined, at(event) + ': no turn, or a step is open'); open.end = event.data.reason; open = undefined },
    [E.system]: () => {},
    [E.user]: (event) => { here(event); open.items.push({ is: ITEM.told, text: textOf(event.data.content), by: event.data.source.kind }) },
    [E.assistant]: (event) => {
      here(event, event.data)
      for (const block of event.data.message.content) {
        if (block.type === DSH.block.text) open.items.push({ is: ITEM.said, text: block.text, at: event.time })
        else if (block.type === DSH.block.reasoning) open.items.push({ is: ITEM.thought, text: block.text, at: event.time })
        else if (block.type === DSH.block.call) {
          const item = { is: ITEM.call, name: block.name, args: JSON.parse(block.arguments), at: event.time, result: undefined }
          assert.ok(!calls.has(block.id), 'a call id used again')
          calls.set(block.id, { item, asked: block })
          open.items.push(item)
        }
      }
    },
    [E.call]: (event) => {
      here(event, event.data)
      const known = calls.get(event.data.callId)
      assert.deepEqual([known?.asked.name, known?.asked.arguments], [event.data.name, event.data.arguments], at(event) + ': the answer that asked for it')
      known.seq = event.seq
    },
    [E.result]: (event) => {
      const { message, error, meta } = event.data
      const known = calls.get(message.toolCallId)
      assert.ok(known?.seq !== undefined, at(event) + ': a result without its call')
      assert.equal(known.item.result, undefined, at(event) + ': a second result')
      assert.deepEqual(event.sourceEventSeqs, [known.seq], at(event) + ': names its call')
      known.item.result = { text: textOf(message.content), failed: message.isError === true, stopped: error !== undefined, meta }
    },
  }
  for (const event of events) {
    assert.ok(Object.hasOwn(read, event.type), 'an event DSH does not draw: ' + event.type)
    read[event.type](event)
  }
  return turns
}
/** Every item of the turns, in order. */
export const itemsOf = (events) => storyOf(events).flatMap(({ items }) => items)
/** The step each answer, each thought and each call is written in, one per message of the agent, in order: DSH's page draws the last one of a step. */
export const stepsOf = (events) => events.filter(({ type }) => type === DSH.event.assistant).map(({ data }) => `${data.turn}.${data.step}`)
/** The texts told and said, in order. */
export const textsOf = (events) => itemsOf(events).filter(({ is }) => is !== ITEM.call).map(({ text }) => text)
/** How DSH's shell card reads a result's text: `{body, exitCode | signal}`. */
export const exitOf = parseExitStatus

/** A log that grows: `append` is what `createRelayLog` and a relay store's `write` take. */
export class LogBook {
  events = []
  append = (type, data, { at, ...options } = {}) => {
    // Copied as DSH does, so a change of what was handed over is no change of the log.
    const event = structuredClone({ type, data, ...options, seq: this.events.length, time: Number.isSafeInteger(at) ? at : NOW })
    this.events.push(event)
    return event
  }
  /** The turns, once DSH took the log. */
  story() { assertDshLog(this.events); return storyOf(this.events) }
  items() { return this.story().flatMap(({ items }) => items) }
  texts() { assertDshLog(this.events); return textsOf(this.events) }
}
