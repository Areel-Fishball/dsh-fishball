/**
 * The model page's test message: once a model is chosen, core asks it something by itself, and the page says whether an answer came back.
 * Core is a desk of this file here; what it does is core's tests/model-test.test.mjs. Techniques: DT (the result × the language → words,
 * buttons, whether Next can be pressed), ST (testing → passed or failed → once more; another choice, another key, away and back), EP (the
 * default model, the task sessions' own, the same for both; a route that does not answer).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { CHOICE, GROUPS, HOOK, LANGS, MODEL, PAGES, SETTING, TASK, TIME } from './constants.mjs'
import { menuButton } from './choice.mjs'
import { MODEL_TEST, guidePage } from './page.mjs'
import { buttonsNamed, pageOf, pressText } from './step.mjs'

const MARK = 'data-fishball-guide-test'
const SAYS = Object.freeze({
  zh: Object.freeze({
    testing: '测试中……', ok: '配置成功', again: '重新测试', skip: '跳过', back: '上一步',
    problem: Object.freeze({ 'sign-in': '未登录，或 API Key 无效', model: '该模型不可用，请另选一个', quota: '额度已用完', busy: '请求过多，稍后重新测试', unreachable: '连接失败，检查网络和 API 地址', silent: '未响应，检查供应商或智能体', failed: '测试失败，检查供应商或智能体的配置', unheard: '测试失败，检查供应商或智能体的配置' }),
  }),
  en: Object.freeze({
    testing: 'Testing…', ok: 'Setup Complete', again: 'Test Again', skip: 'Skip', back: 'Back',
    problem: Object.freeze({ 'sign-in': 'Not signed in, or the API key is invalid', model: 'Model not available, choose another', quota: 'Quota Used Up', busy: 'Too many requests, test again later', unreachable: 'Connection failed, check the network and API address', silent: 'No response, check the provider or agent', failed: 'Test failed, check the setup of the provider or agent', unheard: 'Test failed, check the setup of the provider or agent' }),
  }),
})
const [FIRST, SECOND] = [{ provider: MODEL.provider, model: MODEL.id }, { provider: MODEL.other, model: MODEL.second }]
const SECOND_NAME = GROUPS[1].models[0].name
const TESTING = Object.freeze({ state: 'testing' })
const OK = Object.freeze({ state: 'ok' })
const failed = (problem) => Object.freeze({ state: 'failed', problem })

/** The model page. `desk.now` is core's answer for each model by its id; `desk.asked` holds the page's requests. */
async function modelPage(t, now, { model = FIRST, task, lang = 'en' } = {}) {
  const desk = { now, asked: [], silent: false }
  const guide = await guidePage(t, {
    saved: { [SETTING.done]: false, ...(task === undefined ? {} : { [TASK.field]: task }) }, model, virtual: true, lang,
    prepare(world) {
      world.route(MODEL_TEST, (call) => {
        desk.asked.push(call.json())
        if (desk.silent) return { status: 500, json: {} }
        return { status: 200, json: { ok: true, models: call.json().models.map(({ provider, model: id }) => ({ provider, model: id, ...desk.now[id] })) } }
      }, { method: 'POST' })
    },
  })
  await guide.open()
  const lines = () => guide.byHook(MARK)
  return Object.assign(desk, {
    guide, lines,
    states: () => lines().map(({ props }) => props[MARK]),
    /** What a line says outside its button. */
    words: (at = 0) => guide.within(lines()[at]).filter(({ props }) => props.role === 'status' || props.role === 'alert').map((node) => [node.props.role, guide.text(node)]),
    next: () => guide.one(HOOK.next),
    /** DSH's own event of the change, and the time after which the page has asked. */
    async hears(...event) { guide.world.emitRemote(...event); await guide.pass(TIME.laterMs) },
  })
}

