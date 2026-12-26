/**
 * Vocabulary for the K3 cases: the freeze of the connector's host-only service contracts, types only.
 *
 * Every value comes from docs/planning/v3-requirements.md (R-CON-11, R-ROUTE-05, R-UI-10) and v3-design.md §3.6 (the
 * hand-over service), and for the token service from its contract as agreed for version 2 (host-services/README.md
 * "A token for another plugin"). None comes from an implementation.
 */
import path from 'node:path'
import { REPO } from 'dsh-connector-test-helpers/legacy'

/** K3 "Owns": the folder the freeze fills, types only. FBTEST_K3_ROOT moves the package root (another checkout). */
const ROOT = process.env.FBTEST_K3_ROOT ?? path.join(REPO, 'packages')
export const FOLDER = Object.freeze({ hostServices: path.join(ROOT, 'dsh-connector', 'host-services') })
/** Declaration files carry the types; other files may only be docs or empty stubs ("types only"). */
export const FILES = Object.freeze({
  declaration: /\.d\.(?:c|m)?ts$/,
  doc: /\.md$/i,
  script: /\.(?:c|m)?js$/,
  /** A script that only re-exports nothing (`export {}`) carries no behaviour. */
  emptyScript: /^(?:export\s*\{\s*\}\s*;?)?$/,
})

/** Packages the declarations must not name: the Fishball set, the instance and the connector's own removed packages. */
export const BANNED_PACKAGE = /^(?:fishball|dsh-fishball|dsh-instance|dsh-connector-(?:ui|shared|adapter))/

/** The Cordis service names and each one's own version. */
export const SERVICE = Object.freeze({ handover: 'dshConnectorHandover', tokens: 'dshConnectorTokens' })
export const API_VERSION = Object.freeze({ member: 'apiVersion', value: Object.freeze({ dshConnectorHandover: '1', dshConnectorTokens: '2' }) })
export const PROMISE = /^Promise\s*</

/** Design §3.6 (HAND): members, arities and refusal codes of `dshConnectorHandover`. */
export const HANDOVER = Object.freeze({
  members: Object.freeze(['apiVersion', 'managed', 'principals', 'onChange', 'handOver', 'takeBack']),
  /** handOver(sessionId, principalKey, note?) and takeBack(sessionId, note?): the note is optional. */
  handOver: Object.freeze({ params: 3, optionalFrom: 2 }),
  takeBack: Object.freeze({ params: 2, optionalFrom: 1 }),
  onChange: Object.freeze({ params: 1 }),
  /** HAND-DT-01 rules 1, 2, 6, 7, 7a (R-ROUTE-05). */
  handOverCodes: Object.freeze(['no-agent', 'conflict', 'unknown-session']),
  /** HAND-DT-02 rule 4. */
  takeBackCodes: Object.freeze(['unknown-session']),
  /** Design §3.6 `principals()` fields (R-UI-10: enabled + paired are listed; online = listen stream). */
  /** C-WIRE-2 (the user's q5, "Remove agentToken entirely"): no `designated` field. */
  principalFields: Object.freeze(['key', 'name', 'id', 'online', 'enabled', 'paired']),
  withdrawnField: 'designated',
  /** Design §3.6 `managed()` entries. */
  managedFields: Object.freeze(['sessionId', 'principal']),
  /** HAND-EP-01 row 5: no session read, approval, question, prompt or answer power on the service. */
  forbiddenMember: /approv|answer|question|prompt|^read|^get|session(?:s|Read)|^list/i,
  /** HAND-EP-01 row 5: `principal.key` is never a token or entry label; no secret field at all. */
  secretField: /token|secret|credential|label|value|password/i,
  /** HAND-EP-02 row 5 (K: "a stable order"): the freeze says how principals() is ordered. */
  orderWords: /\border(?:ed)?\b|\bsort(?:ed)?\b|\bstable\b/i,
})

/** `dshConnectorTokens`, version 2. */
export const TOKENS = Object.freeze({
  members: Object.freeze(['apiVersion', 'open', 'state']),
  open: Object.freeze({ params: 2 }),
  /** The request's members; only `label` is required. */
  request: Object.freeze({ label: 'string', entryKey: 'string', values: 'readonly string[]', create: 'boolean' }),
  required: Object.freeze(['label']),
  /** The answer's members (`agentId` is absent before the first connection), and why it refuses. */
  opened: Object.freeze(['agentId', 'entryKey', 'ok', 'value']),
  openedType: 'OpenedToken',
  refusalType: 'OpenRefusalCode',
  optional: Object.freeze(['agentId']),
  refusals: Object.freeze(['entry-disabled', 'entry-deleted', 'not-owned', 'operation-failed']),
  state: Object.freeze({ params: 2 }),
  stateFields: Object.freeze(['online', 'state']),
  states: Object.freeze(['enabled', 'disabled', 'deleted']),
  /** What the declaration of `open` and of `state` must say. */
  openDoc: Object.freeze([['the same entry gets a new value', /same entry gets a new value/i], ['a value is never logged', /never logs a value/i], ['an empty owner id or label is a TypeError', /TypeError/]]),
  stateDoc: Object.freeze([["another owner's entry reads as deleted", /reads as deleted/i]]),
})

/** Parser budgets (a referenced type is followed at most this deep). */
export const RESOLVE_DEPTH = 8
