/**
 * Task sessions in the sidebar's tree and the two entries that add to it (the owner, 2026-12-30: "Task Sessions also under
 * Project Sessions", a "new Project" entry at the bottom, a plus on every Project that adds a task under it, "task sessions
 * show only while the Project's session is open", every light on the icon's corner). Black-box over ./support/tree-page.mjs
 * (the real page client in Chromium on DSH's sidebar frame); fishball-page/client.js is not read.
 *
 * Rules:
 *  T1 Everything and the Projects always show. A Project's tasks show under it, after its child Projects, only while its own
 *     session or one of its tasks' is the open one; Default's are Everything's. A panel in the centre changes nothing, the
 *     rail shows none, an archived Project has none.
 *  T2 Newest first by the last message, a new one by its start. What a task does moves no Project.
 *  T3 A hidden task that waits for an answer or whose reply failed lights its Project's icon, unless that shows a light at
 *     least as urgent of its own; folded Projects and the rail pass it on. One that replies or is unread shows nothing there.
 *  T4 A task's row has no unread mark.
 *  T5 Of more than five the older ones stand behind one row, but never one that waits, has failed or is open.
 *  T6 The arrow folds child Projects alone; the keyboard walks tasks as any row.
 *  T7 A plus opens the form under its row, "New Project" one at the bottom; each posts once what was typed. A refusal keeps the
 *     text and says why. A task added under a Project that is not open is opened as soon as DSH lists its session.
 *  T8 Rows that come float in and rows that go leave their footprint; none of it under reduced motion.
 * Techniques: decision table (own x hidden light), state transition (which conversation is open, a form's life), BVA (4, 5, 6, 7
 * tasks), EP (what a frame may hold, refusals, both languages).
 */
import assert from 'node:assert/strict'
import { after } from 'node:test'
import { caseTest } from 'fishball-test-helpers/cases'
import { until } from 'fishball-test-helpers/wait'
import { stopFrameEnvironment } from './package/narrow-frame.mjs'
import { FACT_WORDS, STATUS, TREE, ago, defaultProject, forest, node, openTree, pid, rowLabel, sid } from './support/tree-page.mjs'

after(stopFrameEnvironment)

const S = TREE.signal
const MAIN = TREE.kind.main
const show = (v) => JSON.stringify(v)
const tid = (key) => 't_tree_' + key
const tsid = (key) => 'session-fishball-task-' + key
/** A task row of the board's frame: under Project `parent` ('main': Default), started `hours` ago. */
const task = (key, parent, hours = 10) => ({ taskId: tid(key), title: 'Task ' + key, projectId: parent === MAIN ? TREE.defaultProject : pid(parent), sessionId: tsid(key), createdAt: ago(hours) })
const keyOf = (key) => (key.startsWith(TREE.idPrefix) ? key.slice(TREE.idPrefix.length) : key.startsWith('t_tree_') ? '.' + key.slice('t_tree_'.length) : key)
/** The rows under main: a Project by its key, a task with a dot before it. */
const order = async (p) => (await p.order()).map(keyOf)
const openProject = async (p, key) => { await p.click(pid(key)); assert.equal(await p.current(), sid(key), 'precondition: ' + key + ' is open') }
const openTask = async (p, key) => { await p.click(tid(key)); assert.equal(await p.current(), tsid(key), 'precondition: task ' + key + ' is open') }
const openMain = async (p) => { await p.click(MAIN, 'row'); assert.equal(await p.current(), TREE.main) }
const noErrors = async (p) => assert.deepEqual(await p.errors(), [], 'page errors')

/** A ready page with `projects` (Default added) and `tasks`; options as openTree, with `activity` and `status` by session. */
async function page(c, projects, tasks, { activity = {}, status = {}, failed = {}, cards, ...options } = {}) {
  const p = await openTree(c, options)
  if (!p) { c.skip('no Chromium on this machine'); return null }
  const all = [defaultProject(), ...projects]
  await p.listed([TREE.main, ...projects.map((r) => r.projectSessionId).filter(Boolean), ...tasks.map((t) => t.sessionId)])
  await p.activity(activity)
  await p.failed(failed)
  await p.status(status)
  p.show = (taskSessions, records = all) => p.deliver(records, { taskSessions })
  await p.show(tasks)
  if (cards) await p.asks(cards)
  await p.settle()
  return p
}
/** a (child a1), b, c without tasks; a's times keep the order a, b, c. */
const PROJECTS = forest([node('a', {}, [node('a1')]), node('b'), node('c')])
const TIMES = Object.freeze({ [sid('a')]: ago(1), [sid('a1')]: ago(1.5), [sid('b')]: ago(2), [sid('c')]: ago(3) })
const TASKS = Object.freeze([task('m', MAIN, 4), task('x', 'a', 5), task('y', 'a', 6), task('k', 'a1', 7), task('z', 'b', 8)])
const three = (c, options = {}) => page(c, PROJECTS, options.tasks ?? TASKS, { activity: TIMES, ...options })

