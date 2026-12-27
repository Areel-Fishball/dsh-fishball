/**
 * The host row (host.js apply) over a fake row context and a fake runtime (row-world.mjs): the real
 * hosted record on disk, the real hosted-token rules, locator, routes and credential client.
 * Requirements: README ("The child", "The hosted token", "Settings card", "Disable third-party plugins"); R-FIX-INSTANCE F01
 * (MULTI-2 supersedes its remote matrix: the launched handoff is always the actual parent), F05
 * (a reload never loses the successor's entry), F07 (off/on during the start), F08 (no hosted
 * record through an aliased main home); K3 ChildStatus (PROFILE_INCOMPATIBLE names the bundle; no
 * fishball-off, Q4). Waits poll their condition with no deadline.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { drain } from '@dsh-instance/test-helpers/wait'
import { CHANNEL } from '../exposure/constants.mjs'
import { ask } from '../exposure/world.mjs'
import { CONNECTOR_MCP, FIXTURE, K3, RECORD, ROUTE, ROW, TARGET } from './constants.mjs'
import { homeOf, load } from './worlds.mjs'
import { rowWorld } from './row-world.mjs'

/** A config field's value: a volatile one resolves to a live reference. */
const valueOf = (field) => (typeof field?.get === 'function' ? field.get() : field)
const entry = (n) => FIXTURE.entryPrefix + n
const PARENT = FIXTURE.hostOrigin + CONNECTOR_MCP
const recordOnDisk = (home) => JSON.parse(fs.readFileSync(path.join(home, RECORD.dir, RECORD.file), 'utf8'))
const traces = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => [RECORD.dir, RECORD.file].includes(path.basename(f)))

