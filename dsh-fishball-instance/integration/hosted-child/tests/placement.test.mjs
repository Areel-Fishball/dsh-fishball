/**
 * Placement of the Fishball set in a real hosted child (README "The child", "Placement"; the I-PLACE
 * rows PLAT-DT-01, PLAT-DT-04, HOST-ST-01 rows 1 and 3, HOST-UC-06 post, HOST-UC-08 main 1 and A3,
 * HOST-EP-03 row 7, LITE-UC-03 hosted; HOST-UC-01 E2).
 *
 * The child's profile links fishball-core, its one Fishball bundle, last so its guards can reach earlier rows
 * (owner decision 2026-12-05). These tests run from a checkout, where it links the workspace's own folder and
 * those of core's packages (fishball-heartbeat, -shared, -taskboard) beside it, never as bundles; a packed
 * instance's own copy is integration/release's.
 *
 * One hosted setup per SDK; the cases run in order and later ones restart the same home. Changes to
 * the child profile are made while the host (and so the child) is down, as an owner's switch would be.
 * An incompatible member is a scratch copy of the sibling's core with an impossible engines.dsh,
 * reached through FISHBALL_REPO for one boot, because the linked core is this checkout itself.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { eachSdk } from '@dsh-instance/test-helpers/cases'
import { modeOf } from '@dsh-instance/test-helpers/scratch'
import { importSdk, runtimeOf } from '@dsh-instance/test-helpers/sdk'
import { siblingPackage } from '@dsh-instance/test-helpers/siblings'
import {
  CHILD, HTTP, INCOMPATIBLE, OVERLAY, SET, STATE, admitChild, blockedBy, disabledIds, graphIds, hostedWorld, incompatibleCoreRepo, insertedIds, perSdk, readJson, show,
} from '../support/hosted-child.mjs'

/** The checkout folder of each package the child links. */
const sourceOf = (name) => fs.realpathSync(siblingPackage('fishball', { [SET.core]: 'core', [SET.library]: 'shared' }[name] ?? name))
/** The child links core and its own packages to this checkout, and only core is a bundle or recorded. */
function assertLinks(child) {
  const deps = child.deps()
  for (const name of SET.linked) {
    const link = child.installed(name)
    assert.ok(fs.lstatSync(link).isSymbolicLink(), name + ' is not a link')
    assert.equal(fs.realpathSync(link), sourceOf(name))
    assert.equal(deps[name], 'link:' + sourceOf(name))
  }
  assert.deepEqual(Object.keys(deps).filter((name) => name.startsWith('fishball-')).sort(), [...SET.linked].sort())
  assert.deepEqual(child.record()[CHILD.record.key], [...SET.placed])
  for (const name of [...SET.linked.filter((n) => n !== SET.core), SET.retired, SET.withdrawn]) assert.equal(child.bundles().includes(name), false, name + ' is selected')
  for (const name of [SET.retired, SET.withdrawn, 'dsh-agent-connector']) assert.equal(fs.lstatSync(child.installed(name), { throwIfNoEntry: false }), undefined, name + ' is in the child')
}

/**
 * Leave the child as a checkout start of 1.4.0 did: real copies of each package in `vendor/` and
 * node_modules, declared from there, and the umbrella selected before core. Answers the copies' folders.
 */
function seedCopies(child) {
  const manifest = child.manifest()
  for (const name of [...SET.linked, SET.withdrawn]) {
    manifest.dependencies[name] = 'file:./vendor/' + name
    fs.rmSync(child.installed(name), { force: true })
    for (const dir of [CHILD.vendor, CHILD.nodeModules]) {
      const copy = path.join(child.profile, dir, name)
      if (name !== SET.withdrawn) fs.cpSync(sourceOf(name), copy, { recursive: true, filter: (file) => path.basename(file) !== CHILD.nodeModules })
      else {
        fs.mkdirSync(copy, { recursive: true })
        fs.writeFileSync(path.join(copy, CHILD.manifest), JSON.stringify({ name, version: '1.4.0' }))
      }
    }
  }
  manifest.dsh.profile.bundles = [...manifest.dsh.profile.bundles.filter((b) => b !== SET.core), SET.withdrawn, SET.core]
  fs.writeFileSync(child.manifestFile, JSON.stringify(manifest, null, 2))
}

