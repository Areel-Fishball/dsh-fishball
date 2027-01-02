/**
 * The local DSH's row on the guide's second page, and below it the one that chooses its default model. Techniques: EP (what the route answers, how a read or a press fails), DT (state × step /
 * problem / model → words, marks and buttons; the local DSH × the other ones → the rows and the offer to connect one), ST (the way from absent
 * to connected; the ways out of the step), BVA (the time between two reads).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/wait'
import { HOOK, LANGS, LOCAL, MODEL, SETTING, TARGET, TIME } from './constants.mjs'
import { menuButton } from './choice.mjs'
import { MODEL_TEST, guidePage } from './page.mjs'
import { pressText } from './step.mjs'
import { guideWords } from './world.mjs'
import { textsOf } from './words.mjs'

const { route: ROUTE, targetId: ID } = LOCAL
const { state: STATE, http: HTTP } = TARGET
/** The external agents of a connected DSH (DESIGN §50): core's routes, page-relative, and the line's marks. */
const AGENTS = Object.freeze({ list: 'api/fishball/targets/agents', install: 'api/fishball/targets/agents/install', own: 'api/fishball/own-agents', line: 'data-fishball-guide-agents', button: 'data-fishball-guide-agents-install', pollMs: 1500 })
/** A page's look at the external agents, of Fishball's own DSH and of a connected one: it changes nothing. */
const isLook = (path) => path.endsWith(AGENTS.list) || path.endsWith(AGENTS.own) || path.endsWith(MODEL_TEST)
const NESTED = 'http://fbtest.example/fishball-child/'
const KIND = Object.freeze({ parent: 'parent', remote: 'remote' })
const WORDED = 'FBTEST other DSH'
/** What the button for joining a DSH says: with no other one connected, and with one. */
const JOIN = (({ join, another }) => Object.freeze({ none: join, some: another }))(guideWords().en.agents)
const show = (value) => JSON.stringify(value)
const json = (value) => ({ status: HTTP.ok, json: value })
const target = (targetId, state, more = {}) => ({ targetId, endpointEpoch: TARGET.epoch, kind: KIND.remote, name: WORDED, url: 'http://127.0.0.1:1' + TARGET.endpoint, state, ...more })
const running = (more = {}) => ({ state: 'running', targetId: ID, model: 'ok', ...more })
/** Why a read gives nothing that can be used. */
const FAILURES = Object.freeze({
  missing: () => ({ status: HTTP.notFound, text: '' }), 'a server error': () => ({ status: HTTP.unavailable, json: {} }), 'no connection': () => 'reject', 'no JSON': () => ({ status: HTTP.ok, text: '<!doctype html>' }),
  null: () => json(null), 'a text': () => json('running'), 'no state': () => json({}), 'a number as state': () => json({ state: 1 }), 'null as state': () => json({ state: null }),
})

/** The guide on its second page. `local` is what the route answers, `models` what the one of its models does (none: it is missing) and `targets` what core lists, once `listed` is settled; both can be changed later. */
async function localPage(t, { local, models = FAILURES.missing, targets = [], listed, opened = true, ...options } = {}) {
  const desk = { answer: typeof local === 'function' ? local : () => json(local), targets, act: () => json({ ok: true }), reads: [], models, modelReads: 0, choices: [] }
  const guide = await guidePage(t, {
    saved: { [SETTING.done]: false }, model: { provider: MODEL.provider, model: MODEL.id }, virtual: true, elements: true, ...options,
    prepare(world) {
      world.route(ROUTE, (call) => { desk.reads.push(Date.now()); return desk.answer(call) }, { method: 'GET' })
      world.route(LOCAL.modelsRoute, () => { desk.modelReads += 1; return desk.models() }, { method: 'GET' })
      world.route(LOCAL.modelsRoute, (call) => { desk.choices.push(call.json()); return desk.choose(call.json()) }, { method: 'POST' })
      for (const act of ['install', 'start', 'stop', 'move', 'open']) world.route(`${ROUTE}/${act}`, (call) => desk.act(call), { method: 'POST' })
      world.route(TARGET.route.list, async () => { await listed; return json({ version: 1, targets: desk.targets }) }, { method: 'GET' })
    },
  })
  const row = () => guide.one(LOCAL.row)
  const within = (node, test) => guide.within(node).filter(test)
  const page = Object.assign(desk, {
    guide, row,
    says: (value) => { desk.answer = typeof value === 'function' ? value : () => json(value) },
    /** The local row's buttons, by what they ask for. */
    acts: () => within(row(), ({ props }) => props[LOCAL.act] !== undefined).map(({ props }) => props[LOCAL.act]),
    buttons: () => within(row(), ({ tag }) => tag === 'button'),
    label: (act) => guide.text(guide.one(LOCAL.act, act)).trim(),
    press: (act) => guide.pressHook(LOCAL.act, act),
    /** What the row says below its name: the texts of its nodes without the buttons, the first one being the name. */
    lines() {
      const pressed = new Set(page.buttons().flatMap((button) => guide.within(button)))
      return within(row(), (node) => !pressed.has(node) && node.children.some((child) => typeof child === 'string')).map((node) => guide.text(node).trim()).slice(1)
    },
    alerts: () => within(row(), ({ props }) => props.role === 'alert').map((node) => guide.text(node).trim()),
    /** Every DSH's row, by its target, or by its state where it has none. */
    rows: () => guide.nodes().filter(({ props }) => props[HOOK.state] !== undefined).map(({ props }) => props[HOOK.target] ?? props[HOOK.state]),
    offer: () => guide.byHook(HOOK.join).map((node) => guide.text(node)),
    /** What the page posted, by address; a look at a DSH's external agents changes nothing and is left out. */
    posts: () => guide.world.fetches.filter(({ method, path }) => method === 'POST' && !isLook(path)).map(({ url }) => url),
    turn: (name) => pressText(guide, name),
  })
  if (opened) {
    await guide.open()
    await guide.pressHook(HOOK.next)
    await guide.settle()
  }
  return page
}

