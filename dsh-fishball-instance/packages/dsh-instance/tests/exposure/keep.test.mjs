/**
 * The host keeps every report for the next launch (README "Fishball port and Exposed URL"): a
 * `{op: 'report', exposedUrl}` on the `child-exposure` channel is always answered `{ok: true}` and
 * kept as `{exposedUrl, name}`; an invalid URL counts as unset (null). The URL is core's Quick access URL: any
 * http(s) URL without a user or password, a query allowed (PLAN.md I2). The Fishball port is
 * the instance's own setting (childPort), so a stray `port` an older child reports is ignored. The
 * runtime keeps it privately in <home>/fishball/runtime/exposure.json `{format: 1, exposedUrl}`.
 *
 * | Case | Technique | Input | Expected |
 * |---|---|---|---|
 * | XK-DT-01 ×6 | EP (URL valid) | https / https with port and path / ?token= query / http off loopback / loopback http / null | {ok: true}; kept as sent |
 * | XK-DT-02 ×2 | EP (stray port) | a valid port 47123 / an invalid port 65536 beside an https URL | {ok: true}; kept {exposedUrl} only |
 * | XK-DT-03 ×5 | EP (URL invalid) | ftp / relative / user / user:password / not text | {ok: true}; kept {exposedUrl: null} |
 * | XK-DT-04 | EP (name) | text / absent (an older child) / blank / not text | {ok: true}; kept as spelled, else null |
 * | XK-ST-05 | ST | a valid report, then a newer one | the newer one is kept last |
 * | XK-EP-06 | EP (persistence) | an older file without a name | reads as {exposedUrl, name: null} |
 * | XK-EP-06 | EP (persistence) | the runtime keeps two exposures in turn | exposure.json is private and holds the latest {format: 1, exposedUrl} |
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { modeOf } from '@dsh-instance/test-helpers/scratch'
import { MODULE } from '../support/constants.mjs'
import { importInstance } from '../support/instance.mjs'
import { CHANNEL, KEPT, NAMES, PORT, URLS } from './constants.mjs'
import { ask, homeOf, hostWorld } from './world.mjs'

const exposure = (exposedUrl, name = null) => ({ exposedUrl, name })
/** [case id, part, reported, kept]. */
const REPORTS = Object.freeze([
  ...[URLS.plain, URLS.withPort, URLS.token, URLS.httpPort, URLS.loopback[0], null].map((url) => ['XK-DT-01', 'URL ' + url, exposure(url), exposure(url)]),
  ...[PORT.fixed, PORT.aboveMax]
    .map((port) => ['XK-DT-02', 'stray port ' + port, { port, ...exposure(URLS.plain) }, exposure(URLS.plain)]),
  ...NAMES.kept.map((name) => ['XK-DT-04', 'name ' + JSON.stringify(name), exposure(null, name), exposure(null, name)]),
  ...NAMES.refused.map((name) => ['XK-DT-04', 'name ' + JSON.stringify(name), exposure(URLS.plain, name), exposure(URLS.plain)]),
  ...Object.entries(URLS.refused).map(([kind, url]) => ['XK-DT-03', 'URL ' + kind, exposure(url), exposure(null)]),
])
/** One report on the ready host's newest wire, played from the child's end. */
const reportOn = (host, value) => ask(host.wire().child, { op: CHANNEL.op.report, ...value })

eachSdk((sdk) => {
  for (const [id, part, reported, kept] of REPORTS) {
    caseTest(sdk, id, part, `report ${JSON.stringify(reported)} → {ok: true}, kept ${JSON.stringify(kept)}`, async (t) => {
      const host = await hostWorld(t, sdk)
      assert.deepEqual(await reportOn(host, reported), CHANNEL.ok)
      assert.deepEqual(host.ctl.saved, [kept])
    })
  }

  caseTest(sdk, 'XK-ST-05', 'newer report', 'a newer report is kept after the earlier one', async (t) => {
    const host = await hostWorld(t, sdk)
    const values = [exposure(URLS.plain), exposure(null)]
    for (const value of values) assert.deepEqual(await reportOn(host, value), CHANNEL.ok)
    assert.deepEqual(host.ctl.saved, values)
  })

  caseTest(sdk, 'XK-EP-06', 'exposure.json', 'the runtime keeps the latest exposure privately in <home>/fishball/runtime/exposure.json {format: 1, exposedUrl}', async (t) => {
    const home = homeOf(t)
    // A report only comes from a running child, so its runtime root exists (laid out as a start does).
    const { prepareLayout } = await importInstance(sdk, MODULE.files)
    await prepareLayout(home)
    const { createNativeRuntime } = await importInstance(sdk, MODULE.runtime)
    const runtime = createNativeRuntime({ mainHome: home })
    const file = path.join(home, ...KEPT.dirs, KEPT.file)
    for (const value of [exposure(URLS.withPort, NAMES.kept[0]), exposure(null)]) {
      await runtime.saveExposure(value)
      // The name is not kept: a launch does not need it, and the child reports it again.
      assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { format: KEPT.format, exposedUrl: value.exposedUrl })
      assert.equal(modeOf(file), KEPT.mode)
    }
  })

  caseTest(sdk, 'XK-EP-06', 'read back', 'an exposure.json with or without a name, or a stray port, reads as {exposedUrl, name}; an unreadable one as neither', async (t) => {
    const { readExposure } = await importInstance(sdk, path.join('src', 'native-runtime', 'exposure.js'))
    const root = homeOf(t)
    const file = path.join(root, KEPT.file)
    for (const [kept, read] of [
      [{ exposedUrl: URLS.plain, port: PORT.fixed }, exposure(URLS.plain)],
      [exposure(URLS.plain, NAMES.kept[0]), exposure(URLS.plain, NAMES.kept[0])],
      [{ exposedUrl: URLS.refused.user, name: NAMES.refused.at(-1) }, exposure(null)],
    ]) {
      fs.writeFileSync(file, JSON.stringify({ format: KEPT.format, ...kept }), { mode: KEPT.mode })
      assert.deepEqual(await readExposure(root), read, JSON.stringify(kept))
    }
    fs.writeFileSync(file, '{', { mode: KEPT.mode })
    assert.deepEqual(await readExposure(root), exposure(null))
  })
})