// ------------------------------------------------------------------------------------------------ T1, T6: where tasks show
caseTest('TASKS-OPEN-ST-01', 'which conversation is open', 'Everything open shows its own tasks after the Projects; opening a Project, a child Project or a task shows that Project\u2019s tasks after its child Projects and hides the others\u2019, whatever way led there; a panel in the centre changes nothing; back to Everything shows its own again', async (c) => {
  const p = await three(c)
  if (!p) return
  const none = ['a', 'a1', 'b', 'c']
  assert.deepEqual(await order(p), [...none, '.m'], 'Everything')
  await openProject(p, 'a')
  const inA = ['a', 'a1', '.x', '.y', 'b', 'c']
  assert.deepEqual(await order(p), inA, 'a')
  await openTask(p, 'y')
  assert.deepEqual(await order(p), inA, 'a\u2019s task')
  for (const id of ['fbtest-panel', null]) {
    await p.tab.evaluate('(__lite.showPanel(' + JSON.stringify(id) + '), true)')
    await p.settle()
    assert.deepEqual(await order(p), inA, 'panel ' + id)
  }
  await openProject(p, 'a1')
  assert.deepEqual(await order(p), ['a', 'a1', '.k', 'b', 'c'], 'the child')
  await openProject(p, 'c')
  assert.deepEqual(await order(p), none, 'one without tasks')
  await p.openProject({ projectId: pid('b'), sessionId: sid('b'), name: 'Project b', icon: 'folder' })
  assert.deepEqual(await order(p), ['a', 'a1', 'b', '.z', 'c'], 'opened from the board')
  await openMain(p)
  assert.deepEqual(await order(p), [...none, '.m'], 'back')
  await noErrors(p)
})

caseTest('TASKS-ROW-EP-01', 'one row', 'a task\u2019s row: a tree item one level below its Project, its title, time and session; named by its Project\u2019s path, its title and its time; no arrow, no plus; current while its session is open, and then its Project is not', async (c) => {
  const p = await three(c)
  if (!p) return
  await openProject(p, 'a1')
  await openTask(p, 'k')
  const [row, parent] = [await p.row(tid('k')), await p.row(pid('a1'))]
  assert.deepEqual([row.kind, row.role, row.level, row.name, row.session, row.project, row.task, row.expanded, row.twistie, row.add, row.current], [TREE.kind.task, 'treeitem', '3', 'Task k', tsid('k'), null, tid('k'), null, TREE.twistie.none, null, 'true'])
  assert.equal(row.label, rowLabel('Project a/Project a1/Task k', { time: row.time.text }))
  assert.equal(row.tip, row.label)
  assert.deepEqual([parent.current, parent.add], [null, pid('a1')])
  await openMain(p)
  const own = await p.row(tid('m'))
  assert.deepEqual([own.level, own.label], ['1', rowLabel('Task m', { time: own.time.text })], 'Everything\u2019s own')
  assert.equal((await p.row(MAIN)).add, TREE.defaultProject, 'its plus')
})

caseTest('TASKS-FOLD-ST-01', 'the arrow', 'a Project with tasks but no child Project has no arrow; folding one with both hides its child Projects alone and says so in aria-expanded; opening a task inside a folded branch shows its Project without unfolding that one\u2019s own child Projects', async (c) => {
  const p = await three(c)
  if (!p) return
  await openProject(p, 'b')
  const b = await p.row(pid('b'))
  assert.deepEqual([b.twistie, b.expanded], [TREE.twistie.none, null], 'tasks alone')
  await openProject(p, 'a')
  await p.click(pid('a'), 'twistie')
  assert.deepEqual([(await p.row(pid('a'))).expanded, await order(p)], ['false', ['a', '.x', '.y', 'b', 'c']], 'folded')
  await openTask(p, 'x')
  assert.deepEqual([(await p.row(pid('a'))).expanded, await order(p)], ['false', ['a', '.x', '.y', 'b', 'c']], 'a task opened')
  await p.click(pid('a'), 'twistie')
  assert.deepEqual(await order(p), ['a', 'a1', '.x', '.y', 'b', 'c'], 'unfolded')
})

