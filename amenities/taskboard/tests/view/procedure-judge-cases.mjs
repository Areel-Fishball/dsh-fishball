/**
 * The procedure auto-judge on the owner page (TBJ-V-*; the lead's requirements of 2026-12-07, J §7; copy and hooks in
 * view/constants.mjs AUTO_JUDGE): the editor's second step disclosure "Auto-judge Instructions" (after Instruction, open at first
 * when the step has text; a button with aria-expanded) with its field and code-point counter, Save sending every step's autoJudge, a refusal marking
 * its field; the task flow's judge button showing and hiding a step's autoJudge. The privacy note: view/cases.mjs.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { contains, findAll, textOf } from 'fishball-test-helpers/react-shim'
import { AUTO_JUDGE as AJ, DIR, FIXTURE, HARNESS, R3 } from './constants.mjs'
import { board, boardTab, task } from './page.mjs'
import { attrOn, norm, parentsOf, show, soon, truthy } from './board-readers.mjs'

const H = AJ.hook
const JUDGED = 'fbtest judge ' + R3.astral + ' 判断 the report names the release'
/** Test data: one global procedure, step A with autoJudge, step B without. */
const LIBRARY = Object.freeze({
  id: 'pr_fbtest_judge', project_id: null, name: 'fbtest judge procedure', version: 1, createdAt: 1, updatedAt: 1, scope: null, tasks_using: 0,
  stages: [{ steps: [{ name: 'fbtest step A', instruction: 'fbtest do A', review: false, autoJudge: JUDGED }, { name: 'fbtest step B', instruction: '', review: false, autoJudge: '' }] }],
})
const FLOW_TASK = 1
const STEP = Object.freeze({ a: 'ps_fbtest_judge_a', b: 'ps_fbtest_judge_b' })
const flowTask = () => task(FLOW_TASK, {
  status: 'in_progress',
  procedure: { source: null, name: 'fbtest judge flow', stage: 0, complete: false, stages: [{ steps: [
    { id: STEP.a, name: 'fbtest step A', instruction: '', autoJudge: JUDGED, review: false, status: 'in_progress', sessions: [] },
    { id: STEP.b, name: 'fbtest step B', instruction: '', autoJudge: '', review: false, status: 'in_progress', sessions: [] },
  ] }] },
})
const codePoints = (s) => [...s].length

/** The editor of LIBRARY, opened from Home's library (directory-cases TBD-ST-04's path). */
async function editor(c, lang = 'en') {
  const tab = await boardTab(c, { open: null, lang })
  await tab.deliver({ ...board([]), procedures: [LIBRARY] })
  await tab.press(tab.action(DIR.action.procedures)[0], 'Home\'s Procedures')
  await tab.press(tab.byAttr(DIR.procedure, LIBRARY.id)[0], 'the procedure')
  return tab
}
const fieldOf = (tab, j) => tab.byAttr(H.field, AJ.field(0, j))[0]
/** The disclosures that say `label`, one per step; what each holds is beside its button. */
const disclosures = (tab, label) => tab.buttons().filter((n) => n.props[H.expanded] !== undefined && norm(textOf(n)) === label)
const judges = (tab, lang = 'en') => disclosures(tab, AJ.label[lang])
const expanded = (button) => String(button.props[H.expanded])
const counterOf = (tab, j, lang = 'en') => norm(textOf(findAll([parentsOf(tab).get(judges(tab, lang)[j])], (n) => n.props?.[H.counter] !== undefined)[0]))
/** Step j's auto-judge field, its disclosure opened first when it is closed. */
async function judgeField(tab, j, lang = 'en') {
  if (expanded(judges(tab, lang)[j]) === 'false') await tab.press(judges(tab, lang)[j], 'the auto-judge disclosure of step ' + j)
  return fieldOf(tab, j)
}
/** Answers the procedure route with `answer` and records the bodies sent. */
function routeCalls(tab, answer) { const calls = []; tab.answer(AJ.route, (call) => { calls.push(call.json()); return answer }); return calls }
const saved = (version) => ({ status: HARNESS.ok, json: { ok: true, procedure: { ...LIBRARY, version } } })
const save = (tab) => tab.press(tab.buttons().find((b) => norm(textOf(b)) === AJ.save), 'Save')
const autoJudgesOf = (body) => body?.stages?.flatMap((s) => s.steps.map((x) => x.autoJudge))

