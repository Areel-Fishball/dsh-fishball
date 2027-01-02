/**
 * The model page's test message: once a model is chosen, core asks it something by itself, and meanwhile it waits at the fish's mouth; an answer
 * and it is eaten, none and it is spat out. Core is a desk in ./choice.mjs; what it does is core's tests/model-test.test.mjs, how it all moves is
 * ./motion.mjs. Techniques: DT (the result × the language → the line, the sign, the main button), ST (chosen → at the mouth → eaten or out → once
 * more; another choice in the middle; another key; away and back, the provider's form, the window closed and opened again; a model that leaves the
 * list), BVA (an answer before and after the shortest wait at the mouth), EP (from the list or swimming; the default model, the task sessions' own,
 * the same for both; a route that does not answer).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { CHOICE, GROUPS, HOOK, LANGS, MODEL, PAGES, TASK, TIME } from './constants.mjs'
import { changingPage, modelPage } from './choice.mjs'

const SAYS = Object.freeze({
  zh: Object.freeze({
    testing: '测试中……', ok: '配置成功', again: '重新测试',
    problem: Object.freeze({ 'sign-in': '未登录，或 API Key 无效', model: '该模型不可用，请另选一个', quota: '额度已用完，请另选一个', busy: '请求过多，稍后重新测试', unreachable: '连接失败，检查网络和 API 地址', silent: '未响应，检查供应商或智能体', failed: '测试失败，检查供应商或智能体的配置', unheard: '测试失败，检查供应商或智能体的配置' }),
  }),
  en: Object.freeze({
    testing: 'Testing…', ok: 'Setup Complete', again: 'Test Again',
    problem: Object.freeze({ 'sign-in': 'Not signed in, or the API key is invalid', model: 'Model not available, choose another', quota: 'Quota used up, choose another', busy: 'Too many requests, test again later', unreachable: 'Connection failed, check the network and API address', silent: 'No response, check the provider or agent', failed: 'Test failed, check the setup of the provider or agent', unheard: 'Test failed, check the setup of the provider or agent' }),
  }),
})
const [FIRST, SECOND] = [{ provider: MODEL.provider, model: MODEL.id }, { provider: MODEL.other, model: MODEL.second }]
const [FIRST_NAME, SECOND_NAME] = GROUPS.map(({ models: [{ name }] }) => name)
const TESTING = Object.freeze({ state: 'testing' })
const OK = Object.freeze({ state: 'ok' })
const failed = (problem) => Object.freeze({ state: 'failed', problem })
const RING = Object.freeze({ who: 'fish', what: 'ring' })
const CROSS = Object.freeze({ who: 'fish', what: 'cross' })
const step = TIME.stepMs

/** What stands at the mouth, by its id, what is eaten, and the sign over the fish. */
function mouth({ guide }) {
  const { hold, eaten, sign } = guide.scene()
  const id = (key) => [FIRST, SECOND].find(({ provider, model }) => key?.startsWith(provider) && key.endsWith(model))?.model ?? key
  return { hold: id(hold), eaten: id(eaten), sign }
}
const waits = (model) => ({ hold: model, eaten: undefined, sign: RING })
const isEaten = (model) => ({ hold: undefined, eaten: model, sign: undefined })
const OUT = Object.freeze({ hold: undefined, eaten: undefined, sign: CROSS })
const EMPTY = Object.freeze({ hold: undefined, eaten: undefined, sign: undefined })
/** The moves of the fish named `name`, those of the kid left out. */
const movesOf = ({ guide }, name) => guide.moves.filter(([one, [who]]) => one === name && who !== 'kid')
const main = ({ guide }) => { const found = guide.nodes().filter(({ tag, props }) => tag === 'button' && (props[HOOK.next] !== undefined || props[CHOICE.again] !== undefined)); assert.equal(found.length, 1, 'not one main button'); return found[0] }
/** The main button asks for once more, and there is no Next. */
const offersAgain = (page, lang = 'en') => { assert.deepEqual([main(page).props[CHOICE.again] !== undefined, Boolean(main(page).props.disabled), page.guide.text(main(page))], [true, false, SAYS[lang].again]) }

