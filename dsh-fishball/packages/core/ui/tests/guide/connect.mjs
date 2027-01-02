/**
 * The guide's first page, where Fishball's own DSH gets DSH-NTR and its external agents are connected. Techniques: DT (the state of DSH-NTR, its
 * problem and each agent's state → words, marks and buttons; the agents' states → the forward button; an agent connected or not → the model
 * page's lead), ST (not installed → installing → the agents; an agent from its press to connected; on and back), EP (why the list cannot be
 * read, an agent nobody knows, the page's address), BVA (the time between two reads).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/wait'
import { CHOICE, HOOK, LANGS, MODEL, PAGES, SETTING, TIME } from './constants.mjs'
import { guidePage } from './page.mjs'
import { buttonsNamed, pageOf, pressText } from './step.mjs'

const ROUTE = Object.freeze({ list: 'api/fishball/own-agents', install: 'api/fishball/own-agents/install', connect: 'api/fishball/own-agents/connect' })
const MARK = Object.freeze({ such: 'data-fishball-guide-such', plugin: 'data-fishball-guide-own-agents', install: 'data-fishball-guide-own-agents-install', agent: 'data-fishball-guide-agent', state: 'data-fishball-guide-agent-state', connect: 'data-fishball-guide-agent-connect' })
const WANTED = '0.9.2'
/** "About every 1.5 s", and a time in which an asking that went on would show. */
const POLL = Object.freeze({ least: 1300, most: 1800, watchMs: 6000 })
const NESTED = 'http://fbtest.example/fishball-child/'
const SAYS = Object.freeze({
  zh: Object.freeze({
    title: '接入外部智能体', lead: '代替 API 驱动鱼丸', intro: 'DSH-NTR 是一个第三方插件，让你电脑上的 AI 智能体来驱动鱼丸。想用订阅而不是 API，就需要安装它。', none: '未安装', busy: '安装中……', install: '安装 DSH-NTR', update: '更新 DSH-NTR', noVersion: '不支持当前 DSH 版本', empty: '未找到智能体',
    connect: '接入', retry: '重试', skip: '跳过，配置 API', next: '下一步', agentLead: '选择外部智能体，或添加供应商',
    problem: Object.freeze({ 'no-pnpm': '未找到 pnpm', network: '网络连接失败', 'restart-required': '重启 DSH 后生效', failed: '安装失败' }),
    state: Object.freeze({ connecting: '接入中……', connected: '已接入', 'signed-out': '未登录', silent: '未响应', unsupported: '不支持' }),
  }),
  en: Object.freeze({
    title: 'Connect External Agents', lead: 'They run Fishball in place of an API', intro: 'DSH-NTR is a third-party plugin that lets AI agents on your computer run Fishball. To use a subscription instead of an API, you need to install it.', none: 'Not Installed', busy: 'Installing…', install: 'Install DSH-NTR', update: 'Update DSH-NTR', noVersion: 'Not Supported on This DSH Version', empty: 'No Agents Found',
    connect: 'Connect', retry: 'Retry', skip: 'Skip to API Setup', next: 'Next', agentLead: 'Choose an external agent, or add a provider',
    problem: Object.freeze({ 'no-pnpm': 'pnpm Not Found', network: 'Network Error', 'restart-required': 'Restart DSH to finish', failed: 'Installation Failed' }),
    state: Object.freeze({ connecting: 'Connecting…', connected: 'Connected', 'signed-out': 'Not Signed In', silent: 'Not Responding', unsupported: 'Not Supported' }),
  }),
})
/** The states that can be pressed for again, and those that are marked wrong. */
const AGAIN = Object.freeze(['signed-out', 'silent'])
const WRONG = Object.freeze([...AGAIN, 'unsupported'])
const choice = (agent, state, name = 'FBTEST ' + agent) => ({ agent, name, ...(state === undefined ? {} : { state }) })
const ready = (...choices) => ({ state: 'ready', version: WANTED, choices })
const ABSENT = Object.freeze({ state: 'not-installed', offered: WANTED })
const json = (value) => ({ status: 200, json: { ok: true, agents: [], ...value } })

/** DSH-NTR 0.9.2's own ids (src/client/store/presets.ts): those with a mark, those that are one agent twice, and those without. */
const MARKED = Object.freeze(['claude', 'codex', 'agy', 'cursor', 'grok', 'glm', 'qwen', 'opencode', 'copilot', 'qoder', 'codebuddy', 'doubao', 'devin', 'junie', 'vibe', 'cline', 'kilo', 'goose', 'pi', 'auggie', 'phanthy'])
const TWICE = Object.freeze({ 'qoder-cn': 'qoder', 'qoder-acp': 'qoder', 'qoder-cn-acp': 'qoder' })
const UNMARKED = Object.freeze(['gemini', 'kiro', 'kimi', 'omp'])
const markIn = ({ props }) => props.style?.backgroundImage

