/**
 * "Install to Fishball" (README "Plugins for Fishball"; src/host/fishball-installs.js): the main DSH's four
 * owner-only routes against a real hosted child. The plugins are installed in the main DSH through its own
 * plugin manager, from a loopback registry only the owner's .npmrc names and from the owner's folder; then
 * the routes put them into Fishball. The child's own Plugins page (support/child-page.mjs) shows the outcome.
 *
 * One host; the rows run in order and build on each other. After every row the main DSH's
 * package.json and lockfile are byte-identical to what its own installs left, and its plugins still run.
 *
 * | Case | Technique | What |
 * |---|---|---|
 * | IF-EP-01 look / check / install / cancel | EP over the caller | without the owner's session → refused, nothing installed |
 * | IF-DT-01 failed | EG | the registry no longer has the package → code and reason from check and install, the child's profile unchanged; it is back → installs |
 * | IF-DT-02 registry / folder | EP over the source kind | look → install, ready; check → name, version, source; install → runs in the child at once, same launch |
 * | IF-ST-01 on / off | ST | installed → present, enabled; switched off on the child's page → present, not enabled; install → already-installed |
 * | IF-ST-02 | ST | a bundle DSH ships: use → turned on in the child, no dependency → present → off there → use again |
 * | IF-DT-03 fishball's own / absent | EP over what is not offered | offer null; check and install → not-installable |
 * | IF-UC-01 cancel | EP | no install with that id → not-running |
 * | IF-ST-03 stopped | ST | the instance switched off → look: not ready; check and install → not-ready |
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { eachSdk } from '@dsh-instance/test-helpers/cases'
import { FOLDER_PLUGIN as PLUGIN, loopbackRegistry, packFolder, treeState, writeDependency } from '@dsh-instance/test-helpers/folder-plugin'
import { tempRoot } from '@dsh-instance/test-helpers/scratch'
import { childPage, managerCall, routeOf, writePlugin } from '../support/child-page.mjs'
import { testFetch } from '../support/deadline.mjs'
import { CHILD, HTTP, ROUTE, SET, STATE, hostedWorld, perSdk, readJson, readText, show } from '../support/hosted-child.mjs'

/**
 * `late` stays out of Fishball until the registry has it again; `spare` always. `late` goes in first: it keeps the
 * published copy of the dependency they all use, so switching off the others needs no restart of Fishball
 * (child-installs.test.mjs, NAME.kept).
 */
const NAME = Object.freeze({ registry: '@fbtest/registry', folder: 'fbtest-folder', late: 'fbtest-late', spare: 'fbtest-spare', absent: 'fbtest-absent' })
const MAIN = Object.freeze([NAME.registry, NAME.folder, NAME.late, NAME.spare])
/** An optional bundle every supported DSH ships, off by default. */
const SHIPPED = '@deepseek-ai/dsh-experimental-badge-skill-bundle'
const OFFER = Object.freeze({ install: 'install', use: 'use', present: 'present' })
const REFUSED = Object.freeze({ notInstallable: 'not-installable', alreadyInstalled: 'already-installed', notReady: 'not-ready', notFound: 'not-found' })
const NOT_RUNNING = 'not-running'
const APPLIED = 'applied'
const NPMRC = '.npmrc'
const ANSWER = Object.freeze({ revision: PLUGIN.version, version: PLUGIN.version, dependency: PLUGIN.dependency.word })