/** Every text of the local row's own words. */
const ownWords = (lang) => textsOf({ local: guideWords()[lang].agents.local }).map(([, text]) => text)
/** What the row says for `local`, one text; it is one of the row's own. */
async function lineOf(t, lang, local, targets = []) {
  const page = await localPage(t, { local, targets, lang })
  const said = page.lines()
  assert.equal(said.length, 1, `${lang} ${show(local)} says ${show(said)}`)
  assert.ok(ownWords(lang).some((words) => said[0].includes(words)), `${said[0]} is not one of agents.local's words`)
  return { page, line: said[0] }
}
/** node:test has one mocked clock, so each page of a case is a sub-test. */
async function linesOf(t, lang, partitions) {
  const lines = []
  for (const [part, local, targets] of partitions) await t.test(part, async (one) => { lines.push((await lineOf(one, lang, local, targets)).line) })
  assert.equal(lines.length, partitions.length)
  return lines
}
const assertAllDiffer = (lines) => assert.equal(new Set(lines).size, lines.length, show(lines))
/** The states whose answer has more to say. */
const SAID = Object.freeze({ running: running(), working: { state: 'working', step: 'start' }, failed: { state: 'failed', problem: 'ended' } })
const CONNECTED = Object.freeze([target(ID, STATE.connected)])
/** The DSH that Fishball runs inside of, as core lists it for a hosted Fishball. */
const PARENT = 'parent'
const parent = (state, more = {}) => target(PARENT, state, { kind: KIND.parent, name: null, ...more })

/** Fishball inside the owner's DSH (dsh-instance): that DSH is connected by itself, so the page has no way to connect one by hand. */
export function registerEmbeddedCases() {
  for (const lang of LANGS) for (const [state, retry] of [[STATE.connected, false], [STATE.connecting, false], [STATE.failed, true], [STATE.notSet, true]]) {
    caseTest('GUIDE-EMBED-DT-01', `${state}, ${lang}`, `Fishball's own DSH is ${state} → its row says so${retry ? ' and tries again on a press' : ', without a button'}; no address or token is asked for`, async (t) => {
      const page = await localPage(t, { local: FAILURES.missing, targets: [parent(state)], lang })
      const { guide } = page
      const words = guideWords()[lang].agents
      const row = guide.one(HOOK.target, PARENT)
      assert.deepEqual([page.rows(), page.offer()], [[PARENT], []])
      for (const part of [words.here, words.state[state]]) assert.ok(guide.text(row).includes(part), `${guide.text(row)} lacks ${part}`)
      const buttons = guide.within(row).filter(({ tag }) => tag === 'button')
      assert.deepEqual(buttons.map((node) => guide.text(node).trim()), retry ? [words.retry] : [])
      if (!retry) return
      guide.world.route(TARGET.route.retry, () => { page.targets = [parent(STATE.connected)]; return json({ ok: true }) }, { method: 'POST' })
      await guide.press(buttons[0])
      await guide.settle()
      assert.deepEqual(guide.world.fetches.filter(({ method, path }) => method === 'POST' && !isLook(path)).map((call) => call.json()), [{ targetId: PARENT }])
      assert.deepEqual([guide.one(HOOK.target, PARENT).props[HOOK.state], page.offer()], [STATE.connected, []])
    })
  }
  caseTest('GUIDE-EMBED-ST-02', 'it connects by itself', 'connecting, then connected → the row follows without a press, and the fish gets one friend', async (t) => {
    const page = await localPage(t, { local: FAILURES.missing, targets: [parent(STATE.connecting)] })
    assert.equal(page.guide.friends(), 0)
    page.targets = [parent(STATE.connected)]
    await page.guide.pass(TIME.laterMs)
    assert.deepEqual([page.guide.one(HOOK.target, PARENT).props[HOOK.state], page.guide.friends(), page.offer(), page.posts()], [STATE.connected, 1, [], []])
  })
  caseTest('GUIDE-EMBED-EP-03', 'another DSH from the settings', 'its own DSH and another one → both rows, and none is offered', async (t) => {
    const page = await localPage(t, { local: FAILURES.missing, targets: [parent(STATE.connected), target(TARGET.id(1), STATE.connected)] })
    assert.deepEqual([page.rows(), page.offer()], [[PARENT, TARGET.id(1)], []])
  })
  for (const [part, targets, offer] of [['embedded', [parent(STATE.connected)], []], ['on its own', [], [JOIN.none]]]) {
    caseTest('GUIDE-EMBED-ST-04', part, `the list is not read yet → nothing is offered; read, Fishball ${part} → ${offer.length === 0 ? 'still nothing' : 'an existing DSH'}`, async (t) => {
      const gate = deferred()
      const page = await localPage(t, { local: FAILURES.missing, targets, listed: gate.promise })
      assert.deepEqual([page.rows(), page.offer()], [[], []])
      gate.resolve()
      await page.guide.settle()
      assert.deepEqual(page.offer(), offer)
    })
  }
}