eachSdk((sdk) => {
  /** A row applied on a canonical home, appReady fired, ready with its first import done. */
  async function readyRow(t, options = {}) {
    const { home } = homeOf(t, 'canonical')
    const w = await rowWorld(t, sdk, { home, ...options })
    await w.apply()
    w.fireReady()
    await w.until(() => w.status().state === K3.state.ready && w.ctl.credentials.calls.set.length === 1)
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
  caseTest(sdk, 'HOST-DSH4-01', 'folders', "the start checks every folder of the main DSH's workspaces, which a workspace names through its environment (DSH 0.4)", async (t) => {
    const environments = { e1: { resources: [{ path: '/w/a' }, { path: '/w/b' }] }, e2: { resources: [{ path: '/w/c' }] } }
    const { w } = await readyRow(t, { workspaceRegistry: {
      list: () => [{ id: 'one', defaultEnvironmentId: 'e1' }, { id: 'two', defaultEnvironmentId: 'e2' }],
      environments: { require: (id) => environments[id] },
    } })
    assert.deepEqual(w.ctl.instances[0].options.mainWorkspaces, ['/w/a', '/w/b', '/w/c'])
  })
  caseTest(sdk, 'HOST-ST-01', 8, 'the instance never reports fishball-off (Q4): not in its code vocabulary, not through the locator', async (t) => {
    const { INSTANCE_CODES } = await load(sdk, 'constants')
    assert.equal(INSTANCE_CODES.includes(K3.withdrawnCode), false)
    const { w } = await readyRow(t)
    assert.notEqual(w.status().code, K3.withdrawnCode)
  })
  caseTest(sdk, 'ROUTES', 'status row', "the row's own GET status answers {state, code, detail, notice, withoutPlugins, linked, launch}, and so does POST restart", async (t) => {
    const { w } = await readyRow(t)
    const out = await w.call('GET', ROUTE.status)
    assert.deepEqual(Object.keys(out.json).sort(), [...ROUTE.statusKeys].sort())
    // The fake connector is an older one that cannot say whether the entry is paired: linked null.
    assert.deepEqual([out.json.state, out.json.withoutPlugins, out.json.linked], [K3.state.ready, false, null])
    const restarted = await w.call('POST', ROUTE.restart, { body: {} })
    assert.deepEqual(Object.keys(restarted.json).sort(), [...ROUTE.statusKeys].sort())
  })
  caseTest(sdk, 'ROUTES', 'status linked', "GET status says linked once the connector reports the child's entry paired and online", async (t) => {
    const { w } = await readyRow(t)
    let online = false
    w.tokens.hostedState = (instanceId, key) => ({ state: K3.entry.enabled, paired: key === entry(1), online })
    const linked = async () => (await w.call('GET', ROUTE.status)).json.linked
    assert.equal(await linked(), false)
    online = true
    assert.equal(await linked(), true)
  })

  // ============================================================ README "Disable third-party plugins": for one start only
  const restart = (w, body = {}) => w.call('POST', ROUTE.restart, { body })
  const saysWithout = async (w) => (await w.call('GET', ROUTE.status)).json.withoutPlugins
  const launchedWithout = (w) => w.ctl.launches.map((launch) => launch.withoutPlugins)
  for (const [part, next] of [
    ['restart', (w) => restart(w)],
    ["the child's own restart", (w) => ask(w.ctl.exposureWires.at(-1).child, { op: CHANNEL.op.restart, exposedUrl: '' })],
    ['off and on', async (w) => {
      w.setField(ROW.enabled, false)
      await w.until(() => w.status().state === K3.state.disabled)
      assert.equal(await saysWithout(w), false, 'an instance that is off')
      w.setField(ROW.enabled, true)
    }],
  ]) {
    caseTest(sdk, 'SAFE-ST-01', part, `ST ready → restart without the plugins → ${part}: only that one start leaves them out, and the status says so while it runs`, async (t) => {
      const { w } = await readyRow(t)
      assert.equal((await restart(w, { withoutPlugins: true })).json.withoutPlugins, true)
      assert.equal(await saysWithout(w), true)
      await next(w)
      await w.until(() => w.status().state === K3.state.ready && w.ctl.launches.length === 3)
      assert.deepEqual(launchedWithout(w), [false, true, false])
      assert.equal(await saysWithout(w), false)
    })
  }
  caseTest(sdk, 'SAFE-ST-02', 'starting, failed, Retry', 'ST a start without the plugins says so while starting, not once it failed; the locator\'s Retry then loads them again', async (t) => {
    const { w } = await readyRow(t)
    w.ctl.holdStarts = 1
    const answer = restart(w, { withoutPlugins: true })
    await w.until(() => w.ctl.launches.length === 2)
    assert.deepEqual([w.status().state, await saysWithout(w)], [K3.state.starting, true])
    w.ctl.startGate.open()
    assert.equal((await answer).json.withoutPlugins, true)

    w.ctl.failNext = Object.assign(new Error('fbtest'), { code: 'FBTEST' })
    const failed = (await restart(w, { withoutPlugins: true })).json
    assert.deepEqual([failed.state, failed.withoutPlugins], [K3.state.failed, false])
    await w.locator().retry()
    assert.equal(w.status().state, K3.state.ready)
    assert.deepEqual(launchedWithout(w), [false, true, true, false])
  })
  caseTest(sdk, 'SAFE-DT-01', 'switched off', 'a restart without the plugins of an instance that is off is refused and starts nothing', async (t) => {
    const { w } = await readyRow(t)
    w.setField(ROW.enabled, false)
    await w.until(() => w.status().state === K3.state.disabled)
    assert.equal((await restart(w, { withoutPlugins: true })).json.refused, ROUTE.disabled)
    assert.equal(w.ctl.launches.length, 1)
  })

  // ============================================================ the row's config schema
  caseTest(sdk, 'CONFIG-EP-01', 'stored relay URL', 'a remoteEmbedUrl an earlier version stored, valid or not, is ignored: the row\'s config resolves as without it', async () => {
    const { Config } = await load(sdk, 'host')
    const resolved = (stored) => { const { enabled, childPort } = Config(stored); return [valueOf(enabled), valueOf(childPort)] }
    const stored = { enabled: false, childPort: FIXTURE.busyLaunch.requestedPort }
    assert.deepEqual(resolved(stored), Object.values(stored))
    for (const remoteEmbedUrl of ['https://fb.example.com/', '', 42]) assert.deepEqual(resolved({ ...stored, remoteEmbedUrl }), Object.values(stored))
  })

  // ============================================================ F01 under MULTI-2: the parent handoff, whatever a leftover field says
  caseTest(sdk, 'RFI-F01', 'remote, cleared (MULTI-2)', 'a leftover remote targetUrl field cleared live → parent launch, one first import, no unsafe legacy replacement', async (t) => {
    const { w } = await readyRow(t, { extraTarget: FIXTURE.remote })
    assert.deepEqual(w.ctl.launches.map((l) => l.child?.[ROW.extraTarget]), [PARENT])
    w.setField(ROW.extraTarget, FIXTURE.blank)
    assert.equal((await w.locator().reconnect()).ok, false)
    assert.equal(w.tokens.calls.created.length, 1)
    assert.equal(w.locator().agentEntry(), entry(1))
    assert.deepEqual(w.locator().targetStatus(), TARGET.connected)
  })
  caseTest(sdk, 'RFI-F01', 'local, set remote', 'a leftover remote field set live → no restart; legacy Reconnect does not replace the parent entry', async (t) => {
    const { w } = await readyRow(t)
    w.setField(ROW.extraTarget, FIXTURE.remote)
    assert.equal(w.ctl.calls.start, 1)
    assert.equal((await w.locator().reconnect()).ok, false)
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
    assert.equal((await w.locator().reconnect()).ok, false)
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
    caseTest(sdk, 'RFI-F01', part, 'the leftover field changes between the launch and the first-start import: one parent import, one createHosted', async (t) => {
      const { home } = homeOf(t, 'canonical')
      const w = await rowWorld(t, sdk, { home, extraTarget: launched, holdStarts: 1 })
      await w.apply()
      w.fireReady()
      await w.until(() => w.ctl.launches.length === 1)
      w.setField(ROW.extraTarget, now)
      w.ctl.startGate.open()
      await w.until(() => w.status().state === K3.state.ready && w.ctl.credentials.calls.set.length >= 1)
      await drain()
      assert.equal(w.ctl.credentials.calls.set.length, 1)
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
    assert.equal((await w.locator(b).reconnect()).ok, false, 'a legacy connector cannot prove rebind')
    await drain()
    assert.equal(w.tokens.calls.created.length, 2, 'the successor replaced a live entry')
    assert.equal(recordOnDisk(home).entries.at(-1), entry(2))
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
})