eachSdk((sdk) => {
  const env = {}
  const w = hostedWorld('hc-install-to', { env })
  const cleanup = []
  const registries = []
  let folder
  let setRegistry
  /** The main DSH's profile files as its own installs left them. */
  let mainFiles
  const world = {
    evidence: w.evidence,
    async close() {
      try { await Promise.all([w.close(), ...registries.map((registry) => registry.close())]) } finally { for (const remove of cleanup.splice(0)) await remove() }
    },
  }
  /** The owner's home, their folder plugin, the registry their .npmrc names, and one that has only the dependency. */
  async function prepare() {
    const root = tempRoot({ defer: (remove) => cleanup.push(remove) })
    const pack = async (source) => ({ manifest: readJson(path.join(source, CHILD.manifest)), tarball: await packFolder(source, path.join(root, 'packed')) })
    const dependency = path.join(root, 'sources', PLUGIN.dependency.name)
    writeDependency(dependency)
    const published = [NAME.registry, NAME.late, NAME.spare].map((name) => writePlugin(path.join(root, 'sources', name), name, { revision: PLUGIN.version, installed: false }))
    const [own, ...plugins] = await Promise.all([dependency, ...published].map(pack))
    registries.push(await loopbackRegistry([own, ...plugins]), await loopbackRegistry([own]))
    folder = writePlugin(path.join(root, 'owner folder'), NAME.folder, { revision: PLUGIN.version })
    const ownerHome = path.join(root, 'owner home')
    fs.mkdirSync(ownerHome)
    setRegistry = ({ url }) => fs.writeFileSync(path.join(ownerHome, NPMRC), 'registry=' + url + '\n')
    setRegistry(registries[0])
    // The runner's npm_config_userconfig would hide the .npmrc of HOME: this host gets none.
    Object.assign(env, { HOME: ownerHome, npm_config_userconfig: undefined })
  }
  const filesOf = (profile) => Object.fromEntries([CHILD.manifest, CHILD.lockfile].map((file) => [file, readText(path.join(profile, file))]))
  const readMain = () => filesOf(path.join(w.home, 'profiles', 'dshi'))
  async function assertMainUnchanged() {
    assert.deepEqual(readMain(), mainFiles, 'the main DSH\'s profile changed')
    for (const name of MAIN) {
      const response = await testFetch(w.host.origin + routeOf(name))
      assert.deepEqual([response.status, await response.text()], [HTTP.ok, JSON.stringify(ANSWER)], name + ' in the main DSH')
    }
  }

  perSdk(sdk, 'install to Fishball', world, (row) => {
    const r = (id, part, title, fn) => row(id, part, title, async () => {
      if (!setRegistry) await prepare()
      const status = await w.start(sdk)
      assert.equal(status?.state, STATE.ready, 'precondition: ' + show(status))
      if (!mainFiles) {
        const call = managerCall(w.host)
        for (const spec of [NAME.registry, folder, NAME.late, NAME.spare]) {
          const result = await call('installBundle', { spec })
          assert.equal(result.application, APPLIED, 'precondition: the main DSH installs ' + spec + ': ' + show(result))
        }
        mainFiles = readMain()
        assert.ok(mainFiles[CHILD.manifest] && mainFiles[CHILD.lockfile], 'precondition: the main DSH has a package.json and a lockfile')
        await assertMainUnchanged()
      }
      await fn(await childPage(w.host))
      await assertMainUnchanged()
    })
    /** One route call as the main DSH's signed-in page makes it. */
    const ask = async (operation, body) => {
      const { status, json } = await w.host.post(ROUTE[operation], body)
      assert.equal(status, HTTP.ok, operation + ': ' + show(json))
      return json
    }
    const look = (name) => ask('look', { name })
    const check = (name) => ask('check', { name })
    const install = (name) => ask('install', { name, requestId: randomUUID() })
    const child = () => w.child
    /** The child's profile files and its launches: what a refused call leaves alone. */
    const childState = () => ({ ...filesOf(child().profile), launches: child().launchDirs() })
    const selected = (name) => ({ dependency: Object.hasOwn(child().deps(), name), bundle: child().bundles().includes(name) })
    const setEnabled = async (page, name, enabled) => {
      const result = await page.call('setBundleEnabled', { name, enabled })
      assert.deepEqual([result.application, result.changed], [APPLIED, true], show(result))
    }
    const installs = async (page, name) => {
      const launches = child().launchDirs()
      assert.deepEqual(await install(name), { ok: true, restart: false })
      assert.deepEqual(selected(name), { dependency: true, bundle: true })
      assert.deepEqual(await page.answer(name), ANSWER)
      assert.deepEqual(child().launchDirs(), launches, 'the child restarted')
    }

    for (const [operation, body] of [['look', { name: NAME.registry }], ['check', { name: NAME.registry }], ['install', { name: NAME.registry, requestId: randomUUID() }], ['cancel', { requestId: randomUUID() }]]) {
      r('IF-EP-01', operation, 'without the owner\'s session → refused, and Fishball is unchanged', async () => {
        const before = childState()
        const { origin } = w.host
        const answer = await testFetch(origin + ROUTE[operation], { method: 'POST', headers: { origin, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: JSON.stringify(body) })
        const text = await answer.text()
        assert.ok([HTTP.unauthorized, HTTP.forbidden].includes(answer.status), answer.status + ': ' + text)
        assert.deepEqual(childState(), before)
      })
    }

    r('IF-DT-01', 'failed', 'the registry no longer has the package → check and install answer not-found with a reason, Fishball\'s profile is unchanged and look still offers it; once it is back it installs', async (page) => {
      setRegistry(registries[1])
      try {
        const before = childState()
        for (const answer of [await check(NAME.late), await install(NAME.late)]) {
          assert.deepEqual([answer.ok, answer.code], [false, REFUSED.notFound], show(answer))
          assert.match(answer.reason ?? '', /404/, show(answer))
        }
        assert.deepEqual(childState(), before)
        assert.equal(await page.answer(NAME.late), undefined)
        assert.deepEqual(await look(NAME.late), { ok: true, offer: OFFER.install, ready: true })
      } finally { setRegistry(registries[0]) }
      await installs(page, NAME.late)
    })

    r('IF-DT-02', 'registry', 'a registry plugin of the main DSH: look offers it, check names its version, install → it runs in Fishball at once, in the same launch', async (page) => {
      assert.deepEqual(await look(NAME.registry), { ok: true, offer: OFFER.install, ready: true })
      const before = childState()
      const { source, ...read } = await check(NAME.registry)
      assert.deepEqual(read, { ok: true, name: NAME.registry, version: PLUGIN.version, folder: false })
      assert.ok(source.startsWith(NAME.registry + '@'), 'source: ' + source)
      assert.deepEqual(childState(), before, 'check changed Fishball')
      assert.equal(await page.answer(NAME.registry), undefined, 'precondition: not in Fishball yet')
      await installs(page, NAME.registry)
    })
    r('IF-DT-02', 'folder', 'a folder plugin of the main DSH: the same, loaded from the same folder, which is unchanged', async (page) => {
      const before = treeState(folder)
      assert.deepEqual(await look(NAME.folder), { ok: true, offer: OFFER.install, ready: true })
      const { source, ...read } = await check(NAME.folder)
      assert.deepEqual(read, { ok: true, name: NAME.folder, version: PLUGIN.version, folder: true })
      assert.ok(source.endsWith(folder), 'source: ' + source)
      await installs(page, NAME.folder)
      assert.equal(fs.realpathSync(child().installed(NAME.folder)), fs.realpathSync(folder))
      assert.deepEqual(treeState(folder), before, 'the owner\'s folder changed')
    })

    for (const [part, enabled] of [['on', true], ['off', false]]) {
      r('IF-ST-01', part, `both are in Fishball, ${enabled ? 'enabled' : 'then switched off on its own page'} → look: present, enabled ${enabled}; check and install → already-installed, nothing changes`, async (page) => {
        for (const name of [NAME.registry, NAME.folder]) {
          if (!enabled) await setEnabled(page, name, false)
          assert.deepEqual(await look(name), { ok: true, offer: OFFER.present, enabled })
          const before = childState()
          assert.deepEqual([await check(name), await install(name)], Array(2).fill({ ok: false, code: REFUSED.alreadyInstalled }), name)
          assert.deepEqual(childState(), before)
        }
      })
    }

    r('IF-ST-02', 'shipped', 'a bundle DSH ships: look offers use; install turns it on in Fishball at once, without a dependency → present; off there → use again', async (page) => {
      const listed = async () => (await page.call('listBundles', { options: { names: [SHIPPED] } }))[0]
      const { optional, availability, enabled } = await listed()
      assert.deepEqual({ optional, availability, enabled }, { optional: true, availability: 'installation', enabled: false }, 'precondition')
      assert.deepEqual(await look(SHIPPED), { ok: true, offer: OFFER.use, ready: true })
      const launches = child().launchDirs()
      assert.deepEqual(await install(SHIPPED), { ok: true, restart: false })
      assert.equal((await listed()).enabled, true)
      assert.deepEqual(selected(SHIPPED), { dependency: false, bundle: true })
      assert.deepEqual(child().launchDirs(), launches, 'the child restarted')
      assert.deepEqual(await look(SHIPPED), { ok: true, offer: OFFER.present, enabled: true })
      await setEnabled(page, SHIPPED, false)
      assert.deepEqual(await look(SHIPPED), { ok: true, offer: OFFER.use, ready: true })
    })

    for (const [part, names] of [['fishball\'s own', [SET.core, SET.instance, ...SET.base, 'dsh-fishball-bundle']], ['absent', [NAME.absent]]]) {
      r('IF-DT-03', part, 'nothing is offered: look → null; check and install → not-installable, nothing changes', async () => {
        const before = childState()
        for (const name of names) {
          assert.deepEqual(await look(name), { ok: true, offer: null }, name)
          assert.deepEqual([await check(name), await install(name)], Array(2).fill({ ok: false, code: REFUSED.notInstallable }), name)
        }
        assert.deepEqual(childState(), before)
      })
    }
    r('IF-UC-01', 'cancel', 'cancel of an install that does not run → DSH\'s own answer, not-running', async () => {
      assert.deepEqual(await ask('cancel', { requestId: randomUUID() }), { ok: true, outcome: NOT_RUNNING })
    })

    r('IF-ST-03', 'stopped', 'the instance switched off → look: offered, not ready; check and install → not-ready; the child stays off, its profile unchanged', async () => {
      const off = await w.host.call('settingsUpdate', { ns: 'dsh-instance', patch: { enabled: false } })
      assert.equal(off?.ok, true, 'precondition: could not switch the instance off: ' + show(off))
      await w.settle([STATE.disabled])
      const before = childState()
      assert.deepEqual(await look(NAME.spare), { ok: true, offer: OFFER.install, ready: false })
      assert.deepEqual(await look(SHIPPED), { ok: true, offer: OFFER.use, ready: false })
      for (const name of [NAME.spare, SHIPPED]) assert.deepEqual([await check(name), await install(name)], Array(2).fill({ ok: false, code: REFUSED.notReady }), name)
      assert.equal((await w.status())?.state, STATE.disabled)
      assert.deepEqual(childState(), before)
    })
  })
})
