/**
 * In-process stand-ins for what dsh-instance's host modules talk to, shared by the areas that need
 * them. Each is written from its contract, never from the implementation, and records what it was
 * asked:
 * - `fakeTokens`: the connector's K3 `dshConnectorTokens` (tokens.d.ts): apiVersion, open, state;
 * - `fakeChildCredentials`: the child DSH's `credentials` service (dsh-credentials
 *   CredentialProvider: readRecord, modifyRecord, resolve, ...);
 * - `fakeHostCredentials`: the main DSH's `credentials` service, for the copies older versions kept there;
 * - `memoryWire`: one relayed transport pair `{send(text), onMessage(fn) → dispose, onClose(fn) →
 *   dispose}`, delivering on the microtask queue like a socket, every frame recorded;
 * - `fakeLifecycle`: the child lifecycle the locator takes (locator.js JSDoc);
 * - the MULTI-2 additional targets' credentials, planted in a child store;
 * - `instanceServiceDefaults`: what a settings-page service stand-in answers unless a case scripts it.
 */
import { createHash } from 'node:crypto'
import { EXTRA_CREDENTIALS, FAKE, GRANT, HOSTED_IMPORT, NO_PORT, TOKENS } from './constants.mjs'

/**
 * A fake K3 `dshConnectorTokens`, itself the service handed to the instance. `open` follows the
 * contract: a held value that matches its entry changes nothing, an enabled entry whose value is
 * lost gets a new one, a disabled entry, another owner's and (without `create`) a deleted one are
 * refused. A new entry is `<entryPrefix><n>`; every value made is `<planted><n>`, new or renewed.
 * `calls.opened` lists the calls, `calls.created` the owner of each new entry, `calls.renewed` the
 * renewed keys. `seed` adds an earlier entry, `setState` switches one (the user's disable / delete),
 * `pair` binds an agent id to one, `online` says whether an enabled entry's agent is connected (also
 * settable later). `failNext(how)` makes the next open fail: TOKENS.fail.
 */
export function fakeTokens({ fixture, apiVersion = TOKENS.apiVersion, online = true }) {
  const entries = new Map()
  const values = []
  const calls = { opened: [], created: [], renewed: [], states: [] }
  let made = 0
  let failing
  const failure = () => Object.assign(new Error(FAKE.openFailed), { code: TOKENS.open.failed })
  const refusal = (code) => ({ ok: false, code })
  const newValue = () => { values.push(fixture.planted + (values.length + 1)); return values.at(-1) }
  const add = (owner) => {
    made += 1
    const entryKey = fixture.entryPrefix + made
    entries.set(entryKey, { owner, state: TOKENS.entry.enabled, value: newValue() })
    return entryKey
  }
  const mine = (owner, entryKey) => entries.get(entryKey)?.owner === owner && entries.get(entryKey).state !== TOKENS.entry.deleted
  const opened = (entryKey) => {
    const { value, agentId } = entries.get(entryKey)
    return { ok: true, entryKey, value, ...(agentId === undefined ? {} : { agentId }) }
  }
  async function answer(owner, { entryKey, values: held = [], create = false }) {
    if (failing === TOKENS.fail.reject) { failing = undefined; throw failure() }
    if (failing === TOKENS.fail.refuse) { failing = undefined; return refusal(TOKENS.open.failed) }
    const key = entryKey ?? [...entries.keys()].find((k) => mine(owner, k) && held.includes(entries.get(k).value))
    const entry = entries.get(key)
    if (mine(owner, key)) {
      if (entry.state === TOKENS.entry.disabled) return refusal(TOKENS.open.disabled)
      if (!held.includes(entry.value)) { calls.renewed.push(key); entry.value = newValue() }
      return opened(key)
    }
    if (entry !== undefined && entry.state !== TOKENS.entry.deleted) return refusal(TOKENS.open.notOwned)
    if (!create) return refusal(TOKENS.open.deleted)
    calls.created.push(owner)
    return opened(add(owner))
  }
  const tokens = {
    apiVersion, calls, online,
    open(owner, request) {
      calls.opened.push({ owner, ...request })
      if (failing === TOKENS.fail.throws) { failing = undefined; throw failure() }
      return answer(owner, request)
    },
    state(owner, entryKey) {
      calls.states.push(entryKey)
      if (!mine(owner, entryKey)) return { state: TOKENS.entry.deleted, online: false }
      const { state } = entries.get(entryKey)
      return { state, online: state === TOKENS.entry.enabled && tokens.online }
    },
    /** An entry `owner` was given earlier; its value is `valueOf(key)`. */
    seed: (owner) => add(owner),
    valueOf: (entryKey) => entries.get(entryKey)?.value,
    setState(entryKey, state) { entries.get(entryKey).state = state },
    pair(entryKey, agentId) { entries.get(entryKey).agentId = agentId },
    failNext(how) { failing = how },
    /** Every value handed out so far. */
    values: () => [...values],
  }
  return tokens
}

