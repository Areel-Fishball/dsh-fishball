/**
 * Vocabulary for the `dshConnectorTokens` version 2 cases. Product values come from the contract (host-services/tokens.d.ts
 * and README.md "A token for another plugin") and K1; the storage layouts are the ones connectors before 1.5.0 left on
 * disk. The rest is fixture data.
 */
import { createHash } from 'node:crypto'
import path from 'node:path'
import { REPO } from 'dsh-connector-test-helpers/legacy'

export { EVENT_TYPE, TOKEN_VALUE } from '../../mcp-schema/index.js'
export { VALUE_ANYWHERE, VALUE_PATTERN } from '../tokens/constants.mjs'

export const SUBJECT = Object.freeze({
  entry: path.join(REPO, 'packages', 'dsh-connector', 'src', 'owned', 'index.js'),
  open: 'openOwnedStore',
  create: 'createOwnedTokens',
  service: 'OWNED_SERVICE',
})
export const SERVICE = Object.freeze({ name: 'dshConnectorTokens', apiVersion: 2, members: Object.freeze(['apiVersion', 'open', 'state']) })
/** `open`'s refusals, whole. */
const refusal = (code) => Object.freeze({ ok: false, code })
export const REFUSED = Object.freeze({
  disabled: refusal('entry-disabled'), deleted: refusal('entry-deleted'), notOwned: refusal('not-owned'), failed: refusal('operation-failed'),
})
/** `state`'s answers. */
export const STATE = Object.freeze({
  enabled: Object.freeze({ state: 'enabled', online: false }),
  online: Object.freeze({ state: 'enabled', online: true }),
  disabled: Object.freeze({ state: 'disabled', online: false }),
  deleted: Object.freeze({ state: 'deleted', online: false }),
})

/** The storage domains a write can fail in. */
export const TABLE = Object.freeze({
  tokens: Object.freeze({ domain: 'dsh_connector_tokens', table: 'entries', version: 2 }),
  owners: Object.freeze({ domain: 'dsh_connector_hosted', table: 'entries', version: 1 }),
})

/** Fixture data. */
export const FIXTURE = Object.freeze({
  tempPrefix: 'fbtest-owned-',
  owner: 'fbtest-plugin-a',
  otherOwner: 'fbtest-plugin-b',
  label: 'fbtest plugin A',
  otherLabel: 'fbtest plugin B',
  handLabel: 'Made by the owner',
  agentId: 'fb-plugin-agent',
  agentName: 'Plugin agent',
  text: 'fbtest owned event',
  unknownKey: 'fbtest-no-such-entry',
  /** A value of the right form that no entry has. */
  stranger: 'dsht_' + 'A'.repeat(43),
  refusedSave: 'fbtest: the settings save was refused',
  /** Owner ids and labels `open` rejects. */
  notText: Object.freeze([undefined, null, '', 42]),
})

const OLD_VALUE = 'dsht_' + 'b'.repeat(43)
/** An entry a connector before 1.5.0 made for a hosted plugin: its settings item, its token record and its owner record. */
export const OLD_ENTRY = Object.freeze({
  key: 'b2xkLWhvc3RlZC1lbnRyeQ',
  value: OLD_VALUE,
  item: Object.freeze({ label: 'Fishball (hosted)', enabled: true, key: 'b2xkLWhvc3RlZC1lbnRyeQ', sidebar: true, displayName: 'Scout' }),
  token: Object.freeze({
    entryKey: 'b2xkLWhvc3RlZC1lbnRyeQ', label: 'Fishball (hosted)', enabled: true, generation: 2,
    digest: createHash('sha256').update(OLD_VALUE).digest('hex'), hosted: true, removed: false,
  }),
  owner: Object.freeze({ entryKey: 'b2xkLWhvc3RlZC1lbnRyeQ', instanceId: 'fbtest-plugin-a' }),
  /** The mark a replaced entry's record could hold. */
  succeededBy: 'c3VjY2Vzc29yLWVudHJ5',
})
