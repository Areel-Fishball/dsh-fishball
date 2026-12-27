/**
 * The hosted Fishball's own token on this DSH: it keeps the child holding a working value for its entry in the
 * connector (`dshConnectorTokens`, apiVersion 2). One rule for every start and for Reconnect: ask the child which
 * values it holds, have the connector `open` this instance's entry with them, record the entry's key, and hand the
 * child the value and the entry's agent id.
 * - The entry survives a reinstall: `hosted.json` keeps this instance's id and the entry's key, so the new child gets
 *   the same agent, with its name, sessions and events.
 * - An entry the owner switched off stays off, after a reinstall too.
 * - An entry the owner deleted is not made again by a start or by Retry (only the notice), except for a child that
 *   holds nothing at all (a new installation) or when the owner presses Reconnect.
 * Added targets never touch this. Steps run one at a time; no value is logged, kept by the host or shown to the page.
 */
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { HOSTED, REFUSAL } from '../native-runtime/constants.js'

const { entryState: ENTRY, target: STATUS, reconnect: RECONNECT, open: OPEN } = HOSTED

/** The connector's token service if it is usable, else undefined. */
export function usableTokens(service) {
  return service?.apiVersion === HOSTED.apiVersion && typeof service.open === 'function' && typeof service.state === 'function' ? service : undefined
}

/**
 * The hosted parent's URL, written into the child row at launch. Empty without a usable connector: the parent is
 * then unset, never another target. `hostOrigin` is a loopback origin (host.js): core refuses other plain-http names.
 */
export function childTargetUrl({ hostOrigin, connectorUsable }) {
  return connectorUsable && typeof hostOrigin === 'string' ? new URL(HOSTED.mcpPath, hostOrigin).href : ''
}

const failure = (code) => ({ ok: false, code })

/**
 * @param deps
 * @param deps.tokens - `() => DshConnectorTokens | undefined`, looked up per call
 * @param deps.record - the hosted record (hosted-record.js)
 * @param deps.credentials - `() => credential client | undefined` of the current wire (credential.js)
 * @param deps.targetUrl - `() => string`, the parent's URL as handed to the child
 * @param [deps.credentialStore] - this DSH's `ctx.credentials`, only to delete the copies older versions kept there
 * @param deps.changed - called after the target status or the notice changed
 * @param [deps.warn] - `(format, code) => void`, the row's logger (a code only, never a value)
 */
