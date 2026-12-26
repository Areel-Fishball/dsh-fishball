/**
 * Vocabulary for the C-UI-BACKEND cases (task C-UI-BACKEND; R-UI-05, R-UI-10, R-ROUTE-05). Every literal the cases use
 * lives here.
 *
 * Product values come from two places only:
 * - K3 `host-services/handover.d.ts` (refusal codes, read back from the declaration by the C-ROUTE suite's
 *   `handoverCodes`, so a K3 amendment fails a row instead of drifting);
 * - the surface relayed by the dev session (2026-11-16, "the contract, not the implementation"): route paths and
 *   methods, answer statuses and codes, the body limit. They are restated in SURFACE below, never read from the module
 *   under test.
 * The rest is fixture data and harness timing, which are not product values.
 */
import path from 'node:path'
import { REPO } from 'dsh-connector-test-helpers/legacy'
import { handoverCodes } from '../routing/constants.mjs'

/** The module under test (subject.mjs is its one import point). FBTEST_C_UI_ENTRY moves it. */
export const SUBJECT = Object.freeze({
  entry: process.env.FBTEST_C_UI_ENTRY ?? path.join(REPO, 'packages', 'dsh-connector', 'src', 'ui', 'index.js'),
  factory: 'provideUi',
  exports: Object.freeze(['provideUi', 'UI_ROUTE']),
})

const GET = 'GET'
const POST = 'POST'
const PREFIX = '/api/dsh-connector/ui'

/** The relayed surface (see the header). */
export const SURFACE = Object.freeze({
  /** UI_ROUTE keys → [method, absolute path]. */
  routes: Object.freeze({
    state: Object.freeze([GET, PREFIX + '/state']),
    events: Object.freeze([GET, PREFIX + '/events']),
    handOver: Object.freeze([POST, PREFIX + '/handover']),
    takeBack: Object.freeze([POST, PREFIX + '/takeback']),
  }),
  requestBody: 'buffered',
  status: Object.freeze({ ok: 200, invalid: 400, refused: 409, failed: 500 }),
  code: Object.freeze({ invalidRequest: 'invalid-request', operationFailed: 'operation-failed', limitExceeded: 'limit-exceeded' }),
  headers: Object.freeze({ contentType: 'application/json; charset=utf-8', cacheControl: 'no-store', eventStream: 'text/event-stream' }),
  /** UTF-8 bytes of a request body; one more is `invalid-request`. */
  maxBodyBytes: 65536,
  /** An SSE frame: `data: <JSON Snapshot>\n\n`. */
  frame: Object.freeze({ prefix: 'data: ', end: '\n\n' }),
  /** Snapshot keys and their nested keys. */
  snapshotKeys: Object.freeze(['marks', 'targets']),
  targetKeys: Object.freeze(['id', 'key', 'name', 'online']),
  refKeys: Object.freeze(['id', 'key', 'name']),
})

/** K3 refusal codes, from the declaration. */
export const K3 = Object.freeze({
  handOverCodes: Object.freeze(handoverCodes('HandOverRefusalCode')),
  takeBackCodes: Object.freeze(handoverCodes('TakeBackRefusalCode')),
  apiVersion: 1,
  handover: 'dshConnectorHandover',
})

/** Fixture data: not product values. */
export const FIXTURE = Object.freeze({
  origin: 'http://127.0.0.1:43123',
  sessions: Object.freeze({ s1: 'fbtest-ui-s1', s2: 'fbtest-ui-s2', s3: 'fbtest-ui-s3', unknown: 'fbtest-ui-no-such-session' }),
  note: 'fbtest hand-over note',
  /** Principals: [key, name, id]. */
  p: Object.freeze({ key: 'fbtest-ui-pk-p', name: 'Planner', id: 'agent-p' }),
  q: Object.freeze({ key: 'fbtest-ui-pk-q', name: null, id: 'agent-q' }),
  d: Object.freeze({ key: 'fbtest-ui-pk-d', name: 'Pathfinder', id: 'agent-d' }),
  x: Object.freeze({ key: 'fbtest-ui-pk-x', name: 'Disabled', id: 'agent-x' }),
  u: Object.freeze({ key: 'fbtest-ui-entry-u', name: null, id: null }),
  renamed: 'Indexer',
  unknownKey: 'fbtest-ui-no-such-principal',
  caller: Object.freeze({ key: 'fbtest-ui-caller', name: 'Caller' }),
  /** The live note bound the note rows set, in UTF-8 bytes. */
  noteBytes: 100,
  notJson: '{not json',
  extraKey: 'fbtestExtra',
  wrongType: 42,
  noteKey: 'note',
  /** A `Request` body template of an exact size: `{"sessionId":…,"principalKey":…,"note":"<pad>"}`. */
  padChar: 'n',
  euro: '\u20ac',
  marker: 'FBTEST-C-UI-',
  failure: 'fbtest service failure',
  /** The routing world's ids (packages/dsh-connector/tests/routing world): P, Q, D. */
  routeIds: Object.freeze({ p: 'ui-agent-p', q: 'ui-agent-q', later: 'ui-agent-later' }),
  routeNames: Object.freeze({ p: 'Planner', renamed: 'Indexer', later: 'Later' }),
})

/** Expected counts (each named for its meaning). */
export const EXPECT = Object.freeze({
  noTargets: 0,
  oneTarget: 1,
  twoTargets: 2,
  /** One frame per change (the stream's contract). */
  oneFrame: 1,
  /** Listeners left on the hand-over service once the backend ended. */
  noListeners: 0,
  /** UTF-8 bytes of FIXTURE.euro, to build bodies of an exact byte size. */
  euroBytes: 3,
  /** A body one byte over the limit. */
  oneByte: 1,
  /** handOver(sessionId, principalKey, note): the note's argument index. */
  noteArg: 2,
})

/** Harness timing only. */
export const WAIT = Object.freeze({
  testMs: 60_000,
  routeTestMs: 120_000,
  settleMs: 5_000,
  /** How long a stream or a state that must not change is watched. */
  quietMs: 200,
  pollMs: 10,
})

/**
 * The dev session's answers to this suite's questions (2026-11-16, implementation decisions under
 * the design, not the user's), cited by the rows that rely on one.
 */
export const DECIDED = Object.freeze({
  emptyIds: 'Q-UIB-4 (dev 2026-11-16): an empty string is a string; passed to the service unchanged, which answers its own refusal',
  noOpFrame: 'Q-UIB-7 (dev 2026-11-16): a hand-over onChange always sends one frame, whether or not the snapshot changed',
})

/**
 * R-FIX-CUI rows (cui-cases.mjs).
 * `maxQueuedFrames` is the requirement's "bounded by a small constant (≤ 2 or 3, independent of
 * N)": the larger bound, so a row fails only past what the requirement allows. `changeCounts` are
 * the BVA points of N (one, two, and the review probe's 2,000).
 */
export const CUI = Object.freeze({
  id: Object.freeze({ ui01: 'RFC-UI01', ui02: 'RFC-UI02' }),
  code: Object.freeze({ conflict: 'conflict', notManaged: 'not-managed' }),
  maxQueuedFrames: 3,
  manyChanges: 2000,
  changeCounts: Object.freeze([1, 2, 2000]),
  liveChanges: 3,
  /** The order row's three changes (read, 1, 2, read, 3, drain). */
  orderChanges: 3,
})
