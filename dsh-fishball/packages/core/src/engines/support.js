/**
 * What the engines need from the place they run in: the words of the MCP contract's refusals and turn ends that Fishball
 * reads already, the errors that carry them, and three small helpers. The words and the byte rules are the connector's (a copy,
 * because core imports no connector code).
 */

export const REFUSAL = Object.freeze({
  conflict: 'conflict',
  digestMismatch: 'digest-mismatch', expired: 'expired', featureOff: 'feature-off', forbidden: 'forbidden', invalidDecision: 'invalid-decision', limitExceeded: 'limit-exceeded',
  invalidArguments: 'invalid-arguments', operationFailed: 'operation-failed', unknownSession: 'unknown-session', unsupportedOperation: 'unsupported-operation',
})
export const DELIVERY = Object.freeze({ delivered: 'delivered' })
export const TURN_OUTCOME = Object.freeze({ completed: 'completed', stopped: 'stopped' })
export const TURN_PROVENANCE = Object.freeze({ version: 1, workPurpose: 'work' })
export const SESSION_INFO = Object.freeze({ roles: Object.freeze({ assistant: 'assistant', principal: 'principal' }) })
const TURN_FINISHED = Object.freeze({ finalMessageBytes: 4096, truncationMarker: '…[truncated]' })

/** A refusal with a stable `code`. */
export class RefusalError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}
/** A refusal whose `detail` says in fixed words what the caller or the owner can do; never a thrown message. */
export class ArgumentRefusal extends RefusalError {
  constructor(code, detail) {
    super(code)
    this.detail = detail
  }
}
/** What a log line says of an error: its code, else its class name. */
export const diagnosticOf = (error) => error?.code ?? error?.name ?? 'Error'

/** A serial chain: each step runs after every earlier one has settled, and a failed step never blocks later ones. */
export function serialChain() {
  let chain = Promise.resolve()
  return (step) => {
    const run = chain.then(step)
    chain = run.catch(() => {})
    return run
  }
}

export const byteLength = (text) => Buffer.byteLength(text, 'utf8')

/** `text` in at most `maxBytes` UTF-8 bytes, no character split, with the ellipsis when cut. */
export function cutToBytes(text, maxBytes, ellipsis) {
  if (byteLength(text) <= maxBytes) return text
  const budget = maxBytes - byteLength(ellipsis)
  let out = ''
  let used = 0
  for (const ch of text) {
    const size = byteLength(ch)
    if (used + size > budget) break
    out += ch
    used += size
  }
  return out + ellipsis
}

/** A turn's last message as the event of its end carries it. */
export function boundedFinalMessage(text) {
  if (byteLength(text) <= TURN_FINISHED.finalMessageBytes) return { text, truncated: false }
  return { text: cutToBytes(text, TURN_FINISHED.finalMessageBytes, TURN_FINISHED.truncationMarker), truncated: true }
}