export function registerTestMessageCases() {
  for (const lang of LANGS) {
    const says = SAYS[lang]
    for (const [part, choose] of [['from the list', (page) => page.model.choose(FIRST_NAME)], ['one that swims', (page) => page.feed(FIRST_NAME)]]) {
      caseTest('GUIDE-TEST-ST-01', `${part}, ${lang}`, `a model is chosen (${part}) → it is asked by itself and waits at the mouth, the line says that it tests and Next waits; it answers → eaten, a gulp, a smile, "${says.ok}"; then the task sessions' model is asked for and Next goes on`, async (t) => {
        const page = await modelPage(t, { lang, now: { [MODEL.id]: TESTING } })
        assert.deepEqual([page.desk.asked, mouth(page), page.next()], [[], EMPTY, false])
        await choose(page)
        assert.deepEqual([page.desk.asked.map(({ models }) => models), mouth(page), page.line(), page.next(), page.swims()], [[[FIRST]], waits(MODEL.id), ['plain', says.testing], false, []])
        await page.guide.pass(TIME.laterMs)
        assert.deepEqual([mouth(page), page.line(), movesOf(page, 'gulp')], [waits(MODEL.id), ['plain', says.testing], []])
        page.desk.now = { [MODEL.id]: OK }
        const smiles = movesOf(page, 'smile').length
        for (let gone = 0; mouth(page).hold !== undefined && gone < TIME.laterMs; gone += step) await page.guide.pass(step)
        assert.deepEqual([mouth(page), page.line(), page.title()], [isEaten(MODEL.id), ['ok', says.ok], CHOICE[lang].title])
        assert.deepEqual([movesOf(page, 'gulp').length, movesOf(page, 'smile').length - smiles, movesOf(page, 'spit').length], [1, 1, 0])
        assert.equal(page.taskModel.there(), false)
        const reads = page.desk.asked.length
        await page.guide.pass(CHOICE.overMs)
        assert.deepEqual([mouth(page), page.title(), page.line(), page.taskModel.says(), page.next()], [EMPTY, TASK[lang].title, ['plain', TASK[lang].lead], TASK[lang].follow, true])
        await page.guide.pass(TIME.laterMs)
        assert.equal(page.desk.asked.length, reads, 'still asked after the answer')
        await page.guide.pressHook(HOOK.next)
        assert.notEqual(page.guide.one(HOOK.step, PAGES.agents), undefined)
      })
    }
    caseTest('GUIDE-TEST-ST-11', lang, 'the task sessions\' model is chosen and answers → it waits and is eaten as the default one; then the line says that the setup worked, and Next goes on', async (t) => {
      const page = await modelPage(t, { model: FIRST, lang, now: { [MODEL.second]: TESTING } })
      await page.feed(SECOND_NAME)
      assert.deepEqual([page.desk.asked.at(-1).models, mouth(page), page.line(), page.title(), page.next()], [[FIRST, SECOND], waits(MODEL.second), ['plain', says.testing], TASK[lang].title, false])
      page.desk.now = {}
      for (let gone = 0; mouth(page).hold !== undefined && gone < TIME.laterMs; gone += step) await page.guide.pass(step)
      assert.deepEqual([mouth(page), page.line()], [isEaten(MODEL.second), ['ok', says.ok]])
      await page.guide.pass(CHOICE.overMs)
      assert.deepEqual([mouth(page), page.line(), page.next()], [EMPTY, ['ok', says.ok], true])
    })
    for (const [problem, words] of Object.entries(says.problem)) {
      caseTest('GUIDE-TEST-DT-02', `${problem}, ${lang}`, `no answer because of ${problem} → a cross, the model is spat out, one red sentence says why and the main button asks again; the choice stays and can be changed, and Skip guide goes on`, async (t) => {
        const page = await modelPage(t, { lang, now: { [MODEL.id]: failed(problem) } })
        await page.feed(FIRST_NAME)
        await page.guide.pass(CHOICE.holdMs + step)
        assert.deepEqual([mouth(page), page.line(), page.alerts(), page.title()], [OUT, ['bad', words], [words], CHOICE[lang].title])
        const spat = movesOf(page, 'spit')
        assert.ok(spat.length === 1 && spat[0][1][0].endsWith(MODEL.id), JSON.stringify(spat))
        assert.deepEqual(movesOf(page, 'gulp'), [])
        offersAgain(page, lang)
        await page.guide.pass(CHOICE.overMs)
        assert.deepEqual([mouth(page), page.line(), page.swims().length, page.taskModel.there()], [EMPTY, ['bad', words], GROUPS.length, false])
        offersAgain(page, lang)
        assert.equal(page.model.says(), CHOICE.named(FIRST_NAME, GROUPS[0].name))
        assert.equal(Boolean(page.model.button().props.disabled), false)
        await page.guide.pressHook(HOOK.skip)
        assert.notEqual(page.guide.one(HOOK.step, PAGES.say), undefined)
      })
    }
  }
  for (const [part, state, after] of [['an answer', OK, isEaten(MODEL.id)], ['a failure', failed('quota'), OUT]]) {
    caseTest('GUIDE-TEST-BVA-12', `${part} at once`, `${part} comes at once → the model waits at the mouth ${CHOICE.holdMs} ms all the same, and the line tells nothing before`, async (t) => {
      const page = await modelPage(t, { now: { [MODEL.id]: state } })
      await page.feed(FIRST_NAME)
      await page.guide.pass(CHOICE.holdMs - step)
      assert.deepEqual([mouth(page), page.line()], [waits(MODEL.id), ['plain', SAYS.en.testing]])
      await page.guide.pass(2 * step)
      assert.deepEqual(mouth(page), after)
    })
  }
  for (const [part, model, task, name, where] of [['the default model', FIRST, undefined, CHOICE.en, 'model'], ['the task sessions\' model', FIRST, SECOND, TASK.en, 'taskModel']]) {
    const id = (task ?? model).model
    caseTest('GUIDE-TEST-ST-03', part, `${part} failed and Test Again is pressed → core is asked for a new test at once, the model is at the mouth again and the reason is gone; it answers → eaten`, async (t) => {
      const page = await modelPage(t, { model, task, now: { [id]: failed('sign-in') } })
      assert.deepEqual([page.alerts(), page[where].button().props['aria-label']], [[SAYS.en.problem['sign-in']], name.model])
      offersAgain(page)
      const before = page.desk.asked.length
      page.desk.now = { [id]: TESTING }
      await page.guide.pressHook(CHOICE.again)
      assert.deepEqual([page.desk.asked.slice(before).map(({ again }) => again), mouth(page), page.line(), page.next()], [[true], waits(id), ['plain', SAYS.en.testing], false])
      page.desk.now = {}
      await page.guide.pass(TIME.laterMs)
      await page.rests()
      assert.deepEqual([mouth(page), page.alerts(), page.next(), page.desk.asked.slice(before + 1).some(({ again }) => again)], [EMPTY, [], true, false])
    })
  }
  caseTest('GUIDE-TEST-ST-13', 'pressed again', 'a model failed and swims again; it is pressed once more → core is asked for a new test, as with Test Again', async (t) => {
    const page = await modelPage(t, { now: { [MODEL.id]: failed('busy') } })
    await page.feed(FIRST_NAME)
    await page.rests()
    page.desk.now = {}
    await page.feed(FIRST_NAME)
    await page.guide.pass(TIME.laterMs)
    await page.rests()
    assert.deepEqual([page.alerts(), page.title(), page.next()], [[], TASK.en.title, true])
  })
  caseTest('GUIDE-TEST-EP-04', 'none chosen', 'no model is chosen → nothing is asked, nothing said of a test and nothing at the mouth, and Next waits', async (t) => {
    const page = await modelPage(t)
    await page.guide.pass(TIME.laterMs)
    assert.deepEqual([page.desk.asked, page.line(), mouth(page), page.next()], [[], ['plain', CHOICE.en.lead], EMPTY, false])
  })
  caseTest('GUIDE-TEST-ST-05', 'another model', 'the default model works and another is chosen from the list → that one is asked and waits at the mouth; the first one\'s success no longer counts', async (t) => {
    const page = await modelPage(t, { model: FIRST, now: { [MODEL.second]: TESTING } })
    assert.equal(page.next(), true)
    await page.model.choose(SECOND_NAME)
    assert.deepEqual([page.desk.asked.at(-1).models, mouth(page), page.next(), page.title(), page.taskModel.there()], [[SECOND], waits(MODEL.second), false, CHOICE.en.title, false])
  })
  caseTest('GUIDE-TEST-ST-05', 'in the middle', 'another model is chosen while the first waits at the mouth, and the first would have worked → only the second is there, and only its failure counts', async (t) => {
    const page = await modelPage(t, { now: { [MODEL.second]: failed('quota') } })
    await page.model.choose(FIRST_NAME)
    await page.guide.pass(CHOICE.holdMs - 2 * step)
    await page.model.choose(SECOND_NAME)
    await page.guide.pass(CHOICE.holdMs - step)
    assert.deepEqual([mouth(page), movesOf(page, 'gulp')], [waits(MODEL.second), []])
    await page.guide.pass(2 * step)
    assert.deepEqual([mouth(page), page.alerts(), movesOf(page, 'gulp')], [OUT, [SAYS.en.problem.quota], []])
  })
  caseTest('GUIDE-TEST-ST-14', 'follow in the middle', 'the task sessions go back to following the default model while their own waits at the mouth → nothing is there any more, and Next goes on', async (t) => {
    const page = await modelPage(t, { model: FIRST, now: { [MODEL.second]: TESTING } })
    await page.taskModel.choose(SECOND_NAME)
    assert.deepEqual(mouth(page), waits(MODEL.second))
    await page.taskModel.choose(TASK.en.follow)
    await page.guide.pass(TIME.laterMs)
    assert.deepEqual([mouth(page), page.line(), page.next(), movesOf(page, 'spit')], [EMPTY, ['plain', TASK.en.lead], true, []])
  })
  for (const [part, ...event] of [['a key', 'credentials/reference-updated', 'FBTEST_KEY'], ['an address', 'settings/document-updated', 'fbtest-provider-row', 8], ['a sign-in', 'credentials/record-updated', 'FBTEST_KEY']]) {
    caseTest('GUIDE-TEST-ST-06', part, `${part} changes after the model has answered → core is asked how it stands now, without a wish for once more`, async (t) => {
      const page = await modelPage(t, { model: FIRST })
      const before = page.desk.asked.length
      page.desk.now = { [MODEL.id]: failed('sign-in') }
      page.guide.world.emitRemote(...event)
      await page.guide.pass(TIME.laterMs)
      assert.ok(page.desk.asked.length > before && page.desk.asked.slice(before).every(({ again }) => !again))
      assert.deepEqual([page.alerts(), page.title()], [[SAYS.en.problem['sign-in']], CHOICE.en.title])
      offersAgain(page)
    })
  }
  for (const [part, leave, back] of [
    ['back to the agents', HOOK.back, async ({ guide }) => { await guide.pressHook(HOOK.next); if (guide.one(HOOK.name, 'form')) await guide.pressHook(HOOK.next) }],
    ['the provider\'s form', HOOK.side, ({ guide }) => guide.pressHook(HOOK.next)],
  ]) {
    caseTest('GUIDE-TEST-ST-07', `${part}, failed`, `a failed test, then ${part} and here again → asked nothing while away, once more on the way back; the reason is there until it answers`, async (t) => {
      const page = await modelPage(t, { model: FIRST, now: { [MODEL.id]: failed('sign-in') } })
      await page.guide.pressHook(leave)
      const before = page.desk.asked.length
      await page.guide.pass(TIME.laterMs)
      assert.equal(page.desk.asked.length, before, 'asked while the page was away')
      page.desk.now = {}
      await back(page)
      assert.equal(page.desk.asked[before]?.again, true)
      await page.rests()
      assert.deepEqual([page.alerts(), page.next(), mouth(page)], [[], true, EMPTY])
    })
    caseTest('GUIDE-TEST-ST-07', `${part}, in the middle`, `a test runs, then ${part} → nothing is at the mouth there, nor eaten or spat out when time goes by; back here it waits there again, and its answer is taken`, async (t) => {
      const page = await modelPage(t, { model: FIRST, now: { [MODEL.id]: TESTING }, settled: false })
      assert.deepEqual(mouth(page), waits(MODEL.id))
      await page.guide.pressHook(leave)
      assert.deepEqual(mouth(page), EMPTY)
      await page.guide.pass(TIME.laterMs)
      assert.deepEqual([mouth(page), movesOf(page, 'gulp'), movesOf(page, 'spit')], [EMPTY, [], []])
      await back(page)
      await page.guide.settle()
      assert.deepEqual([mouth(page), page.line()], [waits(MODEL.id), ['plain', SAYS.en.testing]])
      page.desk.now = {}
      await page.guide.pass(TIME.laterMs)
      await page.rests()
      assert.deepEqual([mouth(page), page.title(), page.next(), movesOf(page, 'gulp').length], [EMPTY, TASK.en.title, true, 1])
    })
  }
  caseTest('GUIDE-TEST-ST-15', 'closed and opened', 'the window is closed in the middle of a test → nothing is asked any more; opened again, the model is tested anew as at the first time', async (t) => {
    const page = await modelPage(t, { model: FIRST, now: { [MODEL.id]: TESTING }, settled: false })
    await page.guide.close()
    const before = page.desk.asked.length
    await page.guide.pass(TIME.laterMs)
    assert.equal(page.desk.asked.length, before, 'asked by a closed window')
    page.desk.now = {}
    await page.guide.open({ explicit: true })
    assert.deepEqual([mouth(page), page.next()], [waits(MODEL.id), false])
    await page.rests()
    assert.deepEqual([mouth(page), page.title(), page.next(), movesOf(page, 'gulp').length], [EMPTY, TASK.en.title, true, 1])
  })
  caseTest('GUIDE-TEST-ST-16', 'chosen before', 'both models were chosen before the guide was opened and are tested on entry → they wait at the mouth one after the other, the default one first, and Next needs both', async (t) => {
    const page = await modelPage(t, { model: FIRST, task: SECOND, now: { [MODEL.id]: TESTING, [MODEL.second]: TESTING }, settled: false })
    assert.deepEqual([page.desk.asked[0].models, mouth(page), page.next()], [[FIRST, SECOND], waits(MODEL.id), false])
    page.desk.now = { [MODEL.second]: TESTING }
    await page.guide.pass(TIME.laterMs)
    await page.rests()
    assert.deepEqual([mouth(page), page.title(), page.next()], [waits(MODEL.second), TASK.en.title, false])
    page.desk.now = {}
    await page.guide.pass(TIME.laterMs)
    await page.rests()
    assert.deepEqual([mouth(page), page.line(), page.next(), movesOf(page, 'gulp').length], [EMPTY, ['ok', SAYS.en.ok], true, 2])
  })
  for (const [part, now, words] of [['the task sessions\'', { [MODEL.second]: failed('quota') }, 'quota'], ['the default one', { [MODEL.id]: failed('silent') }, 'silent']]) {
    caseTest('GUIDE-TEST-DT-08', part, `two models, ${part} fails → both are asked in one request, the reason is said, and Next waits`, async (t) => {
      const page = await modelPage(t, { model: FIRST, task: SECOND, now })
      assert.deepEqual([page.desk.asked[0].models, page.alerts(), page.next()], [[FIRST, SECOND], [SAYS.en.problem[words]], false])
      offersAgain(page)
    })
  }
  for (const [part, task] of [['the same model', FIRST], ['a model that is gone', { provider: MODEL.provider, model: 'fbtest-gone' }]]) {
    caseTest('GUIDE-TEST-DT-08', part, `the task sessions have ${part} → only the default one is asked, and Next needs only that`, async (t) => {
      const page = await modelPage(t, { model: FIRST, task })
      assert.deepEqual([page.desk.asked[0].models, page.next()], [[FIRST], true])
    })
  }
  caseTest('GUIDE-TEST-ST-09', 'a lost read', 'the route fails while a test runs → the page goes on reading and the model keeps waiting', async (t) => {
    const page = await modelPage(t, { model: FIRST, now: { [MODEL.id]: TESTING }, settled: false })
    page.desk.silent = true
    await page.guide.pass(TIME.laterMs)
    assert.deepEqual([mouth(page), page.line()], [waits(MODEL.id), ['plain', SAYS.en.testing]])
    Object.assign(page.desk, { silent: false, now: {} })
    await page.guide.pass(TIME.laterMs)
    await page.rests()
    assert.deepEqual([page.alerts(), page.next()], [[], true])
  })
  caseTest('GUIDE-TEST-EP-10', 'the effort', 'the chosen effort goes along', async (t) => {
    const page = await modelPage(t, { model: { ...FIRST, reasoningEffort: 'high' } })
    assert.deepEqual(page.desk.asked[0].models, [{ ...FIRST, reasoningEffort: 'high' }])
  })
  for (const [part, model, task, groups, title] of [['the default model', FIRST, undefined, GROUPS.slice(1), CHOICE.en.title], ['the task sessions\' model', FIRST, SECOND, GROUPS.slice(0, 1), TASK.en.title], ['the only model there is', FIRST, undefined, [], CHOICE.en.title]]) {
    caseTest('GUIDE-TEST-ST-17', part, `${part} leaves the list while it waits at the mouth → nothing waits there any more, no test is said to run, and what is left can be chosen`, async (t) => {
      const id = (task ?? model).model
      const page = await changingPage(t, { model, task, now: { [id]: TESTING }, settled: false })
      if (task) await page.rests()
      assert.deepEqual(mouth(page), waits(id), 'precondition')
      await page.changes(groups)
      assert.deepEqual([mouth(page), page.title(), page.swims().length], [EMPTY, title, groups.length])
      assert.notEqual(page.line()[1], SAYS.en.testing)
    })
  }
}
