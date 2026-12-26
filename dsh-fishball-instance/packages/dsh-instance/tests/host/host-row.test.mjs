/**
 * The host row (host.js apply) over a fake row context and a fake runtime (row-world.mjs): the real
 * hosted record on disk, the real hosted-token rules, locator, routes and credential client.
 * Requirements: README ("The child", "The hosted token", "Settings page"); R-FIX-INSTANCE F01
 * (MULTI-2 supersedes its remote matrix: the launched handoff is always the actual parent), F05
 * (a reload never loses the successor's entry), F07 (off/on during the start), F08 (no hosted
 * record through an aliased main home); K3 ChildStatus (PROFILE_INCOMPATIBLE names the bundle; no
 * fishball-off, Q4). Waits poll their condition with no deadline.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { textOf } from '@dsh-instance/test-helpers/json'
import { leakHits } from '@dsh-instance/test-helpers/scratch'
import { drain } from '@dsh-instance/test-helpers/wait'
import { HOLDS, fakeHostCredentials } from '../support/fakes.mjs'
import { CONNECTOR_MCP, FIXTURE, IMPORT, K3, RECONNECT, RECORD, ROUTE, ROW, TARGET } from './constants.mjs'
import { homeOf, load, recordFile } from './worlds.mjs'
import { rowWorld } from './row-world.mjs'

const entry = (n) => FIXTURE.entryPrefix + n
const PARENT = FIXTURE.hostOrigin + CONNECTOR_MCP
const recordOnDisk = (home) => JSON.parse(fs.readFileSync(path.join(home, RECORD.dir, RECORD.file), 'utf8'))
const traces = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => [RECORD.dir, RECORD.file].includes(path.basename(f)))

eachSdk((sdk) => {
  /** A row applied on a canonical home, appReady fired, ready with its first binding done. */
  async function readyRow(t, options = {}) {
    const { home } = homeOf(t, 'canonical')
    const w = await rowWorld(t, sdk, { home, ...options })
    await w.apply()
    w.fireReady()
    await w.until(() => w.status().state === K3.state.ready && w.ctl.credentials.calls.written.length === 1)
    return { w, home }
  }

  caseTest(sdk, 'HOST-UC-01', 'E1', 'a blocked start reports {state: failed, code: PROFILE_INCOMPATIBLE, plugin: <the bundle>} through the locator', async (t) => {
    const { home } = homeOf(t, 'canonical')
    const w = await rowWorld(t, sdk, { home })
    w.ctl.failNext = Object.assign(new Error('Enabled bundles cannot load'), { code: K3.code.incompatible, plugin: FIXTURE.bundle })
    await w.apply()
    w.fireReady()
    await w.until(() => w.status().state === K3.state.failed)
    assert.deepEqual(w.status(), { state: K3.state.failed, code: K3.code.incompatible, plugin: FIXTURE.bundle })
  })
  caseTest(sdk, 'HOST-ST-01', 8, 'the instance never reports fishball-off (Q4): not in its code vocabulary, not through the locator', async (t) => {
    const { INSTANCE_CODES } = await load(sdk, 'constants')
    assert.equal(INSTANCE_CODES.includes(K3.withdrawnCode), false)
    const { w } = await readyRow(t)
    assert.notEqual(w.status().code, K3.withdrawnCode)
  })
  caseTest(sdk, 'ROUTES', 'status row', "the row's own GET status answers {state, code, detail, notice, busy, launch} (busy false with no Fishball plugin change)", async (t) => {
    const { w } = await readyRow(t)
    const out = await w.call('GET', ROUTE.status)
    assert.deepEqual(Object.keys(out.json).sort(), [...ROUTE.statusKeys].sort())
    assert.deepEqual([out.json.state, out.json.busy], [K3.state.ready, false])
    const retry = await w.call('POST', ROUTE.retry, { body: {} })
    assert.deepEqual(Object.keys(retry.json).sort(), [...ROUTE.statusKeys].sort())
  })

  // ============================================================ F01 under MULTI-2: the parent handoff, whatever a leftover field says
  caseTest(sdk, 'RFI-F01', 'remote, cleared (MULTI-2)', 'a leftover remote targetUrl field cleared live → parent launch, one first binding; Reconnect rebinds the same entry', async (t) => {
    const { w } = await readyRow(t, { extraTarget: FIXTURE.remote })
    assert.deepEqual(w.ctl.launches.map((l) => l.child?.[ROW.extraTarget]), [PARENT])
    w.setField(ROW.extraTarget, FIXTURE.blank)
    assert.deepEqual(await w.locator().reconnect(), { ok: true, outcome: RECONNECT.rebound })
    assert.equal(w.tokens.calls.created.length, 1)
    assert.equal(w.locator().agentEntry(), entry(1))
    assert.deepEqual(w.locator().targetStatus(), TARGET.connected)
  })
  caseTest(sdk, 'RFI-F01', 'local, set remote', 'a leftover remote field set live → no restart; Reconnect rebinds the parent entry and replaces nothing', async (t) => {
    const { w } = await readyRow(t)
    w.setField(ROW.extraTarget, FIXTURE.remote)
    assert.equal(w.ctl.calls.start, 1)
    assert.deepEqual(await w.locator().reconnect(), { ok: true, outcome: RECONNECT.rebound })
    assert.equal(w.tokens.calls.created.length, 1)
    assert.equal(w.locator().agentEntry(), entry(1))
    assert.deepEqual(w.locator().targetStatus(), TARGET.connected)
    w.tokens.setState(entry(1), K3.entry.disabled)
    assert.deepEqual(w.locator().targetStatus(), TARGET.revoked)
  })
  caseTest(sdk, 'RFI-F01', 'next start (MULTI-2)', 'off/on after a leftover remote field still launches and reconnects the actual parent', async (t) => {
    const { w } = await readyRow(t)
    w.setField(ROW.extraTarget, FIXTURE.remote)
    w.setField(ROW.enabled, false)
    await w.until(() => w.status().state === K3.state.disabled)
    w.setField(ROW.enabled, true)
    await w.until(() => w.status().state === K3.state.ready && w.ctl.launches.length === 2)
    assert.equal(w.ctl.launches[1].child?.[ROW.extraTarget], PARENT)
    const created = w.tokens.calls.created.length
    assert.deepEqual(await w.locator().reconnect(), { ok: true, outcome: RECONNECT.rebound })
    assert.equal(w.tokens.calls.created.length, created)
    assert.deepEqual(w.locator().targetStatus(), TARGET.connected)
  })
  caseTest(sdk, 'RFI-F01', 'before launch (MULTI-2)', 'before appReady a leftover remote field never stands in for the absent parent entry: no start, target-unset', async (t) => {
    const { home } = homeOf(t, 'canonical')
    const w = await rowWorld(t, sdk, { home, extraTarget: FIXTURE.remote })
    await w.apply()
    // The row opens its hosted record asynchronously; the file appears once it has.
    await w.until(() => fs.existsSync(path.join(home, RECORD.dir, RECORD.file)))
    await drain()
    assert.equal(w.ctl.calls.start, 0)
    assert.deepEqual(w.locator().targetStatus(), TARGET.unset)
    w.setField(ROW.extraTarget, FIXTURE.blank)
    assert.deepEqual(w.locator().targetStatus(), TARGET.unset)
  })
  for (const [part, launched, now] of [['first start local → remote', FIXTURE.blank, FIXTURE.remote], ['first start remote → blank (MULTI-2 extra field ignored)', FIXTURE.remote, FIXTURE.blank]]) {
    caseTest(sdk, 'RFI-F01', part, 'the leftover field changes between the launch and the first-start binding: one parent binding, one entry', async (t) => {
      const { home } = homeOf(t, 'canonical')
      const w = await rowWorld(t, sdk, { home, extraTarget: launched, holdStarts: 1 })
      await w.apply()
      w.fireReady()
      await w.until(() => w.ctl.launches.length === 1)
      w.setField(ROW.extraTarget, now)
      w.ctl.startGate.open()
      await w.until(() => w.status().state === K3.state.ready && w.ctl.credentials.calls.written.length >= 1)
      await drain()
      assert.equal(w.ctl.credentials.calls.written.length, 1)
      assert.equal(w.ctl.credentials.binding().url, PARENT)
      assert.equal(w.tokens.calls.created.length, 1)
      assert.equal(w.ctl.launches[0].child?.[ROW.extraTarget], PARENT)
    })
  }

  // ============================================================ F05: a reload keeps the successor's entry
  caseTest(sdk, 'RFI-F05', 'reload', "a host-row reload while the predecessor's Reconnect record write is pending: hosted.json ends with the successor's entry", async (t) => {
    const { w, home } = await readyRow(t)
    const a = w.current
    await w.until(() => fs.existsSync(path.join(home, RECORD.dir, RECORD.file)) && recordOnDisk(home).entries.length === 1)
    w.tokens.setState(entry(1), K3.entry.deleted)
    const held = w.holdRecordWrite()
    const predecessor = w.locator(a).reconnect()
    await held
    const disposed = w.dispose(a)
    const b = await w.apply()
    w.fireReady()
    w.releaseRecord()
    await disposed
    await predecessor
    await w.until(() => w.status(b).state === K3.state.ready)
    await w.until(() => w.locator(b).agentEntry() === entry(2))
    await w.until(() => w.ctl.credentials.binding().entryKey === entry(2))
    assert.deepEqual(await w.locator(b).reconnect(), { ok: true, outcome: RECONNECT.rebound })
    await drain()
    assert.equal(w.tokens.calls.created.length, 2, 'the successor replaced a live entry')
    assert.deepEqual(recordOnDisk(home).entries, [entry(2)])
  })

  // ============================================================ F07: off/on during the appReady start
  caseTest(sdk, 'RFI-F07', 'off-on', 'off while the appReady start runs stops it at once; on again before its cleanup ends → a second start, ready', async (t) => {
    const { home } = homeOf(t, 'canonical')
    const w = await rowWorld(t, sdk, { home, holdStarts: 1 })
    await w.apply()
    w.fireReady()
    await w.until(() => w.ctl.calls.start === 1)
    w.setField(ROW.enabled, false)
    await w.until(() => w.ctl.calls.stop + w.ctl.calls.shutdown + w.ctl.calls.parentExit > 0)
    w.setField(ROW.enabled, true)
    await drain()
    w.ctl.cleanupGate.open()
    await w.until(() => w.status().state === K3.state.ready && w.ctl.calls.start >= 2)
    assert.equal(w.status().state, K3.state.ready)
  })

  // ============================================================ F08: no hosted record through an aliased main home
  for (const kind of ['alias', 'ancestor']) for (const enabled of [true, false]) {
    caseTest(sdk, 'RFI-F08', `${kind}, enabled ${enabled}`, `main home ${kind === 'alias' ? 'is a symlink' : 'under a symlinked ancestor'} (enabled ${enabled}): no hosted.json or fishball folder anywhere; warn with INVALID_MAIN_HOME; Reconnect not-ready`, async (t) => {
      const { home, base } = homeOf(t, kind)
      const w = await rowWorld(t, sdk, { home, enabled })
      await w.apply()
      w.fireReady()
      await w.until(() => w.recordWarns().length > 0)
      assert.deepEqual(await w.locator().reconnect(), { ok: false, code: K3.refusal.notReady })
      assert.deepEqual(traces(base), [])
      assert.deepEqual(w.tokens.calls.created, [])
      assert.deepEqual(w.recordWarns(), [[ROW.recordWarn, ROW.invalidHome]])
    })
  }
  caseTest(sdk, 'RFI-F08', 'fishball link', '<home>/fishball is a symlink to an outside folder: nothing written there; warn with UNSAFE_DIRECTORY; Reconnect not-ready', async (t) => {
    const { home, base } = homeOf(t, 'canonical')
    const outside = path.join(base, 'outside')
    fs.mkdirSync(outside)
    fs.symlinkSync(outside, path.join(home, RECORD.dir))
    const w = await rowWorld(t, sdk, { home })
    await w.apply()
    w.fireReady()
    await w.until(() => w.recordWarns().length > 0)
    assert.deepEqual(await w.locator().reconnect(), { ok: false, code: K3.refusal.notReady })
    assert.deepEqual(fs.readdirSync(outside), [])
    assert.deepEqual(w.recordWarns(), [[ROW.recordWarn, ROW.unsafeDirectory]])
  })
  caseTest(sdk, 'RFI-F08', 'canonical', 'a canonical main home keeps working: hosted.json is created under <home>/fishball, no record warn', async (t) => {
    const { w, home } = await readyRow(t)
    await w.until(() => fs.existsSync(path.join(home, RECORD.dir, RECORD.file)))
    assert.deepEqual(w.recordWarns(), [])
  })

  // ============================================================ HOST-EP-04: no usable connector
  for (const [part, apiVersion] of [['none', false], ['apiVersion 1', K3.olderTokensApiVersion]]) {
    caseTest(sdk, 'HOST-EP-04', part, `${part === 'none' ? 'no connector' : 'a connector of apiVersion 1'}: the child launches with an empty target URL and entry key, ready and target-unset; Reconnect connector-missing; nothing opened or bound`, async (t) => {
      const { home } = homeOf(t, 'canonical')
      const w = await rowWorld(t, sdk, { home, apiVersion })
      await w.apply()
      w.fireReady()
      await w.until(() => w.status().state === K3.state.ready)
      assert.deepEqual(w.ctl.launches.map((l) => l.child), [{ [IMPORT.targetField]: '', [IMPORT.entryField]: '' }])
      assert.deepEqual(await w.locator().reconnect(), { ok: false, code: K3.refusal.connectorMissing })
      assert.deepEqual(w.locator().targetStatus(), TARGET.unset)
      assert.deepEqual([w.tokens?.calls.opened ?? [], w.ctl.credentials.calls.written], [[], []])
    })
  }

  // ============================================================ HOST-UC-07: the row over an older version's files
  caseTest(sdk, 'HOST-UC-07', 'row', "the first start over a 1.4.0 hosted.json: the newest entry is bound with its value, this DSH's own copies are deleted, no log line has a value", async (t) => {
    const { home } = homeOf(t, 'canonical')
    const hostCredentials = fakeHostCredentials([entry(1), entry(2)])
    const w = await rowWorld(t, sdk, { home, hostCredentials })
    const keys = [w.tokens.seed(FIXTURE.recordId), w.tokens.seed(FIXTURE.recordId)]
    w.ctl.credentials.hold(HOLDS.saved, w.tokens.valueOf(entry(2)))
    fs.writeFileSync(recordFile(home), JSON.stringify({ format: RECORD.format, instanceId: FIXTURE.recordId, entries: keys, runtime: FIXTURE.runtimeId, succession: entry(1) }), { mode: RECORD.mode })
    await w.apply()
    w.fireReady()
    await w.until(() => w.ctl.credentials.binding() !== undefined)
    assert.deepEqual(w.ctl.credentials.binding(), { url: PARENT, entryKey: entry(2), value: w.tokens.valueOf(entry(2)) })
    assert.deepEqual([w.tokens.calls.created, w.tokens.calls.renewed], [[], []])
    assert.equal(hostCredentials.records.size, 0)
    assert.deepEqual(leakHits(w.tokens.values(), { places: { log: textOf(w.logs) } }), [])
  })
})
