/**
 * The host area's own stand-ins, beside the shared ones (../support/fakes.mjs): the hosted record in
 * memory (hosted-record.js JSDoc), a K3 ProviderSync member, a route module's context over DSH's
 * Fetch registry and a scripted credential client. Each is written from its contract, never from
 * the implementation, and records what it was asked.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fetchRegistry } from '@dsh-instance/test-helpers/routes'
import { CHANNEL_UNAVAILABLE, FIXTURE, K3, PNPM } from './constants.mjs'

/**
 * The hosted record in memory, as openHostedRecord's contract says: the instance's id, the entry's
 * key (the newest of `entries`) and `earlier()`, the list the file held when it was opened.
 * `written` lists every key written; while `failing` is true a write rejects and changes nothing;
 * `seed(key)` adds an entry of an earlier run.
 */
export function memoryRecord(entries = []) {
  const earlier = [...entries]
  const written = []
  let current = earlier.at(-1)
  return {
    instanceId: FIXTURE.instanceId,
    written, failing: false,
    entryKey: () => current,
    earlier: () => earlier,
    async setEntry(key) {
      if (this.failing) throw Object.assign(new Error(FIXTURE.writeFailure), { code: FIXTURE.writeFailure })
      written.push(key)
      current = key
    },
    seed(key) { earlier.push(key); current = key },
  }
}

/**
 * A pnpm executable in `dir` that records each run's arguments (one line per run) and exits 0, as a
 * successful pnpm run does; it changes no file. `calls()` lists the recorded runs.
 */
export function fakePnpm(dir) {
  const log = path.join(dir, PNPM.log)
  const command = path.join(dir, PNPM.command)
  fs.writeFileSync(command, `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(log)}\n`, { mode: 0o755 })
  return { command, calls: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : []) }
}

/** A fake K3 ProviderSync member; the locator passes it through. */
export function fakeProviderSync() {
  return {
    status: () => ({ state: 'ready', instanceId: FIXTURE.instanceId }),
    async check() { return { ok: true, result: { checkId: 'fbtest-check', missing: [], notOffered: [], present: 0 } } },
    async add() { return { ok: true, result: { items: [] } } },
  }
}

/** A route module's ctx over DSH's Fetch registry stand-in, with the members a route module touches. */
export function routeContext() {
  const { routes, fetch } = fetchRegistry()
  const ctx = {
    connection: { fetch },
    effect(fn) { return fn() },
    on: () => () => {},
    logger: () => ({ debug() {}, info() {}, warn() {}, error() {} }),
    get: () => undefined,
  }
  return { ctx, routes }
}

/**
 * A scripted credential client (credential.js client contract: `recoverHosted() → {values}`,
 * `bindHosted(binding) → {ok:true} | {ok:false, code}`, each rejecting
 * CREDENTIAL_CHANNEL_UNAVAILABLE when no answer comes). `answers` are the binding's answers in order
 * (ANSWER.none = no answer), then ok; `values` is what the child holds, and a binding it accepts
 * becomes that value; `recovers: false` never answers the recovery.
 */
export const ANSWER = Object.freeze({
  none: 'unanswered',
  ok: Object.freeze({ ok: true }),
  refused: Object.freeze({ ok: false, code: K3.refusal.unwritable }),
})
export function scriptedClient(answers = [], { values = [], recovers = true } = {}) {
  const queue = [...answers]
  const calls = { recovers: 0, bindings: [] }
  let held = [...values]
  const unavailable = () => Object.assign(new Error(CHANNEL_UNAVAILABLE), { code: CHANNEL_UNAVAILABLE })
  return {
    calls,
    async recoverHosted() {
      calls.recovers += 1
      if (!recovers) throw unavailable()
      return { values: [...held] }
    },
    async bindHosted(binding) {
      calls.bindings.push(binding)
      const answer = queue.length > 0 ? queue.shift() : ANSWER.ok
      if (answer === ANSWER.none) throw unavailable()
      if (answer.ok) held = [binding.value]
      return { ...answer }
    },
    close() {},
  }
}
