/**
 * The guide's first page, where Fishball's own DSH gets DSH-NTR and its external agents are connected. Techniques: DT (the state of DSH-NTR and its
 * problem → title, line, buttons and school; each agent's state → its words and whether it can be pressed; the agents' states → the buttons), ST (not
 * installed → installing → the agents; an agent from its press to connected; on and back; to the API and back), EP (why the list cannot be read, an
 * agent nobody knows, the page's address), BVA (the time between two reads).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/wait'
import { HOOK, LANGS, MODEL, PAGES, SETTING, TIME } from './constants.mjs'
import { menuButton } from './choice.mjs'
import { guidePage } from './page.mjs'
import { buttonsNamed, nameOf, pageOf, pressText } from './step.mjs'

const ROUTE = Object.freeze({ list: 'api/fishball/own-agents', install: 'api/fishball/own-agents/install', connect: 'api/fishball/own-agents/connect' })
const MARK = Object.freeze({ install: 'data-fishball-guide-own-agents-install', agent: 'data-fishball-guide-agent', state: 'data-fishball-guide-agent-state', other: 'data-fishball-guide-other', shape: '--fb-guide-mark' })
const CLASS = Object.freeze({ acts: 'fb-guide-acts', pink: 'fb-guide-pink', tile: 'fb-guide-tile' })
const WANTED = '0.9.2'
/** "About every 1.5 s", and a time in which an asking that went on would show. */
const POLL = Object.freeze({ least: 1300, most: 1800, watchMs: 6000 })
const NESTED = 'http://fbtest.example/fishball-child/'
const SAYS = Object.freeze({
  zh: Object.freeze({
    intro: Object.freeze(['带上你已有的智能体', 'DSH-NTR 是一个第三方插件，让你电脑上的 AI 智能体来驱动鱼丸。想用订阅而不是 API，就需要安装它。']), installing: Object.freeze(['正在接上它们', '正在安装 DSH-NTR。']),
    choose: Object.freeze(['点一下，让它加入', '按一下就能接入，接入后由它们来驱动鱼丸。']), all: Object.freeze(['都跟上了', '接下来选一个默认模型。']), none: Object.freeze(['未找到智能体', '前往「设置 > NTR」添加智能体']),
    install: '安装 DSH-NTR', busy: '正在安装…', update: '更新 DSH-NTR', api: 'API 接入', next: '下一步', connect: '接入', retry: '重试', form: '管理供应商', models: '返回模型',
    noVersion: '不支持当前 DSH 版本', off: '前往「插件」启用 DSH-NTR', unsupported: '不支持', unread: '读取失败',
    problem: Object.freeze({ 'no-pnpm': '未找到 pnpm', network: '网络连接失败', 'restart-required': '重启 DSH 后生效', failed: '安装失败' }),
    other: Object.freeze({ tile: '其他', title: '接入其他智能体', lead: '选一个，或者自行配置。', who: '智能体', missing: '未安装，先在电脑上安装它', own: '自行配置', fields: ['名称', '启动命令'], go: '接入' }),
    connected: '已接入', missing: '未安装', state: Object.freeze({ connecting: '接入中……', 'signed-out': '未登录', silent: '未响应', unsupported: '不支持' }),
  }),
  en: Object.freeze({
    intro: Object.freeze(['Bring the agents you already have', 'DSH-NTR is a third-party plugin that lets AI agents on your computer run Fishball. To use a subscription instead of an API, you need to install it.']), installing: Object.freeze(['Connecting them', 'Installing DSH-NTR.']),
    choose: Object.freeze(['Press one to let it join', 'Press one to connect it. Once connected, they run Fishball.']), all: Object.freeze(['All of them are in', 'Next, choose a default model.']), none: Object.freeze(['No Agents Found', 'Add agents in Settings > NTR']),
    install: 'Install DSH-NTR', busy: 'Installing…', update: 'Update DSH-NTR', api: 'Or by API', next: 'Next', connect: 'Connect', retry: 'Retry', form: 'Manage Providers', models: 'Back to Models',
    noVersion: 'Not Supported on This DSH Version', off: 'Turn on DSH-NTR in Plugins', unsupported: 'Not Supported', unread: 'Loading Failed',
    problem: Object.freeze({ 'no-pnpm': 'pnpm Not Found', network: 'Network Error', 'restart-required': 'Restart DSH to finish', failed: 'Installation Failed' }),
    other: Object.freeze({ tile: 'Other', title: 'Connect Another Agent', lead: 'Choose one, or set up your own.', who: 'Agent', missing: 'Not installed, install it on the computer first', own: 'Set Up Your Own', fields: ['Name', 'Start command'], go: 'Connect' }),
    connected: 'Connected', missing: 'Not Installed', state: Object.freeze({ connecting: 'Connecting…', 'signed-out': 'Not Signed In', silent: 'Not Responding', unsupported: 'Not Supported' }),
  }),
})
/** The states that can be pressed for again. */
const AGAIN = Object.freeze(['signed-out', 'silent'])
const WRONG = Object.freeze([...AGAIN, 'unsupported'])
/** The five agents that always stand on the page, in the page's order. */
const MAIN = Object.freeze(['claude', 'codex', 'agy', 'cursor', 'grok'])
const [A, B, C] = MAIN
/** What stands last among them, by its id in the scene. */
const OTHER = '+'
const choice = (agent, state, name = 'FBTEST ' + agent) => ({ agent, name, ...(state === undefined ? {} : { state }) })
const ready = (...choices) => ({ state: 'ready', version: WANTED, choices })
const ABSENT = Object.freeze({ state: 'not-installed', offered: WANTED })
const older = (...choices) => ({ ...ready(...choices), state: 'untested', version: '0.9.1', offered: WANTED })
const json = (value) => ({ status: 200, json: { ok: true, agents: [], ...value } })
const UNREAD = Object.freeze({ 'HTTP 503': () => ({ status: 503, json: { ok: false, code: 'unavailable' } }), 'no connection': () => 'reject', 'no JSON': () => ({ status: 200, text: '<html>' }) })
const never = () => new Promise(() => {})

