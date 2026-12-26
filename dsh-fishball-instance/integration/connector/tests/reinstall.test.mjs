/**
 * REINST-INT-01: a reinstalled hosted Fishball over the REAL connector, in a real hosted setup: a host DSH with the
 * connector and this checkout's instance, which launches a real child that pairs with its hosted token. Observed
 * through the connector's own routes (token entries and pairs, the managed-session marks), DSH's session API and the
 * instance's hosted.json.
 *
 * Requirement (README "The hosted token"): the new child gets the same entry with a new value, so the agent keeps its
 * id, name and sessions; an entry the owner switched off stays off, and on again it connects as the same agent.
 *
 * One host per SDK, the cases in order on the same home.
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { after } from 'node:test'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { hostedSetup } from '@dsh-instance/test-helpers/hosted'
import { missingSibling } from '@dsh-instance/test-helpers/siblings'
import {
  DEFAULT_NAME, HOSTED_LABEL, REFUSED, entriesWhen, handOver, markOf, newSession, principalOf, readHosted, reconnect, switchEntry, tokenEntries, uninstall, writeHosted,
} from './support/hosted-world.mjs'

const skip = missingSibling('connector') || missingSibling('fishball')
const ID = 'REINST-INT-01'
const show = (v) => JSON.stringify(v)
const agentOf = ({ key, id, name, label }) => ({ key, id, name, label })

eachSdk((sdk) => {
  const setup = hostedSetup('reinst-' + sdk)
  after(() => setup.close())
  const host = () => setup.host
  /** What the first case leaves for the next ones: the agent, and a session it manages. */
  let agent
  let session
  const online = async () => (await entriesWhen(host(), (e) => e.length === 1 && e[0].paired && e[0].connected))[0]
  const ready = (status) => assert.equal(status.state, 'ready', 'the child is not ready ' + show(status))

  caseTest(sdk, ID, 'HOST-UC-03', 'reinstall → the same entry with a new value: the agent keeps its id, name and managed session, and nothing else is made', async () => {
    ready(await setup.start(sdk))
    agent = agentOf(await online())
    assert.deepEqual({ name: agent.name, label: agent.label }, { name: DEFAULT_NAME, label: HOSTED_LABEL })
    assert.deepEqual(readHosted(setup.home).entries, [agent.key])
    session = await newSession(host(), path.join(setup.home, 'work'))
    await handOver(host(), session, await principalOf(host(), agent))

    ready(await setup.restart(sdk, (home) => uninstall(home)))
    assert.deepEqual(agentOf(await online()), agent)
    assert.deepEqual(readHosted(setup.home).entries, [agent.key])
    assert.equal((await markOf(host(), session))?.principal?.id, agent.id, 'the session lost its manager')
  }, { skip })

  caseTest(sdk, ID, 'switched off', 'an entry the owner switched off → reinstall and Reconnect are refused and make nothing; switched on again → Reconnect brings the same agent back', async () => {
    assert.ok(agent, 'the reinstall case did not run first')
    await switchEntry(host(), agent.key, false)
    await entriesWhen(host(), (e) => e.length === 1 && !e[0].enabled && !e[0].connected)
    ready(await setup.restart(sdk, (home) => uninstall(home)))
    assert.deepEqual(await reconnect(host()), { ok: false, code: REFUSED.disabled })
    const [off, ...others] = await tokenEntries(host())
    assert.deepEqual({ key: off.key, enabled: off.enabled, connected: off.connected, others }, { key: agent.key, enabled: false, connected: false, others: [] })

    await switchEntry(host(), agent.key, true)
    await entriesWhen(host(), (e) => e[0]?.enabled)
    assert.equal((await reconnect(host())).ok, true)
    assert.deepEqual(agentOf(await online()), agent)
  }, { skip })

  caseTest(sdk, ID, '1.4.0 record', 'a hosted.json as 1.4.0 left it (an earlier entry first, runtime and succession fields) → the newest entry stays in force', async () => {
    assert.ok(agent, 'the reinstall case did not run first')
    await host().stop()
    writeHosted(setup.home, (r) => { r.entries = ['gone-entry', agent.key]; r.runtime = 'old-runtime'; r.succession = 'gone-entry' })
    ready(await setup.restart(sdk))
    assert.deepEqual(agentOf(await online()), agent)
    assert.equal((await tokenEntries(host())).length, 1)
  }, { skip })
})
