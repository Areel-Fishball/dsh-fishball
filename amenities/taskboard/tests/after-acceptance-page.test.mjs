// A procedure that goes on after the acceptance (fishball-core's DESIGN §48) on the owner's page: the editor with the final review
// among the stages, what it saves, and the card of an accepted task. Black box, from the requirements only, over ./view/page.mjs;
// what the board does with it: after-acceptance.
// Techniques: DT (a stage moved, by where it stands), BVA (one merge, 20 stages together), EP (cards with and without an acceptance).
import assert from 'node:assert/strict'
import test from 'node:test'
import { findAll, textOf } from 'fishball-test-helpers/react-shim'
import { attrOn, norm, rowOf, show } from './view/board-readers.mjs'
import { AUTO_JUDGE, DIR, HARNESS, HOOK, PROCEDURE_COPY } from './view/constants.mjs'
import { board, boardTab, task } from './view/page.mjs'

const AT = Object.freeze({ stage: 'data-fishball-stage', review: 'data-fishball-review-node', merge: 'data-fishball-merge', accepted: 'data-fishball-accepted' })
const ACTION = Object.freeze({ addStage: 'add-stage', addMerge: 'add-merge', up: 'move-up', down: 'move-down', remove: 'remove-stage', save: 'save-procedure' })
const COPY = Object.freeze({
  en: { addMerge: 'Add Merge', accepted: 'Accepted', failed: 'Merge Failed' },
  zh: { addMerge: '添加合并', accepted: '已验收', failed: '合并失败' },
})
const MAX_STAGES = 20
const MERGE = 'merge'
const PROCEDURE_ID = 'pr_fbtest_after'

const stepOf = (name) => (name === MERGE ? { name: 'Merge', instruction: '', review: false, autoJudge: '', merge: true } : { name, instruction: '', review: false, autoJudge: '' })
const stagesOf = (names) => names.map((name) => ({ steps: [stepOf(name)] }))
const names = (stages) => stages.map(({ steps }) => steps.map((step) => (step.merge ? MERGE : step.name)).join('+'))

/** The editor of a stored global procedure with `stages` before the review and `after` behind it (undefined: one saved without). */
async function editor(t, stages, after, lang = 'en') {
  const tab = await boardTab(t, { open: null, lang })
  const item = { id: PROCEDURE_ID, project_id: null, name: 'fbtest after', version: 1, createdAt: 1, updatedAt: 1, scope: null, tasks_using: 0, stages: stagesOf(stages), ...(after === undefined ? {} : { after: stagesOf(after) }) }
  await tab.deliver({ ...board([]), procedures: [item] })
  await tab.press(tab.action(DIR.action.procedures)[0], 'Procedures')
  await tab.press(tab.byAttr(DIR.procedure, PROCEDURE_ID)[0], 'the procedure')
  const sent = []
  const answer = { now: { status: HARNESS.ok, json: { ok: true, procedure: { ...item, version: 2 } } } }
  tab.answer(AUTO_JUDGE.route, (call) => { sent.push(call.json()); return answer.now })
  return { tab, sent, answer, async save() { await tab.press(tab.action(ACTION.save)[0], 'Save'); return sent.at(-1) } }
}
/** What the flow draws, in order: the stages by their steps, and the final review. */
function drawn(tab) {
  const nameOf = (stage) => (findAll([stage], (n) => n.props?.[AT.merge] !== undefined).length > 0 ? MERGE
    : findAll([stage], (n) => n.tag === 'input' && /\.name$/.test(n.props?.[AUTO_JUDGE.hook.field] ?? '')).map((n) => n.props.value).join('+'))
  return tab.all().filter((n) => n.props?.[AT.stage] !== undefined || n.props?.[AT.review] !== undefined)
    .map((n) => (n.props[AT.review] !== undefined ? 'REVIEW' : nameOf(n)))
}
const inStage = (tab, index, action) => findAll(tab.byAttr(AT.stage, index), (n) => n.props?.[HOOK.action] === action)[0]
const isOff = (node) => node === undefined || attrOn(node.props.disabled)