caseTest('TASKS-FRAME-EP-01', 'what the board says', 'a new task comes under the open Project, a closed one goes, a moved one moves; a task without a session or id is left out; one of an unknown Project is Everything\u2019s; one of an archived Project shows nowhere; while an open task is closed its Project\u2019s others stay', async (c) => {
  const p = await three(c)
  if (!p) return
  await openProject(p, 'a')
  await openTask(p, 'x')
  await p.show([task('n', 'a', 1), task('y', 'a', 6), { ...task('q', 'a'), sessionId: null }, { ...task('r', 'a'), taskId: undefined }])
  assert.deepEqual(await order(p), ['a', 'a1', '.n', '.y', 'b', 'c'], 'x closed, n new')
  await p.show([task('n', 'b', 1), task('y', 'a', 6)])
  assert.deepEqual(await order(p), ['a', 'a1', '.y', 'b', 'c'], 'n moved to b')
  await openMain(p)
  await p.show([task('g', 'gone'), task('z', 'b')], [defaultProject(), ...PROJECTS.map((r) => (r.id === pid('b') ? { ...r, archived: true } : r))])
  assert.deepEqual(await order(p), ['a', 'a1', 'c', '.g', 'b'], 'b archived, last')
  await noErrors(p)
})

// ------------------------------------------------------------------------------------------------ T2: order
caseTest('TASKS-SORT-DT-01', 'newest first', 'a Project\u2019s tasks stand newest first by their last message, one without a message by its start; a task\u2019s message moves it among them and neither its Project nor its Project\u2019s time', async (c) => {
  const p = await three(c, { tasks: [task('o', 'b', 30), task('n', 'b', 0.2), task('w', 'b', 40)], activity: { ...TIMES, [tsid('w')]: ago(1) } })
  if (!p) return
  await openProject(p, 'b')
  assert.deepEqual(await order(p), ['a', 'a1', 'b', '.n', '.w', '.o', 'c'])
  const time = (await p.row(pid('b'))).time
  await p.activity({ [tsid('o')]: ago(0.01) })
  await p.focusOutside()
  await p.settle()
  assert.deepEqual(await order(p), ['a', 'a1', 'b', '.o', '.n', '.w', 'c'])
  assert.deepEqual((await p.row(pid('b'))).time, time, 'b\u2019s time')
})

// ------------------------------------------------------------------------------------------------ T3, T4: lights
/** A fact -> what makes a session show it: DSH's status, a failed reply. */
const setFacts = async (p, map) => {
  await p.status(Object.fromEntries(Object.entries(map).map(([id, fact]) => [id, { running: STATUS.running, unread: STATUS.unread, answer: STATUS.waiting() }[fact] ?? STATUS.idle])))
  await p.failed(Object.fromEntries(Object.entries(map).map(([id, fact]) => [id, fact === 'failed'])))
}
const LIGHT_OF = Object.freeze({ none: null, running: S.ongoing, failed: S.error, answer: S.warning, unread: S.done })
const OWN = Object.freeze(['none', 'running', 'failed', 'answer', 'unread'])
/** The light on a Project's icon by its own fact (row) and its hidden task's (column). */
const EXPECTED = Object.freeze({
  none: { none: 'none', running: 'none', unread: 'none', failed: 'failed', answer: 'answer' },
  running: { none: 'running', running: 'running', unread: 'running', failed: 'failed', answer: 'answer' },
  failed: { none: 'failed', running: 'failed', unread: 'failed', failed: 'failed', answer: 'failed' },
  answer: { none: 'answer', running: 'answer', unread: 'answer', failed: 'failed', answer: 'answer' },
  unread: { none: 'unread', running: 'unread', unread: 'unread', failed: 'failed', answer: 'answer' },
})
for (const [view, collapsed] of [['wide', false], ['rail', true]]) {
  caseTest('TASKS-LIGHT-DT-01', view, '(' + view + ') a Project\u2019s own fact (none, replying, failed, needs an answer, unread) x its hidden task\u2019s: the light on its icon is its own, unless the task failed or needs an answer and its own is less urgent; its name says both, and of the task only those two', async (c) => {
    const keys = OWN.flatMap((own) => OWN.map((inner) => [own, inner, own + '_' + inner]))
    const p = await page(c, forest(keys.map(([, , k]) => node(k))), keys.map(([, , k]) => task(k, k)), { collapsed })
    if (!p) return
    await setFacts(p, Object.fromEntries(keys.flatMap(([own, inner, k]) => [[sid(k), own], [tsid(k), inner]])))
    const rows = Object.fromEntries((await p.rows()).map((r) => [r.key, r]))
    assert.deepEqual(keys.map(([, , k]) => [k, rows[pid(k)].signal, rows[pid(k)].badge]), keys.map(([own, inner, k]) => { const light = LIGHT_OF[EXPECTED[own][inner]]; return [k, light, light] }))
    const words = (k) => FACT_WORDS.en[k]
    for (const [own, inner, k] of keys) {
      const said = rows[pid(k)].label.split(' \u00b7 ')
      assert.deepEqual([said.includes(words(own) ?? 'none'), said.some((s) => s.startsWith('Inside: ') && s.includes('Task ' + k) && s.endsWith(words(inner) ?? 'none'))], [own !== 'none', ['failed', 'answer'].includes(inner)], k + ': ' + rows[pid(k)].label)
    }
  })
}