/** DSH-NTR 0.9.2's own ids (src/client/store/presets.ts): those with a mark, those that are one agent twice, and those without. */
const MARKED = Object.freeze(['claude', 'codex', 'agy', 'cursor', 'grok', 'glm', 'qwen', 'opencode', 'copilot', 'qoder', 'codebuddy', 'doubao', 'devin', 'junie', 'vibe', 'cline', 'kilo', 'goose', 'pi', 'auggie', 'phanthy'])
const TWICE = Object.freeze({ 'qoder-cn': 'qoder', 'qoder-acp': 'qoder', 'qoder-cn-acp': 'qoder' })
const UNMARKED = Object.freeze(['gemini', 'kiro', 'kimi', 'omp'])
const has = ({ props }, name) => String(props.className ?? '').split(' ').includes(name)

/** The guide on its first page. `now` is what core's list says, or a function that answers the read itself; `on` answers a press. */
async function connectPage(t, now, options = {}) {
  const desk = { now, reads: [], on: { install: () => json(desk.now), connect: () => json(desk.now) } }
  const guide = await guidePage(t, {
    saved: { [SETTING.done]: false }, virtual: true, ...options,
    prepare(world) {
      world.route(ROUTE.list, () => { desk.reads.push(Date.now()); return typeof desk.now === 'function' ? desk.now() : json(desk.now) }, { method: 'POST' })
      for (const act of ['install', 'connect']) world.route(ROUTE[act], (call) => desk.on[act](call), { method: 'POST' })
    },
  })
  await guide.open({ first: true })
  const agent = (id) => guide.one(MARK.agent, id)
  const tiles = () => guide.nodes().filter((node) => node.tag === 'button' && has(node, CLASS.tile))
  return Object.assign(desk, {
    guide, agent, tiles,
    agents: () => guide.byHook(MARK.agent).map(({ props }) => [props[MARK.agent], props[MARK.state]]),
    /** The texts under an agent. */
    lines: (node) => guide.within(node).flatMap(({ children }) => children.filter((child) => typeof child === 'string')),
    /** What the page says: its title and its line, and how the line is meant. */
    says() {
      const [line, ...more] = guide.byHook(HOOK.says)
      assert.deepEqual([more.length, guide.nodes().filter(({ tag }) => tag === 'h2').length], [0, 1])
      assert.equal(line.props.role, line.props[HOOK.says] === 'bad' ? 'alert' : 'status')
      return [guide.text(guide.nodes().find(({ tag }) => tag === 'h2')), guide.text(line), line.props[HOOK.says]]
    },
    /** The buttons under the scene, in their order: a highlighted one as *label*, one that is off as (label). */
    acts: () => guide.within(guide.nodes().find((node) => has(node, CLASS.acts))).filter(({ tag }) => tag === 'button').map((node) => { const label = guide.text(node).trim(); return node.props.disabled ? `(${label})` : has(node, CLASS.pink) ? `*${label}*` : label }),
    async press(id) { const node = agent(id); assert.ok(!node.props.disabled, id + ' cannot be pressed'); await guide.press(node); await guide.settle() },
    /** What was posted to `path`, as bodies. */
    posts: (path) => guide.world.fetches.filter((call) => call.method === 'POST' && call.path.endsWith(path)).map((call) => call.json()),
    smiles: () => guide.moves.filter(([name]) => name === 'smile').length,
  })
}
/** The button for the API opens the form that adds a provider, on the model page, and the way goes on from there to the models. */
async function assertToApi({ guide, acts }, lang) {
  const { api, form, models } = SAYS[lang]
  assert.equal(acts().filter((label) => label === `*${api}*`).length, 1, 'no way to the API: ' + acts())
  await pressText(guide, api)
  assert.deepEqual([pageOf(guide, lang), guide.one(HOOK.name).props[HOOK.name], guide.text(guide.nodes().find(({ tag }) => tag === 'h2'))], [PAGES.model, 'form', form])
  await pressText(guide, models)
  assert.deepEqual([pageOf(guide, lang), guide.one(HOOK.name, 'form')], [PAGES.model, undefined])
  assert.deepEqual(guide.world.mutations.filter(({ ns }) => ns === MODEL.form), [], 'a model was chosen')
}
/** The list was asked for again about every 1.5 s since the read number `from`. */
function assertPolled(reads, from) {
  const gaps = reads.slice(from).map((at, index) => at - reads[from + index - 1])
  assert.ok(gaps.length >= 2, 'reads: ' + gaps.length)
  assert.deepEqual(gaps.slice(1).filter((gap) => gap < POLL.least || gap > POLL.most), [], JSON.stringify(gaps))
}

