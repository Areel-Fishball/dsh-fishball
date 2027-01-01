/**
 * Work sessions whose work a local program does (Codex, Claude Code, Antigravity): everything about such a session that is not its program's own
 * protocol. A driver knows the protocol and nothing else:
 *
 *   open({programs, program, cwd, nativeId?, hasWorked, model?, effort?, fullAccess, instructions, host, logger})
 *     → {nativeId, prompt(text), steer?(text), interrupt(), close()}
 *   host: put(entry, options?) · approve(call) → {outcome, reason?} · ask(asked) → answers | undefined · turnEnded({outcome, message?})
 *     · broken(error?), the program said what the driver cannot read · exited()
 *
 * `hasWorked` says that the conversation holds work already, so an empty one must not take its place. `prompt` starts a turn and
 * resolves once the program has taken it; `steer` adds to the running one, and rejects when that turn is over. A program that cannot
 * steer gets the message as its next turn; until then it is kept in the session's record (`held`), so one that is lost is reported.
 * `fullAccess` is the owner's word that nothing asks: the program's own mode for that, for sessions started while it is on, and no longer
 * once it is off again: a turn that runs then ends as it began, takes no more messages, and the next one asks. One program per open session, so one crash ends one session; an idle one is closed after
 * SESSION.idleCloseMs and resumed by its own id at the next message.
 *
 * What the rest of Fishball relies on, the same as for a DSH's sessions behind the connector:
 * - a turn's end is reported once, with its last message and the proof the board needs (`turnFinal`, `assignment`), and not at
 *   all when the manager stopped it; the report is written together with the end itself (store.js), and at once, also when a message
 *   already waits for the next turn;
 * - no message reaches a program before the session's record says that a turn runs: a start of core that finds the mark reports the
 *   turn as interrupted, and runs nothing again;
 * - a stop ends the program too, at any time: what it left running (background commands, subagents) ends with it. A message that was
 *   on its way when the stop came does not run (`stops`);
 * - the record says that a program may still be there (`leftover`) until it is gone for certain, and no second one is opened on its
 *   conversation before;
 * - a released session stands still: its waiting requests are withdrawn and its program ends.
 */
import { randomUUID } from 'node:crypto'
import { MCP } from '../../contracts/constants.js'
import { LOG, NOT_READY, NOT_READY_TEXT, RECORD, REFUSED_TEXT, SESSION, STORE } from './constants.js'
import { openRecord } from './record.js'
import { maskSecrets } from './mask.js'
import { minimumOf } from './program.js'
import { eventOf } from './store.js'
import { ArgumentRefusal, boundedFinalMessage, byteLength, cutToBytes, DELIVERY, diagnosticOf, REFUSAL, RefusalError, serialChain, SESSION_INFO, TURN_OUTCOME, TURN_PROVENANCE } from './support.js'

const { type: TYPE, status: STATUS } = RECORD

/** A session cannot start or go on now, for a reason the owner or the caller can act on. */
const notReady = (engine, reason) => new ArgumentRefusal(REFUSAL.featureOff, NOT_READY_TEXT[reason](engine.name, minimumOf(engine), engine.tested?.[process.platform]))

/** Settles as `promise`, or with undefined after `ms`. */
async function within(promise, ms) {
  let timer
  try {
    return await Promise.race([promise, new Promise((resolve) => { timer = setTimeout(resolve, ms) })])
  } finally { clearTimeout(timer) }
}

/**
 * @param deps.engines - `[{id, name, command, minimum | tested, environment, offers(...), open(...), leftoverMarks?(nativeId)}]` (codex.js, …): the
 *   program program.js finds, what it offers now (`{reason?, models}`), its driver, and, for a program that does not end with
 *   this DSH, the words of its command line that name this conversation alone
 * @param deps.store - the sessions' records and what waits for core in them (store.js)
 * @param deps.requests - the one approval path (requests.js): `approve`, `ask`
 * @param deps.programs - program.js; `deps.folder` - the records' folder
 * @param deps.settingsOf - `(engineId) => {enabled, program}`, live
 * @param deps.readLimits - the live limits of a message and a read
 */
