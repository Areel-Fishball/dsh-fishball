/**
 * Work sessions whose work an outside program does (Codex, …): everything about such a session that is not its program's own
 * protocol. A driver knows the protocol and nothing else:
 *
 *   open({program, cwd, nativeId?, hasWorked, model?, effort?, instructions, environment, host})
 *     → {nativeId, prompt(text), steer?(text), interrupt(), close()}
 *   host: put(entry, options?) · approve(call) → {outcome, reason?} · ask(asked) → answers | undefined · turnEnded({outcome, message?})
 *     · broken(error?), the program said what the driver cannot read · exited()
 *
 * `hasWorked` says that the conversation holds work already, so an empty one must not take its place. `prompt` starts a turn and resolves once the program has taken it; `steer` adds to the running one, and rejects when that
 * turn is over. A program that cannot steer gets the message as its next turn. One program per open session, so one crash
 * ends one session; an idle one is closed after SESSION.idleCloseMs and resumed by its own id at the next message.
 *
 * What the place that runs these sessions relies on, the same as for a DSH's sessions behind the connector:
 * - a turn's end is reported once, with its last message and the proof the board needs (`turnFinal`, `assignment`), and not at
 *   all when the manager stopped it. A message held for the next turn does not take the report of this one away;
 * - a stop ends the program too, at any time: what it left running (background commands, subagents) ends with it;
 * - a turn that a stop of this DSH cut is found at the next start by its stored `running` mark (`cutTurnOf`);
 * - a session that nobody manages stands still: its waiting requests are refused and its program ends, because there is no
 *   card of its own where the user could answer.
 */
import { randomUUID } from 'node:crypto'
import { LOG, MISUSE, NOT_READY, NOT_READY_TEXT, RECORD, REFUSED_TEXT, SESSION } from './constants.js'
import { openRecord } from './record.js'
import { maskSecrets } from './mask.js'
import { ArgumentRefusal, boundedFinalMessage, byteLength, cutToBytes, DELIVERY, diagnosticOf, REFUSAL, RefusalError, serialChain, SESSION_INFO, TURN_OUTCOME, TURN_PROVENANCE } from './support.js'

const { type: TYPE, status: STATUS } = RECORD
const ADMITTED = () => {}

/** A session cannot start or go on now, for a reason the owner or the caller can act on. */
const notReady = (engine, reason) => new ArgumentRefusal(REFUSAL.featureOff, NOT_READY_TEXT[reason](engine.name, engine.minimum))

/** Settles as `promise`, or with undefined after `ms`. */
async function within(promise, ms) {
  let timer
  try {
    return await Promise.race([promise, new Promise((resolve) => { timer = setTimeout(resolve, ms) })])
  } finally { clearTimeout(timer) }
}

/**
 * @param deps.engines - `[{id, name, command, minimum, environment, offers(...), open(...), leftoverMarks?(nativeId)}]` (codex.js, …): the
 *   program program.js finds, what it offers now (`{reason?, models}`), its driver, and, for a program that does not end with
 *   this DSH, the words of its command line that name this conversation alone
 * @param deps.store - `{get, put, all, close}`, the sessions' durable table; `deps.programs` - program.js; `deps.folder` - the records' folder
 * @param deps.settingsOf - `(engineId) => {enabled, program}`, live
 * @param deps.placeOf - `(target) => {cwd, workspaceId}`: DSH's create target as a folder
 * @param deps.readLimits - the live limits of a message and a read
 * @returns the engine: `bind`, `sweep`, `status`, `recordOf` and `close`
 */
