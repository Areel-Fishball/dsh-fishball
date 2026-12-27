/**
 * This computer's coding agents on the guide's second page: which of them has a row, what it says, and the one press that switches one
 * on. Techniques: DT (found or not × usable or why not × on or off), ST (off → on, a write that fails), EP (en, zh; a route that fails).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { HOOK, MODEL, SETTING, TARGET } from './constants.mjs'
import { guidePage } from './page.mjs'
import { guideWords } from './world.mjs'

const ROUTE = 'api/fishball/engines'
const ROW = 'data-fishball-guide-engine'
const CORE = 'fishball-core'
const { http: HTTP, state: STATE } = TARGET
const agent = (engine, name, more) => ({ engine, name, enabled: false, ready: true, version: '1.2.3', ...more })

async function open(t, { engines, answer = () => ({ status: HTTP.ok, json: { engines } }), targets = [], lang = 'en' }) {
  let reads = 0
  const guide = await guidePage(t, {
    saved: { [SETTING.done]: false }, model: { provider: MODEL.provider, model: MODEL.id }, virtual: true, elements: true, lang,
    prepare(world) {
      world.route(ROUTE, () => { reads++; return answer() }, { method: 'GET' })
      world.route(TARGET.route.list, () => ({ status: HTTP.ok, json: { version: 1, targets } }), { method: 'GET' })
    },
  })
  await guide.open()
  await guide.pressHook(HOOK.next)
  await guide.settle()
  const rows = () => guide.byHook(ROW)
  return {
    guide, rows, reads: () => reads,
    row: (engine) => rows().find(({ props }) => props[ROW] === engine),
    buttons: (row) => guide.within(row).filter(({ tag }) => tag === 'button'),
  }
}

export function registerEngineCases() {
  for (const lang of ['en', 'zh']) {
    const words = guideWords()[lang].agents.engine
    caseTest('GUIDE-ENGINE-DT-01', lang, 'one row for each agent that is installed, with its version and what holds of it; only one that can be used and is off has a button; one that is not installed is not mentioned', async (t) => {
      const table = [
        [agent('codex', 'Codex', {}), words.found, true], [agent('codex', 'Codex', { enabled: true }), words.on, false], [undefined, undefined, false],
        ...['too-old', 'untested', 'newer', 'not-signed-in', 'failed'].map((reason) => [agent('codex', 'Codex', { ready: false, reason }), words.reason[reason], false]),
      ]
      for (const [one, says, button] of table) {
        await t.test(one?.reason ?? String(one?.enabled), async (part) => {
          const page = await open(part, { engines: [one ?? agent('codex', 'Codex', { ready: false, reason: 'not-installed', version: undefined }), agent('claude', 'Claude Code', { ready: false, reason: 'not-installed', version: undefined })], lang })
          assert.equal(page.rows().length, one === undefined ? 0 : 1)
          if (one === undefined) return
          const text = page.guide.text(page.row('codex'))
          for (const shown of ['Codex 1.2.3', says]) assert.ok(text.includes(shown), `${text} does not say ${shown}`)
          assert.equal(page.buttons(page.row('codex')).length, button ? 1 : 0)
        })
      }
    })
  }
  caseTest('GUIDE-ENGINE-ST-01', 'switched on', 'a press writes that one switch and nothing else, the row then says that it is on, and the fish gets a friend; the look is not repeated by itself', async (t) => {
    const page = await open(t, { engines: [agent('codex', 'Codex'), agent('claude', 'Claude Code')] })
    const before = page.reads()
    await page.guide.press(page.buttons(page.row('claude'))[0])
    await page.guide.settle()
    assert.deepEqual(page.guide.world.mutations.filter(({ ns }) => ns === CORE).flatMap(({ ops }) => ops.map(({ op, path, value }) => [op, path.join('.'), value])), [['set', 'engines.claude.enabled', true]])
    assert.equal(page.guide.friends(), 1)
    assert.ok(page.guide.text(page.row('claude')).includes(guideWords().en.agents.engine.on))
    assert.equal(page.buttons(page.row('claude')).length, 0)
    assert.equal(page.buttons(page.row('codex')).length, 1, 'the other one was touched')
    await page.guide.pass(60_000)
    assert.equal(page.reads(), before, 'the programs are run again and again')
  })
  caseTest('GUIDE-ENGINE-EP-01', 'route', 'a route that fails or is missing: no row, and the DSHs are as before; the target of the agents themselves is no DSH and has no row', async (t) => {
    const targets = [{ targetId: TARGET.id(1), endpointEpoch: TARGET.epoch, kind: 'remote', name: 'FBTEST DSH', url: 'x', state: STATE.connected }, { targetId: 'local', endpointEpoch: TARGET.epoch, kind: 'local', name: 'Coding agents', url: '', state: STATE.connected }]
    for (const answer of [() => ({ status: HTTP.notFound, text: '' }), () => ({ status: HTTP.ok, json: { engines: 'x' } }), () => 'reject']) {
      await t.test(String(answer), async (part) => {
        const page = await open(part, { answer, targets })
        assert.equal(page.rows().length, 0)
        assert.deepEqual(page.guide.byHook(HOOK.target).map(({ props }) => props[HOOK.target]), [TARGET.id(1)])
      })
    }
  })
}
