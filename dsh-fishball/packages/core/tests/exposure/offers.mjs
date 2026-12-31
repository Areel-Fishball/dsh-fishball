/**
 * The Quick access URL stays in Fishball: core offers it to no DSH (the main DSH's instance reads it from the embedded
 * Fishball's settings). A connector before 1.5.0 still lists set_access_url, and an older one set_page_url; neither is
 * called, whichever URL is stored.
 *
 * System level: a real Fishball DSH with core (../wire/world.mjs) and fake target DSHs
 * (fishball-test-helpers/fake-connector), the parent connected through the instance's handoff token.
 *
 * Techniques: EP (parent vs added target; quickAccessUrl vs a stale exposure.url stored).
 */
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { caseTest } from 'fishball-test-helpers/cases'
import * as K1 from 'fishball-test-helpers/connector-contract/mcp-schema'
import { SEAM_TARGETS, TARGETS, connectorTools } from '../support/targets-oracle.mjs'
import { fakeTarget } from '../wire/world.mjs'
import { FIXTURE, HARNESS, SETTING, TOOL } from './constants.mjs'
import { exposureWorld, setSetting } from './world.mjs'

const T = { timeout: HARNESS.boot * 2 + HARNESS.connectMs * 6 }
const OFFER_TOOLS = Object.freeze([TOOL.accessUrl, TOOL.removedPageUrl])

/**
 * A target that still lists set_page_url (an older connector), shaped like set_access_url; both offer tools
 * answer the connector's success, {ok: true} and nothing else.
 */
async function offerTarget(name) {
  const listed = connectorTools(K1.TOOLS).filter((tool) => tool.name !== TOOL.removedPageUrl)
  const pageTool = { ...listed.find((tool) => tool.name === TOOL.accessUrl), name: TOOL.removedPageUrl }
  return fakeTarget({ name, tools: [...listed, pageTool], onTool: (tool) => (OFFER_TOOLS.includes(tool) ? {} : undefined) })
}

/** A hosted child with `stored` settings whose parent connected through the handoff, and an added target. */
async function hostedWith(stored) {
  const parent = await offerTarget(FIXTURE.parentName)
  const w = await exposureWorld(stored)({ child: { targetUrl: parent.url() }, handoff: parent.addEntry().secret, expect: 1 })
  await w.until(TARGETS.parentId, (v) => v.state === SEAM_TARGETS.state.connected, 'the parent connected')
  const added = await offerTarget(FIXTURE.remoteName)
  await w.connect(added)
  return { w, targets: [parent, added] }
}


export function registerOfferCases() {
  caseTest('EXPOSE-OFFER-EP-01', 'parent and added target', 'hosted child with the Quick access URL and a stale exposure.url stored: core connects the parent and an added target that still list set_access_url and set_page_url, and calls neither, also after the URL changed', T, async () => {
    const { w, targets } = await hostedWith([[SETTING.quickAccess, FIXTURE.tokenUrl], [SETTING.staleExposedUrl, FIXTURE.staleExposedUrl]])
    await setSetting(w, SETTING.quickAccess, FIXTURE.otherUrl)
    await sleep(HARNESS.quietMs)
    for (const tool of OFFER_TOOLS) assert.deepEqual(targets.map((fake) => fake.callsOf(tool).length), targets.map(() => 0), tool + ' was called')
    assert.equal((await w.list()).targets.length, targets.length)
  })
}