/** DSH-NTR in a connected DSH, the step's second half. */
export function registerAgentCases() {
  const answering = (page, path, answer) => page.guide.world.route(path, (call) => { const { targetId } = call.json(); return json({ ok: true, agents: [], ...answer(targetId) }) }, { method: 'POST' })
  for (const [lang, say] of [['zh', { none: '未安装', busy: '安装中……', button: '安装 DSH-NTR' }], ['en', { none: 'Not Installed', busy: 'Installing…', button: 'Install DSH-NTR' }]]) {
    caseTest('GUIDE-AGENTS-ST-01', lang, 'not installed → the button posts once for that DSH → installing, asked again until it is ready → the agents\' names, without a button; Next goes on all the while', async (t) => {
      let now = { state: 'not-installed', offered: '0.9.2' }
      const asked = []
      const page = await localPage(t, { local: FAILURES.missing, targets: [], lang })
      answering(page, AGENTS.list, () => now)
      answering(page, AGENTS.install, (targetId) => { asked.push(targetId); now = { state: 'installing' }; return now })
      page.targets = [target(TARGET.id(1), STATE.connected), target(TARGET.id(2), STATE.failed)]
      await page.guide.pass(TIME.laterMs)
      const { guide } = page
      const lines = () => guide.byHook(AGENTS.line)
      assert.equal(lines().length, 1, 'one line, under the connected DSH only')
      assert.ok(guide.text(lines()[0]).includes(say.none))
      assert.equal(guide.text(guide.one(AGENTS.button)).trim(), say.button)
      await guide.press(guide.one(AGENTS.button))
      await guide.settle()
      assert.deepEqual([asked, guide.byHook(AGENTS.button).length, guide.text(lines()[0]).includes(say.busy)], [[TARGET.id(1)], 0, true])
      now = { state: 'ready', version: '0.9.2', agents: [{ name: 'Codex' }] }
      await guide.pass(AGENTS.pollMs + TIME.laterMs)
      assert.deepEqual([lines()[0].props[AGENTS.line], guide.text(lines()[0]).includes('Codex'), guide.byHook(AGENTS.button).length], ['ready', true, 0])
      assert.equal(guide.one(HOOK.next).props.disabled, undefined)
    })
  }
  caseTest('GUIDE-AGENTS-EP-02', 'the local DSH', 'the desktop app\'s own DSH is connected → its line stands under it; while it is not, there is none', async (t) => {
    const page = await localPage(t, { local: running(), targets: [target(ID, STATE.connecting)] })
    assert.equal(page.guide.byHook(AGENTS.line).length, 0)
    answering(page, AGENTS.list, () => ({ state: 'not-installed', offered: '0.9.2' }))
    page.targets = CONNECTED
    await page.guide.pass(TIME.laterMs)
    assert.equal(page.guide.byHook(AGENTS.line).length, 1)
  })
  caseTest('GUIDE-AGENTS-ST-03', 'a read that fails while it installs', 'the DSH does not answer once in the middle of an installation → still installing, and asked again', async (t) => {
    let now = () => ({ state: 'installing' })
    const page = await localPage(t, { local: FAILURES.missing, targets: [] })
    page.guide.world.route(AGENTS.list, () => { const answer = now(); return answer === undefined ? { status: HTTP.conflict, json: { ok: false, code: 'disconnected' } } : json({ ok: true, agents: [], ...answer }) }, { method: 'POST' })
    page.targets = [target(TARGET.id(1), STATE.connected)]
    await page.guide.pass(TIME.laterMs)
    now = () => undefined
    await page.guide.pass(AGENTS.pollMs * 2)
    assert.equal(page.guide.one(AGENTS.line).props[AGENTS.line], 'installing')
    now = () => ({ state: 'ready', version: '0.9.2' })
    await page.guide.pass(AGENTS.pollMs * 2)
    assert.equal(page.guide.one(AGENTS.line).props[AGENTS.line], 'ready')
  })
}

/** Models that the local DSH can have as its default: of two providers, with one model id at both, and two external agents, one with a model of its own. */
const OPTIONS = Object.freeze([
  { provider: MODEL.provider, model: MODEL.id, name: 'FBTEST One', group: 'FBTEST Provider' }, { provider: MODEL.provider, model: MODEL.second, name: 'FBTEST Two', group: 'FBTEST Provider' },
  { provider: MODEL.other, model: MODEL.id, name: 'FBTEST Three', group: 'FBTEST Other' },
  { provider: 'acp', model: 'codex', name: 'FBTEST Codex' }, { provider: 'acp', model: 'claude@opus', name: 'FBTEST Claude' },
])
const [ONE, TWO, THREE, , AGENT] = OPTIONS
const choiceOf = ({ provider, model }) => ({ provider, model })
const modelsOf = (chosen, options = OPTIONS) => () => json({ ok: true, options, ...(chosen === undefined ? {} : { chosen: choiceOf(chosen) }) })
/** Ways in which there is no model to choose. */
const NO_MODELS = Object.freeze({
  'no options': modelsOf(undefined, []), 'no options, one chosen': modelsOf(ONE, []), refused: () => json({ ok: false }), 'refused with a status': () => ({ status: HTTP.conflict, json: { ok: false } }),
  missing: FAILURES.missing, 'a server error': FAILURES['a server error'], 'no connection': FAILURES['no connection'], 'no JSON': FAILURES['no JSON'], null: FAILURES.null,
})
/** The page with the local DSH's models: `menu`, the button that opens them, `key()` the row's mark, undefined without the row, `said()` the row's alerts. A choice is taken, as its route does, unless the case sets `choose`. */
async function modelPage(t, { local = running(), models = modelsOf(ONE), lang = 'en', targets = CONNECTED, ...options } = {}) {
  const page = await localPage(t, { local, models, lang, targets, ...options })
  page.choose = (chosen) => { page.models = modelsOf(chosen); return page.models() }
  const rows = () => page.guide.byHook(LOCAL.choice.hook)
  return Object.assign(page, {
    menu: menuButton(page.guide, LOCAL.choice[lang]),
    key() { assert.ok(rows().length <= 1, 'more than one row'); return rows()[0]?.props[LOCAL.choice.hook] },
    said: () => page.guide.within(rows()[0]).filter(({ props }) => props.role === 'alert').map((node) => page.guide.text(node).trim()),
    focus: () => page.guide.tells(new Event('focus')),
  })
}
/** Long enough for the state to be read several times. */
const POLLS_MS = LOCAL.gap.idle[1] * 4

