/**
 * The settings card's routes against a real hosted child (README "Settings card"): Restart in each state a
 * case can bring about, who may call the routes, and where Open leads.
 *
 * One host per SDK; the rows run in order and later rows build on the earlier ones' state.
 *
 * | Case | Technique | What |
 * |---|---|---|
 * | CP-R9 | EP over the caller | another origin, no owner cookie → refused, nothing restarted |
 * | OPEN-EP-01 | EP over the body | {lang} → the admission leads to Fishball's chat page in that language; a body that names a view → refused |
 * | CP-R8 | ST | restart while ready, twice at once, and while failed |
 * | CP-R7 | ST | restart while the instance is off → refused |
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { eachSdk } from '@dsh-instance/test-helpers/cases'
import { stage, testFetch } from '../support/deadline.mjs'
import { CHILD, CODE, FIXTURE, HTTP, ROUTE, STATE, STATUS_KEYS, admitChild, hostedWorld, perSdk, show } from '../support/hosted-child.mjs'

const assertStatus = (json) => assert.deepEqual(STATUS_KEYS.filter((key) => !Object.hasOwn(json ?? {}, key)), [], 'not the status shape: ' + show(json))

eachSdk((sdk) => {
  const w = hostedWorld('hc-lifecycle')
  perSdk(sdk, 'lifecycle', w, (row) => {
    const r = (id, part, title, fn) => row(id, part, title, async () => {
      await w.start(sdk)
      const status = await w.settle([STATE.ready])
      await fn(w.child.launchDirs(), status)
    })
    const restart = (options) => w.host.post(ROUTE.restart, {}, options)

    r('CP-R9', 'cross-origin', `POST restart from ${FIXTURE.foreignOrigin} → 403; the child keeps running`, async (launches) => {
      const answer = await restart({ headers: { origin: FIXTURE.foreignOrigin, 'sec-fetch-site': 'cross-site' } })
      assert.equal(answer.status, HTTP.forbidden, show(answer))
      assert.equal((await w.status())?.state, STATE.ready)
      assert.deepEqual(w.child.launchDirs(), launches)
    })
    r('CP-R9', 'no owner', 'GET status without the owner cookie → not answered 200', async () => {
      const answer = await testFetch(w.host.origin + ROUTE.status)
      await answer.arrayBuffer()
      assert.notEqual(answer.status, HTTP.ok)
    })
    r('OPEN-EP-01', 'lang', 'POST open {lang: en} → admitted to Fishball\'s chat page in that language', async () => {
      const { status, cookie, location } = await admitChild(w.host)
      assert.equal(status, HTTP.seeOther)
      assert.ok(cookie, 'the admission set no cookie')
      assert.deepEqual(Object.fromEntries(new URLSearchParams(new URL(location, w.host.origin).hash.slice(1))), { view: 'chat', lang: 'en' })
    })
    r('OPEN-EP-01', 'view', 'POST open with a view → 400 and no admission', async () => {
      const { status, json } = await w.host.post(ROUTE.open, { lang: 'en', view: 'plugins' })
      assert.deepEqual([status, json?.ok, json?.url], [HTTP.badRequest, false, undefined], show(json))
    })

    r('CP-R8', 'ready', 'restart while ready → the status, not without plugins; the child is ready again on a new launch', async (launches) => {
      const answer = await restart()
      assert.equal(answer.status, HTTP.ok, show(answer))
      assertStatus(answer.json)
      assert.equal(answer.json.withoutPlugins, false)
      await w.readyAgain(launches, { failOnFailed: true })
    })
    r('CP-R8', 'queued', 'two restarts at once → both answer the status; ends ready with one live launch', async (launches) => {
      for (const { json } of await Promise.all([restart(), restart()])) assertStatus(json)
      const again = await w.readyAgain(launches, { failOnFailed: true })
      assert.equal(again.launches.length, 1, 'live launches: ' + show(again.launches))
    })
    r('CP-R8', 'failed', 'a failed child: restart is allowed; with the cause removed it comes back ready', async () => {
      // A child-profile patch that switches off a base service the child needs (README "Ready").
      const patch = path.join(w.child.profile, CHILD.patch)
      const original = fs.readFileSync(patch, 'utf8')
      fs.writeFileSync(patch, JSON.stringify([{ id: 'agent', disabled: true }]))
      try {
        await stage('restart with base service disabled', () => restart())
        assert.equal((await w.settle([STATE.failed, STATE.ready])).state, STATE.failed, 'precondition: the start did not fail')
        const { json } = await stage('retry while failed', () => restart())
        assertStatus(json)
        assert.deepEqual([json.state, json.refused], [STATE.failed, undefined], show(json))
      } finally { fs.writeFileSync(patch, original) }
      const launches = w.child.launchDirs()
      await stage('restart after restoring the base service', () => restart())
      await w.readyAgain(launches, { failOnFailed: true })
    })
    // "stopped" with the instance on is the idle state after a stop that no public route or setting causes.
    row('CP-R8', 'stopped', 'restart while stopped (instance on) is allowed', () => {}, { todo: 'no public way to bring an enabled child to "stopped": switching it off reads "disabled", and every route that stops it starts it again' })

    r('CP-R7', 'off restart', 'instance switched off: restart → instance-disabled, and the child stays off', async () => {
      const off = await w.host.call('settingsUpdate', { ns: 'dsh-instance', patch: { enabled: false } })
      assert.equal(off?.ok, true, 'precondition: could not switch the instance off: ' + show(off))
      await w.settle([STATE.disabled])
      const { json } = await restart()
      assert.equal(json?.refused, CODE.instanceDisabled, show(json))
      assert.equal((await w.status())?.state, STATE.disabled, 'a refused restart started the child')
    })
  })
})