export function registerConnectCases() {
  for (const lang of LANGS) {
    const say = SAYS[lang]
    const [api, off] = [`*${say.api}*`, (label) => `(${label})`]
    const [INTRO] = say.intro
    caseTest('GUIDE-CONNECT-EP-01', lang, 'the guide opens on this page, the first of four, with its title, what the plugin is for and no Back; the model page has Back to it', async (t) => {
      const page = await connectPage(t, ABSENT, { lang })
      const { guide } = page
      const { back } = PAGES[lang]
      assert.deepEqual([pageOf(guide, lang), page.says(), buttonsNamed(guide, back).length], [PAGES.connect, [...say.intro, 'plain'], 0])
      await assertToApi(page, lang)
      await pressText(guide, back)
      assert.deepEqual([pageOf(guide, lang), page.says(), page.acts()], [PAGES.connect, [...say.intro, 'plain'], [api, say.install]])
    })
    for (const [part, now, said, acts, school] of [
      ['no answer yet', never, [...say.intro, 'plain'], [api, off(say.install)], 'around'],
      ['not installed', ABSENT, [...say.intro, 'plain'], [api, say.install], 'around'],
      ['installing', { state: 'installing' }, [...say.installing, 'plain'], [api, off(say.busy)], 'busy'],
      ...Object.entries(say.problem).map(([problem, text]) => [problem, { ...ABSENT, problem }, [INTRO, text, problem === 'restart-required' ? 'plain' : 'bad'], [api, say.install], 'around']),
      ['installed, restart-required', { state: 'off', version: WANTED, problem: 'restart-required' }, [INTRO, say.problem['restart-required'], 'plain'], [api], 'around'],
      ['off', { state: 'off', version: WANTED }, [INTRO, say.off, 'plain'], [api], 'around'],
      ['unsupported', { state: 'unsupported', version: WANTED }, [INTRO, say.unsupported, 'bad'], [api], 'around'],
      ['no version for this DSH', { state: 'not-installed' }, [INTRO, say.noVersion, 'plain'], [api], 'around'],
      ...Object.entries(UNREAD).map(([kind, answer]) => [kind, answer, [INTRO, say.unread, 'bad'], [api], 'around']),
      ['no agent found', ready(), [...say.none, 'plain'], [api], 'around'],
      ['an older one without agents', older(), [...say.none, 'plain'], [say.update, api], 'around'],
      ['agents', ready(choice(A), choice(B)), [...say.choose, 'plain'], [api, off(say.next)], 'choose'],
      ['only agents that failed', ready(...WRONG.map((state, at) => choice(MAIN[at], state))), [...say.choose, 'plain'], [api, off(say.next)], 'choose'],
      ['one connecting', ready(choice(A), choice(B, 'connecting')), [...say.choose, 'plain'], [api, off(say.next)], 'choose'],
      ['one connected', ready(choice(A, 'silent'), choice(B, 'connected')), [...say.choose, 'plain'], [say.next], 'choose'],
      ['all connected', ready(choice(A, 'connected'), choice(B, 'connected')), [...say.all, 'plain'], [say.next], 'choose'],
      ['an older one', older(choice(A)), [...say.choose, 'plain'], [say.update, api], 'choose'],
      ['an older one, connected', older(choice(A), choice(B, 'connected')), [...say.choose, 'plain'], [say.update, say.next], 'choose'],
      ['a newer one', { ...ready(choice(A)), state: 'untested', version: '0.10.0' }, [...say.choose, 'plain'], [api, off(say.next)], 'choose'],
    ]) {
      caseTest('GUIDE-CONNECT-DT-02', `${part}, ${lang}`, `${part} → "${said[0]}", "${said[1]}"${said[2] === 'bad' ? ', as wrong' : ''}; the buttons ${acts.join(' ')}, the one for the API highlighted; the page can be passed`, async (t) => {
        const page = await connectPage(t, now, { lang })
        const { guide } = page
        assert.deepEqual([page.says(), page.acts(), guide.scene().page, guide.scene().school], [said, acts, PAGES.connect, school])
        if (acts.includes(api)) return assertToApi(page, lang)
        await pressText(guide, say.next)
        assert.deepEqual([pageOf(guide, lang), guide.one(HOOK.name, 'form')], [PAGES.model, undefined])
        assert.deepEqual(guide.world.mutations.filter(({ ns }) => ns === MODEL.form), [], 'a model was chosen')
      })
    }
    caseTest('GUIDE-CONNECT-ST-03', lang, 'DSH-NTR is not installed → one press posts once → it is being installed, asked again about every 1.5 s, and nothing can be pressed twice → the agents are there; the API can be chosen all the while', async (t) => {
      const page = await connectPage(t, ABSENT, { lang })
      const { guide } = page
      const gate = deferred()
      page.on.install = async () => { await gate.promise; return json(page.now) }
      const { length } = page.reads
      await guide.pressHook(MARK.install)
      assert.deepEqual([page.posts(ROUTE.install).length, page.says(), page.acts(), guide.scene().school], [1, [...say.installing, 'plain'], [api, off(say.busy)], 'busy'])
      page.now = { state: 'installing' }
      gate.resolve()
      await guide.pass(POLL.watchMs)
      assertPolled(page.reads, length)
      assert.deepEqual([page.says(), page.acts()], [[...say.installing, 'plain'], [api, off(say.busy)]])
      page.now = ready(choice(B), choice(A))
      await guide.pass(POLL.most)
      assert.deepEqual([page.says(), page.agents(), page.posts(ROUTE.install).length, guide.scene().school], [[...say.choose, 'plain'], [[A, ''], [B, '']], 1, 'choose'])
    })
    for (const [part, states] of [['to be pressed', [undefined, ...AGAIN]], ['not to be pressed', ['connecting', 'connected', 'unsupported', 'missing']]]) {
      caseTest('GUIDE-CONNECT-DT-04', `${part}, ${lang}`, `an agent in each state ${part} → each with its name and its state's words, in the page's order whatever the answer's, and only those to be pressed can be; what a screen reader hears says what a press does; one that is not installed is no failure`, async (t) => {
        const page = await connectPage(t, ready(...states.map((state, at) => choice(MAIN[at], state)).reverse()), { lang })
        assert.deepEqual(page.agents(), states.map((state, at) => [MAIN[at], state ?? '']))
        for (const [at, state] of states.entries()) {
          const node = page.agent(MAIN[at])
          const name = 'FBTEST ' + MAIN[at]
          const can = part === 'to be pressed'
          const words = { connected: say.connected, missing: say.missing, ...say.state }[state]
          assert.deepEqual([node.tag, page.lines(node), Boolean(node.props.disabled), node.props['aria-hidden'], node.props['data-missing'] !== undefined], ['button', [name, ...(words === undefined ? [] : [words])], !can, undefined, state === 'missing'], String(state))
          if (can) assert.equal(nameOf(node), state === undefined ? `${say.connect} ${name}` : `${say.retry} ${name}, ${words}`)
          const shown = page.guide.within(node).filter(({ props }) => /fb-guide-small|fb-unseen/.test(props.className))
          assert.deepEqual(shown.map(({ props }) => props.className), words === undefined ? [] : state === 'connected' ? ['fb-unseen'] : [WRONG.includes(state) ? 'fb-guide-small fb-guide-bad' : 'fb-guide-small'])
        }
        const heard = page.guide.nodes().filter(({ props }) => props.role === 'status' && props.className === 'fb-unseen').map((node) => page.guide.text(node))
        const told = states.flatMap((state, at) => (state === undefined || state === 'missing' ? [] : [`FBTEST ${MAIN[at]} ${state === 'connected' ? say.connected : say.state[state]}`]))
        assert.deepEqual(heard, [told.join(', ')], 'what becomes of an agent is read out')
        assert.deepEqual([page.guide.scene().found, page.guide.scene().joined], [[...states.map((_, at) => MAIN[at]), OTHER], states.flatMap((state, at) => (state === 'connected' ? [MAIN[at]] : []))])
      })
    }
    caseTest('GUIDE-CONNECT-DT-17', lang, 'DSH-NTR knows more agents than the five main ones → the five in their own order, also one that is not installed; of the others only one that is connected, after them; last the tile for any other', async (t) => {
      const page = await connectPage(t, ready(choice('kilo'), choice('grok'), choice('pi', 'missing'), choice('cursor', 'missing'), choice('goose', 'connected'), choice('agy'), choice('codex'), choice('qwen', 'silent'), choice('claude')), { lang })
      assert.deepEqual(page.agents(), [...MAIN.map((id) => [id, id === 'cursor' ? 'missing' : '']), ['goose', 'connected']])
      assert.deepEqual(page.guide.scene().found, [...MAIN, 'goose', OTHER])
      const other = page.guide.one(MARK.other)
      assert.deepEqual([other.tag, page.lines(other), Boolean(other.props.disabled), other.props['aria-hidden'], nameOf(other)], ['button', [say.other.tile], false, undefined, say.other.title])
    })
    caseTest('GUIDE-CONNECT-ST-19', lang, 'the tile for any other is pressed → a page with its title and a choice of the agents that do not stand on the first one, those on this computer first and last one of the owner\'s own; Back closes it, and nothing was asked for', async (t) => {
      const page = await connectPage(t, ready(choice('claude'), choice('pi', 'missing'), choice('goose', 'connected'), choice('kilo'), choice('qwen', 'silent')), { lang })
      await page.guide.pressHook(MARK.other)
      const { other } = say
      assert.deepEqual([page.says(), page.acts(), page.guide.scene().other, page.agents()], [[other.title, other.lead, 'plain'], [PAGES[lang].back, other.go], true, []])
      assert.ok(page.tiles().every(({ props }) => props.disabled && props['aria-hidden'] === 'true'), 'an agent can be pressed under the form')
      const which = menuButton(page.guide, other.who)
      assert.equal(which.says(), 'FBTEST kilo')
      await which.press()
      assert.deepEqual(which.lines(), ['FBTEST kilo', 'FBTEST qwen', `FBTEST pi · ${say.missing}`, other.own])
      await which.pick('FBTEST pi')
      assert.deepEqual([page.says(), page.acts()], [[other.title, other.missing, 'bad'], [PAGES[lang].back, off(other.go)]])
      await pressText(page.guide, PAGES[lang].back)
      assert.deepEqual([page.says(), page.agents().length, page.guide.scene().other, page.posts(ROUTE.connect)], [[...say.choose, 'plain'], 2, undefined, []])
    })
    caseTest('GUIDE-CONNECT-ST-05', lang, 'an older DSH-NTR runs, and its update is pressed and fails → it is posted once, and the page says what went wrong and offers it again', async (t) => {
      const page = await connectPage(t, older(choice(A)), { lang })
      page.on.install = () => { page.now = { state: 'installing' }; return json(page.now) }
      await page.guide.pressHook(MARK.install)
      assert.deepEqual([page.posts(ROUTE.install).length, page.says()], [1, [...say.installing, 'plain']])
      page.now = { ...older(choice(A)), problem: 'network' }
      await page.guide.pass(POLL.most)
      assert.deepEqual([page.acts(), page.agents()], [[say.update, api], [[A, '']]])
      assert.ok(page.guide.nodes().some((node) => page.guide.text(node).trim() === say.problem.network), 'nothing says that the update failed: ' + page.says())
    })
  }

  for (const state of [undefined, ...AGAIN]) {
    caseTest('GUIDE-CONNECT-ST-08', state ?? 'not added', 'a press posts the agent once, and it is connecting before the answer and cannot be pressed again; the list is asked again about every 1.5 s until it is connected, and then no more; the other one stays', async (t) => {
      const other = choice(B, 'silent')
      const page = await connectPage(t, ready(choice(A, state), other))
      const gate = deferred()
      page.on.connect = async () => { await gate.promise; return json(page.now) }
      const { length } = page.reads
      await page.press(A)
      assert.deepEqual([page.posts(ROUTE.connect), page.agents(), page.agent(A).props.disabled], [[{ agent: A }], [[A, 'connecting'], [B, 'silent']], true])
      page.now = ready(choice(A, 'connecting'), other)
      gate.resolve()
      await page.guide.pass(POLL.watchMs)
      assertPolled(page.reads, length)
      page.now = ready(choice(A, 'connected'), other)
      await page.guide.pass(POLL.most)
      assert.deepEqual([page.agents(), page.acts()], [[[A, 'connected'], [B, 'silent']], [SAYS.en.next]])
      const { length: last } = page.reads
      await page.guide.pass(POLL.watchMs)
      assert.deepEqual([page.reads.length, page.posts(ROUTE.connect).length], [last, 1])
    })
  }
  caseTest('GUIDE-CONNECT-ST-18', 'places', 'agents of other kinds connect one after the other, against the order of DSH-NTR\'s list → each stands after those that were there, so that none moves', async (t) => {
    const now = (...joined) => ready(choice(A), ...['goose', 'kilo', 'pi'].map((id) => choice(id, joined.includes(id) ? 'connected' : 'connecting')))
    const page = await connectPage(t, now('kilo'))
    page.now = now('kilo', 'pi')
    await page.guide.pass(POLL.most)
    page.now = now('kilo', 'pi', 'goose')
    await page.guide.pass(POLL.most)
    assert.deepEqual(page.guide.scene().found, [A, 'kilo', 'pi', 'goose', OTHER])
  })
  const other = SAYS.en.other
  const signOf = (page) => page.guide.scene().sign?.what
  caseTest('GUIDE-CONNECT-ST-20', 'another one', 'another agent is chosen and connected → posted once by its id; while it connects nothing can be pressed but Back; then the first page again, where it swims with the others and the fish smiles', async (t) => {
    const page = await connectPage(t, ready(choice(A), choice('kilo'), choice('qwen')))
    const before = page.smiles()
    await page.guide.pressHook(MARK.other)
    await menuButton(page.guide, other.who).choose('FBTEST qwen')
    page.on.connect = () => { page.now = ready(choice(A), choice('kilo'), choice('qwen', 'connecting')); return json(page.now) }
    await pressText(page.guide, other.go)
    assert.deepEqual([page.posts(ROUTE.connect), page.says(), page.acts(), signOf(page)], [[{ agent: 'qwen' }], [other.title, SAYS.en.state.connecting, 'plain'], [PAGES.en.back, `(${other.go})`], 'ring'])
    page.now = ready(choice(A), choice('kilo'), choice('qwen', 'connected'))
    await page.guide.pass(POLL.most)
    assert.deepEqual([page.says()[0], page.agents(), page.guide.scene().joined, page.smiles()], [SAYS.en.choose[0], [[A, ''], ['qwen', 'connected']], ['qwen'], before + 1])
  })
  for (const state of WRONG) {
    caseTest('GUIDE-CONNECT-DT-21', state, `another agent is ${state} after the press → the page stays and says so as wrong, and it can be pressed again; another choice takes the words away`, async (t) => {
      const page = await connectPage(t, ready(choice(A), choice('kilo'), choice('qwen')))
      await page.guide.pressHook(MARK.other)
      page.on.connect = () => { page.now = ready(choice(A), choice('kilo', state), choice('qwen')); return json(page.now) }
      await pressText(page.guide, other.go)
      assert.deepEqual([page.says(), page.acts(), signOf(page)], [[other.title, SAYS.en.state[state], 'bad'], [PAGES.en.back, other.go], 'cross'])
      await menuButton(page.guide, other.who).choose('FBTEST qwen')
      assert.deepEqual([page.says(), signOf(page)], [[other.title, other.lead, 'plain'], undefined])
    })
  }
  for (const lang of LANGS) {
    caseTest('GUIDE-CONNECT-ST-22', lang, 'the owner sets one up → a name and a start command, both needed, posted as typed but for the blanks around them; where it fails both stay, and the next press posts what was put right; once connected it stands on the first page, and the next one begins empty', async (t) => {
      const say = SAYS[lang]
      const page = await connectPage(t, ready(choice(A)), { lang })
      const { guide } = page
      const go = () => page.acts().at(-1)
      const fields = () => guide.byHook(HOOK.field).map(({ props }) => [props[HOOK.field], props.value])
      const type = async (name, value) => { await guide.page.edit(guide.one(HOOK.field, name), value); await guide.settle() }
      await guide.pressHook(MARK.other)
      assert.deepEqual([fields(), go(), menuButton(guide, say.other.who).says()], [[['name', ''], ['command', '']], `(${say.other.go})`, say.other.own])
      for (const label of say.other.fields) assert.ok(guide.nodes().some((node) => node.tag === 'label' && guide.text(node).trim() === label), 'no field ' + label)
      await type('name', ' FBTEST mine ')
      assert.equal(go(), `(${say.other.go})`, 'without a command')
      await type('command', '  ')
      assert.equal(go(), `(${say.other.go})`, 'with a blank one')
      const typed = ' "/opt/my agent/run" --acp $HOME; x '
      await type('command', typed)
      const mine = (state, agent = 'own-1') => ({ ...choice(agent, state, 'FBTEST mine'), own: true })
      page.on.connect = () => { page.now = ready(choice(A), mine('silent')); return json(page.now) }
      await pressText(guide, say.other.go)
      assert.deepEqual([page.posts(ROUTE.connect), page.says(), fields()], [[{ own: { name: 'FBTEST mine', command: typed.trim() } }], [say.other.title, say.state.silent, 'bad'], [['name', ' FBTEST mine '], ['command', typed]]])
      await menuButton(guide, say.other.who).press()
      assert.deepEqual(menuButton(guide, say.other.who).lines(), [say.other.own], 'the one being set up is offered as one DSH-NTR knows')
      await menuButton(guide, say.other.who).press()
      await type('command', 'run --acp')
      assert.deepEqual(page.says(), [say.other.title, say.other.lead, 'plain'])
      const gate = deferred()
      page.on.connect = async () => { await gate.promise; return json(page.now) }
      await pressText(guide, say.other.go)
      assert.deepEqual([page.says()[1], go(), guide.byHook(HOOK.field).every(({ props }) => props.disabled)], [say.state.connecting, `(${say.other.go})`, true])
      assert.deepEqual(guide.scene().found, [A, OTHER], 'the others are gone while it connects')
      page.now = ready(choice(A), mine('connected'))
      gate.resolve()
      await guide.settle()
      assert.deepEqual([page.posts(ROUTE.connect).at(-1), page.says()[0], page.agents()], [{ own: { name: 'FBTEST mine', command: 'run --acp' } }, say.choose[0], [[A, ''], ['own-1', 'connected']]])
      await guide.pressHook(MARK.other)
      assert.deepEqual([page.says()[0], fields()], [say.other.title, [['name', ''], ['command', '']]])
    })
  }
  caseTest('GUIDE-CONNECT-ST-09', 'joining', 'one agent is connected already, one connects → it swims behind the fish once it is connected and not before, and the fish smiles once; on the next pages they swim along and cannot be pressed, and back here all is as before', async (t) => {
    const rest = choice(C, 'silent')
    const page = await connectPage(t, ready(choice(A, 'connected'), choice(B), rest))
    const { guide } = page
    assert.deepEqual(guide.scene().joined, [A])
    const before = page.smiles()
    page.on.connect = () => { page.now = ready(choice(A, 'connected'), choice(B, 'connecting'), rest); return json(page.now) }
    await page.press(B)
    assert.deepEqual([guide.scene().joined, page.smiles()], [[A], before], 'it joins while it connects')
    page.now = ready(choice(A, 'connected'), choice(B, 'connected'), rest)
    await guide.pass(POLL.most)
    assert.deepEqual([guide.scene().joined, page.smiles()], [[A, B], before + 1])
    await pressText(guide, SAYS.en.next)
    assert.deepEqual([pageOf(guide, 'en'), guide.scene().page, guide.scene().joined, page.agents()], [PAGES.model, PAGES.model, [A, B], []])
    assert.ok(page.tiles().every(({ props }) => props.disabled && props['aria-hidden'] === 'true'), 'an agent can be pressed on another page')
    await pressText(guide, PAGES.en.back)
    await guide.pass(TIME.laterMs)
    assert.deepEqual([page.agents().length, guide.scene().joined, page.smiles()], [3, [A, B], before + 1])
  })
  for (const [part, answer] of Object.entries(UNREAD)) {
    for (const [doing, now] of [['an agent connects', ready(choice(A, 'connecting'))], ['DSH-NTR is installed', { state: 'installing' }]]) {
      caseTest('GUIDE-CONNECT-ST-11', `${part}, ${doing}`, `one read gives ${part} while ${doing} → the list is asked for again, and the agent is connected in the end`, async (t) => {
        const page = await connectPage(t, now)
        const { length } = page.reads
        page.now = answer
        await page.guide.pass(POLL.most)
        assert.equal(page.reads.length, length + 1)
        page.now = ready(choice(A, 'connected'))
        await page.guide.pass(POLL.most * 2)
        assert.ok(page.reads.length > length + 1, 'never asked again')
        assert.deepEqual(page.agents(), [[A, 'connected']])
      })
    }
    caseTest('GUIDE-CONNECT-ST-12', part, `a press for an agent meets ${part} → the agent is as core's list has it again, and the page can be passed`, async (t) => {
      const page = await connectPage(t, ready(choice(A)))
      page.on.connect = answer
      await page.press(A)
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual(page.agents(), [[A, '']])
      await assertToApi(page, 'en')
    })
  }
  for (const [part, now] of [['not installed', ABSENT], ['installing', { state: 'installing' }], ['agents', ready(choice('claude'), choice('fbtest-made-up', 'connected'))]]) {
    caseTest('GUIDE-CONNECT-EP-15', part, `${part} → agents that were not found on this computer are only a picture: no name, hidden from a screen reader, not to be pressed; each has its own mark`, async (t) => {
      const page = await connectPage(t, now)
      const found = new Set(page.agents().map(([id]) => page.agent(id)))
      const others = page.tiles().filter((node) => !found.has(node) && !(found.size > 0 && node.props[MARK.other] !== undefined))
      assert.ok(others.length >= 6, 'a school of ' + others.length)
      assert.ok(others.every(({ props }) => props.disabled && props['aria-hidden'] === 'true'))
      assert.deepEqual(others.flatMap(page.lines), [])
      const marks = others.map((node) => markIn(page.guide, node))
      assert.equal(new Set(marks).size, marks.length)
    })
  }
  const markIn = (guide, node) => guide.within(node).map(({ props }) => props.style?.[MARK.shape]).find(Boolean)
  caseTest('GUIDE-CONNECT-EP-16', 'marks', 'every agent of DSH-NTR 0.9.2 → its own mark from the page itself, a shape without a colour of its own; the same agent under another id has the same; one without a mark, and a made-up one, the one neutral picture', async (t) => {
    const unknown = [...UNMARKED, 'fbtest-made-up', 'constructor', '__proto__']
    const ids = [...MARKED, ...Object.keys(TWICE), ...unknown]
    const page = await connectPage(t, ready(...ids.map((id) => choice(id, 'connected'))))
    const marks = new Map(ids.map((id) => [id, markIn(page.guide, page.agent(id))]))
    assert.equal(new Set(MARKED.map((id) => marks.get(id))).size, MARKED.length)
    for (const [id, other] of Object.entries(TWICE)) assert.equal(marks.get(id), marks.get(other))
    const neutral = new Set(unknown.map((id) => marks.get(id)))
    assert.equal(neutral.size, 1)
    assert.ok(MARKED.every((id) => !neutral.has(marks.get(id))))
    for (const id of ids) {
      const svg = decodeURIComponent(/^url\("data:image\/svg\+xml,([^"]+)"\)$/.exec(marks.get(id))[1])
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="-[\d.]+ -[\d.]+ [\d.]+ [\d.]+"><.+<\/svg>$/, id)
      assert.doesNotMatch(svg, /currentColor|<script|href|<image|<style|style=|url\(|[oO]pacity/, id)
      assert.deepEqual([...svg.matchAll(/fill="([^"]+)"/g)].map(([, fill]) => fill).filter((fill) => fill !== 'none'), [], id + ' has a colour')
      assert.deepEqual([...svg.matchAll(/stroke="([^"]+)"/g)].map(([, stroke]) => stroke).filter((stroke) => stroke !== '#000'), [], id + ' has a colour')
    }
    // Antigravity is a shuriken: four straight blades, upright, without a hole (the owner, 2027-01-02).
    assert.doesNotMatch(decodeURIComponent(marks.get('agy')), /transform|<circle|evenodd/)
  })
  caseTest('GUIDE-CONNECT-EP-13', 'markup', 'an agent nobody knows, its name full of markup → an agent like any other, the name as text', async (t) => {
    const name = '<b>FBTEST</b> & <img src=x>'
    const page = await connectPage(t, ready(choice('fbtest-made-up', 'connected', name)))
    const node = page.agent('fbtest-made-up')
    assert.deepEqual(page.lines(node), [name, SAYS.en.connected])
    assert.deepEqual(page.guide.within(node).filter(({ tag, props }) => tag === 'b' || tag === 'img' || props.dangerouslySetInnerHTML !== undefined), [])
  })
  caseTest('GUIDE-CONNECT-EP-14', NESTED, 'the list, an installation and a connection are asked for relative to the page\'s own address', async (t) => {
    const page = await connectPage(t, older(choice(A)), { base: NESTED })
    await page.press(A)
    await page.guide.pressHook(MARK.install)
    const asked = page.guide.world.fetches.filter(({ url }) => url.includes(ROUTE.list)).map(({ method, url }) => method + ' ' + url)
    assert.deepEqual([...new Set(asked)].sort(), Object.values(ROUTE).map((route) => `POST ${NESTED}${route}`).sort())
  })
}