/** The local DSH's default model, and the plugins that are copied into it. */
export function registerLocalModelCases() {
  for (const lang of LANGS) {
    for (const [part, chosen] of [['a model', TWO], ['the same model id at another provider', THREE], ['an external agent', AGENT], ['none', undefined]]) {
      caseTest('GUIDE-LOCAL-MODEL-DT-01', `${part}, ${lang}`, `it runs with models, chosen: ${part} → one row named as its default model, with the chosen one's name; its menu has the models under their providers' names and the agents under that of the external agents' line`, async (t) => {
        const page = await modelPage(t, { models: modelsOf(chosen), lang })
        const { guide, menu } = page
        assert.equal(page.key() === '', chosen === undefined, 'the mark: ' + page.key())
        if (chosen !== undefined) assert.ok(menu.says().includes(chosen.name), menu.says())
        else assert.deepEqual(OPTIONS.filter(({ name }) => menu.says().includes(name)), [])
        await menu.press()
        const lines = menu.lines()
        const agents = lines.at(-3)
        assert.deepEqual(lines, [['FBTEST Provider'], ONE.name, TWO.name, ['FBTEST Other'], THREE.name, agents, 'FBTEST Codex', AGENT.name])
        assert.ok(Array.isArray(agents) && agents[0].trim() !== '' && guide.text(guide.one(AGENTS.line)).startsWith(agents[0]), show(agents))
        assert.deepEqual(menu.selected(), chosen === undefined ? [] : [chosen.name])
      })
    }
    caseTest('GUIDE-LOCAL-MODEL-EP-09', lang, 'plugins are being copied → the row says so, which is no alert and has no button; once they are there it says what it says when connected', async (t) => {
      const page = await modelPage(t, { local: running({ copying: true }), lang })
      const [line, ...more] = page.lines()
      assert.deepEqual([more, page.alerts(), page.acts()], [[], [], []])
      assert.match(line, lang === 'zh' ? /复制.*插件|插件.*复制/ : /cop(?:y|ied).*plugin|plugin.*cop(?:y|ied)/i)
      page.says(running())
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual([page.lines().length, page.lines()[0] === line, page.alerts()], [1, false, []])
    })
    caseTest('GUIDE-LOCAL-MODEL-EP-10', lang, 'some plugins could not be installed → one alert says so, with the button that opens its page', async (t) => {
      const page = await modelPage(t, { local: running({ missing: ['fbtest-a', 'fbtest-b'] }), lang })
      assert.equal(page.alerts().length, 1)
      assert.deepEqual([page.lines(), page.acts()], [page.alerts(), ['open']])
      assert.match(page.alerts()[0], lang === 'zh' ? /插件/ : /plugin/i)
    })
  }

  for (const [part, models] of Object.entries(NO_MODELS)) {
    caseTest('GUIDE-LOCAL-MODEL-EP-02', part, `its models: ${part} → no row to choose one, and the rest of the page is as without that route`, async (t) => {
      const page = await modelPage(t, { models })
      await page.guide.pass(TIME.laterMs)
      assert.ok(page.modelReads > 0, 'never read')
      assert.equal(page.key(), undefined)
      assert.deepEqual([page.row().props[LOCAL.row], page.rows(), page.lines().length, page.alerts(), page.acts(), page.offer(), page.guide.byHook(AGENTS.line).length], ['running', [ID], 1, [], [], [JOIN.some], 1])
      page.says({ state: 'stopped' })
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual([page.row().props[LOCAL.row], page.acts()], ['stopped', ['start']])
    })
  }
  for (const state of LOCAL.states.filter((one) => one !== 'running')) {
    caseTest('GUIDE-LOCAL-MODEL-DT-03', state, `it is ${state} → its models are not read, and there is no row to choose one`, async (t) => {
      const page = await modelPage(t, { local: { state, targetId: ID } })
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual([page.modelReads, page.key()], [0, undefined])
    })
  }
  caseTest('GUIDE-LOCAL-MODEL-ST-03', 'running and stopped', 'absent, running, stopped → the row to choose a model is there only while it runs', async (t) => {
    const page = await modelPage(t, { local: { state: 'absent' } })
    const there = [page.key() !== undefined]
    for (const local of [running(), { state: 'stopped' }]) { page.says(local); await page.guide.pass(TIME.laterMs); there.push(page.key() !== undefined) }
    assert.deepEqual(there, [false, true, false])
  })

  for (const [part, next] of [['a model', TWO], ['the same model id at another provider', THREE], ['an external agent', AGENT]]) {
    caseTest('GUIDE-LOCAL-MODEL-ST-04', part, `${part} is chosen → its provider and model are posted once, and the row shows it, also after later reads`, async (t) => {
      const page = await modelPage(t)
      const before = page.key()
      await page.menu.choose(next.name)
      for (const wait of [0, POLLS_MS]) {
        await page.guide.pass(wait)
        assert.deepEqual(page.choices, [choiceOf(next)])
        assert.ok(page.menu.says().includes(next.name), page.menu.says())
        assert.notEqual(page.key(), before)
        assert.deepEqual(page.said(), [])
      }
    })
  }
  for (const [part, fails] of [['ok: false', () => json({ ok: false })], ['a conflict', () => ({ status: HTTP.conflict, json: { ok: false } })], ['a server error', FAILURES['a server error']], ['no connection', () => 'reject']]) {
    caseTest('GUIDE-LOCAL-MODEL-ST-05', part, `a choice fails (${part}) → the row says so as an alert and the old choice stays; one that works then is shown, without the alert`, async (t) => {
      const page = await modelPage(t)
      const [before, takes] = [page.key(), page.choose]
      page.choose = fails
      await page.menu.choose(TWO.name)
      assert.deepEqual([page.choices.length, page.key(), page.said().length, page.alerts()], [1, before, 1, []])
      assert.notEqual(page.said()[0], '')
      assert.ok(page.menu.says().includes(ONE.name), page.menu.says())
      page.choose = takes
      await page.menu.choose(TWO.name)
      assert.ok(page.menu.says().includes(TWO.name), page.menu.says())
      assert.deepEqual(page.said(), [])
    })
  }
  caseTest('GUIDE-LOCAL-MODEL-ST-12', 'an older read', 'the focus starts a read, another model is chosen and taken, and only then that read answers with the old one → the row shows the new choice', async (t) => {
    const page = await modelPage(t)
    const gate = deferred()
    page.models = async () => { await gate.promise; return modelsOf(ONE)() }
    await page.focus()
    await page.menu.choose(TWO.name)
    gate.resolve()
    await page.guide.pass(POLLS_MS)
    assert.deepEqual(page.choices, [choiceOf(TWO)])
    assert.ok(page.menu.says().includes(TWO.name), page.menu.says())
  })
  caseTest('GUIDE-LOCAL-MODEL-EP-06', 'the chosen one', 'what is chosen already is chosen → nothing is sent and the row stays', async (t) => {
    const page = await modelPage(t)
    const before = page.key()
    await page.menu.choose(ONE.name)
    assert.deepEqual([page.choices, page.key(), page.said()], [[], before, []])
  })

  const NAMES = Object.freeze(['fbtest-a'])
  /** What the local DSH's own row says: its problem with the model, or the plugins that are not there, or nothing bad. */
  for (const [model, missing, options, says] of [
    ['none', undefined, false, 'none'], ['none', undefined, true, undefined], ['login', undefined, false, 'login'], ['login', undefined, true, 'login'], ['ok', undefined, true, undefined],
    ['none', NAMES, false, 'none'], ['none', NAMES, true, 'missing'], ['login', NAMES, false, 'login'], ['login', NAMES, true, 'login'], ['ok', NAMES, false, 'missing'], ['ok', NAMES, true, 'missing'],
  ]) {
    caseTest('GUIDE-LOCAL-MODEL-DT-07', `${model}, ${missing === undefined ? 'all plugins' : 'plugins missing'}, ${options ? 'models' : 'no models'}`, `its model is ${model}, ${missing === undefined ? 'no plugin is missing' : 'plugins are missing'}, ${options ? 'there are models' : 'there is no model'} to choose → ${says === undefined ? 'nothing bad and no button' : `the alert on "${says}" alone, with the button that opens its page`}`, async (t) => {
      const page = await modelPage(t, { local: running({ model, missing }), models: options ? modelsOf() : NO_MODELS['no options'] })
      const { local } = guideWords().en.agents
      const texts = { none: local.model.none, login: local.model.login, missing: local.missing }
      assert.deepEqual([page.alerts(), page.acts()], says === undefined ? [[], []] : [[texts[says]], ['open']])
      assert.equal(page.key() !== undefined, options)
    })
  }

  caseTest('GUIDE-LOCAL-MODEL-ST-08', 'when they are read', 'the model or the copying changes, or the window gets the focus → the models are read once more and shown; the state read again, or another part of it changed → not', async (t) => {
    const page = await modelPage(t, { models: modelsOf(undefined, OPTIONS.slice(0, 1)) })
    const reads = []
    const after = async (change) => { const before = page.modelReads; await change(); await page.guide.pass(POLLS_MS); reads.push(page.modelReads - before) }
    assert.equal(page.modelReads, 1)
    await after(() => {})
    await after(() => page.says(running({ model: 'login' })))
    await after(() => page.says(running({ model: 'login', missing: NAMES })))
    await after(() => page.says(running({ model: 'login', copying: true })))
    page.models = modelsOf(AGENT)
    await after(() => page.says(running({ model: 'login' })))
    assert.ok(page.menu.says().includes(AGENT.name), page.menu.says())
    page.models = modelsOf(THREE)
    await after(() => page.focus())
    assert.ok(page.menu.says().includes(THREE.name), page.menu.says())
    assert.deepEqual(reads, [0, 1, 0, 1, 1, 1])
  })
  caseTest('GUIDE-LOCAL-MODEL-ST-08', 'a failed read', 'the first read fails and the route works later → the row comes, and no read follows', async (t) => {
    const page = await modelPage(t, { models: FAILURES['no connection'] })
    assert.equal(page.key(), undefined)
    page.models = modelsOf(ONE)
    await page.guide.pass(POLLS_MS)
    assert.ok(page.menu.says().includes(ONE.name))
    const { modelReads } = page
    await page.guide.pass(POLLS_MS)
    assert.equal(page.modelReads, modelReads)
  })
  caseTest('GUIDE-LOCAL-MODEL-ST-08', 'a read that fails after a good one', 'the focus comes back and the route fails → the row stays as it was', async (t) => {
    const page = await modelPage(t)
    const before = page.key()
    page.models = FAILURES['no connection']
    await page.focus()
    await page.guide.pass(POLLS_MS)
    assert.deepEqual([page.key(), page.menu.says().includes(ONE.name)], [before, true])
  })
  for (const [way, leave] of [['Next', (page) => page.guide.pressHook(HOOK.next)], ['closed', (page) => page.guide.close()]]) {
    caseTest('GUIDE-LOCAL-MODEL-ST-08', `left, ${way}`, `the step is left (${way}) and the window gets the focus → neither the state nor the models are read`, async (t) => {
      const page = await modelPage(t)
      await leave(page)
      const before = [page.reads.length, page.modelReads]
      await page.focus()
      await page.guide.pass(LOCAL.quietMs)
      assert.deepEqual([page.reads.length, page.modelReads], before)
    })
  }

  caseTest('GUIDE-LOCAL-MODEL-ST-11', 'copied', 'the copying ends → the external agents of that DSH are read anew and shown, without the focus', async (t) => {
    const page = await modelPage(t, { local: { state: 'absent' }, targets: [] })
    let now = { state: 'not-installed', offered: '0.9.2' }
    let asked = 0
    page.guide.world.route(AGENTS.list, (call) => { assert.equal(call.json().targetId, ID); asked += 1; return json({ ok: true, agents: [], ...now }) }, { method: 'POST' })
    page.says(running({ copying: true }))
    page.targets = CONNECTED
    await page.guide.pass(TIME.laterMs)
    assert.equal(page.guide.one(AGENTS.line).props[AGENTS.line], 'not-installed')
    now = { state: 'ready', version: '0.9.2', agents: [{ name: 'Codex' }] }
    const before = asked
    await page.guide.pass(POLLS_MS)
    assert.equal(asked, before, 'read although nothing changed')
    page.says(running())
    await page.guide.pass(TIME.laterMs)
    const [line, ...more] = page.guide.byHook(AGENTS.line)
    assert.deepEqual([asked - before, more.length, line.props[AGENTS.line], page.guide.text(line).includes('Codex')], [1, 0, 'ready', true])
  })
}

