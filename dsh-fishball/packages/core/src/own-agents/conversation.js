/**
 * One session's conversation with its agent. The agent answers a whole turn in one prompt, and DSH runs a turn in steps: a tool call of
 * the agent ends DSH's step, DSH runs the tool, and the next step goes on reading the same prompt. So the prompt (`turn`) outlives a step,
 * and a call waits here from the moment the agent makes it until the agent has taken its result.
 */
import { randomUUID } from 'node:crypto'
import { NTR, OWN_AGENTS, TEXT } from './constants.js'

const words = (text) => ({ type: 'text', text })
const ended = { async next() { return { done: true } } }

/**
 * @param {object} deps
 * @param {(request: {blocks?: object[], signal: AbortSignal}) => AsyncIterable<object>} deps.prompt - one prompt through DSH-NTR; without
 *   `blocks`, the rest of the one that runs
 * @param {() => Promise<string>} deps.instructions - Fishball's instructions, whole
 * @param {(finished: boolean) => Promise<void>} deps.taken - told once the agent has answered anything to a prompt
 * @param {() => Promise<void>} deps.compacted - told when the agent reports a compaction
 * @param {() => string} deps.language - of what the owner reads
 */
export function createConversation({ prompt, instructions, taken, compacted, language }) {
  let offered = []
  let offeredKey
  let turn
  /** Calls by id: queued for DSH's next step, then run by DSH, then answered; gone when the agent has the result. */
  const calls = new Map()
  const queue = []
  const listeners = new Set()
  let ring = () => {}

  /** The agent has begun to answer. */
  const answered = (mine) => (mine.taken ??= taken())
  /** Why a turn that is over came to nothing: without a word and without a call of a tool, or as DSH-NTR says; `undefined` for any other. */
  function outcomeOf({ did, nothing, maySilent }) {
    if (did && nothing === undefined) return undefined
    // A silence that was asked for is the agent's own end of the turn. A refusal, a token limit or an output that went elsewhere is none.
    if (maySilent && (nothing === undefined || nothing.groups.ended !== undefined)) return undefined
    const refused = nothing?.groups.refused !== undefined
    return { message: [(refused ? TEXT.refused : TEXT.empty)[language()], nothing?.groups.reason].filter(Boolean).join(' '), code: OWN_AGENTS.emptyTurn }
  }

  const answer = (call, result) => { call.result = result; call.done.resolve() }
  function stop() {
    turn?.controller.abort()
    turn = undefined
    queue.length = 0
    for (const call of calls.values()) answer(call, { isError: true, content: [words(TEXT.stopped)] })
    calls.clear()
  }

  function begin(blocks) {
    turn.source = prompt({ blocks, signal: turn.controller.signal })[Symbol.asyncIterator]()
    turn.next = undefined
    turn.card = false
    turn.over = false
    // What DSH-NTR wrote after an earlier prompt of this turn is not the outcome of this one.
    turn.nothing = undefined
  }
  /** Results the agent did not wait for: it ended its answer first, so they go to it as a further prompt. */
  function leftovers() {
    const blocks = []
    for (const [id, { name, result }] of calls) {
      if (result === undefined) continue
      calls.delete(id)
      blocks.push(words(`<result tool="${name}" id="${id}">`), ...result.content, words('</result>'))
    }
    return blocks
  }

  async function * read(signal) {
    let index = -1
    let block
    const close = () => {
      if (block === undefined) return []
      const { type, text, at } = block
      block = undefined
      return [{ type: 'block-end', index: at, block: { type, text } }]
    }
    const mine = turn
    const gone = Promise.withResolvers()
    const abort = () => { if (turn === mine) stop(); gone.resolve('gone') }
    if (signal?.aborted) abort()
    else signal?.addEventListener('abort', abort, { once: true })
    mine.controller.signal.addEventListener('abort', () => gone.resolve('gone'), { once: true })
    while (true) {
      mine.next ??= mine.source.next()
      // A moment more once a call is there: an agent makes its parallel calls one after the other.
      const called = queue.length > 0 ? new Promise((resolve) => setTimeout(resolve, 25)) : new Promise((resolve) => { ring = resolve })
      const got = await Promise.race([gone.promise, mine.next, called])
      if (got === 'gone') {
        yield * close()
        yield { type: 'finish', reason: { kind: 'aborted', failure: { message: 'aborted', code: 'ABORTED' } } }
        return
      }
      const over = got?.done || (got?.value?.type === 'finish' && got.value.reason.kind === 'stop' && !mine.card)
      if (queue.length > 0) mine.did = true
      if (over) { mine.over = true; mine.source = ended }
      if (got !== undefined) mine.next = undefined
      if ((got === undefined || over) && queue.length > 0) {
        yield * close()
        for (const { id, name, args } of queue.splice(0)) {
          const call = { id, name, arguments: JSON.stringify(args) }
          index += 1
          yield { type: 'block-start', index, blockType: 'tool-call' }
          yield { type: 'tool-call-delta', index, id, name, argumentsDelta: call.arguments }
          yield { type: 'block-end', index, block: { type: 'tool-call', ...call } }
        }
        await answered(mine)
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
        return
      }
      if (got === undefined) continue
      if (over) {
        const rest = leftovers()
        if (rest.length > 0) { begin(rest); continue }
        const failure = outcomeOf(mine)
        if (failure === undefined) await answered(mine)
        if (turn === mine) turn = undefined
        yield * close()
        yield { type: 'finish', reason: failure === undefined ? { kind: 'stop' } : { kind: 'error', failure } }
        return
      }
      const chunk = got.value
      if (chunk.type === 'finish') {
        if (chunk.reason.kind === 'stop') { begin(undefined); continue }
        if (turn === mine) stop()
        yield * close()
        yield chunk
        return
      }
      if (chunk.type === 'block-start' && chunk.blockType === NTR.card) { mine.card = mine.did = true; continue }
      if (chunk.type === 'usage') { yield chunk; continue }
      if (chunk.type !== 'text-delta' && chunk.type !== 'reasoning-delta') continue
      const compaction = chunk.type === 'text-delta' ? NTR.compaction.exec(chunk.text)?.[1] : undefined
      if (chunk.type === 'text-delta') {
        if (NTR.quiet.test(chunk.text)) continue
        const nothing = NTR.nothing.exec(chunk.text)
        if (nothing !== null) { mine.nothing = nothing; continue }
      }
      if (compaction !== undefined) { if (compaction.startsWith(NTR.compacted)) await compacted(); continue }
      const type = chunk.type === 'text-delta' ? 'text' : 'reasoning'
      if (block?.type !== type) {
        yield * close()
        index += 1
        block = { type, at: index, text: '' }
        yield { type: 'block-start', index, blockType: type }
      }
      block.text += chunk.text
      if (chunk.text.trim() !== '') {
        if (type === 'text') mine.did = true
        void answered(mine)
      }
      yield { ...chunk, index: block.at }
    }
  }

  return Object.freeze({
    listeners,
    instructions,
    tools: () => offered,
    /** The tools of this step; an agent that listens hears of a change. */
    offer(tools) {
      const key = JSON.stringify(tools)
      const changed = offeredKey !== undefined && offeredKey !== key
      offered = tools
      offeredKey = key
      if (changed) for (const tell of listeners) tell()
    },
    running: () => turn !== undefined,
    /** Whether `id` is a call of the prompt that still runs. */
    waitsFor: (id) => turn !== undefined && calls.has(id),
    stop,
    /** A new prompt, and what the agent answers until DSH's step ends. `maySilent`: no answer is one too (silence.js). */
    start(blocks, signal, maySilent = false) {
      stop()
      turn = { controller: new AbortController(), maySilent }
      begin(blocks)
      return read(signal)
    },
    /** DSH's results of the agent's calls, with what was said meanwhile, and the agent's answer from there. */
    resume(results, signal) {
      for (const { id, ...result } of results) { const call = calls.get(id); if (call !== undefined) answer(call, result) }
      return read(signal)
    },
    call(name, args) {
      if (turn === undefined) return undefined
      const id = 'fishball_' + randomUUID()
      calls.set(id, { name, done: Promise.withResolvers() })
      queue.push({ id, name, args })
      ring()
      return id
    },
    async wait(id, { holdMs, gone }) {
      const call = calls.get(id)
      if (call === undefined) return { isError: true, content: [words(TEXT.noCall)] }
      let timer
      await Promise.race([call.done.promise, new Promise((resolve) => { timer = setTimeout(resolve, holdMs); gone.addEventListener('abort', resolve, { once: true }) })])
      clearTimeout(timer)
      if (call.result === undefined || gone.aborted) return { content: [words(TEXT.running(id))] }
      calls.delete(id)
      return call.result
    },
  })
}