eachSdk((sdk) => {
  const w = hostedWorld('hc-place')
  perSdk(sdk, 'placement', w, (row) => {
    const ready = async () => {
      const s = await w.start(sdk)
      assert.equal(s?.state, STATE.ready, 'precondition: the hosted child is ready; status ' + show(s))
      return w.child
    }
    const on = (name) => w.child.bundles().includes(name)
    const switchCoreOff = (child) => child.setBundles(child.bundles().filter((b) => b !== SET.core))
    const switchCoreOn = (child) => { if (!child.bundles().includes(SET.core)) child.setBundles([...child.bundles(), SET.core]) }

    // ============================================================== HOST-ST-01 rows 1-2, HOST-UC-08 main 1
    row('HOST-ST-01', 1, 'Stopped → host app ready → Starting, then (row 2) Running: ready with the origin set (Open Fishball admits to the child)', async () => {
      await ready()
      const child = await admitChild(w.host)
      assert.equal(child.status, HTTP.seeOther, 'the child refused the admission')
      assert.ok(child.cookie, 'the admission set no cookie')
      assert.notEqual(child.origin, w.host.origin, 'the admission URL is not the child\'s own origin')
    })
    row('HOST-UC-08', 'main 1', "the child's profile enables core after all other bundles", async () => {
      const child = await ready()
      const bundles = child.bundles()
      assert.deepEqual(bundles.slice(-SET.placed.length), [...SET.placed], show(bundles))
      assert.equal(bundles.includes(SET.retired), false, 'the retired fishball-ui is placed: ' + show(bundles))
    })
    row('HOST-UC-08', 'main 1', "the child's plugin list (DSH's own profile reader) lists every set member as an installed bundle, enabled", async () => {
      const child = await ready()
      const { readProfilePlugins } = await importSdk(sdk, '@deepseek-ai/dsh-app-boot')
      const { dependencies } = readProfilePlugins({ binName: 'dsh', profileDir: child.profile, installAnchor: path.join(runtimeOf(sdk), '@deepseek-ai', 'dsh', 'package.json') })
      for (const name of SET.placed) {
        const d = dependencies.find((x) => x.name === name)
        assert.ok(d?.bundle && d.enabled, name + ': ' + show(d))
      }
    })

    // ============================================================== PLAT-DT-01 rule 1
    row('PLAT-DT-01', 1, 'first placement: core and its own packages linked to the checkout; core alone on and recorded, last; no vendor/ folder', async () => {
      const child = await ready()
      assert.equal(child.record()?.format, CHILD.record.format, show(child.record()))
      assertLinks(child)
      assert.equal(child.bundles().at(-1), SET.core)
      assert.equal(fs.existsSync(path.join(child.profile, CHILD.vendor)), false)
    })
    row('PLAT-DT-01', 1, "the placement record is the owner's only (mode 0600)", async () => {
      const child = await ready()
      assert.ok(fs.existsSync(child.recordFile), 'no placement record')
      assert.equal(modeOf(child.recordFile), CHILD.record.mode)
    })

    // ============================================================== HOST-UC-06 postcondition on a real start
    row('HOST-UC-06', 'post', 'a real start: the written launch.patch.yml holds the same shape (the two runtime rows, nothing disabled, no hmr entry) and is removed when the child stops', async () => {
      const child = await ready()
      const live = child.overlays()
      assert.equal(live.length, 1, 'one live launch overlay: ' + live.length)
      assert.deepEqual(insertedIds(live[0]).sort(), [...OVERLAY.runtimeRows].sort())
      assert.deepEqual(disabledIds(live[0]), [])
      let down
      const s = await w.restart(() => { down = w.child.overlays() })
      assert.deepEqual(down, [], 'the stopped child left its launch overlay')
      assert.equal(s?.state, STATE.ready, show(s))
    })

    // ============================================================== HOST-EP-03 row 7
    row('HOST-EP-03', 7, 'the child enables core and records it, with no other Fishball bundle or record entry', async () => {
      const child = await ready()
      const fishball = (list) => list.filter((n) => n.startsWith('fishball-'))
      assert.deepEqual(fishball(child.record()[CHILD.record.key]).sort(), [...SET.placed].sort())
      assert.deepEqual(fishball(child.bundles()), [...SET.placed])
    })
    // ============================================================== PLAT-DT-01 rule 9, PLAT-DT-04 rule 1, LITE-UC-03
    row('PLAT-DT-01', 9, "a running hosted setup: the host's plugin list holds no set member", async () => {
      await ready()
      const names = (await w.host.call('allBundles')).map((b) => b.name)
      assert.deepEqual(names.filter((n) => [...SET.placed, SET.retired, SET.library].includes(n)), [], show(names))
    })
    row('PLAT-DT-01', 9, "a running hosted setup: the host's boot graph serves no client entry of the set", async () => {
      await ready()
      const ids = await graphIds(w.host.origin, w.host.cookie)
      assert.deepEqual(ids.filter((id) => id.startsWith('fishball-')), [], 'the host serves ' + show(ids))
    })
    row('PLAT-DT-04', 1, 'hosted (DSH\'s own hmr row, untouched): the instance writes the child profile with core last; guards apply from the first start', async () => {
      const child = await ready()
      assert.equal(child.bundles().at(-1), SET.core, show(child.bundles()))
      assert.deepEqual(child.overlays()[0]?.filter((op) => op?.id === OVERLAY.hmr), [], 'the overlay touches DSH\'s hmr row')
    })
    row('PLAT-DT-04', 1, 'hosted: no dsh-instance is ever started in the child (no nested child)', async () => {
      const child = await ready()
      assert.equal(child.bundles().includes(SET.instance), false, 'a dsh-instance bundle in the child')
      assert.equal(fs.existsSync(path.join(child.dshHome, ...CHILD.runtime)), false, 'a nested child runtime in the child home')
    })
    row('LITE-UC-03', 'hosted', 'a real hosted child: the guards are core\'s own patch over the placed bundles (core last; the overlay carries only the two runtime rows and disables nothing)', async () => {
      const child = await ready()
      assert.equal(child.bundles().at(-1), SET.core, 'precondition: core last')
      const overlay = child.overlays()[0] ?? []
      assert.deepEqual(insertedIds(overlay).sort(), [...OVERLAY.runtimeRows].sort())
      assert.deepEqual(disabledIds(overlay), [])
    })
    // fishball-ui is a row of the unified fishball-core bundle (8fdd0ef). Since 2026-12-25 the child installs
    // plugins itself (dsh-fishball DESIGN §28): the Recommended tab is served, and no style or notice hides
    // DSH's own install entries.
    row('HOST-UC-08', 'A3', 'a real hosted child serves fishball-page, fishball-ui, fishball-core and fishball-recommend-plugins, and neither fishball-child-plugins nor a fishball-settings entry', async () => {
      await ready()
      const child = await admitChild(w.host)
      const ids = await graphIds(child.origin, child.cookie)
      for (const id of ['fishball-page', 'fishball-ui', SET.core, 'fishball-recommend-plugins']) assert.ok(ids.includes(id), id + ' is not served: ' + show(ids))
      assert.deepEqual(ids.filter((id) => id === 'fishball-child-plugins' || /settings/.test(id)), [], show(ids))
    })

    // ============================================================== PLAT-DT-01 rules 2-5 (a walk over restarts), HOST-UC-01 E2
    for (const [rule, title, action, expectOn] of [
      [2, 'recorded, present, on → stays on', () => {}, true],
      [3, 'recorded, present, off → stays off (a disable survives the restart)', switchCoreOff, false],
      [4, 'recorded, deleted while off → linked again, off', (child) => child.removePlaced(SET.core), false],
      // "Deleted while on": the link and the dependency are gone while the owner's switch (the bundle
      // list, which holds on/off; the record holds names only, README "Placement") still says on.
      [5, 'recorded, deleted while on → linked again, on', (child) => { switchCoreOn(child); child.removePlaced(SET.core, { keepSelected: true }) }, true],
    ]) {
      row('PLAT-DT-01', rule, title + ' (core)', async () => {
        await ready()
        const status = await w.restart(() => action(w.child))
        assert.equal(status?.state, STATE.ready, show(status))
        const child = w.child
        assertLinks(child)
        assert.equal(on(SET.core), expectOn, `on/off after rule ${rule}: ${show(child.bundles())}`)
        if (expectOn) assert.deepEqual(child.bundles().slice(-SET.placed.length), SET.placed, 'core last')
      })
      if (rule === 3) {
        // R-FB-10 as amended by 1.39: the instance reports only generic child states; no fishball-off.
        row('HOST-UC-01', 'E2', 'fishball-core disabled: the child starts anyway (no fishball-off from the instance, Q4)', async () => {
          assert.equal(on(SET.core), false, 'precondition: core is off')
          const s = await w.status()
          assert.deepEqual({ state: s?.state, code: s?.code }, { state: STATE.ready, code: null }, show(s))
        })
      }
    }
    row('PLAT-ST-04', 'earlier copies', `a child an earlier checkout start left (copies in vendor/ and node_modules, ${SET.withdrawn} selected before core) → ready, the links in place of the copies, core last; this checkout unchanged`, async () => {
      await ready()
      const sources = () => SET.linked.map((name) => fs.readFileSync(path.join(sourceOf(name), CHILD.manifest), 'utf8'))
      const was = sources()
      assert.equal((await w.restart(() => seedCopies(w.child)))?.state, STATE.ready, 'the child did not start again')
      assertLinks(w.child)
      assert.equal(w.child.bundles().at(-1), SET.core, show(w.child.bundles()))
      assert.deepEqual(sources(), was)
    })

    // ============================================================== PLAT-DT-01 rules 6-7, HOST-ST-01 row 3 (an incompatible member)
    /** One boot with an incompatible core source (after `prep`), then a boot from the real source with core switched back on; answers the first status. */
    const startIncompatible = async (prep) => {
      const scratch = incompatibleCoreRepo()
      let status
      let bundlesThen
      let engineThen
      try {
        status = await w.restart(() => prep(w.child), { env: { FISHBALL_REPO: scratch.repo } })
        bundlesThen = w.child.bundles()
        engineThen = readJson(path.join(w.child.installed(SET.core), CHILD.manifest))?.engines?.dsh
      } finally { scratch.remove() }
      const back = await w.restart(() => switchCoreOn(w.child))
      assert.equal(back?.state, STATE.ready, 'the child did not start again from the real source: ' + show(back))
      assert.equal(engineThen, INCOMPATIBLE.impossibleEngine, 'fixture core was not linked: ' + show(status))
      for (const base of SET.base) assert.ok(bundlesThen.includes(base), 'the incompatible-core boot switched ' + base + ' off: ' + show(bundlesThen))
      return { status, bundlesThen }
    }
    row('PLAT-DT-01', 7, 'core off and incompatible → the start is not blocked (only enabled bundles block)', async () => {
      await ready()
      const { status, bundlesThen } = await startIncompatible(switchCoreOff)
      assert.equal(status?.state, STATE.ready, show(status))
      assert.equal(bundlesThen.includes(SET.core), false, 'core was switched on: ' + show(bundlesThen))
    })
    row('PLAT-DT-01', 6, 'core on and incompatible → the child start is blocked; the status names it (PROFILE_INCOMPATIBLE)', async () => {
      await ready()
      const { status } = await startIncompatible(switchCoreOn)
      assert.equal(status?.state, STATE.failed, show(status))
      assert.equal(status?.code, INCOMPATIBLE.code, show(status))
      assert.equal(blockedBy(status), SET.core, show(status))
    })
    row('HOST-ST-01', 3, 'Starting → an enabled incompatible member → Failed, PROFILE_INCOMPATIBLE naming it', async () => {
      await ready()
      const { status } = await startIncompatible(switchCoreOn)
      assert.deepEqual([status?.state, status?.code, blockedBy(status)], [STATE.failed, INCOMPATIBLE.code, SET.core], show(status))
    })
  })
})