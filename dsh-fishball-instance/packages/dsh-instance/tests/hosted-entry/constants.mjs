/**
 * Vocabulary of the hosted-entry cases (README "The hosted token"; hosted.js and hosted-record.js
 * JSDoc; the K3 contract dsh-connector host-services/tokens.d.ts). What other areas share is in
 * ../support/constants.mjs.
 */
import { HOSTED_RECORD, TOKENS } from '../support/constants.mjs'

export const FIXTURE = Object.freeze({
  /** The instance's own stable id (hosted-record.js validId: a UUID). */
  instanceId: '0b9d3a1e-6c2f-4b7a-9e15-3f2a8c4d5e6f',
  entryPrefix: 'entry-',
  /** A planted token value, numbered as they are made: only ever in the child's store and on its wire. */
  planted: 'dshi-planted-hosted-token-',
  tempPrefix: 'dshi-hosted-entry-',
  targetUrl: 'http://127.0.0.1:47000/api/agent/mcp',
  agentId: 'dshi-agent-1',
  /** The credential client's own bounds are product parameters; the largest timer delay, so none fires in a case. */
  clientTimeoutMs: 2 ** 31 - 1,
  writeFailure: 'DSHI_HOSTED_JSON_WRITE_FAILED',
  /** The ready child's own web port (its origin while ready). */
  childPort: 43129,
})

/** The hosted record's file (`<mainHome>/fishball/hosted.json`) and the two more fields 1.4.0 wrote. */
export const RECORD = Object.freeze({
  dir: HOSTED_RECORD.dir, file: HOSTED_RECORD.file, mode: 0o600, format: 1,
  older: Object.freeze({ runtime: 'dshi-runtime-1', succession: FIXTURE.entryPrefix + 2 }),
})

/** The K3 words used here: entry states, Reconnect's answers and the notice. */
export const K3 = Object.freeze({
  olderApiVersion: TOKENS.olderApiVersion,
  entry: TOKENS.entry,
  rebound: Object.freeze({ ok: true, outcome: 'rebound' }),
  paired: Object.freeze({ ok: true, outcome: 'paired' }),
  unwritable: Object.freeze({ ok: false, code: 'credentials-unwritable' }),
  disabled: Object.freeze({ ok: false, code: 'hosted-entry-disabled' }),
  connectorMissing: Object.freeze({ ok: false, code: 'connector-missing' }),
  deletedNotice: 'hosted-entry-deleted',
})

/** The row's log lines the cases read (constants.js HOSTED). */
export const LOG = Object.freeze({
  recordWrite: 'hosted record not written (%s); it is written again at the next start',
  oldCopy: 'an old copy of the hosted token was not deleted (%s)',
})

export const ENTRY = Object.freeze({
  e1: FIXTURE.entryPrefix + 1, e2: FIXTURE.entryPrefix + 2, e3: FIXTURE.entryPrefix + 3, e4: FIXTURE.entryPrefix + 4,
})