/** The guide on its first page. `now` is what core's list says, or a function that answers the read itself; `on` answers a press. */
async function connectPage(t, now, options = {}) {
  const desk = { now, reads: [], on: { install: () => json(desk.now), connect: () => json(desk.now) } }
  const guide = await guidePage(t, {
    saved: { [SETTING.done]: false }, virtual: true, elements: true, ...options,
    prepare(world) {
      world.route(ROUTE.list, () => { desk.reads.push(Date.now()); return typeof desk.now === 'function' ? desk.now() : json(desk.now) }, { method: 'POST' })
      for (const act of ['install', 'connect']) world.route(ROUTE[act], (call) => desk.on[act](call), { method: 'POST' })
    },
  })
  const buttonIn = (node) => guide.within(node).filter(({ tag }) => tag === 'button')
  const row = (agent) => guide.one(MARK.agent, agent)
  await guide.open({ first: true })
  return Object.assign(desk, {
    guide, row,
    plugin: () => guide.one(MARK.plugin),
    rows: () => guide.byHook(MARK.agent).map(({ props }) => [props[MARK.agent], props[MARK.state]]),
    /** The texts of a row outside its button. */
    lines(node) {
      const pressed = new Set(buttonIn(node).flatMap((button) => guide.within(button)))
      return guide.within(node).filter((one) => !pressed.has(one) && one.children.some((child) => typeof child === 'string')).map((one) => guide.text(one).trim()).filter((text) => text !== '')
    },
    labels: (node) => buttonIn(node).map((button) => guide.text(button).trim()),
    alerts: (node) => guide.within(node).filter(({ props }) => props.role === 'alert').map((one) => guide.text(one).trim()).filter((text) => text !== ''),
    async press(agent) { const button = guide.within(row(agent)).find(({ props }) => props[MARK.connect] !== undefined); assert.ok(button !== undefined, 'no button for ' + agent); await guide.press(button); await guide.settle() },
    /** What was posted to `path`, as bodies. */
    posts: (path) => guide.world.fetches.filter((call) => call.method === 'POST' && call.path.endsWith(path)).map((call) => call.json()),
    forward() { const next = guide.byHook(HOOK.next); assert.equal(next.length, 1, 'forward buttons'); assert.ok(!next[0].props.disabled, 'the forward button is disabled'); return guide.text(next[0]).trim() },
  })
}
/** The page is passed by its forward button. */
async function assertPasses({ guide, forward }, lang = 'en') {
  forward()
  await guide.pressHook(HOOK.next)
  assert.equal(pageOf(guide, lang), PAGES.model)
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
    caseTest('GUIDE-CONNECT-EP-01', lang, 'the guide opens on this page, the first of four, with its title, what the plugin is and no Back; the model page has Back to it', async (t) => {
      const page = await connectPage(t, ABSENT, { lang })
      const { guide } = page
      const { back } = PAGES[lang]
      const texts = guide.nodes().map((node) => guide.text(node).trim())
      assert.deepEqual([pageOf(guide, lang), texts.includes(say.title), texts.includes(say.intro), buttonsNamed(guide, back).length], [PAGES.connect, true, true, 0])
      await assertPasses(page, lang)
      await pressText(guide, back)
      assert.equal(pageOf(guide, lang), PAGES.connect)
    })
    caseTest('GUIDE-CONNECT-ST-02', lang, 'DSH-NTR is not installed → one press posts once → installing without a button, asked again about every 1.5 s → its row gives way to the agents; the page can be passed all the while', async (t) => {
      const page = await connectPage(t, ABSENT, { lang })
      const { guide, plugin } = page
      assert.equal(plugin().props[MARK.plugin], ABSENT.state)
      assert.deepEqual([page.lines(plugin()), page.labels(plugin()), page.forward()], [['DSH-NTR', say.none], [say.install], say.skip])
      page.on.install = () => { page.now = { state: 'installing' }; return json(page.now) }
      const { length } = page.reads
      await guide.pressHook(MARK.install)
      assert.equal(page.posts(ROUTE.install).length, 1)
      assert.deepEqual([plugin().props[MARK.plugin], page.lines(plugin()), page.labels(plugin()), page.forward()], ['installing', ['DSH-NTR', say.busy], [], say.skip])
      await guide.pass(POLL.watchMs)
      assertPolled(page.reads, length)
      page.now = ready(choice('b'), choice('a'))
      await guide.pass(POLL.most)
      assert.deepEqual([plugin(), page.rows(), page.posts(ROUTE.install).length], [undefined, [['b', ''], ['a', '']], 1])
    })
    for (const [problem, text] of Object.entries(say.problem)) {
      caseTest('GUIDE-CONNECT-DT-03', `${problem}, ${lang}`, `the installation ended with ${problem} → "${text}", and the page can be passed`, async (t) => {
        const page = await connectPage(t, { ...ABSENT, problem }, { lang })
        assert.ok(page.lines(page.plugin()).includes(text), JSON.stringify(page.lines(page.plugin())))
        await assertPasses(page, lang)
      })
    }
    caseTest('GUIDE-CONNECT-DT-03', `no version, ${lang}`, 'no version is offered for this DSH → it says so, without a button', async (t) => {
      const page = await connectPage(t, { state: 'not-installed' }, { lang })
      assert.deepEqual([page.lines(page.plugin()), page.labels(page.plugin()), page.forward()], [['DSH-NTR', say.noVersion], [], say.skip])
    })
    caseTest('GUIDE-CONNECT-DT-04', lang, 'an agent in each state → one row each, in the answer\'s order: its name, its state\'s words, the button where a press helps, and what is wrong marked', async (t) => {
      const states = [undefined, ...Object.keys(say.state)].reverse()
      const page = await connectPage(t, ready(...states.map((state) => choice('is-' + state, state))), { lang })
      assert.deepEqual([page.plugin(), page.rows()], [undefined, states.map((state) => ['is-' + state, state ?? ''])])
      for (const state of states) {
        const row = page.row('is-' + state)
        const text = state === undefined ? [] : [say.state[state]]
        const label = state === undefined ? [say.connect] : AGAIN.includes(state) ? [say.retry] : []
        assert.deepEqual([page.lines(row), page.labels(row), page.alerts(row)], [['FBTEST is-' + state, ...text], label, WRONG.includes(state) ? text : []], String(state))
      }
    })
    for (const [part, now, label, after] of [
      ['no agent found', ready(), say.skip], ['none pressed', ready(choice('a')), say.skip], ['only wrong ones', ready(...WRONG.map((state) => choice(state, state))), say.skip],
      ['one connecting', ready(choice('a'), choice('b', 'connecting')), say.next], ['one connected', ready(choice('a', 'silent'), choice('b', 'connected')), say.next, say.agentLead],
      ['off', { state: 'off', version: WANTED }, say.skip], ['unsupported', { state: 'unsupported', version: WANTED }, say.skip],
    ]) {
      caseTest('GUIDE-CONNECT-DT-05', `${part}, ${lang}`, `${part} → the forward button says "${label}" and goes to the model page, whose lead is "${after ?? CHOICE[lang].lead}"; no model is chosen`, async (t) => {
        const page = await connectPage(t, now, { lang })
        const { guide } = page
        assert.equal(page.forward(), label)
        await assertPasses(page, lang)
        const leads = [CHOICE[lang].lead, say.agentLead].filter((lead) => guide.nodes().some((node) => guide.text(node).trim() === lead))
        assert.deepEqual(leads, [after ?? CHOICE[lang].lead])
        assert.deepEqual(guide.world.mutations.filter(({ ns }) => ns === MODEL.form), [])
      })
    }
    caseTest('GUIDE-CONNECT-EP-06', lang, 'DSH-NTR runs and finds no agent → the page says so', async (t) => {
      const page = await connectPage(t, ready(), { lang })
      assert.deepEqual([page.rows(), page.guide.nodes().some((node) => page.guide.text(node).trim() === say.empty)], [[], true])
    })
    caseTest('GUIDE-CONNECT-DT-07', lang, 'an older DSH-NTR runs → its row stays above the agents and offers the update, which posts once', async (t) => {
      const page = await connectPage(t, { ...ready(choice('a')), state: 'untested', version: '0.9.1', offered: WANTED }, { lang })
      const { guide } = page
      const order = guide.nodes().filter(({ props }) => props[MARK.plugin] !== undefined || props[MARK.agent] !== undefined).map(({ props }) => props[MARK.plugin] ?? props[MARK.agent])
      assert.deepEqual([order, page.labels(page.plugin())], [['untested', 'a'], [say.update]])
      await guide.pressHook(MARK.install)
      assert.equal(page.posts(ROUTE.install).length, 1)
    })
  }

  caseTest('GUIDE-CONNECT-DT-07', 'a newer one', 'a DSH-NTR nobody tested runs and nothing is offered → only the agents', async (t) => {
    const page = await connectPage(t, { ...ready(choice('a')), state: 'untested', version: '0.10.0' })
    assert.deepEqual([page.plugin(), page.rows()], [undefined, [['a', '']]])
  })
  for (const state of [undefined, ...AGAIN]) {
    caseTest('GUIDE-CONNECT-ST-08', state ?? 'not added', 'a press posts the agent once and the row says connecting before the answer; the list is asked again about every 1.5 s until it is connected, and then no more; the other row stays', async (t) => {
      const other = choice('b', 'silent')
      const page = await connectPage(t, ready(choice('a', state), other))
      const gate = deferred()
      page.on.connect = async () => { await gate.promise; return json(page.now) }
      const { length } = page.reads
      await page.press('a')
      assert.deepEqual([page.posts(ROUTE.connect), page.rows(), page.labels(page.row('a')), page.forward()], [[{ agent: 'a' }], [['a', 'connecting'], ['b', 'silent']], [], SAYS.en.next])
      page.now = ready(choice('a', 'connecting'), other)
      gate.resolve()
      await page.guide.pass(POLL.watchMs)
      assertPolled(page.reads, length)
      page.now = ready(choice('a', 'connected'), other)
      await page.guide.pass(POLL.most)
      assert.deepEqual(page.rows(), [['a', 'connected'], ['b', 'silent']])
      const { length: last } = page.reads
      await page.guide.pass(POLL.watchMs)
      assert.deepEqual([page.reads.length, page.posts(ROUTE.connect).length], [last, 1])
    })
  }
  caseTest('GUIDE-CONNECT-ST-09', 'friends', 'one agent is connected already, one connects → each gives the fish one friend, once, also after going on and back', async (t) => {
    const page = await connectPage(t, ready(choice('a', 'connected'), choice('b'), choice('c', 'silent')))
    const { guide } = page
    assert.equal(guide.friends(), 1)
    page.on.connect = () => { page.now = ready(choice('a', 'connected'), choice('b', 'connecting'), choice('c', 'silent')); return json(page.now) }
    await page.press('b')
    assert.equal(guide.friends(), 1, 'a friend while it connects')
    page.now = ready(choice('a', 'connected'), choice('b', 'connected'), choice('c', 'silent'))
    await guide.pass(POLL.most)
    assert.equal(guide.friends(), 2)
    await assertPasses(page)
    await pressText(guide, PAGES.en.back)
    await guide.pass(TIME.laterMs)
    assert.deepEqual([page.rows().length, guide.friends()], [3, 2])
  })
  for (const [part, answer] of [['HTTP 503', () => ({ status: 503, json: { ok: false, code: 'unavailable' } })], ['no connection', () => 'reject'], ['no JSON', () => ({ status: 200, text: '<html>' })], ['no answer yet', () => new Promise(() => {})]]) {
    caseTest('GUIDE-CONNECT-EP-10', part, `the list gives ${part} → the page can be passed to the API setup`, async (t) => {
      const page = await connectPage(t, answer)
      assert.deepEqual([page.rows(), page.forward()], [[], SAYS.en.skip])
      await assertPasses(page)
    })
  }
  for (const [part, answer] of [['HTTP 503', () => ({ status: 503, json: { ok: false, code: 'unavailable' } })], ['no connection', () => 'reject']]) {
    for (const [doing, now] of [['an agent connects', ready(choice('a', 'connecting'))], ['DSH-NTR is installed', { state: 'installing' }]]) {
      caseTest('GUIDE-CONNECT-ST-11', `${part}, ${doing}`, `one read gives ${part} while ${doing} → the list is asked for again, and the agent is connected in the end`, async (t) => {
        const page = await connectPage(t, now)
        const { length } = page.reads
        page.now = answer
        await page.guide.pass(POLL.most)
        assert.equal(page.reads.length, length + 1)
        page.now = ready(choice('a', 'connected'))
        await page.guide.pass(POLL.most * 2)
        assert.ok(page.reads.length > length + 1, 'never asked again')
        assert.deepEqual(page.rows(), [['a', 'connected']])
      })
    }
    caseTest('GUIDE-CONNECT-ST-12', part, `a press for an agent meets ${part} → the row is as core's list has it again, and the page can be passed`, async (t) => {
      const page = await connectPage(t, ready(choice('a')))
      page.on.connect = answer
      await page.press('a')
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual(page.rows(), [['a', '']])
      await assertPasses(page)
    })
  }
  for (const [part, now, told] of [
    ['not installed', ABSENT, true], ['installing', { state: 'installing' }, true], ['a failed installation', { ...ABSENT, problem: 'network' }, true], ['switched off', { state: 'off' }, true], ['not supported', { state: 'unsupported' }, true],
    ['the list cannot be read', () => 'reject', true], ['no agent found', ready(), false], ['agents', ready(choice('claude')), false],
  ]) {
    for (const lang of LANGS) {
      caseTest('GUIDE-CONNECT-DT-15', `${part}, ${lang}`, told ? 'says what the plugin is for, with the few marks as one named picture' : 'the plugin is there, so the short lead and no such picture', async (t) => {
        const { guide } = await connectPage(t, now, { lang })
        const texts = guide.nodes().map((node) => guide.text(node).trim())
        const say = SAYS[lang]
        const pictures = guide.nodes().filter(({ props }) => props[MARK.such] !== undefined)
        assert.deepEqual([texts.includes(say.intro), texts.includes(say.lead), pictures.length], [told, !told, told ? 1 : 0])
        if (!told) return
        const [stack] = pictures
        assert.equal(stack.props.role, 'img')
        for (const name of ['Claude Code', 'Codex', 'Antigravity']) assert.ok(stack.props['aria-label'].includes(name), name)
        const tiles = guide.within(stack).filter((node) => markIn(node) !== undefined)
        assert.deepEqual([tiles.length, new Set(tiles.map(markIn)).size, tiles.every(({ props }) => props['aria-hidden'] === 'true')], [6, 6, true])
      })
    }
  }
  caseTest('GUIDE-CONNECT-EP-16', 'marks', 'every agent of DSH-NTR 0.9.2 → its own mark from the page itself, on white; the same agent under another id has the same; one without a mark, and a made-up one, the neutral picture', async (t) => {
    const ids = [...MARKED, ...Object.keys(TWICE), ...UNMARKED, 'fbtest-made-up', 'constructor']
    const page = await connectPage(t, ready(...ids.map((id) => choice(id))))
    const marks = new Map(ids.map((id) => [id, page.guide.within(page.row(id)).map(markIn).find(Boolean)]))
    assert.deepEqual(ids.filter((id) => marks.get(id) === undefined), [...UNMARKED, 'fbtest-made-up', 'constructor'])
    assert.equal(new Set(MARKED.map((id) => marks.get(id))).size, MARKED.length)
    for (const [id, other] of Object.entries(TWICE)) assert.equal(marks.get(id), marks.get(other))
    for (const id of MARKED) {
      const svg = decodeURIComponent(/^url\("data:image\/svg\+xml,([^"]+)"\)$/.exec(marks.get(id))[1])
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="-[\d.]+ -[\d.]+ [\d.]+ [\d.]+"><path fill="#fff" /)
      assert.doesNotMatch(svg, /currentColor|<script|href|<image|<style|[^#]url\(http/)
      assert.equal(svg.split('<').length > 3 && svg.endsWith('</svg>'), true, id)
    }
    // Antigravity is a shuriken in one purple: four straight blades, upright, without a hole (the owner, 2027-01-02).
    const star = decodeURIComponent(marks.get('agy'))
    assert.deepEqual([...star.matchAll(/fill="(#[^"]+)"/g)].map(([, fill]) => fill), ['#fff', '#7C3AED'])
    assert.doesNotMatch(star, /transform|<circle|evenodd/)
  })
  caseTest('GUIDE-CONNECT-EP-13', 'markup', 'an agent nobody knows, its name full of markup → a row like any other, the name as text', async (t) => {
    const name = '<b>FBTEST</b> & <img src=x>'
    const page = await connectPage(t, ready(choice('fbtest-made-up', undefined, name)))
    const row = page.row('fbtest-made-up')
    assert.deepEqual([page.lines(row), page.labels(row)], [[name], [SAYS.en.connect]])
    assert.deepEqual(page.guide.within(row).filter(({ tag, props }) => tag === 'b' || tag === 'img' || props.dangerouslySetInnerHTML !== undefined), [])
  })
  caseTest('GUIDE-CONNECT-EP-14', NESTED, 'the list, an installation and a connection are asked for relative to the page\'s own address', async (t) => {
    const page = await connectPage(t, { ...ready(choice('a')), state: 'untested', offered: WANTED }, { base: NESTED })
    await page.press('a')
    await page.guide.pressHook(MARK.install)
    const asked = page.guide.world.fetches.filter(({ url }) => url.includes(ROUTE.list)).map(({ method, url }) => method + ' ' + url)
    assert.deepEqual([...new Set(asked)].sort(), Object.values(ROUTE).map((route) => `POST ${NESTED}${route}`).sort())
  })
}