/**
 * The settings-page service members routes.js reads (its JSDoc) that a case does not script: no
 * notice, the user's plugins loaded, no word on the connection, and `launch()` with no requested Fishball port and no
 * ready child. A stand-in spreads these first and adds its own members.
 */
export const instanceServiceDefaults = () => ({ notice: () => null, withoutPlugins: () => false, linked: () => undefined, launch: () => ({ ...NO_PORT }) })

const grant = (payload) => ({ kind: GRANT, payload })

/**
 * The child DSH's credential store as `ctx.credentials`: one reference table and one record table.
 * `failWrite` (also settable later) makes a record write throw (an unwritable store). `hold(place,
 * value)` plants the parent's value where a child may hold one (HOLDS). `coreSaves()` leaves a child
 * as an earlier version did: the value in the saved record alone. `wipe()` is a reinstall: the child
 * home, and with it its store, is gone. `calls.written` lists the records written.
 */
export function fakeChildCredentials({ failWrite = false } = {}) {
  const refs = new Map()
  const records = new Map()
  const calls = { read: [], resolve: [], written: [], other: [] }
  const other = (name) => async () => { calls.other.push(name) }
  const store = {
    calls, refs, records, failWrite,
    describe: other('describe'),
    describeRecord: other('describeRecord'),
    set: other('set'),
    unset: other('unset'),
    deleteRecord: other('deleteRecord'),
    listRecords: other('listRecords'),
    async resolve(name) { calls.resolve.push(String(name)); const value = refs.get(String(name)); return value === undefined ? undefined : { value, source: 'file' } },
    async readRecord(key) { calls.read.push(String(key)); return records.get(String(key)) },
    /** DSH's own rule: the mutator's `undefined` writes nothing. */
    async modifyRecord(key, mutate) {
      const next = await mutate(records.get(String(key)))
      if (next === undefined) return
      if (store.failWrite) throw new Error(FAKE.readOnly)
      calls.written.push([String(key), next])
      records.set(String(key), next)
    },
    hold(place, value) {
      if (place === HOLDS.reference) refs.set(HOSTED_IMPORT.credentialRef, value)
      if (place === HOLDS.saved) records.set(HOSTED_IMPORT.savedRecord, grant({ token: value }))
      if (place === HOLDS.binding) records.set(HOSTED_IMPORT.bindingRecord, grant({ url: '', entryKey: '', value }))
    },
    /** The binding in force, or undefined. */
    binding: () => records.get(HOSTED_IMPORT.bindingRecord)?.payload,
    coreSaves() {
      const held = store.binding()
      if (held === undefined) return
      store.hold(HOLDS.saved, held.value)
      records.delete(HOSTED_IMPORT.bindingRecord)
    },
    wipe() { refs.clear(); records.clear() },
  }
  return store
}

/** The three places a child may hold the parent's value. */
export const HOLDS = Object.freeze({ binding: 'binding', saved: 'saved', reference: 'reference' })

/** The name under which a version before 1.5.0 kept its readable copy of an entry's value in the main DSH. */
export const hostCopyName = (entryKey) => HOSTED_IMPORT.hostCopyPrefix + createHash('sha256').update(entryKey).digest('hex')

/**
 * The main DSH's `ctx.credentials`, holding a copy for each of `entryKeys`. `failing` lists the
 * entries whose copy cannot be deleted; `deleted` lists each delete tried, by record name.
 */
export function fakeHostCredentials(entryKeys = [], { failing = [] } = {}) {
  const records = new Map(entryKeys.map((key) => [hostCopyName(key), grant({ value: FAKE.hostCopy + key })]))
  const refused = new Set(failing.map(hostCopyName))
  const deleted = []
  return {
    records, deleted, refused,
    async readRecord(name) { return records.get(String(name)) },
    async deleteRecord(name) {
      deleted.push(String(name))
      if (refused.has(String(name))) throw Object.assign(new Error(FAKE.readOnly), { code: FAKE.readOnlyCode })
      records.delete(String(name))
    },
  }
}

