/**
 * The turns that may end without a word: those in which Fishball itself asks for silence. Any other empty turn is an error
 * (conversation.js). Decided by where a turn's messages come from, never by their words; each rule stands beside the text that asks.
 */
import { decodeWakeSource, WAKE_CLASS, WAKE_ORIGIN } from 'fishball-shared/wake-source'
import { TASK_SESSION } from '../manager/task-session.js'
import { EARLIER } from './constants.js'

/** "end this turn with no message and no tool call" (manager/pending-requests.js `quiet`, asks/high-risk-off.js, persona.js): every session. */
const isReminder = ({ origin }) => origin === WAKE_ORIGIN.pendingRequest
/**
 * "stay silent on routine events and wakes" (Everything) and "Routine wakes need no message" (a Project session), both in persona.js.
 * A task session is told nothing of the kind: there such an item only comes along (`context`).
 */
const ROUTINE = new Set([WAKE_ORIGIN.connector, WAKE_ORIGIN.board, WAKE_ORIGIN.heartbeat, WAKE_ORIGIN.plugin])

/** @param said - the turn's messages to the session. What DSH adds of the surroundings asks for nothing; a message that is no wake awaits an answer. */
export function mayBeSilent(sessionId, said) {
  const routine = sessionId.startsWith(TASK_SESSION.sessionPrefix) ? (item) => item.class === WAKE_CLASS.context : () => true
  const wakes = said.filter(({ source }) => source?.kind !== EARLIER.context).map(decodeWakeSource)
  return wakes.length > 0 && wakes.every((items) => items.length > 0 && items.every((item) => isReminder(item) || (ROUTINE.has(item.origin) && routine(item))))
}