export function createHostedToken({ tokens, record, credentials, targetUrl, credentialStore, changed, warn = () => {} }) {
  let notice = null
  let closed = false
  // A key the record could not keep yet: the one in force, written again at the next step.
  let unrecorded
  let chain = Promise.resolve()
  /** Runs `step` after every earlier one; a failure there never breaks the chain. */
  const serial = (step) => {
    const run = chain.then(step)
    chain = run.catch(() => {})
    return run
  }
  const connector = () => usableTokens(tokens())
  const currentKey = () => unrecorded ?? record.entryKey()
  /** The entry's `{state, online}`, or undefined without an entry or a connector. A failing connector reads as none. */
  function entryStatus() {
    const key = currentKey()
    const service = connector()
    if (key === undefined || service === undefined) return undefined
    try { return service.state(record.instanceId, key) } catch { return undefined }
  }

  /** Why nothing can be handed over now, or undefined. */
  function refusal(client) {
    if (closed) return REFUSAL.notReady
    if (connector() === undefined) return REFUSAL.connectorMissing
    // A wire replaced meanwhile gets nothing; the new wire's own start decides.
    if (client === undefined || credentials() !== client || !targetUrl()) return REFUSAL.notReady
    return undefined
  }

  async function keep(key) {
    if (key === record.entryKey()) { unrecorded = undefined; return }
    unrecorded = key
    try { await record.setEntry(key); unrecorded = undefined } catch (error) { warn(HOSTED.recordWriteFailed, error?.code ?? REFUSAL.failed) }
  }

  /** Versions before 1.5.0 kept a readable copy of the value in this DSH's credentials. */
  async function dropOldCopies() {
    for (const key of record.earlier()) {
      const name = HOSTED.hostTokenRecordPrefix + createHash('sha256').update(key).digest('hex')
      try { if (await credentialStore?.readRecord(name) !== undefined) await credentialStore.deleteRecord(name) } catch (error) { warn(HOSTED.oldCopyFailed, error?.code ?? REFUSAL.failed) }
    }
  }

  /** Whether the child's agent is seen by the connector within the settle time. */
  async function confirm(client, outcome) {
    const until = Date.now() + RECONNECT.settleMs
    while (refusal(client) === undefined) {
      const status = entryStatus()
      if (status?.online === true) return { ok: true, outcome }
      if (status?.state !== ENTRY.enabled || Date.now() >= until) break
      await delay(RECONNECT.pollMs)
    }
    return outcome === RECONNECT.rebound ? failure(RECONNECT.rebindUnconfirmed) : { ok: true, outcome: RECONNECT.stored, code: RECONNECT.unconfirmed }
  }

  /** The one rule of the module header. */
  async function bind({ explicit }) {
    const client = credentials()
    let blocked = refusal(client)
    if (blocked !== undefined) return failure(blocked)
    let values
    // No answer is not "holds nothing": nothing is made then.
    try { ({ values } = await client.recoverHosted()) } catch { return failure(RECONNECT.unavailable) }
    blocked = refusal(client)
    if (blocked !== undefined) return failure(blocked)
    const before = currentKey()
    let opened
    try {
      opened = await connector().open(record.instanceId, {
        label: HOSTED.entryLabel, entryKey: before, values, create: explicit || values.length === 0 || before === undefined,
      })
    } catch { return failure(REFUSAL.failed) }
    if (opened.ok !== true) {
      if (opened.code === OPEN.deleted) { notice = HOSTED.notice.entryDeleted; changed() }
      return failure(opened.code === OPEN.disabled ? RECONNECT.entryDisabled : opened.code === OPEN.failed ? REFUSAL.failed : RECONNECT.unavailable)
    }
    // Kept before the child has it: a crash in between then reopens this entry instead of making another.
    await keep(opened.entryKey)
    if (opened.entryKey !== before) changed()
    await dropOldCopies()
    blocked = refusal(client)
    if (blocked !== undefined) return failure(blocked)
    let stored
    try { stored = await client.bindHosted({ url: targetUrl(), entryKey: opened.entryKey, value: opened.value, ...(opened.agentId === undefined ? {} : { agentId: opened.agentId }) }) } catch { return failure(REFUSAL.unwritable) }
    if (stored.ok !== true) return failure(stored.code ?? REFUSAL.unwritable)
    notice = null
    changed()
    return explicit ? confirm(client, opened.entryKey === before ? RECONNECT.rebound : RECONNECT.paired) : { ok: true }
  }

  return Object.freeze({
    /** After each start's authenticated wire. */
    firstStart: () => serial(async () => {
      const result = await bind({ explicit: false })
      if (!result.ok && !closed) warn(HOSTED.bindFailed, result.code)
    }),
    /** The owner's Reconnect: also makes an entry when the old one was deleted, and waits for the agent to appear. */
    reconnect: () => serial(() => bind({ explicit: true })),
    /**
     * Ends the module (the host row closed); a step still queued does nothing.
     * @returns {Promise<void>} settled once the running step has finished, its record write included, so a successor
     *   row's record never loses to it
     */
    close() { closed = true; return chain },
    /** The K3 target status, from the entry's own state. */
    targetStatus() {
      const status = entryStatus()
      if (status === undefined) return STATUS.unset
      return status.state === ENTRY.enabled ? STATUS.connected : STATUS.revoked
    },
    /** The entry the child holds, or null before the first. Not secret. */
    agentEntry: () => currentKey() ?? null,
    /** Whether the child's agent is online on this DSH now; undefined when nothing can say (no usable connector, or no entry yet). */
    linked() {
      const key = currentKey()
      const service = connector()
      if (key === undefined || service === undefined) return undefined
      try {
        const status = service.state(record.instanceId, key)
        return status?.state === ENTRY.enabled && status.online === true
      } catch { return undefined }
    },
    /** Retry's token rule: a deleted entry gets the notice and no token. */
    retryNotice() {
      if (entryStatus()?.state !== ENTRY.deleted) return false
      notice = HOSTED.notice.entryDeleted
      changed()
      return true
    },
    /** The notice, until the next successful handover. */
    notice: () => notice,
  })
}
