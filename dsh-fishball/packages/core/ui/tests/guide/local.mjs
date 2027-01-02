/**
 * The guide's third page, which shows one DSH at a time: the desktop app's local DSH, step by step, with the choice of its default model; the form that connects one that is
 * there already; or the one that works. `foot` names the page's buttons from left to right, one that cannot be pressed in brackets. Techniques: DT (state × step / problem / model →
 * the line, the buttons and the small fish; the local DSH × the other ones × the form → which one is shown), EP (what the route answers, how a read, a press or an attempt fails),
 * ST (the way from absent to connected; the form opened, refused, mended, left; the ways out of the page; closed in the middle of an installation), BVA (the time between two reads).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/wait'
import { HOOK, LANGS, LOCAL, MODEL, PAGES, SETTING, TARGET, TIME, TYPED } from './constants.mjs'
import { menuButton } from './choice.mjs'
import { MODEL_TEST, guidePage } from './page.mjs'
import { nameOf, nextPage, pageOf, pressText } from './step.mjs'

const { route: ROUTE, targetId: ID, whole: WHOLE } = LOCAL
const { state: STATE, http: HTTP } = TARGET
/** Fishball's own external agents, which the first page asks for, and those of a connected DSH, which stand in Settings alone. */
const AGENTS = Object.freeze({ own: 'api/fishball/own-agents', connected: 'api/fishball/targets/agents', line: 'data-fishball-guide-agents' })
/** A page's own look at its agents and models: it changes nothing. */
const isLook = (path) => path.endsWith(AGENTS.own) || path.endsWith(MODEL_TEST)
const NESTED = 'http://fbtest.example/fishball-child/'
/** The DSH that Fishball runs inside of, as core lists it for a hosted Fishball. */
const PARENT = 'parent'
const show = (value) => JSON.stringify(value)
const json = (value) => ({ status: HTTP.ok, json: value })
const target = (targetId, state, more = {}) => ({ targetId, endpointEpoch: TARGET.epoch, kind: 'remote', name: 'FBTEST other DSH', url: 'http://127.0.0.1:1' + TARGET.endpoint, state, ...more })
const parent = (state, more = {}) => target(PARENT, state, { kind: PARENT, name: null, ...more })
const running = (more = {}) => ({ state: 'running', targetId: ID, model: 'ok', ...more })
const CONNECTED = Object.freeze([target(ID, STATE.connected)])
const OTHER = Object.freeze([target(TARGET.id(1), STATE.connected)])
const off = (name) => `[${name}]`
/** Why a read gives nothing that can be used. */
const FAILURES = Object.freeze({
  missing: () => ({ status: HTTP.notFound, text: '' }), 'a server error': () => ({ status: HTTP.unavailable, json: {} }), 'no connection': () => 'reject', 'no JSON': () => ({ status: HTTP.ok, text: '<!doctype html>' }),
  null: () => json(null), 'a text': () => json('running'), 'no state': () => json({}), 'a number as state': () => json({ state: 1 }), 'null as state': () => json({ state: null }),
})
/** Where the small fish is and how much of it, and what stands over it. */
const KID = Object.freeze({ here: 'here', edge: 'edge', away: 'away' })
const kid = (pieces, { at = KID.here, sign } = {}) => ({ kid: at, pieces, sign })

/** The guide on its DSH page. `local` is what the route answers, `models` what the one of its models does (none: it is missing) and `targets` what core lists, once `listed` is settled; all can be changed later. */
async function localPage(t, { local = FAILURES.missing, models = FAILURES.missing, targets = [], listed, opened = true, lang = 'en', own = {}, ...options } = {}) {
  const desk = { answer: typeof local === 'function' ? local : () => json(local), targets, act: () => json({ ok: true }), reads: [], models, modelReads: 0, choices: [] }
  const guide = await guidePage(t, {
    saved: { [SETTING.done]: false }, model: { provider: MODEL.provider, model: MODEL.id }, virtual: true, elements: true, lang, ...options,
    prepare(world) {
      world.route(ROUTE, (call) => { desk.reads.push(Date.now()); return desk.answer(call) }, { method: 'GET' })
      world.route(LOCAL.modelsRoute, () => { desk.modelReads += 1; return desk.models() }, { method: 'GET' })
      world.route(LOCAL.modelsRoute, (call) => { desk.choices.push(call.json()); return desk.choose(call.json()) }, { method: 'POST' })
      for (const act of ['install', 'start', 'stop', 'move', 'open']) world.route(`${ROUTE}/${act}`, (call) => desk.act(call), { method: 'POST' })
      world.route(TARGET.route.list, async () => { await listed; return desk.targets === null ? FAILURES['a server error']() : json({ version: 1, targets: desk.targets }) }, { method: 'GET' })
      world.route(AGENTS.own, () => json({ ok: true, agents: [], ...own }), { method: 'POST' })
    },
  })
  const isFoot = ({ tag, props }) => tag === 'button' && Object.keys(props).some((name) => [HOOK.back, HOOK.side, HOOK.next, HOOK.join].includes(name) || name.startsWith(LOCAL.act))
  const foot = () => guide.nodes().filter(isFoot)
  const actsOf = ({ props }) => Object.keys(props).filter((name) => name.startsWith(LOCAL.act)).map((name) => name.slice(LOCAL.act.length))
  const line = () => { const [one, ...more] = guide.byHook(HOOK.says); assert.ok(one !== undefined && more.length === 0, 'not one line'); return one }
  const page = Object.assign(desk, {
    guide, words: LOCAL[lang],
    says: (value) => { desk.answer = typeof value === 'function' ? value : () => json(value) },
    title: () => { const titles = guide.nodes().filter(({ tag }) => tag === 'h2'); assert.equal(titles.length, 1, 'titles'); return nameOf(titles[0]) },
    line: () => guide.text(line()).trim(),
    foot: () => foot().map((node) => (node.props.disabled ? off(nameOf(node)) : nameOf(node))),
    acts: () => foot().flatMap(actsOf),
    /** Title, line, its kind and role, buttons and the small fish. */
    all: () => ({ title: page.title(), line: page.line(), said: line().props[HOOK.says], role: line().props.role, foot: page.foot(), kid: page.kid() }),
    kid: () => { const { kid: at, pieces, sign } = guide.scene(); return kid(pieces, { at, sign: sign?.who === 'kid' ? sign.what : sign }) },
    async press(act) { const button = foot().find((node) => actsOf(node).includes(act)); assert.ok(button !== undefined && !button.props.disabled, `cannot press ${act}: ${show(page.foot())}`); await guide.press(button); await guide.settle() },
    async turn(name) { assert.ok(page.foot().includes(name), `cannot press ${name}: ${show(page.foot())}`); await pressText(guide, name) },
    fields: () => guide.byHook(HOOK.field).map(({ props }) => props[HOOK.field]),
    /** What the page posted, by address; a look at the agents and the models changes nothing and is left out. */
    posts: () => guide.world.fetches.filter(({ method, path }) => method === 'POST' && !isLook(path)).map(({ url }) => url),
    async enter() { await nextPage(guide); await guide.settle(); assert.equal(pageOf(guide, lang), PAGES.agents) },
    /** The guide is opened and led to this page. */
    async opens() { await guide.open(); await page.enter() },
  })
  if (opened) await page.opens()
  return page
}
/** What the page is to show; `role` follows from the line's kind. */
const view = (title, line, said, foot, fish) => ({ title, line, said, role: said === 'bad' ? 'alert' : 'status', foot, kid: fish })

