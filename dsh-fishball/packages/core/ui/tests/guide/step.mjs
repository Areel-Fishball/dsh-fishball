/**
 * R2: the guide as one step of DSH's onboarding. Techniques: DT (asked for × the stored setting → drawn, completed), ST (the setting
 * is read late; the ways out: skipped, the first message sent), and the line over the main session's composer.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { GROUPS, HOOK, LANGS, MODEL, SETTING, STEP, TARGET, TYPED } from './constants.mjs'
import { MAIN, guidePage } from './page.mjs'

const done = (value) => ({ [SETTING.done]: value })
const CHOSEN = Object.freeze({ provider: MODEL.provider, model: MODEL.id })
const WORDS = 'FBTEST look at my project'
const SAVED = Object.freeze([['set', SETTING.done, true]])
const PAGES = 4

export function registerStepCases() {
  caseTest('GUIDE-STEP-EP-01', 'one entry', `one entry of ${STEP.slot}, id ${STEP.id}, after DSH's notice and before its provider step`, async (t) => {
    const guide = await guidePage(t, { saved: done(false) })
    const entries = guide.world.entries(STEP.slot)
    assert.deepEqual(entries.map(({ options }) => options.id), [STEP.id])
    const [{ options: { order } }] = entries
    assert.ok(order > STEP.after && order < STEP.before, 'order ' + order)
    assert.deepEqual(guide.world.failedFibers, [])
  })
  for (const [part, saved, explicit, drawn, completed] of [
    ['not asked for, not read', undefined, false, false, 0], ['not asked for, not done', done(false), false, true, 0], ['not asked for, never stored', {}, false, true, 0], ['not asked for, done', done(true), false, false, 1],
    ['asked for, not read', undefined, true, true, 0], ['asked for, not done', done(false), true, true, 0], ['asked for, done', done(true), true, true, 0],
  ]) {
    caseTest('GUIDE-STEP-DT-02', part, `${part} → ${drawn ? 'drawn' : 'nothing drawn'}, ${completed ? 'completed at once' : 'not completed'}; nothing is saved`, async (t) => {
      const guide = await guidePage(t, { saved })
      await guide.open({ explicit })
      assert.equal(guide.drawn(), drawn)
      assert.equal(guide.completed, completed)
      assert.deepEqual(guide.written(), [])
    })
  }
  for (const [part, value, drawn, completed] of [['not done', false, true, 0], ['done', true, false, 1]]) {
    caseTest('GUIDE-STEP-ST-03', part, `the setting is read later and is ${part} → ${drawn ? 'the guide shows' : 'the step completes and never draws'}`, async (t) => {
      const guide = await guidePage(t)
      await guide.open()
      assert.deepEqual([guide.drawn(), guide.completed], [false, 0])
      guide.saves(done(value))
      await guide.reaches(() => guide.drawn() || guide.completed > 0)
      assert.deepEqual([guide.drawn(), guide.completed], [drawn, completed])
    })
  }

  for (const [part, explicit, stored] of [['the first time', false, false], ['asked for again', true, true]]) {
    caseTest('GUIDE-STEP-ST-04', 'skipped, ' + part, 'Skip saves guideDone true and completes the step once', async (t) => {
      const guide = await guidePage(t, { saved: done(stored) })
      await guide.open({ explicit })
      await guide.pressHook(HOOK.skip)
      assert.ok(await guide.reaches(() => guide.completed > 0), 'the step never completed')
      assert.deepEqual([guide.written(), guide.completed], [SAVED, 1])
    })
  }
  caseTest('GUIDE-STEP-ST-05', 'finished', 'the four pages and the first message: it goes through the main session\'s own composer once, guideDone is saved and the step completes', async (t) => {
    const guide = await guidePage(t, { saved: done(false), model: CHOSEN })
    const [main, other] = [await guide.composer(MAIN), await guide.composer('fbtest-other-session')]
    await guide.open()
    await guide.main()
    for (let page = 1; page < PAGES; page += 1) await guide.pressHook(HOOK.next)
    await guide.page.edit(guide.one(HOOK.say), `  ${WORDS} `)
    assert.deepEqual(guide.written(), [], 'saved before it was finished')
    await guide.pressHook(HOOK.next)
    assert.ok(await guide.reaches(() => guide.completed > 0), 'the step never completed')
    assert.deepEqual([main.typed, main.submitted], [[WORDS], 1])
    assert.deepEqual([other.typed, other.submitted], [[], 0])
    assert.deepEqual([guide.written(), guide.completed], [SAVED, 1])
  })
  caseTest('GUIDE-STEP-ST-06', 'no model', 'Next without a model stays on the first page and says why; the page that asks for a model offers the ones there are', async (t) => {
    const guide = await guidePage(t, { saved: done(false) })
    await guide.open()
    await guide.pressHook(HOOK.next)
    const [select] = guide.byHook(HOOK.model)
    assert.ok(select !== undefined, 'the model page is gone')
    assert.equal(guide.nodes().filter((node) => node.props.role === 'alert' && guide.text(node).trim() !== '').length, 1)
    for (const group of GROUPS) assert.ok(guide.text(select).includes(group.models[0].name), group.name)
  })
  caseTest('GUIDE-STEP-UC-08', 'an existing DSH', 'on the second page the owner types address and token and presses Connect → core gets the address, DSH the token, and the page goes back to the list with that DSH in it', async (t) => {
    const { route, http, state } = TARGET
    const guide = await guidePage(t, { saved: done(false), model: CHOSEN })
    const targets = []
    const answers = { status: http.ok, json: { ok: true, targetId: TARGET.id(1) } }
    guide.world.route(route.list, () => ({ status: http.ok, json: { version: 1, targets } }), { method: 'GET' })
    guide.world.route(route.add, (call) => { targets.push({ targetId: TARGET.id(1), endpointEpoch: TARGET.epoch, kind: 'remote', name: null, url: call.json().url, state: state.notSet }); return answers }, { method: 'POST' })
    guide.world.route(route.retry, () => { targets[0].state = state.connected; return answers }, { method: 'POST' })
    await guide.open()
    await guide.pressHook(HOOK.next)
    await guide.pressHook(HOOK.join)
    await guide.page.edit(guide.one(HOOK.field, 'url'), TYPED.url)
    await guide.page.edit(guide.one(HOOK.field, 'token'), TYPED.token)
    await guide.pressHook(HOOK.next)
    assert.ok(await guide.reaches(() => guide.one(HOOK.says) === undefined), 'still on the connect page: ' + guide.one(HOOK.says)?.props[HOOK.says])
    assert.deepEqual(guide.world.fetches.filter(({ method }) => method === 'POST').map((call) => call.json()), [{ url: TYPED.url + TARGET.endpoint }, { targetId: TARGET.id(1) }])
    assert.deepEqual(guide.world.credentialSets, [{ ref: TARGET.tokenRef(1), value: TYPED.token }])
    assert.equal(guide.one(HOOK.target, TARGET.id(1))?.props[HOOK.state], state.connected)
  })

  for (const lang of LANGS) {
    caseTest('GUIDE-PROMPT-DT-07', 'no model, main, ' + lang, 'no model is chosen → the main session\'s composer says so, and its button asks for the guide', async (t) => {
      const guide = await guidePage(t, { saved: done(true), lang })
      await guide.composer(MAIN)
      await guide.main()
      const prompt = guide.one(HOOK.prompt)
      assert.ok(prompt !== undefined, 'nothing is said')
      await guide.press(guide.within(prompt).find(({ tag }) => tag === 'button'))
      assert.deepEqual(guide.sent, ['fishball:guide'])
    })
  }
  for (const [part, options, session] of [
    ['a model is chosen', { model: CHOSEN }, MAIN], ['another session', {}, 'fbtest-other-session'], ['the catalog cannot be read', { model: CHOSEN, catalog: { ok: false, error: { message: 'fbtest offline' } } }, MAIN],
  ]) {
    caseTest('GUIDE-PROMPT-DT-07', part, part + ' → the composer says nothing', async (t) => {
      const guide = await guidePage(t, { saved: done(true), ...options })
      await guide.composer(session)
      await guide.main()
      assert.equal(guide.one(HOOK.prompt), undefined)
    })
  }
}
