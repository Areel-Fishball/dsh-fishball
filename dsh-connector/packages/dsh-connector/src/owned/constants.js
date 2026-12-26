/** The words of `dshConnectorTokens` (host-services/tokens.d.ts) and its storage. */
import { REFUSAL } from '../../mcp-schema/index.js'

/** The Cordis service name and its version. */
export const OWNED_SERVICE = Object.freeze({ name: 'dshConnectorTokens', apiVersion: 2 })

/** `open`'s refusals. */
export const OPEN_REFUSAL = Object.freeze({
  disabled: 'entry-disabled',
  deleted: 'entry-deleted',
  notOwned: 'not-owned',
  failed: REFUSAL.operationFailed,
})

/** An entry's state as its owner reads it. */
export const OWNED_STATE = Object.freeze({ enabled: 'enabled', disabled: 'disabled', deleted: 'deleted' })

/**
 * Which plugin each entry was made for: one storage domain of the connector, one record per entry keyed by its entry
 * key. The names are those of the hosted entries it held before 1.5.0, so their records stay valid. Authoritative: a
 * bad record fails the open.
 */
export const OWNED_STORE = Object.freeze({ domain: 'dsh_connector_hosted', version: 1, layout: 'per-record', table: 'entries' })

/** Background log lines: `logger.warn(LOG.format, line, diagnostic code)`; never a key, id or value. */
export const LOG = Object.freeze({
  format: '%s (%s)',
  openFailed: 'tokens: making or renewing a plugin\'s token failed; the entry is as it was',
  recordFailed: 'tokens: a plugin\'s record could not be written; its new entry is removed again',
  undoFailed: 'tokens: removing a half-made entry failed; delete it on the Tokens tab',
})

/** Programming-error messages (a caller bug, thrown as TypeError; never shown to a client). */
export const MISUSE = Object.freeze({
  open: 'dshConnectorTokens: open needs an owner id and a label, both non-empty strings',
  record: 'dshConnectorTokens: invalid record',
})