/** What the page shows for each answer of the local DSH: [what, the answer, title, line, its kind, buttons, the small fish]. */
function localViews(w) {
  const { back, next, other, retry } = w
  const at = (local, line, said, foot, fish) => [local, view(w.title, line, said, [back, ...foot], fish)]
  const cross = kid(0, { sign: 'cross' })
  return Object.entries({
    absent: at({ state: 'absent' }, w.lead, 'plain', [other, w.install], kid(0)),
    'working, no step named': at({ state: 'working' }, w.working, 'plain', [w.cancel, off(next)], kid(0)),
    ...Object.fromEntries(LOCAL.steps.map((step, done) => ['working, ' + step, at({ state: 'working', step }, w.step[step], 'plain', [w.cancel, off(next)], kid(done))])),
    stopping: at({ state: 'stopping' }, w.stopping, 'plain', [off(next)], kid(0)),
    stopped: at({ state: 'stopped' }, w.stopped, 'plain', [other, w.start], kid(0)),
    'stopped, not saved': at({ state: 'stopped', problem: 'save' }, w.problem.save, 'bad', [other, w.start], kid(0)),
    'stopped, a port problem from before': at({ state: 'stopped', problem: 'port' }, w.stopped, 'plain', [other, w.start], kid(0)),
    'failed, no problem named': at({ state: 'failed' }, w.failed, 'bad', [other, retry], cross),
    ...Object.fromEntries(LOCAL.problems.map((problem) => ['failed, ' + problem, at({ state: 'failed', problem }, w.problem[problem], 'bad', [problem === 'port' ? w.move : other, retry], cross)])),
    'failed, its token is off and its page is there': at({ state: 'failed', problem: 'token', isUp: true }, w.problem.token, 'bad', [w.open, retry], cross),
    'running, connected': at(running(), w.ok, 'ok', [next], kid(WHOLE)),
    'running, nothing said of its model': at(running({ model: undefined }), w.ok, 'ok', [next], kid(WHOLE)),
    'running, without a model': at(running({ model: 'none' }), w.needs.none, 'bad', [w.open, next], kid(WHOLE)),
    'running, a sign-in needed': at(running({ model: 'login' }), w.needs.login, 'bad', [w.open, next], kid(WHOLE)),
    'running, plugins missing': at(running({ missing: ['fbtest-a', 'fbtest-b'] }), w.needs.plugins, 'bad', [w.open, next], kid(WHOLE)),
    'running, copying': at(running({ copying: true }), w.copying, 'plain', [next], kid(WHOLE)),
  })
}
const waitingView = (w) => view(w.title, w.waiting, 'plain', [w.back, w.next], kid(WHOLE - 1, { sign: 'ring' }))
const linkedView = (w, ...side) => view(w.join.title, w.ok, 'ok', [w.back, ...side, w.next], kid(WHOLE))
/** What the page shows for the answer named `part`. */
const localLook = (part) => (w) => { const [, look] = Object.fromEntries(localViews(w))[part]; return look }
const installView = localLook('absent')
/** The form without a local DSH to go back to; `local`: with one. */
const formView = (w, { local = false, line = w.join.lead, said = 'plain', sign } = {}) => view(w.join.title, line, said, local ? [w.cancel, w.join.go] : [w.back, w.later, w.join.go], kid(WHOLE, { at: KID.edge, sign }))
const joiningView = (w, { local = false } = {}) => view(w.join.title, w.join.waiting, 'plain', [local ? w.cancel : w.later, off(w.join.go)], kid(WHOLE, { sign: 'ring' }))