export function registerLocalCases() {
  for (const [part, answer] of Object.entries(FAILURES)) {
    caseTest('GUIDE-LOCAL-EP-01', part, `the route gives ${part} → no local row; the other DSHs and the offer to connect one are as before`, async (t) => {
      const page = await localPage(t, { local: answer, targets: [target(TARGET.id(1), STATE.connected)] })
      await page.guide.pass(TIME.laterMs)
      assert.ok(page.reads.length > 0, 'never read')
      assert.equal(page.row(), undefined)
      assert.deepEqual([page.rows(), page.offer()], [[TARGET.id(1)], [JOIN.some]])
      assert.deepEqual(page.posts(), [])
      page.targets = []
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual([page.rows(), page.offer()], [[], [JOIN.none]])
    })
  }
  caseTest('GUIDE-LOCAL-ST-02', 'first failed, then read', 'the first read fails and a later one works → the row comes', async (t) => {
    const page = await localPage(t, { local: FAILURES['no connection'] })
    assert.equal(page.row(), undefined)
    page.says({ state: 'absent' })
    await page.guide.pass(LOCAL.gap.idle[1])
    assert.equal(page.row()?.props[LOCAL.row], 'absent')
  })
  for (const base of ['http://fbtest.example/', NESTED]) {
    caseTest('GUIDE-LOCAL-EP-03', base, 'the state is read, and a press sent, relative to the page\'s own address', async (t) => {
      const page = await localPage(t, { local: { state: 'absent' }, base })
      await page.press('install')
      const asked = page.guide.world.fetches.filter(({ url }) => url.includes(ROUTE)).map(({ method, url }) => method + ' ' + url)
      assert.deepEqual([...new Set(asked)], [`GET ${base}${ROUTE}`, `POST ${base}${ROUTE}/install`])
    })
  }

  for (const state of LOCAL.states) {
    for (const targetId of [undefined, ID]) {
      caseTest('GUIDE-LOCAL-DT-04', `${state}, ${targetId === undefined ? 'no target' : 'a target'}`, 'one row with its state, and its target when it has one, before the other DSHs', async (t) => {
        const page = await localPage(t, { local: { state, targetId }, targets: [target(TARGET.id(1), STATE.connected), target(TARGET.id(2), STATE.failed)] })
        assert.equal(page.guide.byHook(LOCAL.row).length, 1)
        const { props } = page.row()
        assert.deepEqual([props[LOCAL.row], props[HOOK.state], props[HOOK.target]], [state, state, targetId])
        assert.deepEqual(page.rows(), [targetId ?? state, TARGET.id(1), TARGET.id(2)])
      })
    }
  }

  for (const [part, local, acts] of [
    ['absent', { state: 'absent' }, ['install']], ['stopped', { state: 'stopped' }, ['start']], ['working', { state: 'working' }, ['stop']], ['running', running(), []], ['stopping', { state: 'stopping' }, []],
    ...LOCAL.steps.map((step) => ['working, ' + step, { state: 'working', step }, ['stop']]),
    ['failed, no problem named', { state: 'failed' }, ['start']], ...LOCAL.problems.map((problem) => ['failed, ' + problem, { state: 'failed', problem }, problem === 'port' ? ['move', 'start'] : ['start']]),
    ['stopped, a port problem from before', { state: 'stopped', problem: 'port' }, ['start']],
    ['running without a model', running({ model: 'none' }), ['open']], ['running, a sign-in needed', running({ model: 'login' }), ['open']],
    ['failed, its token is off and its page is there', { state: 'failed', problem: 'token', isUp: true }, ['open', 'start']],
  ]) {
    caseTest('GUIDE-LOCAL-DT-05', part, `${part} → ${acts.length === 0 ? 'no button' : 'the buttons ' + acts.join(', ')}; each POSTs its own address once, and the state is read again at once`, async (t) => {
      const page = await localPage(t, { local, targets: CONNECTED })
      assert.equal(page.row()?.props[LOCAL.row], local.state)
      assert.deepEqual(page.acts().sort(), acts)
      assert.equal(page.buttons().length, acts.length, 'a button without an act')
      for (const act of acts) {
        assert.notEqual(page.label(act), '')
        const { fetches } = page.guide.world
        const before = fetches.length
        await page.press(act)
        // A read of its models that failed is made again with each read of the state, so it is not counted here.
        const asked = fetches.slice(before).filter(({ path }) => path.includes(ROUTE) && !path.endsWith(LOCAL.modelsRoute)).map(({ method, path }) => method + ' ' + path)
        assert.deepEqual(asked, [`POST /${ROUTE}/${act}`, `GET /${ROUTE}`])
      }
    })
  }
  for (const [part, act] of [['refused', () => ({ status: HTTP.conflict, json: { ok: false } })], ['no connection', () => 'reject']]) {
    caseTest('GUIDE-LOCAL-EP-06', part, `a press meets ${part} → the state is read again all the same, and the row stays`, async (t) => {
      const page = await localPage(t, { local: { state: 'absent' } })
      page.act = act
      const { length } = page.reads
      await page.press('install')
      assert.equal(page.reads.length, length + 1)
      assert.deepEqual(page.acts(), ['install'])
    })
  }
  for (const [part, answer, opened] of [['an address', { ok: true, url: 'http://127.0.0.1:1/?token=fbtest' }, ['http://127.0.0.1:1/?token=fbtest']], ['none', { ok: false }, []]]) {
    caseTest('GUIDE-LOCAL-EP-19', part, `the press for its page is answered with ${part} → ${opened.length} window of its own`, async (t) => {
      const page = await localPage(t, { local: running({ model: 'none' }) })
      page.act = () => json(answer)
      const { window } = page.guide.world.page
      const calls = []
      window.open = (...args) => { calls.push(args) }
      await page.press('open')
      assert.deepEqual(calls.map(([url]) => url), opened)
      for (const [, target, features] of calls) assert.deepEqual([target, features], ['_blank', 'noopener'])
    })
  }
  for (const lang of LANGS) {
    caseTest('GUIDE-LOCAL-DT-07', lang, 'the button of a failure says that it tries again and the one of a running work that it cancels; every other one has its own words', async (t) => {
      const labels = {}
      for (const [name, act, local] of [['install', 'install', { state: 'absent' }], ['start', 'start', { state: 'stopped' }], ['move', 'move', { state: 'failed', problem: 'port' }], ['retry', 'start', { state: 'failed', problem: 'port' }], ['cancel', 'stop', { state: 'working', step: 'prepare' }]]) {
        await t.test(name, async (one) => { labels[name] = (await localPage(one, { local, lang })).label(act) })
      }
      const { retry, cancel } = guideWords()[lang].agents.local
      assert.deepEqual([labels.retry, labels.cancel], [retry, cancel])
      assertAllDiffer(Object.values(labels))
    })

    caseTest('GUIDE-LOCAL-DT-08', 'states, ' + lang, 'every state says something of its own', async (t) => {
      assertAllDiffer(await linesOf(t, lang, LOCAL.states.map((state) => [state, SAID[state] ?? { state }, CONNECTED])))
    })
    for (const [part, local] of [['working without a step', { state: 'working' }], ['failed without a problem', { state: 'failed' }], ['running without a word on the model', running({ model: undefined })]]) {
      caseTest('GUIDE-LOCAL-EP-18', `${part}, ${lang}`, `${part} → the row still says something`, async (t) => { await lineOf(t, lang, local, CONNECTED) })
    }
    caseTest('GUIDE-LOCAL-DT-08', 'steps, ' + lang, 'while it works, the row says which step it is at', async (t) => {
      assertAllDiffer(await linesOf(t, lang, LOCAL.steps.map((step) => [step, { state: 'working', step }])))
    })
    caseTest('GUIDE-LOCAL-DT-08', 'problems, ' + lang, 'every problem has words of its own', async (t) => {
      assertAllDiffer(await linesOf(t, lang, LOCAL.problems.map((problem) => [problem, { state: 'failed', problem }])))
    })
    caseTest('GUIDE-LOCAL-DT-08', 'models, ' + lang, 'connected with a model, with none, and with one that needs a sign-in are told apart', async (t) => {
      assertAllDiffer(await linesOf(t, lang, LOCAL.models.map((model) => [model, running({ model }), CONNECTED])))
    })
  }
  for (const [part, local, bad] of [
    ...LOCAL.states.filter((state) => !(state in SAID)).map((state) => [state, { state }, false]), ...LOCAL.steps.map((step) => ['working, ' + step, { state: 'working', step }, false]),
    ...LOCAL.problems.map((problem) => ['failed, ' + problem, { state: 'failed', problem }, true]), ['running, ok', running(), false], ['stopped, not saved', { state: 'stopped', problem: 'save' }, true], ['running, none', running({ model: 'none' }), true], ['running, login', running({ model: 'login' }), true],
  ]) {
    caseTest('GUIDE-LOCAL-DT-09', part, `${part} → the line is ${bad ? 'marked as bad, for a screen reader too' : 'nothing bad'}`, async (t) => {
      const { page, line } = await lineOf(t, 'en', local, CONNECTED)
      assert.deepEqual(page.alerts(), bad ? [line] : [])
    })
  }
  for (const lang of LANGS) {
    caseTest('GUIDE-LOCAL-DT-10', lang, 'it runs, but core has no connection to it → whatever core knows of it, the row says the same, and not what it says when connected', async (t) => {
      const [connected, ...waiting] = await linesOf(t, lang, [
        ['connected', running(), CONNECTED], ['not listed', running(), []], ['another one is connected', running(), [target(TARGET.id(1), STATE.connected)]],
        ...[STATE.connecting, STATE.failed, STATE.notSet].map((state) => [state, running(), [target(ID, state)]]),
        ['no target named', running({ targetId: undefined }), [target(TARGET.id(1), STATE.connected)]],
      ])
      assert.equal(new Set(waiting).size, 1, show(waiting))
      assert.notEqual(waiting[0], connected)
    })
  }

  for (const [part, local, targets, rows, offer] of [
    ['nothing else', { state: 'absent' }, [], ['absent'], 'none'],
    ['connected, alone', running(), CONNECTED, [ID], 'some'],
    ['connecting', running(), [target(ID, STATE.connecting)], [ID], 'none'],
    ['running, core does not know it', running(), [], [ID], 'none'],
    ['absent, another one connected', { state: 'absent' }, [target(TARGET.id(1), STATE.connected)], ['absent', TARGET.id(1)], 'some'],
    ['absent, another one failed', { state: 'absent' }, [target(TARGET.id(1), STATE.failed)], ['absent', TARGET.id(1)], 'none'],
    ['connected, between two others', running(), [target('parent', STATE.connected, { kind: KIND.parent, name: null }), ...CONNECTED, target(TARGET.id(1), STATE.connecting)], [ID, 'parent', TARGET.id(1)], undefined],
    ['stopped, core lost it', { state: 'stopped', targetId: ID }, [target(ID, STATE.failed), target(TARGET.id(1), STATE.failed)], [ID, TARGET.id(1)], 'none'],
    ['no target named', { state: 'absent' }, CONNECTED, ['absent', ID], 'some'],
  ]) {
    caseTest('GUIDE-LOCAL-DT-11', part, `${part} → every DSH stands once, the local one first, and ${offer === undefined ? 'no other one is' : `"${JOIN[offer]}" is`} offered`, async (t) => {
      const page = await localPage(t, { local, targets })
      assert.equal(page.guide.nodes().find(({ props }) => props[HOOK.state] !== undefined)?.props[LOCAL.row], local.state)
      assert.deepEqual([page.rows(), page.offer()], [rows, offer === undefined ? [] : [JOIN[offer]]])
    })
  }

  caseTest('GUIDE-LOCAL-ST-12', 'installed', 'Install, each step, running, connected: the row follows, and the fish gets one friend, once, also after the step was left and opened again', async (t) => {
    const page = await localPage(t, { local: { state: 'absent' } })
    const { guide } = page
    page.act = () => { page.says({ state: 'working', step: LOCAL.steps[0] }); return json({ ok: true }) }
    await page.press('install')
    assert.equal(page.row().props[LOCAL.row], 'working', 'the press did not show')
    const said = [page.lines().join()]
    for (const step of LOCAL.steps.slice(1)) { page.says({ state: 'working', step }); await guide.pass(TIME.laterMs); said.push(page.lines().join()) }
    assertAllDiffer(said)
    page.says(running())
    page.targets = [target(ID, STATE.connecting)]
    await guide.pass(TIME.laterMs)
    assert.deepEqual([page.row().props[LOCAL.row], guide.friends()], ['running', 0])
    page.targets = CONNECTED
    await guide.pass(TIME.laterMs)
    assert.deepEqual([page.rows(), guide.friends()], [[ID], 1])
    await guide.pressHook(HOOK.next)
    await page.turn('Back')
    await guide.pass(TIME.laterMs)
    assert.deepEqual([page.rows(), guide.friends()], [[ID], 1])
  })
  caseTest('GUIDE-LOCAL-ST-13', 'beside another', 'the local DSH connects beside one that is connected → each of the two is a friend once', async (t) => {
    const page = await localPage(t, { local: running(), targets: [target(TARGET.id(1), STATE.connected), target(ID, STATE.connecting)] })
    assert.equal(page.guide.friends(), 1)
    page.targets = [target(TARGET.id(1), STATE.connected), ...CONNECTED]
    await page.guide.pass(TIME.laterMs)
    assert.equal(page.guide.friends(), 2)
  })

  for (const [part, local, gap] of [...LOCAL.states.map((state) => [state, { state }, ['working', 'stopping'].includes(state) ? 'busy' : 'idle']), ['no route', FAILURES.missing, 'idle']]) {
    caseTest('GUIDE-LOCAL-BVA-14', part, `${part} → read again after ${LOCAL.gap[gap].join(' to ')} ms, each time`, async (t) => {
      const page = await localPage(t, { local })
      await page.guide.pass(LOCAL.watchMs)
      const gaps = page.reads.slice(1).map((at, index) => at - page.reads[index])
      const [least, most] = LOCAL.gap[gap]
      assert.ok(gaps.length >= Math.floor(LOCAL.watchMs / most) - 1, 'reads: ' + (gaps.length + 1))
      assert.deepEqual(gaps.filter((one) => one < least || one > most), [])
    })
  }
  caseTest('GUIDE-LOCAL-ST-19', 'absent to working', 'a press starts the work → from then on the state is read as often as for a work that runs, the first time too', async (t) => {
    const page = await localPage(t, { local: { state: 'absent' } })
    page.act = () => { page.says(SAID.working); return json({ ok: true }) }
    await page.press('install')
    const { length } = page.reads
    await page.guide.pass(LOCAL.watchMs)
    const gaps = page.reads.slice(length).map((at, index) => at - page.reads[length + index - 1])
    const [least, most] = LOCAL.gap.busy
    assert.deepEqual(gaps.filter((one) => one < least || one > most), [], show(gaps))
  })
  for (const [part, local] of [['working', { state: 'working' }], ['running', running()]]) {
    for (const [way, leave] of [['Next', (page) => page.guide.pressHook(HOOK.next)], ['Back', (page) => page.turn('Back')], ['closed', (page) => page.guide.close()]]) {
      caseTest('GUIDE-LOCAL-ST-15', `${part}, ${way}`, `the step is left (${way}) → the state is not read any more`, async (t) => {
        const page = await localPage(t, { local })
        await leave(page)
        const { length } = page.reads
        assert.ok(length > 0, 'never read')
        await page.guide.pass(LOCAL.quietMs)
        assert.equal(page.reads.length, length)
      })
    }
  }
  caseTest('GUIDE-LOCAL-ST-15', 'the first page', 'the step was never opened → the state is not read; opened again after it was left → it is read again', async (t) => {
    const page = await localPage(t, { local: running(), opened: false })
    await page.guide.open()
    await page.guide.pass(LOCAL.quietMs)
    assert.equal(page.reads.length, 0)
    await page.guide.pressHook(HOOK.next)
    await page.turn('Back')
    const { length } = page.reads
    assert.ok(length > 0, 'not read when it was opened')
    await page.guide.pressHook(HOOK.next)
    await page.guide.pass(LOCAL.gap.idle[1])
    assert.ok(page.reads.length > length, 'not read when it was opened again')
  })
  for (const [part, begin] of [
    ['a read', async (page, gate) => { page.says(async () => { await gate.promise; return json({ state: 'working' }) }); await page.guide.pass(LOCAL.gap.busy[1]) }],
    ['a press', async (page, gate) => { page.act = async () => { await gate.promise; return json({ ok: true }) }; await page.press('stop') }],
  ]) {
    caseTest('GUIDE-LOCAL-ST-16', part, `the step is left while ${part} is unanswered, and the answer comes later → nothing is read any more`, async (t) => {
      const page = await localPage(t, { local: { state: 'working' } })
      const gate = deferred()
      await begin(page, gate)
      await page.guide.pressHook(HOOK.next)
      const { length } = page.reads
      assert.ok(length > 0, 'never read')
      gate.resolve()
      await page.guide.pass(LOCAL.quietMs)
      assert.equal(page.reads.length, length)
    })
  }
  for (const [part, answer] of Object.entries(FAILURES)) {
    caseTest('GUIDE-LOCAL-ST-17', part, `one read gives ${part} after a good one → the row stays as it was, and the next good read is shown`, async (t) => {
      const page = await localPage(t, { local: { state: 'working', step: 'pair' } })
      const before = [page.rows(), page.lines(), page.acts()]
      const { length } = page.reads
      page.says(answer)
      for (let gone = 0; page.reads.length === length && gone < LOCAL.gap.idle[1]; gone += TIME.stepMs) await page.guide.pass(TIME.stepMs)
      page.says({ state: 'stopped' })
      assert.equal(page.reads.length, length + 1)
      assert.deepEqual([page.rows(), page.lines(), page.acts()], before)
      await page.guide.pass(LOCAL.gap.idle[1])
      assert.equal(page.row().props[LOCAL.row], 'stopped')
    })
  }
}
