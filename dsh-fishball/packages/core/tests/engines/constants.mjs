/**
 * Vocabulary of the outside-engine cases. Product words come from the approved design ("Work sessions on Codex, Antigravity and
 * Claude Code", sections 3 to 9 and 11) and from K1 (`dsh-agent-connector/mcp-schema`); nothing is read from `src/engines`.
 * The rest is fixture data or harness timing.
 */
import * as K1 from 'fishball-test-helpers/connector-contract/mcp-schema'

export { K1 }
export const { TOOL, REFUSAL, EVENT_TYPE, TURN_OUTCOME, TURN_PROVENANCE, TURN_FINISHED, APPROVAL_DECISION, RISK, READ_ROLE, RETIREMENT_REASON } = K1

/** Design §4: `models_list` says why an engine is not ready. */
export const REASON = Object.freeze({ off: 'off', notInstalled: 'not-installed', tooOld: 'too-old', untested: 'untested', newer: 'newer', notSignedIn: 'not-signed-in', noApiKey: 'no-api-key' })

/** The most sessions one sessions_list answers. */
export const LISTED = K1.PAYLOAD_LIMITS.sessionsListed

/** What a stopped turn's `stop.kind` may be: DSH's own words for a turn's end, which the board reads. */
export const STOP_KIND = Object.freeze({ error: 'error', interrupted: 'interrupted' })

/** Fixture secrets: each looks like the real thing to a masker, and is found anywhere by its middle part. */
const canary = (name) => `fbtestcanary${name}`
export const CANARY = Object.freeze({
  /** In DSH's environment, for nobody. */
  environment: canary('Env') + '0a1b2c3d4e5f',
  /** What the program itself prints: a key in a command's output, in its own words, on its error stream, in an error. */
  output: 'sk-proj-' + canary('Output') + '9Z8Y7X6W5V4U3T2S1R0Q',
  said: 'ghp_' + canary('Said') + '0123456789ABCDEFGHIJ',
  stderr: 'sk-proj-' + canary('Stderr') + '9Z8Y7X6W5V4U3T2S1R0Q',
  error: 'sk-proj-' + canary('Error') + '9Z8Y7X6W5V4U3T2S1R0Q',
  /** The sign-in's own details, which the program tells the connector. */
  account: canary('account') + '@example.com',
})
/** The part of a canary that a mask must not leave. */
export const heart = (value) => /fbtestcanary[A-Za-z]+/.exec(value)[0]

export const TIME = Object.freeze({
  /** Design §3: a stop waits this long for the program to end its turn, then ends the program. */
  stopMs: 5000,
  /** Design §3: an idle session's program is closed after this. */
  idleMs: 10 * 60_000,
  /** Waiting only, no oracle. */
  pollMs: 250, waitMs: 30_000, quietMs: 1500, slackMs: 6000, seenMs: 500,
})

/** Where the engines stand in core: their target, core's settings row, its stores, a plugin that may call the tools, the card's words. */
export const LOCAL = Object.freeze({
  targetId: 'local', row: 'fishball-core', ledger: 'fishball_core_events', sessions: 'fishball_core_engines', plugin: 'fishball-taskboard',
  approval: 'approval', taskId: 't_fbtest_engines',
})