/** Fishball inside the owner's DSH (dsh-instance): that DSH is connected by itself, so the page has no way to connect one by hand. */
export function registerEmbeddedCases() {
  for (const lang of LANGS) for (const [part, entry, look] of [
    ['connected', parent(STATE.connected), (w) => linkedView(w)],
    ['connecting', parent(STATE.connecting), (w) => view(w.join.title, w.join.waiting, 'plain', [w.back, w.next], kid(WHOLE, { sign: 'ring' }))],
    ...[['failed', parent(STATE.failed)], ['not set', parent(STATE.notSet)], ['not there', parent(STATE.failed, { link: TARGET.unreachable })]].map(([what, one]) => [what, one, (w) => view(w.join.title, w.join.apart, 'bad', [w.back, w.later, w.retry], kid(WHOLE, { at: KID.edge, sign: 'cross' }))]),
    ['not proven', parent(STATE.failed, { link: TARGET.unproven }), (w) => view(w.join.title, w.join.unproven, 'bad', [w.back, w.later, w.retry], kid(WHOLE, { at: KID.edge, sign: 'cross' }))],
  ]) {
    caseTest('GUIDE-EMBED-DT-01', `${part}, ${lang}`, `Fishball's own DSH is ${part} → the page says so, with its buttons; no address or token is asked for`, async (t) => {
      const page = await localPage(t, { targets: [entry], lang })
      assert.deepEqual([page.all(), page.fields()], [look(page.words), []])
    })
  }
  for (const state of [STATE.failed, STATE.notSet]) {
    caseTest('GUIDE-EMBED-ST-05', state, `its own DSH is ${state}: Retry → that DSH is dialled once more, and the page follows it until it is connected`, async (t) => {
      const page = await localPage(t, { targets: [parent(state)] })
      const { guide, words } = page
      guide.world.route(TARGET.route.retry, () => { page.targets = [parent(STATE.connecting)]; return json({ ok: true }) }, { method: 'POST' })
      await page.turn(words.retry)
      assert.deepEqual(guide.world.fetches.filter(({ method, path }) => method === 'POST' && !isLook(path)).map((call) => [call.path, call.json()]), [['/' + TARGET.route.retry, { targetId: PARENT }]])
      assert.equal(page.line(), words.join.waiting)
      page.targets = [parent(STATE.connected)]
      await guide.pass(TIME.laterMs)
      assert.deepEqual(page.all(), linkedView(words))
    })
  }
  caseTest('GUIDE-EMBED-ST-02', 'it connects by itself', 'connecting, then connected → the page follows without a press, and both fish are glad of it once', async (t) => {
    const page = await localPage(t, { targets: [parent(STATE.connecting)] })
    const before = page.guide.moves.length
    page.targets = [parent(STATE.connected)]
    await page.guide.pass(TIME.laterMs)
    assert.deepEqual([page.all(), page.posts()], [linkedView(page.words), []])
    assert.deepEqual(page.guide.moves.slice(before).map(([name, [who]]) => (name === 'gulp' ? [name, who] : [name])), [['gulp', 'kid'], ['smile']])
  })
  for (const [part, mine, others] of [['its own one works', STATE.connected, STATE.connected], ['only the other one works', STATE.failed, STATE.connected]]) {
    caseTest('GUIDE-EMBED-EP-03', part, `its own DSH and another one from the settings, ${part} → connected, and no form`, async (t) => {
      const page = await localPage(t, { targets: [parent(mine), target(TARGET.id(1), others)] })
      assert.deepEqual([page.all(), page.fields()], [linkedView(page.words), []])
    })
  }
  for (const [part, targets, fields] of [['embedded', [parent(STATE.connected)], []], ['on its own', [], ['token', 'url']]]) {
    caseTest('GUIDE-EMBED-ST-04', part, `the list is not read yet → the page loads and asks for nothing; read, Fishball ${part} → ${fields.length === 0 ? 'still nothing' : 'the form'}`, async (t) => {
      const gate = deferred()
      const page = await localPage(t, { targets, listed: gate.promise })
      const { words } = page
      assert.deepEqual([page.all(), page.fields()], [view(words.title, words.loading, 'plain', [words.back, off(words.next)], kid(0)), []])
      gate.resolve()
      await page.guide.settle()
      assert.deepEqual(page.fields(), fields)
    })
  }
}

/** The form that connects a DSH that is there already. `core` is what core's target routes do: `add` answers the press, `link` is the state of the new target `waited` ms after it was dialled. */
async function formPage(t, { local, link = () => ({ state: STATE.connected }), add, ...options } = {}) {
  const page = await localPage(t, { local: local ? { state: 'absent' } : FAILURES.missing, ...options })
  const { guide, words } = page
  const { world } = guide
  let dialled
  const listed = () => ({ ...target(TARGET.id(1), STATE.notSet), ...(dialled === undefined ? {} : link(Date.now() - dialled)) })
  Object.defineProperty(page, 'targets', { get: () => (page.added ? [listed()] : []) })
  world.route(TARGET.route.add, (call) => { page.asked = call.json(); return add?.() ?? (page.added = true, json({ ok: true, targetId: TARGET.id(1) })) }, { method: 'POST' })
  world.route(TARGET.route.retry, () => { dialled = Date.now(); return json({ ok: true }) }, { method: 'POST' })
  world.route(TARGET.route.remove, () => { page.added = false; page.removed = (page.removed ?? 0) + 1; return json({ ok: true }) }, { method: 'POST' })
  const field = (name) => guide.one(HOOK.field, name)
  if (local) await page.turn(words.other)
  return Object.assign(page, {
    field, typed: () => ['url', 'token'].map((name) => field(name)?.props.value),
    async fill({ url = TYPED.url, token = TYPED.token } = {}) { await guide.page.edit(field('url'), url); await guide.page.edit(field('token'), token) },
    connect: () => page.turn(words.join.go),
  })
}
/** How an attempt fails: what core then answers, by the state the page is in. */
const REFUSED = Object.freeze({
  refused: { link: () => ({ state: STATE.failed, link: TARGET.refused }) }, unreachable: { link: () => ({ state: STATE.failed, link: TARGET.unreachable }) },
  incompatible: { link: () => ({ state: STATE.failed, link: TARGET.incompatible }) }, unproven: { link: () => ({ state: STATE.failed, link: TARGET.unproven }) },
  ...Object.fromEntries(TARGET.refusals.map((code) => [code, { add: () => ({ status: HTTP.conflict, json: { ok: false, code } }) }])), failed: { add: FAILURES['a server error'] },
})