caseTest('TASKS-LIGHT-ST-01', 'up and down', 'the hidden task\u2019s light is on its Project while that is closed and on the task\u2019s own row once it is open; with the Project folded away it stands on the nearest row above; Everything wears that of its own tasks while a Project is open; answered, it is gone everywhere', async (c) => {
  const p = await three(c)
  if (!p) return
  const lights = async () => { const out = {}; for (const r of await p.rows()) { if (r.signal) out[keyOf(r.key)] = r.signal; if (r.heldLights.length) out[keyOf(r.key) + '+'] = r.heldLights.map((l) => l.light).join() } return out }
  await p.asks([{ cardId: 'fbtest-k', version: 'v1', state: 'open', kind: 'question', sessionId: tsid('k'), taskId: tid('k'), projectId: pid('a1'), askedAt: 1_766_000_000_000, questions: [{ id: 'q', question: 'Which?' }] }])
  assert.deepEqual(await lights(), { a1: S.warning }, 'closed')
  await p.click(pid('a'), 'twistie')
  assert.deepEqual(await lights(), { 'a+': S.warning }, 'folded')
  await p.click(pid('a'), 'twistie')
  await openProject(p, 'a1')
  assert.deepEqual(await lights(), { '.k': S.warning }, 'open')
  await p.failed({ [tsid('m')]: true })
  assert.deepEqual(await lights(), { main: S.error, '.k': S.warning }, 'Everything\u2019s own failed')
  await openMain(p)
  assert.deepEqual(await lights(), { a1: S.warning, '.m': S.error }, 'back')
  await p.asks([])
  await p.failed({ [tsid('m')]: false })
  assert.deepEqual(await lights(), {}, 'answered')
})

caseTest('TASKS-LIGHT-EP-01', 'a task\u2019s own row', 'a shown task wears the light of its reply, failed reply or waiting question, and no mark, weight or word for unread', async (c) => {
  const facts = ['running', 'failed', 'answer', 'unread']
  const p = await page(c, forest([node('a')]), facts.map((f) => task(f, MAIN)))
  if (!p) return
  await setFacts(p, Object.fromEntries(facts.map((f) => [tsid(f), f])))
  for (const f of facts) {
    const r = await p.row(tid(f))
    const light = f === 'unread' ? null : LIGHT_OF[f]
    assert.deepEqual([r.signal, r.light.dot, r.unread, r.label.includes(FACT_WORDS.en[f])], [light, light, false, f !== 'unread'], f + ': ' + r.label)
  }
})

// ------------------------------------------------------------------------------------------------ T5: many
const LETTERS = ['1', '2', '3', '4', '5', '6', '7']
for (const n of [5, 6, 7]) {
  caseTest('TASKS-MORE-BVA-01', String(n), n + ' tasks: ' + (n <= 5 ? 'all show and no row stands for more' : 'the five newest and a row that says how many more there are; pressed, by hand or with Enter, it shows them all and offers fewer'), async (c) => {
    const tasks = LETTERS.slice(0, n).map((k, i) => task(k, 'a', i + 1))
    const p = await page(c, forest([node('a')]), tasks)
    if (!p) return
    await openProject(p, 'a')
    const all = LETTERS.slice(0, n).map((k) => '.' + k)
    const more = async () => (await p.rows()).find((r) => r.kind === TREE.kind.more)
    if (n <= 5) { assert.deepEqual([await order(p), await more()], [['a', ...all], undefined]); return }
    const row = await more()
    assert.deepEqual([(await order(p)).slice(1, -1), row.name, row.label], [all.slice(0, 5), 'Show ' + (n - 5) + ' more', 'Show ' + (n - 5) + ' more'])
    if (n === 6) await p.click(row.key); else { await p.focus(row.key); await p.key('enter') }
    assert.deepEqual([(await order(p)).slice(1, -1), (await more()).name], [all, 'Show fewer tasks'])
    await p.click((await more()).key)
    assert.deepEqual((await order(p)).slice(1, -1), all.slice(0, 5), 'fewer again')
    assert.equal(await p.current(), sid('a'), 'nothing opened')
  })
}
caseTest('TASKS-MORE-DT-01', 'never hidden', 'an older task shows all the same while it needs an answer, its reply failed or it is the open one, and goes behind the row again when that is over; one that only replies or is unread stays behind it, and the row then shows a spinner', async (c) => {
  const p = await page(c, forest([node('a')]), LETTERS.map((k, i) => task(k, 'a', i + 1)))
  if (!p) return
  await openProject(p, 'a')
  const old = async () => (await order(p)).filter((k) => ['.6', '.7'].includes(k))
  const more = async () => (await p.rows()).find((r) => r.kind === TREE.kind.more)
  for (const [fact, shown] of [['answer', ['.7']], ['failed', ['.7']], ['running', []], ['unread', []], ['none', []]]) {
    await setFacts(p, { [tsid('7')]: fact })
    assert.deepEqual([await old(), (await more()).name, (await more()).held?.running ?? false], [shown, 'Show ' + (2 - shown.length) + ' more', fact === 'running'], fact)
  }
  await p.click((await more()).key)
  await openTask(p, '6')
  await p.click((await more()).key)
  assert.deepEqual(await old(), ['.6'], 'the open one')
})