test('PAGE-EP-01 the editor shows the stages, the final review and the stages behind it in order, and saves them as it got them; a procedure without `after` ends in its review', async (t) => {
  for (const [stages, after] of [[['A', 'B'], ['C', MERGE, 'D']], [[], ['C']], [['A'], undefined]]) {
    const { tab, save } = await editor(t, stages, after)
    assert.deepEqual(drawn(tab), [...stages, 'REVIEW', ...(after ?? [])])
    const body = await save()
    assert.deepEqual([body.action, body.id, body.expectedVersion, body.name, names(body.stages), names(body.after)], ['update', PROCEDURE_ID, 1, 'fbtest after', stages, after ?? []])
    for (const step of body.after.flatMap(({ steps }) => steps)) assert.deepEqual(Object.keys(step).filter((key) => key !== 'name').toSorted(), step.merge ? [MERGE] : ['autoJudge', 'instruction', 'review'], show(step))
  }
})

test('PAGE-DT-01 a stage moved with the arrows: within its side it changes places, next to the review it changes sides and keeps its place; the ends and a merge next to the review go no further', async (t) => {
  for (const [stages, after, index, action, left] of [
    [['A', 'B'], ['C', MERGE], 0, ACTION.down, [['B', 'A'], ['C', MERGE]]],
    [['A', 'B'], ['C', MERGE], 1, ACTION.down, [['A'], ['B', 'C', MERGE]]],
    [['A', 'B'], ['C', MERGE], 2, ACTION.up, [['A', 'B', 'C'], [MERGE]]],
    [['A', 'B'], ['C', MERGE], 2, ACTION.down, [['A', 'B'], [MERGE, 'C']]],
    [['A', 'B'], ['C', MERGE], 3, ACTION.up, [['A', 'B'], [MERGE, 'C']]],
    [['A'], [], 0, ACTION.down, [[], ['A']]],
    [['A'], [MERGE], 0, ACTION.down, [[], ['A', MERGE]]],
    [[], ['A'], 0, ACTION.up, [['A'], []]],
    [['A'], [MERGE, 'C'], 1, ACTION.up],
    [[], [MERGE], 0, ACTION.up],
    [['A'], ['C'], 0, ACTION.up],
    [['A'], ['C'], 1, ACTION.down],
  ]) {
    const { tab, save } = await editor(t, stages, after)
    const what = show([stages, after, index, action])
    const button = inStage(tab, index, action)
    assert.equal(isOff(button), left === undefined, what)
    if (left === undefined) continue
    await tab.press(button, what)
    assert.deepEqual(drawn(tab), [...left[0], 'REVIEW', ...left[1]], what)
    const body = await save()
    assert.deepEqual([names(body.stages), names(body.after)], left, what)
  }
})

for (const [lang, { addMerge }] of Object.entries(COPY)) {
  test('PAGE-ST-01 (' + lang + ') "' + addMerge + '" stands behind the review alone and only while there is no merge; pressed, the merge is a stage of its own that takes no parallel step; removed, the button is back', async (t) => {
    const { tab, save } = await editor(t, ['A'], undefined, lang)
    const add = () => tab.action(ACTION.addMerge)
    assert.deepEqual(add().map((n) => norm(textOf(n))), [addMerge])
    const order = tab.all()
    assert.ok(order.indexOf(add()[0]) > order.findIndex((n) => n.props?.[AT.review] !== undefined), 'behind the review')
    await tab.press(add()[0], addMerge)
    assert.deepEqual([drawn(tab), add().length, isOff(inStage(tab, 1, 'add-step')), tab.byAttr(AT.merge).flatMap((n) => findAll([n], ({ tag }) => ['input', 'textarea'].includes(tag))).length], [['A', 'REVIEW', MERGE], 0, true, 0])
    assert.deepEqual((await save()).after, [{ steps: [{ merge: true }] }])
    const again = await editor(t, ['A'], ['C', MERGE], lang)
    assert.equal(again.tab.action(ACTION.addMerge).length, 0)
    await again.tab.press(inStage(again.tab, 2, ACTION.remove), 'remove the merge')
    assert.deepEqual([drawn(again.tab), again.tab.action(ACTION.addMerge).length], [['A', 'REVIEW', 'C'], 1])
  })
}

