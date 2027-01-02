/**
 * The end of a work session's turn in the worlds that run the board's store, scheduler and service without its row (../v4-support.mjs and the worlds made
 * like it): offered to the board's own returns as core offers it, then what the board does by itself for its steps (index.js: with every change).
 */
import { setImmediate } from 'node:timers/promises'
import { createReturns } from '../../src/updater.js'

/** Test data: the last reply of a work session that hands its step in (DESIGN §53.2). */
export const DONE = 'Done\nfbtest did it'
let count = 0

/**
 * `sessionId` on `target` stops with `text` as its last reply; `outcome` and `stop` as its DSH tells another end. `board`: `{store, scheduler, now}`, and
 * `service` where the board goes on with the step.
 */
export async function returned({ store, scheduler, service, now }, { targetId, endpointEpoch }, sessionId, text = DONE, { outcome = 'completed', stop } = {}) {
  const message = { text, truncated: false }
  const event = {
    source: { targetId, endpointEpoch }, eventId: 'event-fbtest-returned-' + ++count, type: 'turn-finished', at: now(), sourceSessionId: sessionId,
    payload: {
      sessionId, outcome, finalMessage: message, ...(stop === undefined ? {} : { stop }),
      turnFinal: { version: 1, turnId: 'turn-fbtest-returned-' + count, sequence: 1, reason: outcome, message },
    },
  }
  await createReturns({ store, sessions: { stopped() {} }, scheduler, now }).intercept(event, { accept: async () => true, release: async () => true })
  service?.settle()
  for (let i = 0; i < 12; i += 1) await setImmediate()
}
