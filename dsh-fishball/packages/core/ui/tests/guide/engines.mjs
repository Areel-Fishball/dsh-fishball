/**
 * This computer's coding agents on the guide's second page: the row of each, what it says, the one press that switches one on, and what the
 * page says while they are looked for or could not be read. Techniques: DT (there or not × usable or why not × on or off), BVA (none, one,
 * several), ST (looking → listed or unread → read again; off → on), EP (en, zh; how the route fails).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/wait'
import { ENGINE, HOOK, LANGS, MODEL, SETTING, TARGET } from './constants.mjs'
import { guidePage } from './page.mjs'
import { guideWords } from './world.mjs'

const ROW = ENGINE.row
const CORE = 'fishball-core'
const { http: HTTP, state: STATE } = TARGET
const agent = (engine, name, more) => ({ engine, name, enabled: false, ready: true, version: '1.2.3', ...more })
const missing = (engine, name, more) => agent(engine, name, { ready: false, reason: ENGINE.missing, version: undefined, ...more })
const SEVERAL = Object.freeze([agent('claude', 'Claude Code'), missing('fbtest-agent', 'FBTEST Agent'), agent('codex', 'Codex', { enabled: true })])
const listed = (engines) => ({ status: HTTP.ok, json: { engines } })
/** Every way in which the agents cannot be read. */
const UNREAD = Object.freeze({
  'no route': () => ({ status: HTTP.notFound, text: '' }), 'an error': () => ({ status: HTTP.unavailable, json: { engines: SEVERAL } }), 'no answer': () => 'reject',
  'no list': () => listed('x'), 'an empty body': () => ({ status: HTTP.ok, json: null }), 'no JSON': () => ({ status: HTTP.ok, text: '<html>' }),
})

async function open(t, { engines, answer = () => listed(engines), targets = [], lang = 'en' }) {
  const route = { reads: 0, answer }
  const guide = await guidePage(t, {
    saved: { [SETTING.done]: false }, model: { provider: MODEL.provider, model: MODEL.id }, virtual: true, elements: true, lang,
    prepare(world) {
      world.route(ENGINE.route, () => { route.reads++; return route.answer() }, { method: 'GET' })
      world.route(TARGET.route.list, () => ({ status: HTTP.ok, json: { version: 1, targets } }), { method: 'GET' })
    },
  })
  const second = async () => { await guide.open(); await guide.pressHook(HOOK.next); await guide.settle() }
  await second()
  const rows = () => guide.byHook(ROW)
  const alerts = () => guide.nodes().filter(({ props }) => props.role === 'alert').map((node) => guide.text(node))
  return {
    guide, rows, route, second,
    back: async () => { await guide.press(guide.nodes().find((node) => node.tag === 'button' && guide.text(node) === guideWords()[lang].back)); await guide.settle() },
    names: () => rows().map(({ props }) => props[ROW]),
    row: (engine) => rows().find(({ props }) => props[ROW] === engine),
    buttons: (row) => guide.within(row).filter(({ tag }) => tag === 'button'),
    /** Which of the two lines about all agents the page has; the one about a failure is an alert. */
    says() {
      const text = guide.text()
      const has = { looking: text.includes(ENGINE[lang].looking), unread: text.includes(ENGINE[lang].unread) }
      assert.equal(alerts().some((alert) => alert.includes(ENGINE[lang].unread)), has.unread, 'the failure is no alert')
      return Object.keys(has).filter((key) => has[key])
    },
  }
}