test('PAGE-BVA-01 a stage can be added at every place, on either side of the review, until there are 20 together; a removed one leaves the review where it is', async (t) => {
  for (const [place, left] of [[0, ['', 'A', 'REVIEW', 'C']], [1, ['A', '', 'REVIEW', 'C']], [2, ['A', 'REVIEW', '', 'C']], [3, ['A', 'REVIEW', 'C', '']]]) {
    const { tab } = await editor(t, ['A'], ['C'])
    assert.equal(tab.action(ACTION.addStage).length, 4)
    await tab.press(tab.action(ACTION.addStage)[place], 'add a stage at ' + place)
    assert.deepEqual(drawn(tab), left)
  }
  const { tab } = await editor(t, ['A', 'B'], ['C'])
  await tab.press(inStage(tab, 0, ACTION.remove), 'remove A')
  assert.deepEqual(drawn(tab), ['B', 'REVIEW', 'C'])
  for (const count of [MAX_STAGES - 1, MAX_STAGES]) {
    const full = await editor(t, Array.from({ length: count - 1 }, (_, i) => 'S' + i), ['C'])
    const buttons = [...full.tab.action(ACTION.addStage), ...full.tab.action(ACTION.addMerge)]
    assert.ok(buttons.length > 1)
    assert.deepEqual([...new Set(buttons.map(isOff))], [count === MAX_STAGES], count + ' stages')
  }
})

test('PAGE-DT-02 a refusal of a step behind the review marks that step\'s field', async (t) => {
  const { tab, answer, save } = await editor(t, ['A'], ['C', 'D'])
  const field = 'after[1].steps[0].name'
  answer.now = { status: 400, json: { ok: false, code: 'invalid-input', field } }
  await save()
  const marked = tab.byAttr(AUTO_JUDGE.hook.field).filter((n) => String(n.props[AUTO_JUDGE.hook.invalid]) === 'true')
  assert.deepEqual(marked.map((n) => [n.props[AUTO_JUDGE.hook.field], n.props.value]), [[field, 'D']])
})

// ------------------------------------------------------------------------------------------------ the card

const runOf = (id, status, more = {}) => ({ id: 'ps_fbtest_' + id, name: id, instruction: '', autoJudge: '', review: false, status, sessions: [], ...more })
/** A task's procedure of one stage before the review, a merge and one more stage behind it, standing at the merge. */
const atMerge = (status, more) => ({ source: null, name: 'fbtest flow', stage: 1, complete: false, reviewAt: 1, accepted: true, stages: [[runOf('A', 'done')], [runOf('M', status, { merge: true, name: 'Merge', ...more })], [runOf('Z', 'pending')]].map((steps) => ({ steps })) })
const BLOCK = Object.freeze({ id: 'k_fbtest_merge', reason: 'fbtest conflict', createdAt: 1 })

for (const [lang, { accepted, failed }] of Object.entries(COPY)) {
  test('PAGE-EP-02 (' + lang + ') the card of an accepted task that goes on says "' + accepted + '"; one before its acceptance, and one without `after`, does not; a merge that did not go through reads "' + failed + '", any other blocked step as before', async (t) => {
    const waiting = { ...atMerge('pending'), stage: 0, accepted: false, stages: atMerge('pending').stages.with(0, { steps: [runOf('A', 'blocked', { block: BLOCK })] }) }
    const { reviewAt: _reviewAt, accepted: _accepted, ...plain } = { ...waiting, stages: waiting.stages.slice(0, 1) }
    const tab = await boardTab(t, { lang })
    await tab.deliver(board([
      task(1, { procedure: atMerge('in_progress') }), task(2, { status: 'blocked', procedure: atMerge('blocked', { block: BLOCK }) }),
      task(3, { status: 'blocked', procedure: waiting }), task(4, { status: 'blocked', procedure: plain }),
    ]))
    const within = (n, name) => findAll([rowOf(tab, n)], (x) => x.props?.[name] !== undefined).map((x) => norm(textOf(x)))
    assert.deepEqual([1, 2, 3, 4].map((n) => within(n, AT.accepted)), [[accepted], [accepted], [], []])
    const badge = (n, id) => norm(textOf(findAll([rowOf(tab, n)], (x) => x.props?.[PROCEDURE_COPY.stepHook] === 'ps_fbtest_' + id)[0]))
    assert.equal(badge(2, 'M').includes(failed), true, badge(2, 'M'))
    for (const [n, id] of [[1, 'M'], [3, 'A'], [4, 'A']]) assert.equal(badge(n, id).includes(failed), false, badge(n, id))
  })
}