export function createHostedEngine({ engines, store, programs, folder, settingsOf, placeOf, readLimits, now = Date.now, logger }) {
  const warn = (line) => (error) => logger.warn(LOG.format, line, diagnosticOf(error))
  const engineOf = new Map(engines.map((engine) => [engine.id, engine]))
  /** sessionId → its state while this engine lives: `{meta, record, turn?, program?, …}`. */
  const live = new Map()
  /** sessionId → the last reported turn end: `{sequence, assignmentId}`. */
  const settled = new Map()
  const turnListeners = new Set()
  const finishedListeners = new Set()
  let assignmentOf = () => undefined
  /** `{approve, ask, managerOf}`: the one approval path. */
  let bound
  let closed = false

  const tell = (listeners, ...facts) => { for (const listener of [...listeners]) listener(...facts) }

  /** The session's state, its record read from the file the first time. */
  async function stateOf(sessionId) {
    const known = live.get(sessionId)
    if (known !== undefined) return known
    const meta = store.get(sessionId)
    if (meta === undefined) throw new RefusalError(REFUSAL.unknownSession)
    const record = await openRecord(folder, sessionId, { now, onFailed: warn(LOG.recordFailed) })
    // Another call may have opened it meanwhile.
    return live.get(sessionId) ?? adopt(meta, record)
  }

  /** `stops` counts the manager's stops, so a message still waiting for its program finds that it was stopped. */
  const newState = (meta, record) => ({ meta, record, chain: serialChain(), queue: [], growing: new Map(), stops: 0 })

  function adopt(meta, record) {
    const state = newState(meta, record)
    live.set(meta.sessionId, state)
    return state
  }

  const save = (state, change) => {
    state.meta = { ...state.meta, ...change }
    return store.put(state.meta).catch(warn(LOG.storeFailed))
  }

  // ---------------------------------------------------------------- the program

  /** The engine's program ready to start a session, or the refusal that says why not. */
  async function readyProgram(engine) {
    const setting = settingsOf(engine.id)
    if (setting.enabled !== true) throw notReady(engine, NOT_READY.off)
    const { reason, program } = await programs.find(engine, setting.program)
    if (reason !== undefined) throw notReady(engine, reason)
    return program
  }

  /** What the driver may tell and ask while `state`'s program runs. */
  function hostOf(state) {
    const { sessionId, cwd } = state.meta
    // Once a turn is being ended nobody answers for it any more, though its program may still ask.
    const inTurn = () => state.turn !== undefined && !state.turn.over && !state.turn.requests.signal.aborted
    return Object.freeze({
      put(entry, { growing = false } = {}) {
        const fields = { turn: state.meta.turn, ...entry }
        if (!growing) {
          clearTimeout(state.growing.get(entry.id)?.timer)
          state.growing.delete(entry.id)
          note(state, state.record.put(fields))
          return
        }
        // The last version in each window is shown; the final one always comes as an entry that is not growing.
        const waiting = state.growing.get(entry.id)
        if (waiting !== undefined) { waiting.fields = fields; return }
        const window = { fields, timer: setTimeout(() => {
          state.growing.delete(entry.id)
          state.record.put(window.fields, { growing: true })
        }, SESSION.growEveryMs) }
        window.timer.unref?.()
        state.growing.set(entry.id, window)
      },
      /** @returns `{outcome: allowed | rejected | cancelled, reason?}` */
      async approve(call) {
        if (!inTurn() || bound === undefined) return { outcome: SESSION.answer.cancelled }
        const id = `${TYPE.approval}-${randomUUID()}`
        const shown = { id, turn: state.meta.turn, type: TYPE.approval, requestId: id, summary: call.summary, ...(call.callId === undefined ? {} : { parent: call.callId }) }
        state.record.put({ ...shown, status: STATUS.running })
        const answer = await bound.approve({ ...call, sessionId, root: cwd, signal: state.turn.requests.signal })
        state.record.put({
          ...shown, risk: answer.risk, decision: answer.outcome, reason: answer.reason,
          status: answer.outcome === SESSION.answer.cancelled ? STATUS.stopped : STATUS.done,
        })
        return answer
      },
      /** @returns the answers, or undefined when nobody will answer */
      async ask({ callId, questions }) {
        if (!inTurn() || bound === undefined) return undefined
        const shown = { id: `${TYPE.question}-${callId}`, turn: state.meta.turn, type: TYPE.question, requestId: callId, questions }
        state.record.put({ ...shown, status: STATUS.running })
        const answers = await bound.ask({ sessionId, callId, questions, signal: state.turn.requests.signal })
        state.record.put({ ...shown, answers, status: answers === undefined ? STATUS.stopped : STATUS.done })
        return answers
      },
      turnEnded: (end) => endTurn(state, end),
      /** What the program says cannot be trusted any more: it is ended, and its turn with it. Only this session's. */
      broken(error) {
        if (state.program === undefined) return
        logger.warn(LOG.format, LOG.broken, error === undefined ? state.meta.engine : diagnosticOf(error))
        void closeProgram(state).then(() => endTurn(state, { outcome: SESSION.outcome.failed, message: SESSION.text.broken(engineOf.get(state.meta.engine).name) })).catch(warn(LOG.closeFailed))
      },
      exited() {
        if (state.program === undefined) return
        state.program = undefined
        logger.warn(LOG.format, LOG.exited, state.meta.engine)
        endTurn(state, { outcome: SESSION.outcome.failed, message: SESSION.text.exited(engineOf.get(state.meta.engine).name) })
      },
    })
  }

  /** The turn's last assistant message is the session's report. */
  function note(state, entry) {
    if (state.turn !== undefined && entry.type === TYPE.message && entry.role === RECORD.role.assistant && entry.parent === undefined && entry.text?.trim()) state.turn.last = entry.id
  }

  async function openProgram(state, engine, program) {
    const { cwd, nativeId, model, effort } = state.meta
    const hasWorked = state.record.all().some(({ type, role }) => type === TYPE.tool || type === TYPE.reasoning || role === RECORD.role.assistant)
    const opened = await engine.open({ programs, program, cwd, nativeId, hasWorked, model, effort, instructions: SESSION.instructions, host: hostOf(state), logger })
    state.program = opened
    return opened
  }

  /** The session's running program: the open one, or a new one that resumes the conversation once the last one is gone. */
  async function programOf(state) {
    await state.closing
    clearTimeout(state.idle)
    if (state.program !== undefined) return state.program
    const engine = engineOf.get(state.meta.engine)
    return openProgram(state, engine, await readyProgram(engine))
  }

  /** Ends the session's program, after `first(program)` if given. It is no longer the session's from the moment this is called. */
  function closeProgram(state, first = ADMITTED) {
    clearTimeout(state.idle)
    const { program } = state
    if (program === undefined) return state.closing
    state.program = undefined
    state.closing = (async () => {
      await first(program)
      try { await program.close() } catch (error) { warn(LOG.closeFailed)(error) }
    })()
    return state.closing
  }

  /** Closes the program once nothing has run for a while. */
  function closeWhenIdle(state) {
    clearTimeout(state.idle)
    if (state.program === undefined) return
    state.idle = setTimeout(() => { 
      // On the chain, so a message never opens a second program on a conversation the first still holds.
      void state.chain(() => (state.turn === undefined ? closeProgram(state) : undefined))
    }, SESSION.idleCloseMs)
    state.idle.unref?.()
  }

  // ---------------------------------------------------------------- turns

  const message = (state, text) => state.record.put({
    id: `${TYPE.message}-${randomUUID()}`, turn: state.meta.turn, type: TYPE.message, role: RECORD.role.principal, text, status: STATUS.done,
  })

  /** Starts the next turn with `text`. Its end is the driver's to tell; a prompt the program refused ends it here. */
  async function startTurn(state, program, text) {
    const { sessionId } = state.meta
    const number = state.meta.turn + 1
    const finished = Promise.withResolvers()
    state.turn = { number, assignment: assignmentOf(sessionId), byManager: false, over: false, requests: new AbortController(), finished }
    settled.delete(sessionId)
    // Stored before the program is told: a stop from here on finds the turn cut.
    await save(state, { turn: number, running: true, cut: false })
    state.record.put({ id: `${TYPE.turn}-${number}`, turn: number, type: TYPE.turn, state: RECORD.turnState.started, status: STATUS.running })
    message(state, text)
    tell(turnListeners, sessionId, number, false)
    try { await program.prompt(text) } catch (error) {
      warn(LOG.promptFailed)(error)
      // A driver's own refusal says what the owner can do; anything else is a program's word, which stays in the log.
      const refused = error instanceof ArgumentRefusal
      endTurn(state, { outcome: SESSION.outcome.failed, ...(refused ? { message: error.detail } : {}) })
      throw refused ? error : new RefusalError(REFUSAL.operationFailed)
    }
  }

  /** Ends the running turn once, whoever ends it: the program, a stop, or the program's own end. */
  function endTurn(state, { outcome, message: told }) {
    const { turn } = state
    const why = told === undefined ? undefined : cutToBytes(maskSecrets(told), SESSION.reasonBytes, RECORD.ellipsis)
    if (turn === undefined || turn.over) return
    turn.over = true
    const { sessionId } = state.meta
    const { completed } = SESSION.outcome
    // Nothing may still wait on an answer, and nothing may still be shown as running.
    turn.requests.abort()
    for (const { timer, fields } of state.growing.values()) {
      clearTimeout(timer)
      note(state, state.record.put({ ...fields, status: outcome === completed ? STATUS.done : STATUS.stopped }))
    }
    state.growing.clear()
    for (const entry of state.record.all()) {
      if (entry.turn === turn.number && entry.status === STATUS.running && ![TYPE.turn, TYPE.approval, TYPE.question].includes(entry.type)) note(state, state.record.put({ id: entry.id, status: outcome === completed ? STATUS.done : STATUS.stopped }))
    }
    const last = turn.last === undefined ? undefined : state.record.put({ id: turn.last, final: true })
    const end = state.record.put({
      id: `${TYPE.turn}-${turn.number}`, state: RECORD.turnState.ended, outcome, ...(why === undefined ? {} : { reason: why }),
      status: { [completed]: STATUS.done, [SESSION.outcome.failed]: STATUS.failed }[outcome] ?? STATUS.stopped,
    })
    state.turn = undefined
    state.lastEnd = end.seq
    void save(state, { running: false })
    tell(turnListeners, sessionId, turn.number, true)
    turn.finished.resolve()
    closeWhenIdle(state)

    if (turn.byManager) {
      state.queue.length = 0
      return
    }
    const report = () => reportEnd(state, turn, end, { outcome, last, why })
    const next = state.queue.shift()
    if (next === undefined) return report()
    void state.chain(() => startHeld(state, next, report, (lost) => {
      // What this turn achieved is told on its own; one that failed anyway takes the lost message's reason along.
      if (outcome === completed) report()
      reportEnd(state, turn, end, { outcome: SESSION.outcome.failed, why: why === undefined ? lost : `${why}. ${lost}` })
    })).catch(warn(LOG.promptFailed))
  }

  /**
   * A message held for the next turn. `report()` tells the end of the turn before it, just before the message starts its own. With
   * no program to give it to, nothing more will end: `onLost(why)` reports that instead.
   */
  async function startHeld(state, text, report, onLost) {
    const { stops } = state
    let program
    try { program = await programOf(state) } catch (error) {
      warn(LOG.promptFailed)(error)
      state.queue.length = 0
      if (state.stops === stops) onLost(SESSION.text.heldLost(error?.detail ?? ''))
      return
    }
    // Stopped, or let go, while the program opened.
    if (state.stops !== stops) return
    if (bound.managerOf(state.meta.sessionId) === undefined) return closeProgram(state)
    report()
    await startTurn(state, program, text)
  }

  /** Tells the manager how `turn` ended, with the proof the board needs. */
  function reportEnd(state, turn, end, { outcome, last, why }) {
    const { sessionId } = state.meta
    const kept = turn.assignment !== undefined && assignmentOf(sessionId)?.id === turn.assignment.id ? turn.assignment : undefined
    if (kept !== undefined) settled.set(sessionId, { sequence: end.seq, assignmentId: kept.id })
    tell(finishedListeners, sessionId, {
      ...factsOf(outcome, last?.text, why),
      ...(outcome === SESSION.outcome.completed ? { turnFinal: {
        version: TURN_PROVENANCE.version, turnId: String(turn.number), sequence: end.seq, reason: SESSION.endKind.completed,
        ...(last === undefined ? {} : { messageSeq: last.seq, message: boundedFinalMessage(last.text) }),
      } } : {}),
      ...(kept === undefined ? {} : { assignment: kept }),
    })
  }

  /** A turn end as routing reports it. */
  function factsOf(outcome, text, why) {
    if (outcome === SESSION.outcome.completed) return { outcome: TURN_OUTCOME.completed, ...(text === undefined ? {} : { finalMessage: boundedFinalMessage(text) }) }
    return { outcome: TURN_OUTCOME.stopped, stop: { kind: SESSION.endKind[outcome], message: why === undefined ? SESSION.text[outcome] : cutToBytes(why, SESSION.reasonBytes, RECORD.ellipsis) } }
  }

  /**
   * The manager's own stop: the turn ends without a report, and the program ends whether a turn runs or not, because what it left
   * running (a background command, a subagent) ends only with it. The turn gets a moment to end in the program's own way first.
   */
  async function stopTurn(state, admit) {
    admit()
    const { turn } = state
    if (turn === undefined) return closeProgram(state)
    turn.byManager = true
    turn.requests.abort()
    await closeProgram(state, async (program) => {
      try { await program.interrupt() } catch (error) { warn(LOG.promptFailed)(error) }
      await within(turn.finished.promise, SESSION.stopWaitMs)
    })
    if (!turn.over) endTurn(state, { outcome: SESSION.outcome.stopped })
  }

  // ---------------------------------------------------------------- the session tools

  /** Before anything else happens: what this kind of session cannot take, and the size every message is held to. */
  function checkDelivery(text, attachments = []) {
    if (attachments.length > 0) throw new ArgumentRefusal(REFUSAL.featureOff, REFUSED_TEXT.attachments)
    if (byteLength(text) > readLimits().maxMessageBytes) throw new RefusalError(REFUSAL.limitExceeded)
  }

  const delivered = (state) => ({ status: DELIVERY.delivered, running: state.turn !== undefined })

  /** One message: into the running turn, held for the next one, or the start of one. */
  async function deliver(state, text, admit) {
    const { stops } = state
    // A turn that is being stopped takes nothing more: the message starts the next one.
    if (state.turn?.byManager) await state.turn.finished.promise
    const program = await programOf(state)
    if (state.stops !== stops) throw new RefusalError(REFUSAL.expired)
    admit()
    if (state.turn !== undefined) {
      if (program.steer === undefined) {
        state.queue.push(text)
        return
      }
      try {
        await program.steer(text)
        message(state, text)
        return
      } catch (error) {
        // The turn ended while the message was on its way: it starts the next one.
        await within(state.turn?.finished.promise ?? Promise.resolve(), SESSION.stopWaitMs)
        if (state.turn !== undefined) {
          warn(LOG.promptFailed)(error)
          throw new RefusalError(REFUSAL.operationFailed)
        }
      }
    }
    await startTurn(state, await programOf(state), text)
  }

  const port = Object.freeze({
    /**
     * The program is opened before the session exists, so a session that cannot run (not ready, not signed in, settings that
     * would let calls run unasked) is refused with its reason and leaves nothing behind.
     */
    async start({ engine: engineId, target, title, model, reasoningEffort, preset, message: text, attachments, onCreated }) {
      const engine = engineOf.get(engineId)
      if (bound === undefined) throw new Error(MISUSE.unbound)
      if (preset !== undefined) throw new ArgumentRefusal(REFUSAL.invalidDecision, REFUSED_TEXT.preset)
      checkDelivery(text, attachments)
      const program = await readyProgram(engine)
      const { cwd, workspaceId } = placeOf(target)
      const sessionId = SESSION.idPrefix + randomUUID()
      const record = await openRecord(folder, sessionId, { now, onFailed: warn(LOG.recordFailed) })
      const state = newState({
        sessionId, engine: engine.id, title, cwd, workspaceId, ...(model === undefined ? {} : { model }), ...(reasoningEffort === undefined ? {} : { effort: reasoningEffort }),
        turn: 0, running: false, cut: false,
      }, record)
      try {
        state.meta.nativeId = (await openProgram(state, engine, program)).nativeId
        // Not anybody's yet: a sweep meanwhile passes it over.
        state.starting = true
        live.set(sessionId, state)
        await store.put(state.meta)
        await onCreated(sessionId)
        state.starting = false
        // Nobody manages it, so nobody could answer what it asks.
        if (bound.managerOf(sessionId) === undefined) throw new RefusalError(REFUSAL.operationFailed)
      } catch (error) {
        live.delete(sessionId)
        await closeProgram(state)
        throw error
      }
      // The program may have ended by itself meanwhile: `programOf` then opens it again.
      try { await state.chain(async () => startTurn(state, await programOf(state), text)) } catch (error) { warn(LOG.promptFailed)(error) /* The session exists, as DSH's does. */ }
      return { sessionId, running: state.turn !== undefined }
    },
    async message({ sessionId, message: text, attachments, admit = ADMITTED }) {
      checkDelivery(text, attachments)
      const state = await stateOf(sessionId)
      await state.chain(() => deliver(state, text, admit))
      return delivered(state)
    },
    async redirect({ sessionId, message: text, attachments, admit = ADMITTED }) {
      checkDelivery(text, attachments)
      const state = await stateOf(sessionId)
      await state.chain(async () => {
        await stopTurn(state, admit)
        await deliver(state, text, admit)
      })
      return delivered(state)
    },
    /** Not on the chain: a stop must not wait for a message that waits for its program. */
    async stop({ sessionId, admit = ADMITTED }) {
      const state = await stateOf(sessionId)
      admit()
      state.stops++
      state.queue.length = 0
      await stopTurn(state, admit)
    },
    async describe(sessionId) {
      const meta = store.get(sessionId)
      if (meta === undefined) return undefined
      return { sessionId, title: meta.title, engine: meta.engine, workspaceId: meta.workspaceId, running: live.get(sessionId)?.turn !== undefined, runningSubagents: 0, pendingInteraction: false }
    },
    titleOf: async (sessionId) => store.get(sessionId)?.title ?? '',
    /** Its messages only, newest kept, within the caller's bounds and this place's own. */
    async read({ sessionId, maxMessages, maxBytes }) {
      const { record } = await stateOf(sessionId)
      const limits = readLimits()
      const count = Math.min(maxMessages, limits.readSessionMessages)
      const bytes = Math.min(maxBytes, limits.readSessionBytes)
      const messages = []
      let used = 0
      let truncated = false
      for (const entry of record.all().reverse()) {
        if (entry.type !== TYPE.message || entry.parent !== undefined || entry.text.trim() === '') continue
        const room = bytes - used
        if (messages.length >= count || (room <= byteLength(RECORD.ellipsis) && byteLength(entry.text) > room)) { truncated = true; break }
        const text = cutToBytes(entry.text, room, RECORD.ellipsis)
        if (text !== entry.text) truncated = true
        const role = entry.role === RECORD.role.principal ? SESSION_INFO.roles.fishball : SESSION_INFO.roles.assistant
        messages.unshift({ seq: entry.seq, role, author: role, text, images: [] })
        used += byteLength(text)
      }
      return { messages, truncated }
    },
  })

  const subscribe = (listeners) => (listener) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }
  const source = Object.freeze({
    exists: async (sessionId) => store.get(sessionId) !== undefined,
    rootOf: async (sessionId) => (store.get(sessionId) === undefined ? undefined : sessionId),
    onTurn: subscribe(turnListeners),
    onTurnFinished: subscribe(finishedListeners),
    setWorkAssignmentSource(given) {
      assignmentOf = given
      return () => { assignmentOf = () => undefined; settled.clear() }
    },
    runningTurnOf: (sessionId) => live.get(sessionId)?.turn?.number,
    async cutTurnOf(sessionId, turn) {
      if (live.get(sessionId)?.turn?.number === turn) return null
      const meta = store.get(sessionId)
      return meta?.cut === true && meta.turn === turn ? factsOf(SESSION.endKind.interrupted) : undefined
    },
    isLatestSettled(sessionId, sequence, assignmentId) {
      const proof = settled.get(sessionId)
      const state = live.get(sessionId)
      return proof?.sequence === sequence && proof.assignmentId === assignmentId && assignmentOf(sessionId)?.id === assignmentId &&
        state?.turn === undefined && state?.lastEnd === sequence
    },
    stoppedByManager(sessionId) {
      const turn = live.get(sessionId)?.turn
      if (turn !== undefined) turn.byManager = true
    },
  })

  /** Refuses what waits, ends the program; a turn still running is left to be found cut (`leaveCut`), or ends stopped. */
  async function endSession(state, { leaveCut }) {
    state.queue.length = 0
    const { turn } = state
    turn?.requests.abort()
    if (leaveCut && turn !== undefined) turn.over = true
    else if (turn !== undefined) turn.byManager = true
    await closeProgram(state)
    if (!leaveCut) endTurn(state, { outcome: SESSION.outcome.stopped })
    await state.record.written()
  }

  return Object.freeze({
    port, source,
    owns: (sessionId) => store.get(sessionId) !== undefined,
    ids: Object.freeze([...engineOf.keys()]),
    /** Closes in the stores what the last stop of this DSH cut. Before routing opens, which asks for it (`cutTurnOf`). */
    async resume() {
      for (const meta of store.all()) {
        if (!meta.running) continue
        const state = await stateOf(meta.sessionId)
        for (const entry of state.record.all()) {
          if (entry.status !== STATUS.running) continue
          state.record.put({ id: entry.id, status: STATUS.stopped, ...(entry.type === TYPE.turn ? { state: RECORD.turnState.ended, outcome: SESSION.outcome.stopped, reason: SESSION.text.interrupted } : {}) })
        }
        // A program that outlived a killed DSH goes on alone: it is ended before anything resumes its conversation.
        const marks = engineOf.get(meta.engine)?.leftoverMarks?.(meta.nativeId)
        if (marks !== undefined) await programs.endLeftover(marks).catch(warn(LOG.closeFailed))
        await save(state, { running: false, cut: true })
      }
    },
    bind(asks) { bound = asks },
    /** Ends every session that nobody manages any more. */
    sweep() {
      if (closed || bound === undefined) return
      for (const [sessionId, state] of live) {
        if (state.program !== undefined && state.starting !== true && bound.managerOf(sessionId) === undefined) void endSession(state, { leaveCut: false }).catch(warn(LOG.closeFailed))
      }
    },
    /** models_list's `engines`: the ones the owner switched on. */
    status: () => Promise.all(engines.filter(({ id }) => settingsOf(id).enabled === true).map(async (engine) => {
      const told = ({ reason, models = [] }) => ({ engine: engine.id, name: engine.name, ready: reason === undefined, ...(reason === undefined ? {} : { reason }), models })
      const { reason, program } = await programs.find(engine, settingsOf(engine.id).program)
      if (reason !== undefined) return told({ reason })
      try { return told(await engine.offers({ programs, program, logger })) } catch { return told({ reason: NOT_READY.failed }) }
    })),
    /** A session's record for its detail view (record.js `page`, `onChange`), or undefined for no session here. */
    recordOf: async (sessionId) => (store.get(sessionId) === undefined ? undefined : (await stateOf(sessionId)).record),
    async close() {
      closed = true
      await Promise.all([...live.values()].map((state) => endSession(state, { leaveCut: true })))
    },
  })
}