/** One additional target's three credentials as Fishball stores them: reference value, token record, grant record. */
const plantedOf = (entry) => [entry.value, grant({ origin: entry.origin, value: entry.value }), grant({ origin: entry.origin, accessToken: entry.value })]

/** MULTI-2: plant the additional targets' credentials in a child store. */
export function seedExtraCredentials(credentials) {
  for (const entry of EXTRA_CREDENTIALS) {
    const [value, token, connect] = plantedOf(entry)
    credentials.refs.set(entry.ref, value)
    credentials.records.set(entry.tokenRecord, token)
    credentials.records.set(entry.grantRecord, connect)
  }
}
/** The additional targets' credentials as a store holds them now, in plantedExtraCredentials' shape. */
export const extraCredentialsOf = (credentials) => EXTRA_CREDENTIALS.map((entry) => [credentials.refs.get(entry.ref), credentials.records.get(entry.tokenRecord), credentials.records.get(entry.grantRecord)])
/** The additional targets' credentials exactly as planted. */
export const plantedExtraCredentials = () => EXTRA_CREDENTIALS.map(plantedOf)
/** Whether every additional target's value is still where it was planted. */
export const extraCredentialsKept = (credentials) => EXTRA_CREDENTIALS.every((entry) => credentials.refs.get(entry.ref) === entry.value
  && credentials.records.get(entry.tokenRecord)?.payload?.value === entry.value
  && credentials.records.get(entry.grantRecord)?.payload?.accessToken === entry.value)

/**
 * One in-memory wire with a host end and a child end, delivered asynchronously like a socket, with
 * every frame recorded per direction (`frames.toChild`, `frames.toHost`). `lose()` closes both ends.
 */
export function memoryWire() {
  const handlers = { host: { message: new Set(), close: new Set() }, child: { message: new Set(), close: new Set() } }
  const frames = { toChild: [], toHost: [] }
  let open = true
  const end = (self, other, log) => ({
    send(text) {
      if (!open) throw new Error(FAKE.wireClosed)
      frames[log].push(text)
      queueMicrotask(() => { if (open) for (const fn of [...handlers[other].message]) fn(text) })
    },
    onMessage(fn) { handlers[self].message.add(fn); return () => handlers[self].message.delete(fn) },
    onClose(fn) { handlers[self].close.add(fn); return () => handlers[self].close.delete(fn) },
  })
  return {
    host: end('host', 'child', 'toChild'),
    child: end('child', 'host', 'toHost'),
    frames,
    get open() { return open },
    lose() { if (!open) return; open = false; for (const side of ['host', 'child']) for (const fn of [...handlers[side].close]) fn() },
  }
}

/** The child lifecycle states the fake moves through (K3 ChildStatus), and those in which a child is attached. */
const LIFECYCLE = Object.freeze({ ready: 'ready', failed: 'failed', starting: 'starting', attached: Object.freeze(['starting', 'ready', 'stopping']) })

/**
 * The child lifecycle as the locator takes it: `retry` restarts a failed child only (K3), `set`
 * drives a transition; `origin()` is the child's own `http://127.0.0.1:<port>` while ready.
 * `generation()` is the attached launch's id, a new one for each start on the same port, or undefined with
 * none attached. As in the real host a child is attached a little before and after it is `ready`.
 * `initial` is the first status (default ready).
 */
export function fakeLifecycle({ initial = { state: LIFECYCLE.ready, code: null }, port }) {
  let status = { ...initial }
  let launches = 1
  const listeners = new Set()
  const calls = { retry: 0 }
  const attached = () => LIFECYCLE.attached.includes(status.state)
  const set = (next) => {
    if (next.state === LIFECYCLE.starting || (next.state === LIFECYCLE.ready && !attached())) launches += 1
    status = { ...next }
    for (const fn of [...listeners]) fn()
  }
  return {
    calls,
    status: () => ({ ...status }),
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    async retry() {
      calls.retry += 1
      if (status.state === LIFECYCLE.failed) set({ state: LIFECYCLE.starting, code: null })
    },
    set,
    origin: () => (status.state === LIFECYCLE.ready ? `http://127.0.0.1:${port}` : undefined),
    generation: () => (attached() ? FAKE.launch + launches : undefined),
  }
}