export function registerTestMessageCases() {
  for (const lang of LANGS) {
    const says = SAYS[lang]
    caseTest('GUIDE-TEST-ST-01', lang, 'a model is chosen → it is asked by itself, the page says that it tests and Next waits; it answers → the setup worked, and Next goes on', async (t) => {
      const page = await modelPage(t, { [MODEL.id]: TESTING }, { lang })
      assert.deepEqual([page.asked[0].models, page.states(), page.words()], [[FIRST], ['testing'], [['status', says.testing]]])
      assert.equal(page.next().props.disabled, true)
      assert.equal(buttonsNamed(page.guide, says.again).length, 0)
      page.now = { [MODEL.id]: OK }
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual([page.states(), page.words()], [['ok'], [['status', says.ok]]])
      const reads = page.asked.length
      await page.guide.pass(TIME.laterMs)
      assert.equal(page.asked.length, reads, 'still asked after the answer')
      await page.guide.pressHook(HOOK.next)
      assert.equal(pageOf(page.guide, lang), PAGES.agents)
    })
    for (const [problem, words] of Object.entries(says.problem)) {
      caseTest('GUIDE-TEST-DT-02', `${problem}, ${lang}`, `no answer because of ${problem} → one sentence says so, with a button for once more; the choice stays, Next waits and Skip goes on`, async (t) => {
        const page = await modelPage(t, { [MODEL.id]: failed(problem) }, { lang })
        assert.deepEqual(page.words(), [['alert', words]])
        assert.ok(!/[。.]$/.test(words))
        assert.equal(buttonsNamed(page.guide, says.again).length, 1)
        assert.match(menuButton(page.guide, CHOICE[lang].model).says(), new RegExp(GROUPS[0].models[0].name))
        assert.equal(page.next().props.disabled, true)
        await pressText(page.guide, says.skip)
        assert.equal(pageOf(page.guide, lang), PAGES.agents)
      })
    }
  }
  caseTest('GUIDE-TEST-ST-03', 'once more', 'Test Again asks for a new test at once and shows that it runs', async (t) => {
    const page = await modelPage(t, { [MODEL.id]: failed('sign-in') })
    const before = page.asked.length
    page.now = { [MODEL.id]: TESTING }
    await pressText(page.guide, SAYS.en.again)
    assert.deepEqual([page.asked.slice(before).map(({ again }) => again), page.states()], [[true], ['testing']])
    page.now = { [MODEL.id]: OK }
    await page.guide.pass(TIME.laterMs)
    assert.deepEqual([page.states(), page.asked.slice(before + 1).some(({ again }) => again)], [['ok'], false], 'reading on asked for another test')
  })
  caseTest('GUIDE-TEST-EP-04', 'none chosen', 'no model is chosen → nothing is asked or said of a test, and Next can be pressed and says what is missing', async (t) => {
    const page = await modelPage(t, {}, { model: {} })
    assert.deepEqual([page.asked, page.lines().length, page.next().props.disabled], [[], 0, undefined])
  })
  caseTest('GUIDE-TEST-ST-05', 'another model', 'the owner chooses another model → that one is asked, and the first one\'s success no longer counts', async (t) => {
    const page = await modelPage(t, { [MODEL.id]: OK, [MODEL.second]: TESTING })
    assert.equal(page.next().props.disabled, undefined)
    await menuButton(page.guide).choose(SECOND_NAME)
    await page.guide.settle()
    assert.deepEqual([page.asked.at(-1).models, page.states(), page.next().props.disabled], [[SECOND], ['testing'], true])
  })
  for (const [part, ...event] of [['a key', 'credentials/reference-updated', 'FBTEST_KEY'], ['an address', 'settings/document-updated', 'fbtest-provider-row', 8], ['a sign-in', 'credentials/record-updated', 'FBTEST_KEY']]) {
    caseTest('GUIDE-TEST-ST-06', part, `${part} changes after the model has answered → core is asked how it stands now, without a wish for once more`, async (t) => {
      const page = await modelPage(t, { [MODEL.id]: OK })
      await page.guide.pass(TIME.laterMs)
      const before = page.asked.length
      page.now = { [MODEL.id]: failed('sign-in') }
      await page.hears(...event)
      assert.ok(page.asked.length > before && page.asked.slice(before).every(({ again }) => !again))
      assert.deepEqual([page.states(), page.next().props.disabled], [['failed'], true])
    })
  }
  caseTest('GUIDE-TEST-ST-07', 'away and back', 'a failed test, back to the agents and here again → it is asked once more', async (t) => {
    const page = await modelPage(t, { [MODEL.id]: failed('sign-in') })
    await pressText(page.guide, SAYS.en.back)
    const before = page.asked.length
    await page.guide.pass(TIME.laterMs)
    assert.equal(page.asked.length, before, 'asked while the page was away')
    await page.guide.pressHook(HOOK.next)
    assert.equal(page.asked[before]?.again, true)
  })
  caseTest('GUIDE-TEST-DT-08', 'two models', 'the task sessions have a model of their own → both are asked in one request, each section says its own result, and Next waits for both', async (t) => {
    const page = await modelPage(t, { [MODEL.id]: OK, [MODEL.second]: failed('quota') }, { task: SECOND })
    assert.deepEqual([page.asked[0].models, page.states(), page.words(1)], [[FIRST, SECOND], ['ok', 'failed'], [['alert', SAYS.en.problem.quota]]])
    assert.equal(page.next().props.disabled, true)
  })
  for (const [part, task] of [['the same model', FIRST], ['a model that is gone', { provider: MODEL.provider, model: 'fbtest-gone' }]]) {
    caseTest('GUIDE-TEST-DT-08', part, `the task sessions have ${part} → only the default one is asked, and Next needs only that`, async (t) => {
      const page = await modelPage(t, { [MODEL.id]: OK }, { task })
      assert.deepEqual([page.asked[0].models, page.states(), page.next().props.disabled], [[FIRST], ['ok'], undefined])
    })
  }
  caseTest('GUIDE-TEST-ST-09', 'a lost read', 'the route fails while a test runs → the page goes on reading', async (t) => {
    const page = await modelPage(t, { [MODEL.id]: TESTING })
    page.silent = true
    await page.guide.pass(TIME.laterMs)
    assert.deepEqual(page.states(), ['testing'])
    Object.assign(page, { silent: false, now: { [MODEL.id]: OK } })
    await page.guide.pass(TIME.laterMs)
    assert.deepEqual(page.states(), ['ok'])
  })
  caseTest('GUIDE-TEST-EP-10', 'the effort', 'the chosen effort goes along', async (t) => {
    const page = await modelPage(t, { [MODEL.id]: OK }, { model: { ...FIRST, reasoningEffort: 'high' } })
    assert.deepEqual(page.asked[0].models, [{ ...FIRST, reasoningEffort: 'high' }])
  })
}
