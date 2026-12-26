/**
 * `dshConnectorTokens` (host-services/tokens.d.ts): a token for another plugin of this DSH that runs its own MCP
 * client, so its owner need not copy one by hand. In process only. One call, `open`, makes sure the caller holds a
 * working value for its entry:
 * - it presents a value that matches: nothing changes, and that value is named;
 * - its entry is on but no value matches (the plugin lost it, or was installed again): a new value for the **same**
 *   entry, so the agent keeps its id, name, sessions and events. The old value stops working; access tokens already
 *   issued run out by themselves, because the entry was not revoked;
 * - its entry is switched off: refused. A plugin never gets round the owner's switch, a new installation included;
 * - its entry was deleted, or it never had one: a new entry, only when the caller asks (`create`).
 * A value is returned to the caller only; the connector keeps its digest alone.
 */
import { diagnosticOf } from '../errors.js'
import { isNonEmptyString } from '../mailbox/draft.js'
import { serialChain } from '../serial.js'
import { LOG, MISUSE, OPEN_REFUSAL, OWNED_SERVICE, OWNED_STATE, OWNED_STORE } from './constants.js'

export { OPEN_REFUSAL, OWNED_SERVICE, OWNED_STATE } from './constants.js'

/**
 * One record `{entryKey, instanceId}`: the entry, and the owner id it was made for. A plain validator (as the token
 * store's): `zod` is a host peer only a DSH profile provides, and this module must load with DSH's own packages alone.
 */
const ownedRecord = Object.freeze({
  parse(value) {
    if (value === null || typeof value !== 'object' || !isNonEmptyString(value.entryKey) || !isNonEmptyString(value.instanceId)) throw new TypeError(MISUSE.record)
    return value
  },
})

/**
 * @param ctx - a Cordis context with `ctx.storageDomain`
 * @param storageDomain - `{defineDomain, domainTable}` of `@deepseek-ai/dsh-storage-domain`, passed in by the
 *   connector row (as routing and the mailbox take it)
 * @returns {Promise<{table: object, close: () => Promise<void>}>}
 */
export async function openOwnedStore(ctx, { defineDomain, domainTable }) {
  const domain = await ctx.storageDomain.open(defineDomain({
    name: OWNED_STORE.domain, version: OWNED_STORE.version, layout: OWNED_STORE.layout,
    tables: { [OWNED_STORE.table]: domainTable(ownedRecord) },
  }))
  return { table: domain.table(OWNED_STORE.table), close: () => domain.close() }
}

const refusal = (code) => Object.freeze({ ok: false, code })

/**
 * @param {object} ports
 * @param ports.table - the owners' table (`openOwnedStore`)
 * @param ports.tokens - the token registry: `create`, `renew`, `get`, `match`
 * @param ports.pairs - K1 `PairStore`: `pairOf`
 * @param ports.presence - K1 `Presence`: `isConnected`
 * @param ports.writer - K1d `SettingsWriter`: `removeToken`
 * @param ports.waitForRevocation - `(entryKey) => Promise`: until a deleted entry's agent id is free again
 * @param ports.logger - `{warn}`
 * @returns `{service, close}`; `service` is the frozen `DshConnectorTokens`
 */
export function createOwnedTokens({ table, tokens, pairs, presence, writer, waitForRevocation, logger }) {
  const warn = (line) => (error) => logger.warn(LOG.format, line, diagnosticOf(error))
  // One at a time: two overlapping calls of one owner would each find no match and renew over the other.
  const serial = serialChain()

  const mine = (ownerId, entryKey) => tokens.get(entryKey) !== undefined && table.get(entryKey)?.instanceId === ownerId
  const opened = (entryKey, value) => {
    const agentId = pairs.pairOf(entryKey)?.id
    return Object.freeze({ ok: true, entryKey, value, ...(agentId === undefined ? {} : { agentId }) })
  }

  /** A new entry with its owner's record; a record that cannot be written takes the entry with it. */
  async function createFor(ownerId, label) {
    const created = await tokens.create(label, { hosted: true })
    try {
      await table.put(created.entryKey, { entryKey: created.entryKey, instanceId: ownerId })
    } catch (error) {
      warn(LOG.recordFailed)(error)
      await writer.removeToken(created.entryKey).catch(warn(LOG.undoFailed))
      throw error
    }
    return opened(created.entryKey, created.value)
  }

  async function openStep(ownerId, { label, entryKey: named, values, create }) {
    // A caller that lost the key but still holds the value has not lost its entry.
    const entryKey = named ?? values.map((value) => tokens.match(value)?.entryKey).find((key) => key !== undefined && mine(ownerId, key))
    if (entryKey !== undefined && mine(ownerId, entryKey)) {
      if (!tokens.get(entryKey).enabled) return refusal(OPEN_REFUSAL.disabled)
      const held = values.find((value) => tokens.match(value)?.entryKey === entryKey)
      return opened(entryKey, held ?? await tokens.renew(entryKey))
    }
    if (entryKey !== undefined && tokens.get(entryKey) !== undefined) return refusal(OPEN_REFUSAL.notOwned)
    if (!create) return refusal(OPEN_REFUSAL.deleted)
    // The plugin's client keeps its agent id, which the deleted entry holds until its revocation is done.
    if (entryKey !== undefined) await waitForRevocation(entryKey)
    return createFor(ownerId, label)
  }

  const service = Object.freeze({
    apiVersion: OWNED_SERVICE.apiVersion,

    open(ownerId, { label, entryKey, values = [], create = false } = {}) {
      if (!isNonEmptyString(ownerId) || !isNonEmptyString(label)) return Promise.reject(new TypeError(MISUSE.open))
      return serial(() => openStep(ownerId, { label, entryKey, values, create })).catch((error) => {
        warn(LOG.openFailed)(error)
        return refusal(OPEN_REFUSAL.failed)
      })
    },

    state(ownerId, entryKey) {
      if (!mine(ownerId, entryKey)) return Object.freeze({ state: OWNED_STATE.deleted, online: false })
      const pair = pairs.pairOf(entryKey)
      return Object.freeze({
        state: tokens.get(entryKey).enabled ? OWNED_STATE.enabled : OWNED_STATE.disabled,
        online: pair !== undefined && presence.isConnected(pair.principalKey) === true,
      })
    },
  })

  return Object.freeze({ service, close: () => serial(async () => {}) })
}
