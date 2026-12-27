/**
 * What the engines' programs ask while they wait: a call that needs a yes, and a question. Each is offered to core as one event,
 * listed for as long as it waits, and answered by its current offer id, as a connector's are (contracts `MCP`), so the approval
 * cards, their live check and the reminders of core read them the same way.
 *
 * A call's risk, its labels and what is masked in it come from the rules for a DSH's own requests (asks/assess.js), told in the mode the
 * program would run it in: none of these programs has a sandbox of DSH's around a call that was allowed. So each is high, but for the plain work in
 * the session's own folder (own-folder.js): that is low, in the same true mode. No grant is given ahead. A call that
 * a mask may hide something of can be rejected only (`blocked`, as on every approval card), and one too long to show is refused
 * before anybody is asked.
 */
import { randomUUID } from 'node:crypto'
import { APPROVAL, MCP } from '../../contracts/constants.js'
import { ASSESSMENT } from '../asks/assess-constants.js'
import { assessCall } from '../asks/assess.js'
import { maskedTexts } from '../asks/mask.js'
import { LOG, REQUEST, SESSION } from './constants.js'
import { staysInFolder } from './own-folder.js'
import { eventOf } from './store.js'
import { ArgumentRefusal, diagnosticOf, REFUSAL, RefusalError } from './support.js'

const { answer: OUTCOME } = SESSION
const textOf = (value) => (typeof value === 'string' ? value : JSON.stringify(value))
const plain = (parts) => parts.map((part) => (part.masked ? REQUEST.masked : part.text)).join('')
/** `text` in at most `chars` characters, none split. */
const cut = (text, chars) => [...text].slice(0, chars).join('')

/**
 * What a call does, for the card and for the agent that reads it: `{summary, reason, arguments, argumentsStatus, assessment}`.
 * @param call.plain the call as DSH's own tool would take it, `{toolName, args}`, when it holds nothing more (own-folder.js); @param call.folder the session's
 */
export function describeCall({ toolName, args, workdir, reason, mode, summary, plain: asDsh, folder }) {
  // A shell call is known by its description, which the program gives as the reason.
  const given = Object.fromEntries(Object.entries({ ...(toolName === REQUEST.shell ? { description: reason } : {}), ...args, ...(workdir === undefined ? {} : { workdir }) }).filter(([, value]) => value !== undefined))
  const whole = Object.values(given).reduce((chars, value) => chars + textOf(value).length, 0) <= REQUEST.callChars
  const status = whole ? REQUEST.status.complete : REQUEST.status.truncated
  const [about, why] = maskedTexts(toolName, [{ name: REQUEST.name.summary, text: summary }, { name: REQUEST.name.reason, text: reason }])
  // Where a call runs is told only when its program names a folder.
  const judged = assessCall({ toolName, args: { status, value: given }, mode, root: workdir, reason })
  const isLow = asDsh !== undefined && judged.blocked === undefined && judged.labels.every((label) => NO_DANGER.includes(label)) && staysInFolder({ ...asDsh, folder, workdir, mode })
  const assessment = isLow ? Object.freeze({ ...judged, risk: APPROVAL.risk.low, labels: judged.labels.filter((label) => label !== ASSESSMENT.label.unknown) }) : judged
  return {
    summary: cut(plain(about.parts), REQUEST.summaryChars), reason: cut(plain(why.parts), REQUEST.reasonChars),
    arguments: JSON.stringify(Object.fromEntries(assessment.fields.map(({ name, parts }) => [name, parts.map(({ text = REQUEST.masked }) => text).join('')]))),
    argumentsStatus: status, assessment,
  }
}
/** What the rules say of a call only because of its mode, or because of how its program words it. */
const NO_DANGER = Object.freeze([ASSESSMENT.label.fullAccess, ASSESSMENT.label.unknown])
/** The risk an answer is recorded with: anything not known to be low is high. */
const riskOf = ({ risk }) => (risk === APPROVAL.risk.low ? APPROVAL.risk.low : APPROVAL.risk.high)

/** The rule of a question that an answer breaks, or undefined. */
function brokenRule(questions, answers) {
  const rule = REQUEST.rule
  if (!Array.isArray(answers) || answers.length !== questions.length || !questions.every(({ id }) => answers.some((item) => item.id === id))) return rule.each
  for (const { id, selected, custom } of answers) {
    const { options = [], multiSelect } = questions.find((question) => question.id === id)
    if (!selected.every((label) => options.some((option) => option.label === label))) return rule.labels
    if (custom !== undefined && custom.trim() === '') return rule.custom
    if (multiSelect !== true && selected.length > (custom === undefined ? 1 : 0)) return rule.single
  }
  return undefined
}

/**
 * @param store - store.js, which tells an offer to core and withdraws it
 */
