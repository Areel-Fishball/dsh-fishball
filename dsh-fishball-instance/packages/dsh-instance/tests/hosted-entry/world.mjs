/**
 * One instance's hosted-token logic on one SDK, over its real parts and the shared fakes
 * (../support/fakes.mjs):
 * the real hosted record on disk (src/host/hosted-record.js) under a scratch main home, the real
 * hosted-token rules (src/host/hosted.js createHostedToken), the real credential client and receiver
 * (src/native-runtime/credential.js) over an in-memory wire, and the real locator
 * (src/host/locator.js), whose Reconnect and Retry are the settings page's. The record handed to the
 * logic is the real one behind a thin guard that can make its writes fail (the disk refusing
 * hosted.json).
 */
import fs from 'node:fs'
import path from 'node:path'
import { cleanups, tempRoot } from '@dsh-instance/test-helpers/scratch'
import { credentialLink } from '../support/credential-link.mjs'
import { fakeChildCredentials, fakeHostCredentials, fakeLifecycle, fakeTokens } from '../support/fakes.mjs'
import { importInstance } from '../support/instance.mjs'
import { FIXTURE, RECORD } from './constants.mjs'

/**
 * Options: `tokens` (fakeTokens options; false = no connector), `older` (how many entries a 1.4.0
 * hosted.json lists, each with its copy in the main DSH; 0 = no file yet), `failing` (the entries
 * whose copy cannot be deleted).
 */
export async function entryWorld(t, sdk, { tokens: connector, older = 0, failing = [] } = {}) {
  const { createHostedToken } = await importInstance(sdk, 'src/host/hosted.js')
  const { openHostedRecord } = await importInstance(sdk, 'src/host/hosted-record.js')
  const { createChildLocator } = await importInstance(sdk, 'src/host/locator.js')
  const scope = cleanups(t)
  const home = tempRoot(scope, FIXTURE.tempPrefix)
  const dir = path.join(home, RECORD.dir)
  fs.mkdirSync(dir, { mode: 0o700 })
  const file = path.join(dir, RECORD.file)
  const tokens = connector === false ? undefined : fakeTokens({ fixture: FIXTURE, ...connector })
  const listed = Array.from({ length: older }, () => tokens.seed(FIXTURE.instanceId))
  if (older > 0) fs.writeFileSync(file, JSON.stringify({ format: RECORD.format, instanceId: FIXTURE.instanceId, entries: listed, ...RECORD.older }), { mode: RECORD.mode })
  const hostCredentials = fakeHostCredentials(listed, { failing })
  const credentials = fakeChildCredentials()
  const lifecycle = fakeLifecycle({ port: FIXTURE.childPort })
  const warnings = []
  let broken = false
  const link = await credentialLink(sdk, credentials, { timeoutMs: FIXTURE.clientTimeoutMs, targetUrl: () => FIXTURE.targetUrl })
  let record
  let hosted
  let locator
  /** A host-row start: the record reopened from its file and new hosted-token logic over it. */
  async function open() {
    record = await openHostedRecord(file)
    const guarded = {
      ...record,
      async setEntry(key) {
        if (broken) throw Object.assign(new Error(FIXTURE.writeFailure), { code: FIXTURE.writeFailure })
        return record.setEntry(key)
      },
    }
    hosted = createHostedToken({
      tokens: () => tokens, record: guarded, credentials: () => link.client, targetUrl: () => FIXTURE.targetUrl,
      credentialStore: hostCredentials, changed: () => {}, warn: (...args) => { warnings.push(args) },
    })
    locator = createChildLocator({ lifecycle, origin: lifecycle.origin, ticket: async () => '', hosted, providerSync: {} })
  }
  await open()
  // Close the logic (and wait for its steps) before the scratch home is removed.
  scope.defer(async () => { link.close(); await hosted.close() })
  const w = {
    tokens, credentials, hostCredentials, file, warnings, wires: link.wires,
    get hosted() { return hosted },
    get locator() { return locator },
    get instanceId() { return record.instanceId },
    breakWrites() { broken = true },
    mendWrites() { broken = false },
    /** A child start: a new wire (the old ends close), then the start step. */
    async start() { link.connect(); await hosted.firstStart() },
    /** A reinstall with the host DSH restarted: an empty child store, hosted.json as it is. */
    async reinstall() { credentials.wipe(); await w.restartHost() },
    /** A host-row restart: the logic closed, the record reopened from disk, then a start. */
    async restartHost() { await hosted.close(); await open(); await w.start() },
    reconnect: () => locator.reconnect(),
    retry: () => locator.retry(),
    fileText: () => fs.readFileSync(file, 'utf8'),
    onDisk: () => JSON.parse(w.fileText()),
    lastOpen: () => tokens.calls.opened.at(-1),
    created: () => tokens.calls.created.length,
    /** The bind frames the host sent, parsed. */
    bindings: link.bindings,
  }
  return w
}