export function registerFormCases() {
  for (const lang of LANGS) for (const local of [true, false]) {
    const where = local ? 'a local DSH can be installed' : 'there is no local DSH'
    caseTest('GUIDE-FORM-DT-01', `${where}, ${lang}`, `${where} → the form ${local ? 'comes on a press, with a way back' : 'comes at once and can be skipped'}: the three steps, the command to copy, the token as a password and the address; the whole fish looks in from the edge`, async (t) => {
      const page = await formPage(t, { local, lang })
      const { guide, words } = page
      assert.deepEqual(page.all(), formView(words, { local }))
      const steps = guide.nodes().filter(({ tag }) => tag === 'li').map((node) => guide.text(node))
      assert.equal(steps.length, words.join.steps.length)
      for (const [at, step] of words.join.steps.entries()) assert.ok(steps[at].startsWith(step), steps[at])
      assert.deepEqual(guide.nodes().filter(({ tag }) => tag === 'code').map(nameOf), [LOCAL.command])
      assert.deepEqual(page.fields(), ['token', 'url'])
      assert.deepEqual(guide.nodes().filter(({ tag, children }) => tag === 'label' && children.some((child) => child.props?.[HOOK.field])).map((node) => guide.text(node).trim()), [words.join.token, words.join.url])
      assert.deepEqual([page.field('token').props.type, page.typed()], ['password', [TYPED.url, '']])
    })
    for (const [reason, core] of Object.entries(REFUSED)) {
      caseTest('GUIDE-FORM-DT-04', `${reason}, ${where}, ${lang}`, `the attempt ends as ${reason} → the line says why, the fish is back at the edge under a cross, what was typed stays and Connect can be pressed again`, async (t) => {
        const page = await formPage(t, { local, lang, ...core })
        await page.fill()
        await page.connect()
        await page.guide.pass(TIME.laterMs)
        assert.deepEqual([page.all(), page.typed()], [formView(page.words, { local, line: page.words.join[reason], said: 'bad', sign: 'cross' }), [TYPED.url, TYPED.token]])
        assert.ok(['url', 'token'].every((name) => !page.field(name).props.disabled), 'a field cannot be changed')
        assert.equal(page.added ?? false, false, 'its target is left')
      })
    }
    for (const [part, filled] of [['no token', { token: '' }], ['no address', { url: '' }]]) {
      caseTest('GUIDE-FORM-DT-04', `${part}, ${where}, ${lang}`, `Connect with ${part} → the line says that both are needed, and nothing is sent`, async (t) => {
        const page = await formPage(t, { local, lang })
        await page.fill(filled)
        await page.connect()
        assert.deepEqual([page.all(), page.posts()], [formView(page.words, { local, line: page.words.join.empty, said: 'bad', sign: 'cross' }), []])
      })
    }
  }
  for (const local of [true, false]) {
    const where = local ? 'a local DSH' : 'no local DSH'
    caseTest('GUIDE-FORM-ST-03', 'connects, ' + where, 'Connect → connecting: the ring over the small fish, which came over, the fields locked; connected → the line says so, the form is gone, Next goes on', async (t) => {
      const page = await formPage(t, { local, link: (waited) => ({ state: waited < TIME.laterMs ? STATE.connecting : STATE.connected }) })
      const { guide, words } = page
      await page.fill()
      await page.connect()
      assert.deepEqual([page.all(), ...['url', 'token'].map((name) => page.field(name).props.disabled)], [joiningView(words, { local }), true, true])
      assert.deepEqual(page.asked, { url: TYPED.url + TARGET.endpoint })
      await guide.pass(TIME.laterMs * 2)
      assert.deepEqual([page.all().line, page.all().said, page.kid(), page.fields()], [words.ok, 'ok', kid(WHOLE), []])
      assert.deepEqual(guide.world.credentialSets, [{ ref: TARGET.tokenRef(1), value: TYPED.token }])
      await page.turn(words.next)
      assert.deepEqual([pageOf(guide, 'en'), page.kid()], [PAGES.say, kid(WHOLE)])
    })
    caseTest('GUIDE-FORM-ST-05', 'mended, ' + where, 'refused, then the first letter of another token is typed → the line is the usual one again and the focus stays where it was; the next attempt connects', async (t) => {
      let wrong = true
      const page = await formPage(t, { local, link: () => (wrong ? { state: STATE.failed, link: TARGET.refused } : { state: STATE.connected }) })
      const { guide, words } = page
      await page.fill({ token: TYPED.wrong })
      await page.connect()
      await guide.pass(TIME.laterMs)
      assert.equal(page.line(), words.join.refused)
      const [title, input] = [guide.nodes().find(({ tag }) => tag === 'h2').props.ref.current, guide.world.dom.createElement('input')]
      input.focus()
      await guide.page.edit(page.field('token'), 'd')
      assert.deepEqual(page.all(), formView(words, { local }))
      assert.ok(guide.focused() === input, guide.focused() === title ? 'the title took the focus from the field' : 'the focus moved')
      wrong = false
      await page.fill()
      await page.connect()
      await guide.pass(TIME.laterMs)
      assert.equal(page.line(), words.ok)
    })
  }
  caseTest('GUIDE-FORM-ST-02', 'cancelled', 'Cancel on the form → the local DSH stands there again, and nothing was sent', async (t) => {
    const page = await formPage(t, { local: true })
    await page.fill()
    await page.turn(page.words.cancel)
    assert.deepEqual([page.all(), page.fields(), page.posts()], [installView(page.words), [], []])
  })
  caseTest('GUIDE-FORM-ST-02', 'cancelled while it connects', 'Cancel while the DSH is dialled → the local DSH stands there again, and the added target is taken away', async (t) => {
    const page = await formPage(t, { local: true, link: () => ({ state: STATE.connecting }) })
    await page.fill()
    await page.connect()
    await page.turn(page.words.cancel)
    await page.guide.pass(TIME.laterMs)
    assert.deepEqual([page.all(), page.removed], [installView(page.words), 1])
  })
  caseTest('GUIDE-FORM-ST-02', 'refused, cancelled, opened again', 'after a refusal Cancel and the form once more → its usual line, without the old reason', async (t) => {
    const page = await formPage(t, { local: true, ...REFUSED.unreachable })
    await page.fill()
    await page.connect()
    await page.guide.pass(TIME.laterMs)
    await page.turn(page.words.cancel)
    assert.deepEqual(page.all(), installView(page.words))
    await page.turn(page.words.other)
    assert.deepEqual(page.all(), formView(page.words, { local: true }))
  })
  caseTest('GUIDE-FORM-ST-02', 'skipped', 'there is no local DSH: Skip → the last page, without a small fish, and nothing was sent', async (t) => {
    const page = await formPage(t)
    await page.turn(page.words.later)
    assert.deepEqual([pageOf(page.guide, 'en'), page.kid(), page.posts()], [PAGES.say, kid(0, { at: KID.away }), []])
  })
  for (const lang of LANGS) {
    caseTest('GUIDE-FORM-EP-06', 'copied, ' + lang, 'Copy → the command is in the clipboard, the button says so for a moment', async (t) => {
      const page = await formPage(t, { lang })
      const { guide, words } = page
      const written = []
      guide.world.page.window.navigator.clipboard = { writeText: async (text) => { written.push(text) } }
      await pressText(guide, words.join.copy)
      assert.deepEqual(written, [LOCAL.command])
      const says = (name) => guide.nodes().filter((node) => node.tag === 'button' && nameOf(node) === name).length
      assert.deepEqual([says(words.join.copied), says(words.join.copy)], [1, 0])
      await guide.pass(TIME.laterMs)
      assert.deepEqual([says(words.join.copied), says(words.join.copy)], [0, 1])
    })
  }
  caseTest('GUIDE-FORM-EP-06', 'no clipboard', 'a page that is not on https has no clipboard: Copy → the command is selected, and the button does not say that it was copied', async (t) => {
    const page = await formPage(t)
    const { guide, words } = page
    const selected = []
    guide.world.page.window.navigator.clipboard = undefined
    guide.world.page.window.getSelection = () => ({ selectAllChildren(node) { selected.push(node) } })
    await pressText(guide, words.join.copy)
    assert.deepEqual(selected, [guide.nodes().find(({ tag }) => tag === 'code').props.ref.current])
    assert.equal(guide.nodes().filter((node) => node.tag === 'button' && nameOf(node) === words.join.copied).length, 0)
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
/** The page with the local DSH's models: `menu`, the button that opens them, `offers()` whether it is there, `shows()` what it says is chosen. A choice is taken, as its route does, unless the case sets `choose`. */
async function modelPage(t, { local = running(), models = modelsOf(ONE), lang = 'en', targets = CONNECTED, ...options } = {}) {
  const page = await localPage(t, { local, models, lang, targets, ...options })
  page.choose = (chosen) => { page.models = modelsOf(chosen); return page.models() }
  const menu = menuButton(page.guide, LOCAL[lang].model)
  return Object.assign(page, {
    menu, shows: () => menu.says(),
    offers() { const there = page.guide.byHook(LOCAL.choice); assert.ok(there.length <= 1, 'more than one choice'); return there.length === 1 },
    focus: () => page.guide.tells(new Event('focus')),
  })
}
/** Long enough for the state to be read several times. */
const POLLS_MS = LOCAL.gap.idle[1] * 4

/** The local DSH's default model, and the plugins that are copied into it. */
export function registerLocalModelCases() {
  for (const lang of LANGS) {
    for (const [part, chosen] of [['a model', TWO], ['the same model id at another provider', THREE], ['an external agent', AGENT], ['none', undefined]]) {
      caseTest('GUIDE-LOCAL-MODEL-DT-01', `${part}, ${lang}`, `it is connected, chosen: ${part} → one field named as its default model, with the chosen one's name; its menu has the models under their providers' names and the agents under theirs`, async (t) => {
        const page = await modelPage(t, { models: modelsOf(chosen), lang })
        const { menu, words } = page
        assert.deepEqual([page.offers(), page.shows()], [true, chosen?.name ?? words.noModel])
        await menu.press()
        assert.deepEqual(menu.lines(), [['FBTEST Provider'], ONE.name, TWO.name, ['FBTEST Other'], THREE.name, [words.agents], 'FBTEST Codex', AGENT.name])
        assert.deepEqual(menu.selected(), chosen === undefined ? [] : [chosen.name])
      })
    }
    caseTest('GUIDE-LOCAL-MODEL-EP-09', lang, 'its setup is being copied → the line says so, which is nothing bad, Next goes on and no model can be chosen; once that is over it is connected, with the choice', async (t) => {
      const page = await modelPage(t, { local: running({ copying: true }), lang })
      const { words } = page
      assert.deepEqual([page.all(), page.offers()], [view(words.title, words.copying, 'plain', [words.back, words.next], kid(WHOLE)), false])
      page.says(running())
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual([page.all(), page.offers()], [view(words.title, words.ok, 'ok', [words.back, words.next], kid(WHOLE)), true])
    })
  }

  for (const [part, models] of Object.entries(NO_MODELS)) {
    caseTest('GUIDE-LOCAL-MODEL-EP-02', part, `its models: ${part} → no field to choose one, and the rest of the page is as without that route`, async (t) => {
      const page = await modelPage(t, { models })
      const { words } = page
      await page.guide.pass(TIME.laterMs)
      assert.ok(page.modelReads > 0, 'never read')
      assert.deepEqual([page.offers(), page.all()], [false, view(words.title, words.ok, 'ok', [words.back, words.next], kid(WHOLE))])
      page.says({ state: 'stopped', targetId: ID })
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual([page.line(), page.acts()], [words.stopped, ['start']])
    })
  }
  for (const state of LOCAL.states.filter((one) => one !== 'running')) {
    caseTest('GUIDE-LOCAL-MODEL-DT-03', state, `it is ${state} → its models are not read, and there is no field to choose one`, async (t) => {
      const page = await modelPage(t, { local: { state, targetId: ID } })
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual([page.modelReads, page.offers()], [0, false])
    })
  }
  caseTest('GUIDE-LOCAL-MODEL-ST-03', 'running and stopped', 'absent, running but not connected, connected, stopped → the choice of a model is there only while it is connected', async (t) => {
    const page = await modelPage(t, { local: { state: 'absent' }, targets: [] })
    const there = [page.offers()]
    for (const [local, targets] of [[running(), [target(ID, STATE.connecting)]], [running(), CONNECTED], [{ state: 'stopped' }, []]]) { page.says(local); page.targets = targets; await page.guide.pass(TIME.laterMs); there.push(page.offers()) }
    assert.deepEqual(there, [false, false, true, false])
  })

  for (const [part, next] of [['a model', TWO], ['the same model id at another provider', THREE], ['an external agent', AGENT]]) {
    caseTest('GUIDE-LOCAL-MODEL-ST-04', part, `${part} is chosen → its provider and model are posted once, the small fish takes it in, and the field shows it, also after later reads`, async (t) => {
      const page = await modelPage(t)
      const { length } = page.guide.moves
      await page.menu.choose(next.name)
      assert.deepEqual(page.guide.moves.slice(length).map(([name, [who]]) => [name, who]), [['gulp', 'kid']])
      for (const wait of [0, POLLS_MS]) {
        await page.guide.pass(wait)
        assert.deepEqual([page.choices, page.shows(), page.line()], [[choiceOf(next)], next.name, page.words.ok])
      }
    })
  }
  for (const lang of LANGS) for (const [part, fails] of [['ok: false', () => json({ ok: false })], ['a conflict', () => ({ status: HTTP.conflict, json: { ok: false } })], ['a server error', FAILURES['a server error']], ['no connection', () => 'reject']]) {
    caseTest('GUIDE-LOCAL-MODEL-ST-05', `${part}, ${lang}`, `a choice fails (${part}) → the line says so as an alert and the old choice stays; one that works then is shown, without the alert`, async (t) => {
      const page = await modelPage(t, { lang })
      const { words, choose: takes } = page
      const line = (text, said) => view(words.title, text, said, [words.back, words.next], kid(WHOLE))
      page.choose = fails
      await page.menu.choose(TWO.name)
      assert.deepEqual([page.choices.length, page.shows(), page.all()], [1, ONE.name, line(words.unsaved, 'bad')])
      page.choose = takes
      await page.menu.choose(TWO.name)
      assert.deepEqual([page.shows(), page.all()], [TWO.name, line(words.ok, 'ok')])
    })
  }
  caseTest('GUIDE-LOCAL-MODEL-ST-12', 'an older read', 'the focus starts a read, another model is chosen and taken, and only then that read answers with the old one → the field shows the new choice', async (t) => {
    const page = await modelPage(t)
    const gate = deferred()
    page.models = async () => { await gate.promise; return modelsOf(ONE)() }
    await page.focus()
    await page.menu.choose(TWO.name)
    gate.resolve()
    await page.guide.pass(POLLS_MS)
    assert.deepEqual([page.choices, page.shows()], [[choiceOf(TWO)], TWO.name])
  })
  caseTest('GUIDE-LOCAL-MODEL-EP-06', 'the chosen one', 'what is chosen already is chosen → nothing is sent and the page stays', async (t) => {
    const page = await modelPage(t)
    const before = page.all()
    await page.menu.choose(ONE.name)
    assert.deepEqual([page.choices, page.shows(), page.all()], [[], ONE.name, before])
  })

  const NAMES = Object.freeze(['fbtest-a'])
  /** What the line says: the problem with its model, or the plugins that are not there, or nothing bad. */
  for (const [model, missing, options, says] of [
    ['none', undefined, false, 'none'], ['none', undefined, true, undefined], ['login', undefined, false, 'login'], ['login', undefined, true, 'login'], ['ok', undefined, true, undefined],
    ['none', NAMES, false, 'none'], ['none', NAMES, true, 'plugins'], ['login', NAMES, false, 'login'], ['login', NAMES, true, 'login'], ['ok', NAMES, false, 'plugins'], ['ok', NAMES, true, 'plugins'],
  ]) {
    caseTest('GUIDE-LOCAL-MODEL-DT-07', `${model}, ${missing === undefined ? 'all plugins' : 'plugins missing'}, ${options ? 'models' : 'no models'}`, `its model is ${model}, ${missing === undefined ? 'no plugin is missing' : 'plugins are missing'}, ${options ? 'there are models' : 'there is no model'} to choose → ${says === undefined ? 'nothing bad' : `the alert on "${says}", with the button that opens its page`}; Next goes on`, async (t) => {
      const page = await modelPage(t, { local: running({ model, missing }), models: options ? modelsOf() : NO_MODELS['no options'] })
      const { words } = page
      const [text, said, open] = says === undefined ? [words.ok, 'ok', []] : [words.needs[says], 'bad', [words.open]]
      assert.deepEqual([page.all(), page.offers()], [view(words.title, text, said, [words.back, ...open, words.next], kid(WHOLE)), options])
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
    assert.equal(page.shows(), AGENT.name)
    page.models = modelsOf(THREE)
    await after(() => page.focus())
    assert.equal(page.shows(), THREE.name)
    assert.deepEqual(reads, [0, 1, 0, 1, 1, 1])
  })
  caseTest('GUIDE-LOCAL-MODEL-ST-08', 'a failed read', 'the first read fails and the route works later → the choice comes, and no read follows', async (t) => {
    const page = await modelPage(t, { models: FAILURES['no connection'] })
    assert.equal(page.offers(), false)
    page.models = modelsOf(ONE)
    await page.guide.pass(POLLS_MS)
    assert.equal(page.shows(), ONE.name)
    const { modelReads } = page
    await page.guide.pass(POLLS_MS)
    assert.equal(page.modelReads, modelReads)
  })
  caseTest('GUIDE-LOCAL-MODEL-ST-08', 'a read that fails after a good one', 'the focus comes back and the route fails → the choice stays as it was', async (t) => {
    const page = await modelPage(t)
    page.models = FAILURES['no connection']
    await page.focus()
    await page.guide.pass(POLLS_MS)
    assert.equal(page.shows(), ONE.name)
  })
  for (const [way, leave] of [['Next', (page) => page.turn(page.words.next)], ['closed', (page) => page.guide.close()]]) {
    caseTest('GUIDE-LOCAL-MODEL-ST-08', `left, ${way}`, `the page is left (${way}) and the window gets the focus → neither the state nor the models are read`, async (t) => {
      const page = await modelPage(t)
      await leave(page)
      const before = [page.reads.length, page.modelReads]
      await page.focus()
      await page.guide.pass(LOCAL.quietMs)
      assert.deepEqual([page.reads.length, page.modelReads], before)
    })
  }

  caseTest('GUIDE-LOCAL-MODEL-ST-11', 'copied', 'two agents have joined Fishball → they are with its fish alone while the setup is copied, and with the small one too once that is over', async (t) => {
    const choices = ['claude', 'codex'].map((agent) => ({ agent, name: 'FBTEST ' + agent, state: 'connected' }))
    const page = await modelPage(t, { local: { state: 'working', step: 'connect' }, targets: [], own: { state: 'ready', version: '0.9.2', choices } })
    const seen = []
    const look = () => { const { joined, copied } = page.guide.scene(); seen.push([joined, copied === true]) }
    look()
    page.says(running({ copying: true }))
    page.targets = CONNECTED
    await page.guide.pass(TIME.laterMs)
    look()
    page.says(running())
    await page.guide.pass(TIME.laterMs)
    look()
    assert.deepEqual(seen, [false, false, true].map((copied) => [['claude', 'codex'], copied]))
  })
}

export function registerLocalCases() {
  for (const [part, answer] of Object.entries(FAILURES)) {
    caseTest('GUIDE-LOCAL-EP-01', part, `the route gives ${part} → no local DSH is offered: with another one connected the page says so, without one the form comes`, async (t) => {
      const page = await localPage(t, { local: answer, targets: OTHER })
      const { words } = page
      await page.guide.pass(TIME.laterMs)
      assert.ok(page.reads.length > 0, 'never read')
      assert.deepEqual([page.all(), page.posts()], [linkedView(words), []])
      page.targets = []
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual(page.all(), formView(words))
    })
  }
  caseTest('GUIDE-LOCAL-ST-02', 'first failed, then read', 'the first read fails and a later one works → the local DSH comes', async (t) => {
    const page = await localPage(t, { local: FAILURES['no connection'] })
    assert.deepEqual(page.acts(), [])
    page.says({ state: 'absent' })
    await page.guide.pass(LOCAL.gap.idle[1])
    assert.deepEqual(page.all(), installView(page.words))
  })
  for (const base of ['http://fbtest.example/', NESTED]) {
    caseTest('GUIDE-LOCAL-EP-03', base, 'the state is read, and a press sent, relative to the page\'s own address', async (t) => {
      const page = await localPage(t, { local: { state: 'absent' }, base })
      await page.press('install')
      const asked = page.guide.world.fetches.filter(({ url }) => url.includes(ROUTE)).map(({ method, url }) => method + ' ' + url)
      assert.deepEqual([...new Set(asked)], [`GET ${base}${ROUTE}`, `POST ${base}${ROUTE}/install`])
    })
  }

  for (const lang of LANGS) for (const [part, [local, look]] of localViews(LOCAL[lang])) {
    caseTest('GUIDE-LOCAL-DT-04', `${part}, ${lang}`, `${part} → one title, one line and its kind, what can be pressed, and the small fish with a piece for each step that is done`, async (t) => {
      const page = await localPage(t, { local, targets: local.state === 'running' ? CONNECTED : [], lang })
      assert.deepEqual(page.all(), look)
    })
  }
  for (const [part, local, acts] of [
    ['absent', { state: 'absent' }, ['install']], ['stopped', { state: 'stopped' }, ['start']], ['working', { state: 'working', step: 'pair' }, ['stop']], ['failed', { state: 'failed', problem: 'ended' }, ['start']],
    ['failed, port', { state: 'failed', problem: 'port' }, ['move', 'start']], ['running without a model', running({ model: 'none' }), ['open']], ['failed, its token is off and its page is there', { state: 'failed', problem: 'token', isUp: true }, ['open', 'start']],
  ]) {
    caseTest('GUIDE-LOCAL-DT-05', part, `${part} → the buttons ${acts.join(', ')}; each POSTs its own address once, and the state is read again at once`, async (t) => {
      const page = await localPage(t, { local, targets: local.state === 'running' ? CONNECTED : [] })
      assert.deepEqual(page.acts(), acts)
      for (const act of acts) {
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
    caseTest('GUIDE-LOCAL-EP-06', part, `a press meets ${part} → the state is read again all the same, and the page stays`, async (t) => {
      const page = await localPage(t, { local: { state: 'absent' } })
      page.act = act
      const { length } = page.reads
      await page.press('install')
      assert.equal(page.reads.length, length + 1)
      assert.deepEqual(page.all(), installView(page.words))
    })
  }
  for (const [part, answer, opened] of [['an address', { ok: true, url: 'http://127.0.0.1:1/?token=fbtest' }, ['http://127.0.0.1:1/?token=fbtest']], ['none', { ok: false }, []]]) {
    caseTest('GUIDE-LOCAL-EP-19', part, `the press for its page is answered with ${part} → ${opened.length} window of its own`, async (t) => {
      const page = await localPage(t, { local: running({ model: 'none' }), targets: CONNECTED })
      page.act = () => json(answer)
      const { window } = page.guide.world.page
      const calls = []
      window.open = (...args) => { calls.push(args) }
      await page.press('open')
      assert.deepEqual(calls.map(([url]) => url), opened)
      for (const [, opens, features] of calls) assert.deepEqual([opens, features], ['_blank', 'noopener'])
    })
  }
  for (const lang of LANGS) for (const [part, local, targets] of [
    ['not listed', running(), []], ['another one is connected', running(), OTHER], ...[STATE.connecting, STATE.failed, STATE.notSet].map((state) => [state, running(), [target(ID, state)]]), ['no target named', running({ targetId: undefined }), OTHER],
  ]) {
    caseTest('GUIDE-LOCAL-DT-10', `${part}, ${lang}`, 'it runs, but core has no connection to it → whatever core knows of it, the page waits for it, and Next goes on', async (t) => {
      const page = await localPage(t, { local, targets, lang })
      assert.deepEqual(page.all(), waitingView(page.words))
    })
  }

  for (const [part, local, targets, look] of [
    ['connected, between two others', running(), [parent(STATE.connected), ...CONNECTED, target(TARGET.id(1), STATE.connecting)], localLook('running, connected')],
    ['absent, another one failed', { state: 'absent' }, [target(TARGET.id(1), STATE.failed)], installView],
    ['absent, the list cannot be read', { state: 'absent' }, null, installView],
    ['working, another one connected', { state: 'working', step: 'pair' }, OTHER, localLook('working, pair')],
    ['stopping, another one connected', { state: 'stopping' }, OTHER, localLook('stopping')],
    ['stopped, core lost it', { state: 'stopped', targetId: ID }, [target(ID, STATE.failed), target(TARGET.id(1), STATE.failed)], localLook('stopped')],
    ['absent, another one connected', { state: 'absent' }, OTHER, (w) => linkedView(w, w.install)],
    ['stopped, another one connected', { state: 'stopped', targetId: ID }, [target(ID, STATE.failed), ...OTHER], (w) => linkedView(w, w.start)],
    ['failed, another one connected', { state: 'failed', problem: 'ended' }, OTHER, (w) => linkedView(w, w.retry)],
    ['no local one, one connected', undefined, OTHER, (w) => linkedView(w)],
    ['no local one, the second of three connected', undefined, [target(TARGET.id(1), STATE.failed), target(TARGET.id(2), STATE.connected), target(TARGET.id(3), STATE.notSet)], (w) => linkedView(w)],
    ['no local one, one that is not reached', undefined, [target(TARGET.id(1), STATE.failed)], (w) => view(w.join.title, w.join.apart, 'bad', [w.back, w.other, w.retry], kid(WHOLE, { at: KID.edge, sign: 'cross' }))],
    ['no local one, the list cannot be read', undefined, null, (w) => view(w.title, w.unread, 'bad', [w.back, w.next], kid(0))],
  ]) for (const lang of LANGS) {
    caseTest('GUIDE-LOCAL-DT-11', `${part}, ${lang}`, `${part} → the one DSH that counts: what works before what does not, what is under way before both`, async (t) => {
      const page = await localPage(t, { local, targets, lang })
      assert.deepEqual(page.all(), look(page.words))
    })
  }
  for (const [part, local, targets] of [['the local DSH connected', running(), CONNECTED], ['another DSH connected', undefined, OTHER], ['inside the owner\'s DSH', undefined, [parent(STATE.connected)]]]) {
    caseTest('GUIDE-LOCAL-EP-20', part, `${part} → the page has no line of that DSH's external agents and never asks for them`, async (t) => {
      const page = await localPage(t, { local, targets })
      await page.guide.pass(LOCAL.quietMs)
      assert.deepEqual([page.guide.byHook(AGENTS.line), page.guide.world.fetches.filter(({ path }) => path.includes(AGENTS.connected)).map(({ path }) => path)], [[], []])
    })
  }

  caseTest('GUIDE-LOCAL-ST-12', 'installed', 'Install, each step, running, connected: the line follows and the small fish gets its next piece; both are glad once; left and entered again, it stands whole at once', async (t) => {
    const page = await localPage(t, { local: { state: 'absent' } })
    const { guide, words } = page
    page.act = () => { page.says({ state: 'working', step: LOCAL.steps[0] }); return json({ ok: true }) }
    await page.press('install')
    const seen = [[page.line(), page.kid().pieces]]
    for (const step of LOCAL.steps.slice(1)) { page.says({ state: 'working', step }); await guide.pass(TIME.laterMs); seen.push([page.line(), page.kid().pieces]) }
    assert.deepEqual(seen, LOCAL.steps.map((step, done) => [words.step[step], done]))
    const before = guide.moves.length
    page.says(running())
    page.targets = [target(ID, STATE.connecting)]
    await guide.pass(TIME.laterMs)
    assert.deepEqual([page.all(), guide.moves.length], [waitingView(words), before])
    page.targets = CONNECTED
    await guide.pass(TIME.laterMs)
    const connected = localLook('running, connected')(words)
    assert.deepEqual(page.all(), connected)
    assert.deepEqual(guide.moves.slice(before).map(([name]) => name), ['gulp', 'smile'])
    await page.turn(words.next)
    assert.deepEqual(page.kid(), kid(WHOLE))
    await page.turn(words.back)
    assert.deepEqual(page.all(), connected)
  })
  for (const [part, entries, look] of [
    ['at a step', [{ state: 'working', step: 'pair' }], localLook('working, pair')], ['a step further', [{ state: 'working', step: 'start' }, { state: 'working', step: 'connect' }], localLook('working, connect')],
    ['failed meanwhile', [{ state: 'working', step: 'start' }, { state: 'failed', problem: 'start' }], localLook('failed, start')],
    ['copying meanwhile', [{ state: 'working', step: 'connect' }, running({ copying: true })], localLook('running, copying')],
  ]) {
    caseTest('GUIDE-LOCAL-ST-21', part, `the guide is closed in the middle of an installation and opened again (${part}) → the page shows where it stands, and nothing was sent for it`, async (t) => {
      const page = await localPage(t, { local: entries[0] })
      await page.guide.close()
      page.says(entries.at(-1))
      if (entries.at(-1).state === 'running') page.targets = CONNECTED
      await page.guide.pass(TIME.laterMs)
      await page.opens()
      assert.deepEqual([page.all(), page.posts()], [look(page.words), []])
    })
  }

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
    page.act = () => { page.says({ state: 'working', step: 'start' }); return json({ ok: true }) }
    await page.press('install')
    const { length } = page.reads
    await page.guide.pass(LOCAL.watchMs)
    const gaps = page.reads.slice(length).map((at, index) => at - page.reads[length + index - 1])
    const [least, most] = LOCAL.gap.busy
    assert.ok(gaps.length > 0, 'not read again')
    assert.deepEqual(gaps.filter((one) => one < least || one > most), [], show(gaps))
  })
  for (const [part, local] of [['working', { state: 'working' }], ['running', running()]]) {
    for (const [way, leave] of [['Skip guide', (page) => pressText(page.guide, page.words.skipAll)], ['Back', (page) => page.turn(page.words.back)], ['closed', (page) => page.guide.close()]]) {
      caseTest('GUIDE-LOCAL-ST-15', `${part}, ${way}`, `the page is left (${way}) → the state is not read any more`, async (t) => {
        const page = await localPage(t, { local })
        await leave(page)
        const { length } = page.reads
        assert.ok(length > 0, 'never read')
        await page.guide.pass(LOCAL.quietMs)
        assert.equal(page.reads.length, length)
      })
    }
  }
  caseTest('GUIDE-LOCAL-ST-15', 'the first page', 'the page was never opened → the state is not read; opened again after it was left → it is read again', async (t) => {
    const page = await localPage(t, { local: running(), opened: false })
    await page.guide.open()
    await page.guide.pass(LOCAL.quietMs)
    assert.equal(page.reads.length, 0)
    await page.enter()
    await page.turn(page.words.back)
    const { length } = page.reads
    assert.ok(length > 0, 'not read when it was opened')
    await page.enter()
    await page.guide.pass(LOCAL.gap.idle[1])
    assert.ok(page.reads.length > length, 'not read when it was opened again')
  })
  for (const [part, begin] of [
    ['a read', async (page, gate) => { page.says(async () => { await gate.promise; return json({ state: 'working' }) }); await page.guide.pass(LOCAL.gap.busy[1]) }],
    ['a press', async (page, gate) => { page.act = async () => { await gate.promise; return json({ ok: true }) }; await page.press('stop') }],
  ]) {
    caseTest('GUIDE-LOCAL-ST-16', part, `the page is left while ${part} is unanswered, and the answer comes later → nothing is read any more`, async (t) => {
      const page = await localPage(t, { local: { state: 'working' } })
      const gate = deferred()
      await begin(page, gate)
      await pressText(page.guide, page.words.skipAll)
      const { length } = page.reads
      assert.ok(length > 0, 'never read')
      gate.resolve()
      await page.guide.pass(LOCAL.quietMs)
      assert.equal(page.reads.length, length)
    })
  }
  for (const [part, answer] of Object.entries(FAILURES)) {
    caseTest('GUIDE-LOCAL-ST-17', part, `one read gives ${part} after a good one → the page stays as it was, and the next good read is shown`, async (t) => {
      const page = await localPage(t, { local: { state: 'working', step: 'pair' } })
      const before = page.all()
      const { length } = page.reads
      page.says(answer)
      for (let gone = 0; page.reads.length === length && gone < LOCAL.gap.idle[1]; gone += TIME.stepMs) await page.guide.pass(TIME.stepMs)
      page.says({ state: 'stopped' })
      assert.equal(page.reads.length, length + 1)
      assert.deepEqual(page.all(), before)
      await page.guide.pass(LOCAL.gap.idle[1])
      assert.equal(page.line(), page.words.stopped)
    })
  }
}