// ------------------------------------------------------------------------------------------------ T6: keyboard
caseTest('TASKS-KEY-ST-01', 'arrows', 'Right on a Project whose tasks show goes to the first row under it, Left on a task back to its Project, Down and Up walk through the tasks, Enter opens one; Everything\u2019s own tasks have no row above to go to', async (c) => {
  const p = await three(c, { tasks: [...TASKS, task('z2', 'b', 9)] })
  if (!p) return
  await openProject(p, 'b')
  await p.focus(pid('b'))
  for (const [key, at] of [['right', '.z'], ['down', '.z2'], ['up', '.z'], ['left', 'b'], ['left', 'b'], ['right', '.z']]) {
    await p.key(key)
    assert.equal(keyOf(await p.activeKey()), at, key)
  }
  await p.key('enter')
  assert.equal(await p.current(), tsid('z'))
  assert.equal(keyOf(await p.activeKey()), '.z', 'focus stays')
  await openMain(p)
  await p.focus(tid('m'))
  await p.key('left')
  assert.equal(keyOf(await p.activeKey()), '.m')
})

// ------------------------------------------------------------------------------------------------ T7: adding
const WORDS = Object.freeze({
  en: { goal: 'What should be done?', name: 'Name', why: 'What is it for?', cancel: 'Cancel', task: 'Add and start', project: 'Create and start', create: 'New Project', plus: 'Add a task to \u2068Project a\u2069' },
  zh: { goal: '要做什么？', name: '名称', why: '它是做什么的？', cancel: '取消', task: '添加并开始', project: '新建并开始', create: '新建项目', plus: '在\u2068Project a\u2069下加任务' },
})
for (const lang of ['en', 'zh']) {
  caseTest('ADD-TASK-UC-01', lang, '(' + lang + ') the plus of the open Project opens a form under its row, focused, that can be sent only with a text; sent, it posts the Project and the text once, closes, and the Project stays open', async (c) => {
    const w = WORDS[lang]
    const p = await three(c, { lang })
    if (!p) return
    await openProject(p, 'a')
    assert.equal(await p.tab.evaluate('document.querySelector(' + JSON.stringify('[' + TREE.hooks.add + '="' + pid('a') + '"]') + ').getAttribute("aria-label")'), w.plus)
    await p.add(pid('a'))
    assert.deepEqual(await p.form(), { for: pid('a'), fields: [[w.goal, '']], focused: w.goal, buttons: [[w.cancel, false], [w.task, true]], alert: null, after: pid('a') })
    assert.equal(await p.current(), sid('a'), 'the plus opens nothing')
    await p.type('Tidy up')
    assert.deepEqual((await p.form()).buttons[1], [w.task, false])
    await p.answers({ ok: true, created: [{ id: tid('n'), handoff: { taskSessionId: tsid('n') } }] })
    await p.pressForm(w.task)
    await p.settle()
    assert.deepEqual([await p.posts(), await p.form()], [[[TREE.posts.task, { projectId: pid('a'), goal: 'Tidy up' }]], null])
    await p.listed([TREE.main, sid('a'), tsid('n')])
    await p.show([task('n', 'a', 0), ...TASKS])
    assert.deepEqual([await p.current(), (await order(p)).slice(0, 5)], [sid('a'), ['a', 'a1', '.n', '.x', '.y']])
    await noErrors(p)
  })
}
for (const [label, from, wander] of [['another Project', 'b', false], ['Everything', null, false], ['gone elsewhere meanwhile', 'b', true]]) {
  caseTest('ADD-TASK-ST-01', label, 'a task added under a Project that is not open (' + label + '): nothing opens until DSH lists its session, then it is opened and its Project\u2019s tasks show' + (wander ? '; but not once the owner has opened something else' : ''), async (c) => {
    const p = await three(c)
    if (!p) return
    if (from) await openProject(p, from)
    await p.add(pid('a'))
    await p.type('Tidy up')
    await p.answers({ ok: true, created: [{ id: tid('n'), handoff: { taskSessionId: tsid('n') } }] })
    await p.pressForm(WORDS.en.task)
    await p.settle()
    assert.equal(await p.current(), from ? sid(from) : TREE.main, 'not listed yet')
    if (wander) await openProject(p, 'c')
    const listed = [TREE.main, ...PROJECTS.map((r) => r.projectSessionId), ...TASKS.map((t) => t.sessionId), tsid('n')]
    await p.show([task('n', 'a', 0), ...TASKS])
    await p.listed(listed)
    await p.settle()
    assert.deepEqual([await p.current(), await order(p)], wander ? [sid('c'), ['a', 'a1', 'b', 'c']] : [tsid('n'), ['a', 'a1', '.n', '.x', '.y', 'b', 'c']])
    await noErrors(p)
  })
}
caseTest('ADD-MAIN-UC-01', 'Everything\u2019s plus', 'Everything\u2019s plus opens the form first in the tree and posts Default Project', async (c) => {
  const p = await three(c)
  if (!p) return
  await p.add(MAIN)
  const form = await p.form()
  assert.deepEqual([form.for, form.after], [TREE.defaultProject, null])
  await p.type('Call the dentist')
  await p.pressForm(WORDS.en.task)
  assert.deepEqual(await p.posts(), [[TREE.posts.task, { projectId: TREE.defaultProject, goal: 'Call the dentist' }]])
})
for (const lang of ['en', 'zh']) {
  caseTest('ADD-PROJECT-UC-01', lang, '(' + lang + ') the last row is "' + WORDS[lang].create + '", with no Project too; pressed or by Enter it becomes a form for a name, an icon, a colour and what it is for, name and purpose needed; sent, it posts them once and the row is back', async (c) => {
    const w = WORDS[lang]
    const p = await page(c, [], [], { lang })
    if (!p) return
    const last = async () => (await p.describe()).rows.at(-1)
    assert.deepEqual([(await last()).kind, (await last()).name], [TREE.kind.create, w.create])
    if (lang === 'en') await p.click(TREE.kind.create); else { await p.focus(TREE.kind.create); await p.key('enter') }
    assert.deepEqual(await p.form(), { for: TREE.kind.create, fields: [[w.name, ''], [w.why, '']], focused: w.name, buttons: [[w.cancel, false], [w.project, true]], alert: null, after: null })
    assert.notEqual((await last()).kind, TREE.kind.create, 'the form stands in its place')
    await p.type('Garden')
    assert.equal((await p.form()).buttons[1][1], true, 'the name alone')
    await p.tab.evaluate('(document.querySelector(' + JSON.stringify('[' + TREE.hooks.form + '] textarea') + ').focus(), true)')
    await p.type('Grow tomatoes')
    const [icon, color] = await p.choices()
    assert.equal(color, 'none', 'no colour to begin with')
    await p.pressForm(w.project)
    await p.settle()
    const posts = (await p.posts()).map(([route, body]) => [route, { ...body, color: body.color ?? null }])
    assert.deepEqual([posts, await p.form(), (await last()).kind], [[[TREE.posts.project, { name: 'Garden', goal: 'Grow tomatoes', icon, color: null }]], null, TREE.kind.create])
  })
}
for (const [lang, label, none, named] of [['en', 'Preset', 'No Preset', 'Preset: Research'], ['zh', '预设', '不用预设', '预设：Research']]) {
  caseTest('ADD-PROJECT-PRESET-01', lang, '(' + lang + ') with presets for Project sessions the form has one choice more, none chosen; a chosen one is posted by its name; those for work sessions and the general one are not offered', async (c) => {
    const w = WORDS[lang]
    const p = await page(c, [], [], { lang })
    if (!p) return
    await p.presets({ reader: 'project', name: 'general', title: 'Wishes' }, { reader: 'project', name: 'research', title: 'Research' }, { reader: 'work', name: 'ui', title: 'UI' })
    await p.click(TREE.kind.create)
    await p.settle()
    const select = JSON.stringify('[' + TREE.hooks.form + '] select')
    const shown = () => p.tab.evaluate('(() => { const s = document.querySelector(' + select + '); return s && [s.getAttribute("aria-label"), s.value, [...s.options].map((o) => o.textContent)] })()')
    assert.deepEqual(await shown(), [label, '', [none, named]])
    await p.type('Garden')
    await p.tab.evaluate('(() => { const s = document.querySelector(' + select + '); s.value = "research"; s.dispatchEvent(new Event("change", { bubbles: true })); document.querySelector(' + JSON.stringify('[' + TREE.hooks.form + '] textarea') + ').focus(); return true })()')
    await p.type('Grow tomatoes')
    assert.equal((await shown())[1], 'research')
    await p.pressForm(w.project)
    await p.settle()
    assert.deepEqual(await p.posts(), [[TREE.posts.project, { name: 'Garden', goal: 'Grow tomatoes', icon: 'folder', preset: 'research' }]])
    await p.click(TREE.kind.create)
    await p.settle()
    assert.equal((await shown())[1], '', 'the next Project starts with none')
  })
}
const REFUSED = Object.freeze({
  en: { 'project-name-taken': 'A Project with this name exists already.', 'project-archived': 'This Project is archived.', 'limit-reached': 'The board is full: finish or drop a task first.', other: 'Not added. Check the text and try again.' },
  zh: { 'project-name-taken': '已经有同名的项目。', 'project-archived': '这个项目已归档。', 'limit-reached': '任务已满，请先完成或放弃一些。', other: '没有加上，请检查内容后再试。' },
})
for (const lang of ['en', 'zh']) {
  caseTest('ADD-REFUSED-EP-01', lang, '(' + lang + ') each refusal, an unknown one and an answer that is none keep the form and its text and say why in an alert; sent again and taken, it closes', async (c) => {
    const p = await three(c, { lang })
    if (!p) return
    await p.add(MAIN)
    await p.type('Again')
    for (const [answer, word] of [...['project-name-taken', 'project-archived', 'limit-reached'].map((code) => [{ ok: false, code }, code]), [{ ok: false, code: 'something-new' }, 'other'], [[], 'other']]) {
      await p.answers(answer)
      await p.pressForm(WORDS[lang].task)
      await p.settle()
      const form = await p.form()
      assert.deepEqual([form.alert, form.fields[0][1], form.buttons[1][1]], [REFUSED[lang][word], 'Again', false], word)
    }
    await p.pressForm(WORDS[lang].task)
    await p.settle()
    assert.equal(await p.form(), null)
  })
}
caseTest('ADD-DRAFT-ST-01', 'open, kept, closed', 'what is typed outlives the rail and back; only one form is open at a time; its keys move nothing in the tree; Escape and Cancel close it without a post (what they keep: ADD-KEEP)', async (c) => {
  const p = await three(c)
  if (!p) return
  await p.add(pid('b'))
  await p.type('Half a thought')
  await p.key('home')
  assert.equal((await p.form()).focused, WORDS.en.goal, 'Home stays in the field')
  await p.toggleSidebar()
  assert.equal(await p.form(), null, 'the rail has no form')
  await p.toggleSidebar()
  assert.deepEqual((await p.form()).fields, [[WORDS.en.goal, 'Half a thought']])
  await p.click(TREE.kind.create)
  assert.equal((await p.form()).for, TREE.kind.create, 'the other form instead')
  await p.pressForm(WORDS.en.cancel)
  assert.equal(await p.form(), null, 'Cancel')
  await p.add(pid('a'))
  await p.tab.press({ key: 'Escape', code: 'Escape', keyCode: 27, modifiers: [] })
  await p.tick()
  assert.deepEqual([await p.form(), await p.posts()], [null, []], 'Escape')
})