export function createHostedEngine({ engines, store, requests, programs, folder, settingsOf, readLimits, now = Date.now, logger }) {
  const warn = (line) => (error) => logger.warn(LOG.format, line, diagnosticOf(error))
  const engineOf = new Map(engines.map((engine) => [engine.id, engine]))
  /** sessionId → its state while this engine lives: `{sessionId, record, turn?, program?, …}`. */
  const live = new Map()
  let closed = false
  let looking

  /** The session's record; for one that is only starting, what will be its record. */
  const metaOf = (state) => store.get(state.sessionId) ?? state.starting
  const nameOf = (state) => engineOf.get(metaOf(state).engine).name
  /** The session as a card names it: whose program asks, then the session's own title. */
  const titleOf = (state) => `${nameOf(state)}: ${metaOf(state).title}`

  /** `stops` counts the manager's stops, so a message still on its way finds that it was stopped. `holding`: a held message is starting. */
  const newState = (sessionId, record, starting) => ({ sessionId, record, starting, chain: serialChain(), queue: [], growing: new Map(), stops: 0, holding: false })

  /** The state of a session that is here, its record read from the file the first time. */
  async function stateOf(sessionId) {
    const known = live.get(sessionId)
    if (known !== undefined) return known
    if (store.get(sessionId) === undefined) throw new RefusalError(REFUSAL.unknownSession)
    const record = await openRecord(folder, sessionId, { now, onFailed: warn(LOG.recordFailed) })
    // Another call may have opened it meanwhile.
    if (!live.has(sessionId)) live.set(sessionId, newState(sessionId, record))
    return live.get(sessionId)
  }
  /** The state of a session that Fishball manages; a released one is none of its any more. */
  async function managedState(sessionId) {
    if (closed || store.get(sessionId)?.managed !== true) throw new RefusalError(REFUSAL.unknownSession)
    return stateOf(sessionId)
  }

  // ---------------------------------------------------------------- the program

  const isOn = (engineId) => settingsOf(engineId).enabled === true
  /** Whether the session's program may run without asking: it was started so, and the owner still wants it. */
  const hasFullAccess = (state) => metaOf(state).fullAccess === true && settingsOf(metaOf(state).engine).fullAccess === true

  /** Whether its open program runs without asking though the owner no longer wants it. */
  const lostFullAccess = (state) => state.fullAccess && !hasFullAccess(state)

  /** The engine's program ready to start a session, with or without the owner's full access, or the refusal that says why not. */
  async function readyProgram(engine, fullAccess) {
    const setting = settingsOf(engine.id)
    if (!isOn(engine.id)) throw notReady(engine, NOT_READY.off)
    const { reason, program } = await programs.find(engine, setting.program, fullAccess)
    if (reason !== undefined) throw notReady(engine, reason)
    return program
  }

  /** What the driver may tell and ask while `state`'s program runs. */
  function hostOf(state) {
    const { sessionId } = state
    // Once a turn is being ended nobody answers for it any more, though its program may still ask.
    const inTurn = () => state.turn !== undefined && !state.turn.over && !state.turn.requests.signal.aborted
    return Object.freeze({
      put(entry, { growing = false } = {}) {
        const fields = { turn: state.turn?.number ?? metaOf(state).turn, ...entry }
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
      /**
       * @param options.signal - ends this one request before its turn does, when what it shows no longer holds
       * @returns `{outcome: allowed | rejected | cancelled, reason?}`
       */
      async approve(call, { signal: own } = {}) {
        if (!inTurn()) return { outcome: SESSION.answer.cancelled }
        const { signal: turns } = state.turn.requests
        const signal = own === undefined ? turns : AbortSignal.any([turns, own])
        const id = `${TYPE.approval}-${randomUUID()}`
        const shown = { id, turn: state.turn.number, type: TYPE.approval, requestId: id, summary: call.summary, ...(call.callId === undefined ? {} : { parent: call.callId }) }
        state.record.put({ ...shown, status: STATUS.running })
        const told = await requests.approve({ sessionId, title: titleOf(state), signal, call: { ...call, folder: metaOf(state).cwd } })
        // The turn may have ended, or the request been withdrawn, in the very moment of the answer: nothing is allowed then.
        const answer = signal.aborted ? { ...told, outcome: SESSION.answer.cancelled } : told
        state.record.put({
          ...shown, risk: answer.risk, decision: answer.outcome, reason: answer.reason,
          status: answer.outcome === SESSION.answer.cancelled ? STATUS.stopped : STATUS.done,
        })
        return answer
      },
      /** @returns the answers, or undefined when nobody will answer */
      async ask({ callId, questions }) {
        if (!inTurn()) return undefined
        const { signal } = state.turn.requests
        const shown = { id: `${TYPE.question}-${callId}`, turn: state.turn.number, type: TYPE.question, requestId: callId, questions }
        state.record.put({ ...shown, status: STATUS.running })
        const told = await requests.ask({ sessionId, title: titleOf(state), callId, questions, signal })
        const answers = signal.aborted ? undefined : told
        state.record.put({ ...shown, answers, status: answers === undefined ? STATUS.stopped : STATUS.done })
        return answers
      },
      turnEnded: (end) => endTurn(state, end),
      /** What the program says cannot be trusted any more: it is ended, and its turn with it. Only this session's. */
      broken(error) {
        if (state.program === undefined) return
        logger.warn(LOG.format, LOG.broken, error === undefined ? metaOf(state).engine : diagnosticOf(error))
        void closeProgram(state).then(() => endTurn(state, { outcome: SESSION.outcome.failed, message: SESSION.text.broken(nameOf(state)) })).catch(warn(LOG.closeFailed))
      },
      exited() {
        if (state.program === undefined) return
        state.program = undefined
        logger.warn(LOG.format, LOG.exited, metaOf(state).engine)
        endTurn(state, { outcome: SESSION.outcome.failed, message: SESSION.text.exited(nameOf(state)) })
        void gone(state)
      },
    })
  }

  /** The turn's last assistant message is the session's report. */
  function note(state, entry) {
    if (state.turn !== undefined && entry.type === TYPE.message && entry.role === RECORD.role.assistant && entry.parent === undefined && entry.text?.trim()) state.turn.last = entry.id
  }

  /** The session's program is gone for certain. */
  const gone = (state) => (store.get(state.sessionId)?.leftover ? store.update(state.sessionId, { leftover: false }).catch(warn(LOG.storeFailed)) : undefined)

  /** Ends what an earlier program of the session may have left, or refuses: two programs on one conversation would both write it. */
  async function endLeftover(state) {
    const { leftover, engine: engineId, nativeId } = metaOf(state)
    if (leftover !== true) return
    const marks = engineOf.get(engineId).leftoverMarks?.(nativeId)
    let ended = false
    try {
      if (state.stuck !== undefined) {
        await state.stuck.close()
        state.stuck = undefined
        ended = true
      } else ended = marks === undefined || await programs.endLeftover(marks)
    } catch (error) { warn(LOG.leftover)(error) }
    if (!ended) throw new ArgumentRefusal(REFUSAL.operationFailed, SESSION.text.leftover(nameOf(state)))
    await gone(state)
  }

  /** `fullAccess`: as `program` was found for it. */
  async function openProgram(state, engine, program, fullAccess) {
    const { cwd, nativeId, model, effort } = metaOf(state)
    const hasWorked = state.record.all().some(({ type, role }) => type === TYPE.tool || type === TYPE.reasoning || role === RECORD.role.assistant)
    const opened = await engine.open({ programs, program, cwd, nativeId, hasWorked, model, effort, fullAccess, instructions: SESSION.instructions, host: hostOf(state), logger })
    state.program = opened
    state.fullAccess = fullAccess
    if (closed) {
      await closeProgram(state)
      throw new RefusalError(REFUSAL.operationFailed)
    }
    return opened
  }

  /** The session's running program: the open one, or a new one that resumes the conversation once the last one is gone. */
  async function programOf(state) {
    await state.closing
    clearTimeout(state.idle)
    const engine = engineOf.get(metaOf(state).engine)
    // Switched off: a program that is still open takes nothing more either. A turn that runs may end.
    if (!isOn(engine.id)) {
      closeWhenIdle(state)
      throw notReady(engine, NOT_READY.off)
    }
    if (state.turn === undefined && state.program !== undefined && lostFullAccess(state)) await closeProgram(state)
    if (state.program !== undefined) return state.program
    const fullAccess = hasFullAccess(state)
    const program = await readyProgram(engine, fullAccess)
    await endLeftover(state)
    const opened = await openProgram(state, engine, program, fullAccess)
    // Full access may have been switched off meanwhile.
    return state.program !== undefined && lostFullAccess(state) ? programOf(state) : opened
  }

  /** Ends the session's program, after `first(program)` if given. It is no longer the session's from the moment this is called. */
  function closeProgram(state, first) {
    clearTimeout(state.idle)
    const { program } = state
    if (program === undefined) return state.closing
    state.program = undefined
    state.closing = (async () => {
      await first?.(program)
      try {
        await program.close()
        await gone(state)
      } catch (error) {
        // It may be there still, so the mark stays and the next message tries again.
        state.stuck = program
        warn(LOG.closeFailed)(error)
      }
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

  const message = (state, text, turn) => state.record.put({
    id: `${TYPE.message}-${randomUUID()}`, turn, type: TYPE.message, role: RECORD.role.principal, text, status: STATUS.done,
  })

  const heldOf = (state) => state.queue.map(({ text }) => text)
  /** No message waits any more, also not after a restart. */
  function dropHeld(state) {
    if (state.queue.length === 0 && !store.get(state.sessionId)?.held?.length) return
    state.queue.length = 0
    void store.tell(state.sessionId, { held: [] }, [])
  }
  /** The messages that waited for the next turn and did not run: one report of its own, since no turn of theirs will end. */
  const lostOf = ({ sessionId, turn, assignment }, texts, reason) => reportOf(sessionId, STORE.turn(sessionId, turn) + STORE.held, {
    ...factsOf(SESSION.outcome.failed, undefined, maskSecrets(SESSION.text.heldLost(texts.map((text) => cutToBytes(text, SESSION.heldChars, RECORD.ellipsis)), reason))), assignment,
  })

  /** A message on its way was stopped, or its session let go: it runs nowhere, and a program opened for it ends. */
  async function refuseStopped(state) {
    if (state.turn === undefined) await closeProgram(state)
    throw new RefusalError(REFUSAL.expired)
  }

  /** Starts the next turn with `text`, unless a stop came since the message arrived (`stops`). Its end is the driver's to tell; a prompt the program refused ends it here. */
  async function startTurn(state, program, text, stops) {
    const { sessionId } = state
    const number = metaOf(state).turn + 1
    const turn = { number, byManager: false, over: false, requests: new AbortController(), finished: Promise.withResolvers() }
    state.turn = turn
    state.record.put({ id: `${TYPE.turn}-${number}`, turn: number, type: TYPE.turn, state: RECORD.turnState.started, status: STATUS.running })
    message(state, text, number)
    // Stored before the program is told, or the program is told nothing: without the mark a restart would forget the turn.
    try { await store.update(sessionId, { turn: number, running: true, leftover: true, settled: undefined, held: heldOf(state) }) } catch (error) {
      warn(LOG.storeFailed)(error)
      endTurn(state, { outcome: SESSION.outcome.failed }, { reported: false })
      await closeProgram(state)
      throw new RefusalError(REFUSAL.operationFailed)
    }
    if (state.stops !== stops) {
      turn.byManager = true
      await closeProgram(state)
      endTurn(state, { outcome: SESSION.outcome.stopped })
      throw new RefusalError(REFUSAL.expired)
    }
    // Its program ended meanwhile, which its report says.
    if (turn.over) return
    try { await program.prompt(text) } catch (error) {
      warn(LOG.promptFailed)(error)
      // A driver's own refusal says what the owner can do; anything else is a program's word, which stays in the log.
      const refused = error instanceof ArgumentRefusal
      // One that did not answer in time may still start to work on it.
      turn.requests.abort()
      await closeProgram(state)
      endTurn(state, { outcome: SESSION.outcome.failed, ...(refused ? { message: error.detail } : {}) })
      throw refused ? error : new RefusalError(REFUSAL.operationFailed)
    }
  }

  /** Ends the running turn once, whoever ends it: the program, a stop, or the program's own end. */
  function endTurn(state, { outcome, message: told }, { reported = true } = {}) {
    const { turn, sessionId } = state
    if (turn === undefined || turn.over) return
    turn.over = true
    const why = told === undefined ? undefined : cutToBytes(maskSecrets(told), SESSION.reasonBytes, RECORD.ellipsis)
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
    turn.finished.resolve()
    closeWhenIdle(state)

    const { assignment } = metaOf(state)
    const tells = reported && !turn.byManager
    const events = tells ? [reportOf(sessionId, STORE.turn(sessionId, turn.number), {
      ...factsOf(outcome, last?.text, why),
      ...(outcome === completed ? { turnFinal: {
        version: TURN_PROVENANCE.version, turnId: String(turn.number), sequence: end.seq, reason: SESSION.endKind.completed,
        ...(last === undefined ? {} : { messageSeq: last.seq, message: boundedFinalMessage(last.text) }),
      } } : {}),
      assignment,
    })] : []
    // Its program is open and idle: nothing of it outlives this DSH. One that is ending clears the mark once it is gone.
    const change = {
      running: false, ...(state.program === undefined ? {} : { leftover: false }),
      ...(tells && outcome === completed ? { settled: { sequence: end.seq, assignmentId: assignment.id } } : {}),
    }
    const next = turn.byManager ? undefined : state.queue.shift()
    if (turn.byManager) dropHeld(state)
    state.holding = next !== undefined
    // A write tried again late must not close a turn that has started since.
    if (reported) void store.tell(sessionId, (row) => (row.turn === turn.number ? change : {}), events)
    if (next !== undefined) void state.chain(() => startHeld(state, next, turn.number)).catch(warn(LOG.promptFailed))
  }

  /** A message held for the next turn. One that cannot start is reported by itself: nothing more will end. */
  async function startHeld(state, { text, stops }, before) {
    const { sessionId } = state
    try {
      if (state.stops !== stops) return
      const program = await programOf(state)
      if (state.stops !== stops) return await refuseStopped(state)
      await startTurn(state, program, text, stops)
    } catch (error) {
      warn(LOG.promptFailed)(error)
      // This DSH stops: the next start reports what waits (`resume`). Or the manager stopped it, and nothing waits any more.
      if (closed || state.stops !== stops) return
      // A turn of its own began and told its end, and the next message has its turn then.
      if (metaOf(state).turn !== before) return
      const texts = [text, ...heldOf(state)]
      state.queue.length = 0
      await store.tell(sessionId, { held: [] }, [lostOf(metaOf(state), texts, error?.detail ?? SESSION.text.notOpened)])
    } finally { state.holding = false }
  }

  const reportOf = (sessionId, eventId, facts) => eventOf({ eventId, type: MCP.eventTypes.turnFinished, sessionId, payload: { sessionId, ...facts } }, now)

  /** A turn end as the event of it words it. */
  function factsOf(outcome, text, why) {
    if (outcome === SESSION.outcome.completed) return { outcome: TURN_OUTCOME.completed, ...(text === undefined ? {} : { finalMessage: boundedFinalMessage(text) }) }
    return { outcome: TURN_OUTCOME.stopped, stop: { kind: SESSION.endKind[outcome], message: why === undefined ? SESSION.text[outcome] : cutToBytes(why, SESSION.reasonBytes, RECORD.ellipsis) } }
  }

  /**
   * The manager's own stop: the turn ends without a report, and the program ends whether a turn runs or not, because what it left
   * running (a background command, a subagent) ends only with it. The turn gets a moment to end in the program's own way first.
   */
  async function stopTurn(state) {
    dropHeld(state)
    const { turn } = state
    if (turn === undefined) return closeProgram(state)
    turn.byManager = true
    turn.requests.abort()
    await closeProgram(state, (program) => within((async () => {
      try { await program.interrupt() } catch (error) { warn(LOG.promptFailed)(error) }
      await turn.finished.promise
    })(), SESSION.stopWaitMs))
    endTurn(state, { outcome: SESSION.outcome.stopped })
  }

  // ---------------------------------------------------------------- the session tools

  /** Before anything else happens: what this kind of session cannot take, and the size every message is held to. */
  function checkDelivery(text, attachments = []) {
    if (attachments.length > 0) throw new ArgumentRefusal(REFUSAL.featureOff, REFUSED_TEXT.attachments)
    if (byteLength(text) > readLimits().maxMessageBytes) throw new RefusalError(REFUSAL.limitExceeded)
  }

  const isRunning = (state) => state !== undefined && (state.turn !== undefined || state.holding)
  const delivered = (state) => ({ status: DELIVERY.delivered, running: isRunning(state) })

  /** One message that arrived when `stops` stops had come: into the running turn, held for the next one, or the start of one. */
  async function deliver(state, text, stops) {
    // A turn that is being stopped takes nothing more: the message starts the next one.
    if (state.turn?.byManager) await state.turn.finished.promise
    if (state.stops !== stops) throw new RefusalError(REFUSAL.expired)
    const program = await programOf(state)
    if (state.stops !== stops) return refuseStopped(state)
    const { turn } = state
    if (turn !== undefined) {
      // A message that waits already goes first, also when the switch is on again.
      if (program.steer === undefined || lostFullAccess(state) || state.queue.length > 0) {
        state.queue.push({ text, stops })
        // Kept before it is called delivered: a restart would lose it unseen.
        try { await store.update(state.sessionId, { held: heldOf(state) }) } catch (error) {
          warn(LOG.storeFailed)(error)
          const at = state.queue.findIndex((waiting) => waiting.text === text && waiting.stops === stops)
          // Its turn came meanwhile: it is not waiting any more.
          if (at < 0) return undefined
          state.queue.splice(at, 1)
          throw new RefusalError(REFUSAL.operationFailed)
        }
        return undefined
      }
      try {
        await program.steer(text)
        message(state, text, turn.number)
        return undefined
      } catch (error) {
        // The turn ended while the message was on its way: it starts the next one.
        await within(turn.finished.promise, SESSION.stopWaitMs)
        if (state.stops !== stops) throw new RefusalError(REFUSAL.expired)
        if (state.turn !== undefined) {
          warn(LOG.promptFailed)(error)
          throw new RefusalError(REFUSAL.operationFailed)
        }
      }
    }
    const next = await programOf(state)
    if (state.stops !== stops) return refuseStopped(state)
    return startTurn(state, next, text, stops)
  }

  const port = Object.freeze({
    /**
     * The program is opened before the session exists, so a session that cannot run (not ready, not signed in, settings that
     * would let calls run unasked) is refused with its reason and leaves nothing behind.
     */
    async start({ engine: engineId, cwd, project = cwd, title, model, reasoningEffort, message: text, attachments }) {
      if (closed) throw new RefusalError(REFUSAL.operationFailed)
      const engine = engineOf.get(engineId)
      checkDelivery(text, attachments)
      const fullAccess = settingsOf(engine.id).fullAccess === true
      const program = await readyProgram(engine, fullAccess)
      const sessionId = SESSION.idPrefix + randomUUID()
      const record = await openRecord(folder, sessionId, { now, onFailed: warn(LOG.recordFailed) })
      const state = newState(sessionId, record, {
        sessionId, engine: engine.id, title, cwd, project, ...(model === undefined ? {} : { model }), ...(reasoningEffort === undefined ? {} : { effort: reasoningEffort }),
        fullAccess, turn: 0, running: false, leftover: false, managed: true, assignment: { id: randomUUID(), purpose: TURN_PROVENANCE.workPurpose }, startedAt: now(),
      })
      try {
        const { nativeId } = await openProgram(state, engine, program, fullAccess)
        await store.create({ ...state.starting, nativeId })
        live.set(sessionId, state)
        // The program may have ended by itself meanwhile: `programOf` then opens it again.
        await state.chain(async () => startTurn(state, await programOf(state), text, state.stops))
      } catch (error) {
        // With a turn of its own the session exists, as DSH's does, and that turn's end is told; else nothing is left.
        if ((store.get(sessionId)?.turn ?? 0) > 0) return { sessionId, running: isRunning(state) }
        live.delete(sessionId)
        await closeProgram(state)
        await store.remove(sessionId).catch(warn(LOG.storeFailed))
        throw error
      }
      return { sessionId, running: isRunning(state) }
    },
    async message({ sessionId, message: text, attachments }) {
      checkDelivery(text, attachments)
      const state = await managedState(sessionId)
      const { stops } = state
      await state.chain(() => deliver(state, text, stops))
      return delivered(state)
    },
    async redirect({ sessionId, message: text, attachments }) {
      checkDelivery(text, attachments)
      const state = await managedState(sessionId)
      const { stops } = state
      // Refused before the running turn is stopped for it.
      if (!isOn(metaOf(state).engine)) throw notReady(engineOf.get(metaOf(state).engine), NOT_READY.off)
      await state.chain(async () => {
        if (state.stops !== stops) throw new RefusalError(REFUSAL.expired)
        await stopTurn(state)
        await deliver(state, text, stops)
      })
      return delivered(state)
    },
    /** Not on the chain: a stop must not wait for a message that waits for its program. */
    async stop({ sessionId }) {
      const state = await managedState(sessionId)
      state.stops++
      await stopTurn(state)
    },
    /** The session is nobody's any more, also after a restart: it stands still, and its record stays to be read. */
    async release({ sessionId }) {
      const state = await managedState(sessionId)
      state.stops++
      await store.update(sessionId, { managed: false })
      await stopTurn(state)
      await state.record.written()
    },
    describe(sessionId) {
      const meta = store.get(sessionId)
      if (meta === undefined) return undefined
      return { sessionId, title: meta.title, engine: meta.engine, running: isRunning(live.get(sessionId)) }
    },
    /** Its messages only, newest kept, within the caller's bounds and this place's own. */
    async read({ sessionId, maxMessages, maxBytes }) {
      const { record } = await managedState(sessionId)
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
        const role = entry.role === RECORD.role.principal ? SESSION_INFO.roles.principal : SESSION_INFO.roles.assistant
        messages.unshift({ seq: entry.seq, role, author: role, text, images: [] })
        used += byteLength(text)
      }
      return { messages, truncated }
    },
    /** Whether that turn end is still the session's last word: nothing has started or waits since, and the assignment is the same. */
    isCurrentTurn(sessionId, { assignmentId, turnSeq }) {
      const meta = store.get(sessionId)
      return meta?.managed === true && meta.assignment.id === assignmentId && meta.settled?.sequence === turnSeq && meta.settled.assignmentId === assignmentId
        && !isRunning(live.get(sessionId))
    },
  })

  /** What an engine can do now: `{engine, name, ready, version?, reason?, models}`. */
  async function statusOf(engine) {
    const told = ({ reason, version, newer, models = [] }) => ({ engine: engine.id, name: engine.name, ready: reason === undefined, ...(version === undefined ? {} : { version }), ...(newer ? { newer } : {}), ...(reason === undefined ? {} : { reason }), models })
    const setting = settingsOf(engine.id)
    const { reason, program, version, newer } = await programs.find(engine, setting.program, setting.fullAccess === true)
    if (reason !== undefined) return told({ reason, version })
    try { return told({ version, newer, ...await engine.offers({ programs, program, logger }) }) } catch { return told({ version, reason: NOT_READY.failed }) }
  }

  /** This DSH stops: what runs is left with its mark, so the next start reports it interrupted; its program ends. */
  async function leave(state) {
    state.queue.length = 0
    if (state.turn !== undefined) {
      state.turn.over = true
      state.turn.requests.abort()
      state.turn.finished.resolve()
    }
    await closeProgram(state)
    await state.record.written()
  }

  return Object.freeze({
    port,
    ids: Object.freeze([...engineOf.keys()]),
    /** The engines the owner has switched on. */
    enabled: () => [...engineOf.keys()].filter(isOn),
    /**
     * Before core hears of anything: closes what the last stop of this DSH cut, reports it once, and ends the programs that outlived
     * it. Nothing runs again by itself.
     */
    async resume() {
      await store.withdrawLeft()
      for (const row of store.all()) {
        const { sessionId, running, leftover, managed, turn, assignment, held = [] } = row
        if (!running && !leftover && held.length === 0) continue
        const state = await stateOf(sessionId)
        if (running) {
          for (const entry of state.record.all()) {
            if (entry.status !== STATUS.running) continue
            state.record.put({ id: entry.id, status: STATUS.stopped, ...(entry.type === TYPE.turn ? { state: RECORD.turnState.ended, outcome: SESSION.outcome.stopped, reason: SESSION.text.interrupted } : {}) })
          }
          await store.tell(sessionId, (row) => (row.turn === turn ? { running: false } : {}), managed ? [reportOf(sessionId, STORE.turn(sessionId, turn), { ...factsOf(SESSION.endKind.interrupted), assignment })] : [])
        }
        if (held.length > 0) await store.tell(sessionId, { held: [] }, managed ? [lostOf(row, held, SESSION.text.restarted)] : [])
        // Tried again before the next message; until then the mark stays.
        await endLeftover(state).catch(warn(LOG.leftover))
      }
    },
    /** models_list's `engines`: the ones the owner switched on. */
    status: () => Promise.all(engines.filter(({ id }) => isOn(id)).map(statusOf)),
    /** Every engine, switched on or not, for the owner's page. Pages that ask at once share one look. */
    look() {
      looking ??= Promise.all(engines.map(async (engine) => {
        const { models: _models, ...told } = await statusOf(engine)
        return { ...told, enabled: isOn(engine.id) }
      })).finally(() => { looking = undefined })
      return looking
    },
    /** A session's record for its detail view (record.js `page`, `onChange`), or undefined for no session here. */
    recordOf: async (sessionId) => (store.get(sessionId) === undefined ? undefined : (await stateOf(sessionId)).record),
    async close() {
      closed = true
      await Promise.all([...live.values()].map(leave))
    },
  })
}