export function registerProcedureJudgeCases() {
  for (const lang of Object.keys(AJ.label)) {
    caseTest('TBJ-V-02', 'editor ' + lang, '(' + lang + ') each step has a second disclosure after Instruction: a button "' + AJ.label[lang] + '" with aria-expanded, a textarea [' + H.field + '=stages[0].steps[j].autoJudge] labelled and placeholdered so, a counter "<code points> / 1000"; open when the step has autoJudge text (A), closed without (B)', async (c) => {
      const tab = await editor(c, lang)
      const a = fieldOf(tab, 0)
      assert.deepEqual([a?.tag, a?.props.value, a?.props['aria-label'], a?.props[H.placeholder]], [AJ.tag.textarea, JUDGED, AJ.label[lang], AJ.label[lang]], 'A\'s textarea')
      const [texts, names] = [judges(tab, lang), tab.buttons().filter((n) => n.props[H.expanded] !== undefined).map((n) => norm(textOf(n)))]
      assert.deepEqual(names, [1, 2].flatMap(() => [AJ.instruction[lang], AJ.label[lang]]), 'two disclosures per step, in order')
      assert.deepEqual([disclosures(tab, AJ.instruction[lang]).map(expanded), texts.map(expanded)], [['true', 'false'], ['true', 'false']], 'open at first where the step has the text')
      assert.ok(contains(parentsOf(tab).get(texts[0]), a), 'A\'s field is in A\'s disclosure')
      assert.deepEqual([counterOf(tab, 0, lang), fieldOf(tab, 1)], [AJ.counter(codePoints(JUDGED)), undefined], 'A\'s counter; B\'s field is not there')
      const b = await judgeField(tab, 1, lang)
      assert.ok(b && contains(parentsOf(tab).get(judges(tab, lang)[1]), b), 'B\'s field')
      assert.equal(counterOf(tab, 1, lang), AJ.counter(0), 'B\'s counter')
    })
  }
  caseTest('TBJ-V-07', 'editor fold', 'text typed into a step\'s Instruction and Auto-judge fields is still there after each was closed (its field gone once the motion is over) and opened again, and Save sends it', async (c) => {
    const tab = await editor(c)
    const calls = routeCalls(tab, saved(2))
    const typed = { instruction: 'fbtest typed instruction', autoJudge: 'fbtest typed judge' }
    const field = (key) => tab.byAttr(H.field, 'stages[0].steps[0].' + key)[0]
    for (const [key, label] of [['instruction', AJ.instruction.en], ['autoJudge', AJ.label.en]]) {
      const fold = () => disclosures(tab, label)[0]
      await tab.type(field(key), typed[key])
      await tab.press(fold(), 'close ' + label)
      assert.equal(expanded(fold()), 'false', label)
      assert.ok(await soon(tab, () => field(key) === undefined), label + ': closed')
      await tab.press(fold(), 'open ' + label)
      assert.deepEqual([expanded(fold()), field(key)?.props.value], ['true', typed[key]], label)
    }
    await save(tab)
    assert.deepEqual(calls.map((body) => body.stages[0].steps[0]).map(({ instruction, autoJudge }) => ({ instruction, autoJudge })), [typed])
  })
  caseTest('TBJ-V-03', 'editor save', 'Save sends every step\'s autoJudge (A\'s unchanged, B\'s ""); in a newly opened editor, text typed into B\'s field updates its counter in code points and Save sends it', async (c) => {
    const tab = await editor(c)
    const calls = routeCalls(tab, saved(2))
    await save(tab)
    assert.deepEqual(calls.map(autoJudgesOf), [[JUDGED, '']], 'the round trip: ' + show(calls))
    // A saved editor may close, so the typed text is saved from a fresh one.
    const again = await editor(c)
    const sent = routeCalls(again, saved(2))
    const typed = 'fbtest ' + R3.astral.repeat(3) + ' 判断'
    await again.type(await judgeField(again, 1), typed)
    assert.equal(counterOf(again, 1), AJ.counter(codePoints(typed)), 'the counter counts code points')
    await save(again)
    assert.deepEqual(sent.map(autoJudgesOf), [[JUDGED, typed]])
  })
  caseTest('TBJ-V-08', 'editor owner review', 'each step has a checkbox named "' + AJ.review + '", off for both; ticked on B, Save sends review true for B alone', async (c) => {
    const tab = await editor(c)
    const calls = routeCalls(tab, saved(2))
    const boxes = () => findAll(tab.tree(), (n) => n.tag === 'label' && norm(textOf(n)) === AJ.review).flatMap((label) => findAll([label], (n) => n.props?.type === 'checkbox'))
    assert.deepEqual(boxes().map((n) => n.props.checked), [false, false])
    boxes()[1].props.onChange({ target: { checked: true } })
    await tab.settle()
    assert.deepEqual(boxes().map((n) => n.props.checked), [false, true])
    await save(tab)
    assert.deepEqual(calls.map((body) => body.stages[0].steps.map((step) => step.review)), [[false, true]])
  })
  caseTest('TBJ-V-04', 'editor refusal', 'a 400 invalid-input refusal at ' + AJ.field(0, 1) + ' marks B\'s field aria-invalid "true", not A\'s', async (c) => {
    const tab = await editor(c)
    routeCalls(tab, { status: 400, json: { ok: false, code: 'invalid-input', field: AJ.field(0, 1) } })
    await save(tab)
    const b = await judgeField(tab, 1)
    assert.deepEqual([String(b?.props?.[H.invalid]), truthy(fieldOf(tab, 0)?.props?.[H.invalid])], ['true', false], show([b?.props, fieldOf(tab, 0)?.props?.[H.invalid]]))
  })
  caseTest('TBJ-V-06', 'editor stale', 'a Save refused as stale keeps the edits and says that the procedure was changed; the next Save sends them over the version now on the board', async (c) => {
    const tab = await editor(c)
    const field = () => tab.byAttr(H.field, 'name')[0]
    await tab.type(field(), 'fbtest my name')
    const refusedCalls = routeCalls(tab, { status: 409, json: { ok: false, code: 'stale' } })
    await save(tab)
    await tab.deliver({ ...board([]), revision: 9, procedures: [{ ...LIBRARY, name: 'fbtest their name', version: 4 }] })
    assert.deepEqual([refusedCalls.map((body) => body.expectedVersion), field().props.value], [[1], 'fbtest my name'])
    const line = tab.lines('alert').map(norm).join()
    assert.ok(/^Not Saved, changed elsewhere.*save again to replace/i.test(line) && !/this task/i.test(line), line)
    const calls = routeCalls(tab, saved(5))
    await save(tab)
    assert.deepEqual(calls.map((body) => [body.expectedVersion, body.name]), [[4, 'fbtest my name']])
  })
  for (const lang of Object.keys(AJ.label)) {
    caseTest('TBJ-V-05', 'task flow ' + lang, '(' + lang + ') the task flow shows button[' + H.judge + '=<step>] "' + AJ.label[lang] + '" (aria-expanded false) for a step with autoJudge only; a press shows p[' + H.judgeText + '] with its text (true), a second press hides it', async (c) => {
      const tab = await boardTab(c, { lang })
      await tab.deliver(board([flowTask()]))
      const link = findAll(tab.byAttr(DIR.procedure, FIXTURE.id(FLOW_TASK)), (n) => n.props?.['data-fishball-action'] === DIR.action.taskProcedure)[0]
      await tab.press(link, 'the task\'s Procedure link')
      const button = () => tab.byAttr(H.judge, STEP.a)[0]
      const text = () => tab.byAttr(H.judgeText).filter((n) => !attrOn(n.props.hidden))
      assert.deepEqual([button()?.tag, button()?.props['aria-label'], String(button()?.props[H.expanded]), text().length, tab.byAttr(H.judge, STEP.b).length], ['button', AJ.label[lang], 'false', 0, 0], 'at rest')
      await tab.press(button(), 'the judge button')
      assert.deepEqual([String(button().props[H.expanded]), text().map((n) => [n.tag, norm(textOf(n))])], ['true', [[AJ.tag.p, norm(JUDGED)]]], 'shown')
      await tab.press(button(), 'the judge button again')
      assert.deepEqual([String(button().props[H.expanded]), text().length], ['false', 0], 'hidden again')
    })
  }
}