const escape = async (p) => { await p.tab.press({ key: 'Escape', code: 'Escape', keyCode: 27, modifiers: [] }); await p.tick() }
/** The open form's fields, or null; opened by a plus or the last row. */
const fieldsOf = async (p) => (await p.form())?.fields.map(([, value]) => value) ?? null
caseTest('ADD-KEEP-ST-01', 'closed and opened again', 'each form (a Project\u2019s, another\u2019s, Everything\u2019s, New Project\u2019s two fields) keeps its own text over Escape, Cancel and another form, and goes on at its end', async (c) => {
  const p = await three(c)
  if (!p) return
  const cancel = () => p.pressForm(WORDS.en.cancel)
  const other = () => p.click(TREE.kind.create)
  for (const [open, text, close] of [[() => p.add(pid('a')), 'For a', escape], [() => p.add(pid('b')), 'For b', cancel], [() => p.add(MAIN), 'For all', other]]) {
    await open()
    assert.deepEqual(await fieldsOf(p), [''], text + ': empty at first')
    await p.type(text)
    await close(p)
  }
  await p.type('Garden')
  await p.tab.evaluate('(document.querySelector(' + JSON.stringify('[' + TREE.hooks.form + '] textarea') + ').focus(), true)')
  await p.type('Grow')
  await escape(p)
  assert.equal(await p.form(), null)
  for (const [key, text] of [[pid('a'), 'For a'], [pid('b'), 'For b'], [MAIN, 'For all']]) {
    await p.add(key)
    assert.deepEqual(await fieldsOf(p), [text])
  }
  await p.type('!')
  assert.deepEqual(await fieldsOf(p), ['For all!'], 'typing goes on at the end')
  await p.click(TREE.kind.create)
  assert.deepEqual(await fieldsOf(p), ['Garden', 'Grow'])
  assert.deepEqual(await p.posts(), [])
})
caseTest('ADD-KEEP-ST-02', 'made or refused', 'a refused text is kept over a close; once the task or Project was made its form is empty again, and the others keep theirs', async (c) => {
  const p = await three(c)
  if (!p) return
  await p.add(pid('b'))
  await p.type('Other')
  await p.add(pid('a'))
  await p.type('Tidy up')
  await p.answers({ ok: false, code: 'limit-reached' })
  await p.pressForm(WORDS.en.task)
  await p.settle()
  await escape(p)
  await p.add(pid('a'))
  assert.deepEqual(await fieldsOf(p), ['Tidy up'], 'refused')
  await p.pressForm(WORDS.en.task)
  await p.settle()
  assert.equal(await p.form(), null)
  await p.add(pid('a'))
  assert.deepEqual(await fieldsOf(p), [''], 'made')
  await p.add(pid('b'))
  assert.deepEqual(await fieldsOf(p), ['Other'])
})
caseTest('ADD-IME-ST-01', 'composing', 'while an input method composes, Escape and Ctrl+Enter are its own: the form stays open and posts nothing; after it Escape closes the form', async (c) => {
  const p = await three(c)
  if (!p) return
  await p.add(pid('a'))
  await p.type('Buy ')
  await p.compose('ni')
  await escape(p)
  assert.notEqual(await p.form(), null, 'the composition alone is dropped')
  await p.tab.press({ key: 'Enter', code: 'Enter', keyCode: 229, modifiers: ['control'] })
  await p.tick()
  assert.deepEqual(await p.posts(), [])
  await p.compose('')
  await escape(p)
  assert.equal(await p.form(), null)
  await p.add(pid('a'))
  assert.deepEqual(await fieldsOf(p), ['Buy '])
})