export function registerEngineCases() {
  for (const lang of LANGS) {
    const words = guideWords()[lang].agents.engine
    caseTest('GUIDE-ENGINE-DT-01', lang, 'one row for each agent, with its version and what holds of it; only one that can be used and is off has a button; one that is not there says so, also when it was switched on', async (t) => {
      const table = [
        [agent('codex', 'Codex', {}), words.found, true], [agent('codex', 'Codex', { enabled: true }), words.on, false],
        [missing('codex', 'Codex'), ENGINE[lang].missing, false], [missing('codex', 'Codex', { enabled: true }), ENGINE[lang].missing, false],
        ...['too-old', 'untested', 'newer', 'not-signed-in', 'failed'].map((reason) => [agent('codex', 'Codex', { ready: false, reason }), words.reason[reason], false]),
      ]
      for (const [one, says, button] of table) {
        await t.test(`${one.reason ?? 'ready'}, ${one.enabled ? 'on' : 'off'}`, async (part) => {
          const page = await open(part, { engines: [one, missing('claude', 'Claude Code')], lang })
          assert.deepEqual(page.names(), ['codex', 'claude'])
          const text = page.guide.text(page.row('codex'))
          for (const shown of [one.version ? 'Codex 1.2.3' : 'Codex', says]) assert.ok(text.includes(shown), `${text} does not say ${shown}`)
          assert.equal(text.includes('undefined'), false, text)
          assert.equal(page.buttons(page.row('codex')).length, button ? 1 : 0)
          assert.equal(page.row('codex').props[HOOK.state] === ENGINE.missing, one.reason === ENGINE.missing)
          if (one.reason === ENGINE.missing) assert.equal(page.guide.friends(), 0, 'a friend that is not there')
        })
      }
    })
    caseTest('GUIDE-ENGINE-ST-02', 'looking, ' + lang, 'the route has not answered → the page says that it looks and has no row; once it has, the rows are there and the line is gone', async (t) => {
      const answer = deferred()
      const page = await open(t, { answer: () => answer.promise, lang })
      assert.deepEqual([page.says(), page.names()], [['looking'], []])
      answer.resolve(listed(SEVERAL))
      await page.guide.settle()
      assert.deepEqual([page.says(), page.names()], [[], SEVERAL.map(({ engine }) => engine)])
    })
    caseTest('GUIDE-ENGINE-EP-01', lang, 'the route cannot be read → an alert says so, there is no row, and the DSHs are as before; the target of the agents themselves is no DSH and has no row', async (t) => {
      const targets = [{ targetId: TARGET.id(1), endpointEpoch: TARGET.epoch, kind: 'remote', name: 'FBTEST DSH', url: 'x', state: STATE.connected }, { targetId: 'local', endpointEpoch: TARGET.epoch, kind: 'local', name: 'Coding agents', url: '', state: STATE.connected }]
      for (const [how, answer] of Object.entries(UNREAD)) {
        await t.test(how, async (part) => {
          const page = await open(part, { answer, targets, lang })
          assert.deepEqual([page.says(), page.names()], [['unread'], []])
          assert.deepEqual(page.guide.byHook(HOOK.target).map(({ props }) => props[HOOK.target]), [TARGET.id(1)])
        })
      }
    })
  }
  for (const [part, engines] of [['none', []], ['one', SEVERAL.slice(1, 2)], ['several', SEVERAL], ['several, the other way round', [...SEVERAL].reverse()]]) {
    caseTest('GUIDE-ENGINE-BVA-03', part, 'the route answers with ' + part + ' → exactly these rows in the route\'s order, and a friend for one that is on alone', async (t) => {
      const page = await open(t, { engines })
      assert.deepEqual([page.says(), page.names()], [[], engines.map(({ engine }) => engine)])
      for (const { engine, name } of engines) assert.ok(page.guide.text(page.row(engine)).includes(name), name)
      assert.equal(page.guide.friends(), engines.filter(({ enabled }) => enabled).length)
    })
  }
  caseTest('GUIDE-ENGINE-ST-01', 'switched on', 'a press writes that one switch and nothing else, the row then says that it is on, and the fish gets a friend; the look is not repeated by itself', async (t) => {
    const page = await open(t, { engines: [agent('codex', 'Codex'), agent('claude', 'Claude Code')] })
    const before = page.route.reads
    await page.guide.press(page.buttons(page.row('claude'))[0])
    await page.guide.settle()
    assert.deepEqual(page.guide.world.mutations.filter(({ ns }) => ns === CORE).flatMap(({ ops }) => ops.map(({ op, path, value }) => [op, path.join('.'), value])), [['set', 'engines.claude.enabled', true]])
    assert.equal(page.guide.friends(), 1)
    assert.ok(page.guide.text(page.row('claude')).includes(guideWords().en.agents.engine.on))
    assert.equal(page.buttons(page.row('claude')).length, 0)
    assert.equal(page.buttons(page.row('codex')).length, 1, 'the other one was touched')
    await page.guide.pass(60_000)
    assert.equal(page.route.reads, before, 'the programs are run again and again')
  })
  for (const how of ['an error', 'no answer', 'no list']) {
    caseTest('GUIDE-ENGINE-ST-03', 'read, then ' + how, `the agents were read, the owner goes back and on again and the route gives ${how} → the rows stay, while it looks and after`, async (t) => {
      const page = await open(t, { engines: SEVERAL })
      const names = SEVERAL.map(({ engine }) => engine)
      const [answer, { reads }] = [deferred(), { ...page.route }]
      page.route.answer = () => answer.promise
      await page.back()
      await page.guide.pressHook(HOOK.next)
      assert.ok(page.route.reads > reads, 'the page opened again without looking')
      assert.deepEqual(page.names(), names, 'while it looks')
      answer.resolve(UNREAD[how]())
      await page.guide.settle()
      assert.deepEqual(page.names(), names, 'after it failed')
    })
  }
  caseTest('GUIDE-ENGINE-ST-03', 'unread, then read', 'the agents could not be read, the guide is opened again and the route answers → the rows are there, the alert is gone', async (t) => {
    const page = await open(t, { answer: UNREAD['no answer'] })
    assert.deepEqual([page.says(), page.names()], [['unread'], []])
    page.route.answer = () => listed(SEVERAL)
    await page.guide.close()
    await page.second()
    assert.deepEqual([page.says(), page.names()], [[], SEVERAL.map(({ engine }) => engine)])
  })
}