export function createRequests({ store, now = Date.now, logger }) {
  /** request id → `{sessionId, eventId, descriptor, settle}`, while its program waits. */
  const open = new Map()

  /** Offers one request and waits: the answer's outcome, or `cancelled` once `signal` ends it, whatever is answered then. */
  async function wait({ sessionId, title, type, kind, signal, described, cancelled }) {
    if (signal.aborted) return cancelled
    const id = REQUEST.idPrefix + randomUUID()
    const offerId = id + REQUEST.firstOffer
    const eventId = REQUEST.eventPrefix + id
    const { promise, resolve } = Promise.withResolvers()
    const descriptor = Object.freeze({ approvalId: id, offerId, kind, title, at: now(), quotes: [], ...described })
    let ended = false
    const settle = (outcome, answered) => {
      if (ended) return
      ended = true
      open.delete(id)
      signal.removeEventListener('abort', onAbort)
      resolve(outcome)
      return offering.then(() => store.over(sessionId, eventId, { answered }))
    }
    const onAbort = () => { void settle(cancelled, false) }
    open.set(id, { sessionId, descriptor, settle })
    signal.addEventListener('abort', onAbort, { once: true })
    const offering = store.offer(sessionId, eventOf({ eventId, type, sessionId, payload: descriptor, offer: { offerId, revision: REQUEST.firstRevision, decisionKind: kind } }, now))
      .catch((error) => {
        // Not kept, so core never heard of it: nobody could answer, and nothing would withdraw its card after a restart.
        logger.warn(LOG.format, LOG.storeFailed, diagnosticOf(error))
        void settle(cancelled, true)
      })
    return promise
  }

  /** The live request an answer names, or the refusal that says why there is none. */
  function named(sessionId, id, offerId, kind) {
    const request = open.get(id)
    if (request === undefined || request.sessionId !== sessionId || request.descriptor.kind !== kind || request.descriptor.offerId !== offerId) throw new RefusalError(REFUSAL.expired)
    return request
  }

  return Object.freeze({
    /** @returns `{outcome: allowed | rejected | cancelled, reason?, risk}` */
    async approve({ sessionId, title, signal, call }) {
      const { summary, ...told } = describeCall(call)
      // Nobody could read it whole, so nobody may allow it: the program hears that at once and can try a shorter one.
      if (told.argumentsStatus !== REQUEST.status.complete) return { outcome: OUTCOME.rejected, reason: REQUEST.text.tooLong, risk: APPROVAL.risk.high }
      return wait({
        sessionId, title, signal, type: MCP.eventTypes.permission, kind: REQUEST.kind.approval, cancelled: { outcome: OUTCOME.cancelled, risk: riskOf(told.assessment) },
        described: { prompt: summary, choices: REQUEST.choices, toolName: call.toolName, callId: call.callId ?? null, sandboxMode: call.mode, ...told },
      })
    },
    /** @returns the answers, or undefined when nobody will answer */
    ask({ sessionId, title, signal, callId, questions }) {
      const choices = [...new Set(questions.flatMap(({ options = [] }) => options.map(({ label }) => label)))]
      return wait({
        sessionId, title, signal, type: MCP.eventTypes.question, kind: REQUEST.kind.question, cancelled: undefined,
        described: { prompt: REQUEST.question, choices, toolName: REQUEST.askTool, callId: callId ?? null, reason: '', questions },
      })
    },
    /** What waits in that session, as core reads it live before it lets anything through. */
    list: (sessionId) => [...open.values()].filter((request) => request.sessionId === sessionId).map(({ descriptor }) => descriptor),
    async answerApproval({ sessionId, approvalId, offerId, answer: { decision, reason } }) {
      const { descriptor, settle } = named(sessionId, approvalId, offerId, REQUEST.kind.approval)
      if (decision === APPROVAL.decision.grant) throw new ArgumentRefusal(REFUSAL.invalidDecision, REQUEST.text.grant)
      if (typeof reason !== 'string' || reason.trim() === '') throw new ArgumentRefusal(REFUSAL.invalidDecision, REQUEST.text.reason)
      const allowed = decision === APPROVAL.decision.allow
      if (allowed && descriptor.assessment.blocked !== undefined) throw new ArgumentRefusal(REFUSAL.invalidDecision, REQUEST.text.blocked)
      await settle({ outcome: allowed ? OUTCOME.allowed : OUTCOME.rejected, reason, risk: riskOf(descriptor.assessment) }, true)
    },
    async answerQuestion({ sessionId, questionId, offerId, answers }) {
      const { descriptor, settle } = named(sessionId, questionId, offerId, REQUEST.kind.question)
      const rule = brokenRule(descriptor.questions, answers)
      if (rule !== undefined) throw new ArgumentRefusal(REFUSAL.invalidDecision, rule)
      await settle(answers.map(({ id, selected, custom }) => ({ id, selected, ...(custom === undefined ? {} : { custom: custom.trim() }) })), true)
    },
  })
}