// ------------------------------------------------------------------------------------------------ T8: motion
/** Runs a change and counts, in its first frames, the rows that move by an animation of their own and the footprints left. */
const MOTION = `(async (act) => {
  const rows = new Set(); let prints = 0
  const look = () => { for (const a of document.getAnimations()) { const el = a.effect?.target; const item = el?.getAttribute?.('data-fishball-tree-item'); if (item) rows.add(item); if (el?.parentElement === document.body && el.inert) prints = Math.max(prints, [...document.body.children].filter((n) => n.inert && n.getAnimations().length > 0).length) } }
  act()
  for (let i = 0; i < 6; i += 1) { await new Promise(requestAnimationFrame); look() }
  return [[...rows].sort(), prints]
})`
const moving = (p, key) => p.tab.evaluate(MOTION + '(() => { __tree.click(' + JSON.stringify(key) + ', "name") })')
caseTest('TASKS-MOTION-ST-01', 'in and out', 'opening another Project floats its tasks in and leaves a footprint of each that goes, and no other row moves; a new task floats in, a closed one leaves its footprint and the next one rises, as any row that does; under reduced motion nothing moves', async (c) => {
  const p = await three(c)
  if (!p) return
  await openProject(p, 'a')
  await p.settle()
  assert.deepEqual(await moving(p, pid('b')), [[tid('z')], 2], 'a to b')
  await p.settle()
  const frame = (tasks) => p.tab.evaluate(MOTION + '(() => { __tree.deliver(' + JSON.stringify({ managerSessionId: TREE.main, board: { tasks: [] }, projects: [defaultProject(), ...PROJECTS], projectSessions: {}, taskSessions: tasks }) + ') })')
  assert.deepEqual(await frame([task('n', 'b', 0), ...TASKS]), [[tid('n')], 0], 'a new one')
  await p.settle()
  assert.deepEqual(await frame(TASKS), [[tid('z')], 1], 'a closed one, and the task that moves up in its place')
  await p.settle()
  await p.emulateMotion('reduce')
  assert.deepEqual(await moving(p, pid('a')), [[], 0], 'reduced motion')
  await until(async () => (await order(p)).includes('.x'), TREE.budgetMs)
  await noErrors(p)
})
