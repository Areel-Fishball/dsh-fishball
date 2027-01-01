/**
 * A Project row's own menu, its archive question and `fishballPageView.editProject` (the owner, 2026-12-31: 「右键任何的项目会话来打开
 * 一个下拉菜单，再里面可以选择编辑、归档一个项目会话」; DESIGN.md §42.10 "Menu and edit"). Black-box over ./support/project-form.mjs
 * (fishball-page's real client on scripted DSH services); fishball-page/client.js is not the oracle. The edit form itself is
 * sidebar-project-form.test.mjs.
 *
 * Rules:
 *  M1 A Project's row, in the column, the drawer or the rail, is a target of DSH's context menu; Everything and New Project are none.
 *     On the row stands DSH's button for a screen without a pointer that hovers.
 *  M2 Edit and Archive; only Unarchive for an archived one; nothing for Default or a Project the board does not list. Archive is off
 *     for a Project whose session never started.
 *  M3 Archive asks first and says so when unfinished tasks will stop. A refusal is said and the question stays. Unarchive asks nothing;
 *     its refusal is DSH's to show (the run rejects, the item has words for it).
 *  M4 `editProject` opens the form of a live Project, unfolds the tree to it and opens the collapsed sidebar, and answers true; false,
 *     and nothing, for an unknown, archived or Default one.
 *  M5 DSH's service may come late, go and come back; without it (an older DSH) there is no menu and all else works.
 * Techniques: decision tables (Project state x item; the unfinished counts x what the question says; Project x editProject), state
 * transitions (service absent -> there -> gone -> back; question -> refused -> done), EP (refusals, both languages, the three places).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { MENU } from './support/context-services.mjs'
import { DEFAULT_PROJECT, FORM, ITEM, NO_ANSWER, ROUTE, TARGET, defaultProject, kept, pid, project, projectPage, refusal } from './support/project-form.mjs'

const LANGS = Object.freeze(['en', 'zh'])
const targetOf = (id) => ({ kind: TARGET, value: { projectId: id } })
const views = Object.freeze([['the column', { wide: true }], ['the rail', { wide: false }]])

// ------------------------------------------------------------------------------------------------ M1: where
for (const [place, options] of views) {
  caseTest('PMENU-TARGET-DT-01', place, 'in ' + place + ' each Project\'s row (live, starting, archived where it shows) is bound to its own target; Everything and New Project to none', async (c) => {
    const p = await projectPage(c, { projects: [project('a'), project('b', { projectSessionStatus: 'starting' }), project('z', { archived: true })], ...options })
    const shown = options.wide ? ['a', 'b', 'z'] : ['a', 'b']
    assert.deepEqual(p.targets(), { main: null, ...Object.fromEntries(shown.map((key) => [pid(key), targetOf(pid(key))])), ...(options.wide ? { create: null } : {}) })
  })
}
caseTest('PMENU-TARGET-EP-01', 'child Projects and tasks', 'a child Project\'s row has its own target; a task\'s row has none', async (c) => {
  const p = await projectPage(c, { projects: [project('a'), project('a1', { parent: 'a', projectSessionStatus: 'active' })] })
  await p.p.projects([defaultProject(), project('a'), project('a1', { parent: 'a' })], { icons: [], taskSessions: [{ taskId: 't_fbtest', title: 'fbtest task', projectId: DEFAULT_PROJECT, sessionId: 'session-fbtest-task', createdAt: 1 }] })
  assert.equal(await p.view().editProject(pid('a1')), true, 'precondition: the branch unfolds')
  await p.settle()
  await p.cancel()
  const targets = p.targets()
  assert.deepEqual(targets[pid('a1')], targetOf(pid('a1')))
  assert.deepEqual(Object.entries(targets).filter(([, target]) => target !== null).map(([row]) => row).toSorted(), [pid('a'), pid('a1')])
})
caseTest('PMENU-BUTTON-EP-01', 'a touch screen', 'each Project\'s row in the column carries DSH\'s own menu button for its target, named with the Project; Everything and New Project carry none', async (c) => {
  const p = await projectPage(c, { projects: [project('a'), project('z', { archived: true })] })
  const buttons = p.menuButtons()
  assert.deepEqual(buttons.map(([row, target]) => [row, target]), ['a', 'z'].map((key) => [pid(key), targetOf(pid(key))]))
  for (const [row, , label] of buttons) assert.ok(label.includes('fbtest ' + row.at(-1)), 'its name: ' + label)
})

// ------------------------------------------------------------------------------------------------ M2: which items
const LIVE = (archive) => [[ITEM.edit, true], [ITEM.archive, archive]]
/** What the board says of the Project -> its items, [id, on]. */
const ITEMS = Object.freeze([
  ['active', { projectSessionStatus: 'active' }, LIVE(true)],
  ['starting', { projectSessionStatus: 'starting' }, LIVE(false)],
  ['start failed', { projectSessionStatus: 'start-failed' }, LIVE(false)],
  ['without a session', { projectSessionId: null, projectSessionStatus: undefined }, LIVE(false)],
  ['archived', { archived: true }, [[ITEM.unarchive, true]]],
  ['archived, never started', { archived: true, projectSessionStatus: 'start-failed' }, [[ITEM.unarchive, true]]],
])
for (const lang of LANGS) {
  caseTest('PMENU-ITEM-DT-01', lang, '(' + lang + ') by the Project\'s state: active -> Edit, Archive; its session starting, failed to start or not there -> Archive is off; archived -> Unarchive alone; Default and an unknown one -> nothing', async (c) => {
    const p = await projectPage(c, { lang, projects: ITEMS.map(([, fields], i) => project('s' + i, fields)) })
    for (const [i, [state, , expected]] of ITEMS.entries()) {
      const items = await p.items(pid('s' + i))
      assert.deepEqual(items.map(({ id, disabled }) => [id, disabled !== true]), expected, state)
      assert.deepEqual(items.map(({ label }) => label), expected.map(([id]) => p.words[id]), state + ': labels')
      assert.ok(items.every(({ icon }) => typeof icon?.key === 'string' && icon.key !== ''), state + ': DSH\'s icons')
    }
    for (const id of [DEFAULT_PROJECT, pid('unknown')]) assert.deepEqual(await p.items(id), [], id)
    assert.deepEqual(p.writes(), [], 'a menu that opens writes nothing')
  })
}
caseTest('PMENU-ITEM-ST-01', 'read when it opens', 'the items follow the board: starting -> active -> archived -> active -> gone', async (c) => {
  const p = await projectPage(c, { projects: [project('a', { projectSessionStatus: 'starting' })] })
  const ids = async () => (await p.items(pid('a'))).filter(({ disabled }) => !disabled).map(({ id }) => id)
  const seen = [await ids()]
  for (const records of [[project('a')], [project('a', { archived: true })], [project('a')], []]) { await p.show(records); seen.push(await ids()) }
  assert.deepEqual(seen, [[ITEM.edit], [ITEM.edit, ITEM.archive], [ITEM.unarchive], [ITEM.edit, ITEM.archive], []])
})

// ------------------------------------------------------------------------------------------------ M3: archive
for (const lang of LANGS) {
  caseTest('PARCHIVE-UC-01', lang, '(' + lang + ') Archive asks first, by the Project\'s name; the answer posts it once and the question closes', async (c) => {
    const p = await projectPage(c, { lang, projects: [project('a'), project('b')] })
    await p.choose(pid('a'), ITEM.archive)
    assert.deepEqual(p.dialog(), { title: p.words.archiveTitle('fbtest a'), said: [], alert: null })
    assert.deepEqual(p.writes(), [], 'nothing before the answer')
    await p.confirmArchive(pid('a'))
    assert.deepEqual([p.writes(), p.dialog()], [[[ROUTE.archive, { projectId: pid('a') }]], null])
  })
}
/** The Project tree of the count: a, with b below it, c below b and z, archived, below a; d beside them. */
const COUNTED = Object.freeze([project('a'), project('b', { parent: 'a' }), project('c', { parent: 'b' }), project('z', { parent: 'a', archived: true }), project('d')])
const card = (key, status, n = 1) => Array.from({ length: n }, (_, i) => ({ id: ['t_fbtest', key, status, i].join('_'), title: 'fbtest task', status, project_id: pid(key), updatedAt: i }))
/** The board's cards -> how many are open in the Project a (DESIGN §42.1): in it and below it, not in one archived before. */
const OPEN = Object.freeze([
  ...['in_progress', 'blocked', 'awaiting_review', 'watching'].map((status) => [status + ' 1', card('a', status), 1]),
  ['two levels below', card('c', 'blocked', 2), 2], ['in it and below it', [...card('a', 'in_progress', 2), ...card('b', 'watching'), ...card('a', 'done')], 3],
  ['done and dropped alone', [...card('a', 'done', 4), ...card('b', 'dropped', 2)], 0], ['below, in one archived before', card('z', 'in_progress'), 0],
  ['beside it', card('d', 'in_progress'), 0], ['no task', [], 0],
])
for (const lang of LANGS) {
  caseTest('PARCHIVE-DT-01', lang, '(' + lang + ') with open tasks in the Project or below it the question says how many, as the board\'s page does, and Archive cannot be pressed; without one it can', async (c) => {
    for (const [label, tasks, count] of OPEN) {
      const p = await projectPage(c, { lang, projects: COUNTED, tasks })
      await p.choose(pid('a'), ITEM.archive)
      assert.deepEqual(p.dialog()?.said, count > 0 ? [p.words.open(count)] : [], label)
      if (count > 0) await assert.rejects(p.confirmArchive(pid('a')), /disabled/, label)
      else await p.confirmArchive(pid('a'))
      assert.equal(p.writes().length, count > 0 ? 0 : 1, label)
    }
  })
}
caseTest('PARCHIVE-ST-01', 'refused, then done', 'a refusal, an answer that is none and an unreachable board keep the question, say so and can be tried again; done, it closes; asked for another Project it starts clean', async (c) => {
  const p = await projectPage(c, { projects: [project('a'), project('b')] })
  await p.choose(pid('a'), ITEM.archive)
  const bad = [refusal('project-not-found'), refusal('write_failed'), ...Object.values(NO_ANSWER)]
  for (const answer of bad) {
    p.answers(ROUTE.archive, answer)
    await p.confirmArchive(pid('a'))
    assert.ok(p.dialog()?.alert, 'says so: ' + JSON.stringify(p.dialog()))
  }
  await p.cancelArchive()
  assert.equal(p.dialog(), null)
  await p.choose(pid('b'), ITEM.archive)
  assert.equal(p.dialog().alert, null, 'clean for the next one')
  await p.confirmArchive(pid('b'))
  assert.equal(p.dialog(), null)
  assert.deepEqual(p.bodies(ROUTE.archive), [...bad.map(() => ({ projectId: pid('a') })), { projectId: pid('b') }])
})
caseTest('PARCHIVE-ST-02', 'pressed while it is sent', 'while the archive is on its way neither button can be pressed again', async (c) => {
  const p = await projectPage(c, { projects: [project('a')] })
  await p.choose(pid('a'), ITEM.archive)
  let answer
  p.answers(ROUTE.archive, () => new Promise((resolve) => { answer = resolve }))
  await p.confirmArchive(pid('a'))
  await assert.rejects(p.confirmArchive(pid('a')), /disabled/)
  answer({ ok: true })
  await p.settle()
  assert.deepEqual([p.dialog(), p.bodies(ROUTE.archive).length], [null, 1])
})

// ------------------------------------------------------------------------------------------------ M3: unarchive
for (const lang of LANGS) {
  caseTest('PUNARCHIVE-EP-01', lang, '(' + lang + ') Unarchive posts the Project at once and ends well; refused, answered with nonsense or unreachable its run rejects, and the item has words for DSH to show', async (c) => {
    const p = await projectPage(c, { lang, projects: [project('z', { archived: true })] })
    await p.choose(pid('z'), ITEM.unarchive)
    assert.deepEqual([p.writes(), p.dialog()], [[[ROUTE.unarchive, { projectId: pid('z') }]], null])
    const [item] = await p.items(pid('z'))
    assert.match(item.failureLabel ?? '', lang === 'zh' ? /[\u4e00-\u9fff]/ : /[A-Za-z]/)
    for (const [label, answer] of [['refused', refusal('project-name-taken')], ...Object.entries(NO_ANSWER)]) {
      p.answers(ROUTE.unarchive, answer)
      await assert.rejects(async () => item.run(), undefined, label)
    }
  })
}

for (const lang of LANGS) {
  caseTest('PUNARCHIVE-DT-01', lang, '(' + lang + ') below an archived Project Unarchive is off and names the highest archived one; restored from above, it is on again', async (c) => {
    const archived = { archived: true }
    const tree = (top) => [project('a', top), project('b', { parent: 'a', ...archived }), project('c', { parent: 'b', ...archived })]
    const p = await projectPage(c, { lang, projects: tree(archived) })
    const shown = async (key) => (await p.items(pid(key))).map(({ label, disabled }) => [label, disabled === true])
    const off = [p.words.above('fbtest a'), true]
    assert.deepEqual([await shown('a'), await shown('b'), await shown('c')], [[[p.words.unarchive, false]], [off], [off]])
    await p.show(tree({}))
    assert.deepEqual([await shown('b'), await shown('c')], [[[p.words.unarchive, false]], [[p.words.above('fbtest b'), true]]])
  })
}

// ------------------------------------------------------------------------------------------------ M4: editProject
caseTest('PEDIT-SERVICE-DT-01', 'editProject', 'fishballPageView.editProject answers true and opens the form for a live Project, whatever its session\'s state; false and nothing for an archived, an unknown, the Default Project or no id', async (c) => {
  const live = [['a', {}], ['b', { projectSessionStatus: 'starting' }], ['d', { projectSessionStatus: 'start-failed' }], ['e', { projectSessionId: null }]]
  const p = await projectPage(c, { projects: [...live.map(([key, fields]) => project(key, fields)), project('z', { archived: true })] })
  for (const id of [pid('z'), pid('unknown'), DEFAULT_PROJECT, undefined, null, '']) {
    assert.equal(p.view().editProject(id), false, String(id))
    await p.settle()
    assert.equal(p.form(), null, String(id) + ': no form')
  }
  for (const [key] of live) {
    assert.equal(p.view().editProject(pid(key)), true, key)
    await p.settle()
    assert.equal(p.form()?.for, FORM.edit(pid(key)), key)
  }
  assert.equal(p.view().editProject(pid('z')), false)
  await p.settle()
  assert.equal(p.form()?.for, FORM.edit(pid('e')), 'a refused one leaves the open form')
})
caseTest('PEDIT-SERVICE-ST-01', 'folded branches', 'a Project inside folded branches: the tree unfolds to it and the form stands where its row does', async (c) => {
  const p = await projectPage(c, { projects: [project('a'), project('a1', { parent: 'a' }), project('a2', { parent: 'a1' }), project('b')] })
  assert.ok(!p.rows().includes(pid('a1')) && !p.rows().includes(pid('a2')), 'precondition: folded: ' + p.rows())
  assert.equal(p.view().editProject(pid('a2')), true)
  await p.settle()
  assert.equal(p.form()?.for, FORM.edit(pid('a2')))
  const rows = p.rows()
  assert.deepEqual(rows.slice(rows.indexOf(pid('a1')), rows.indexOf(pid('a1')) + 2), [pid('a1'), FORM.edit(pid('a2'))])
  await p.cancel()
  assert.ok(p.rows().includes(pid('a2')), 'its row is back')
})
for (const [label, frame, toggled] of [['open', {}, 0], ['collapsed', { collapsed: true }, 1]]) {
  caseTest('PEDIT-SERVICE-DT-02', 'sidebar ' + label, 'with the sidebar ' + label + ' the form shows ' + (toggled ? 'once DSH has opened it, asked for once' : 'at once and the sidebar is left alone') + '; a refused id toggles nothing', async (c) => {
    const p = await projectPage(c, { projects: [project('a'), project('z', { archived: true })], frame, wide: toggled === 0 })
    assert.equal(p.view().editProject(pid('z')), false)
    assert.equal(p.toggles(), 0, 'refused')
    assert.equal(p.view().editProject(pid('a')), true)
    await p.settle()
    assert.equal(p.toggles(), toggled)
    await p.wide(true)
    assert.equal(p.form()?.for, FORM.edit(pid('a')))
  })
}

// ------------------------------------------------------------------------------------------------ M5: DSH's service
caseTest('PMENU-SERVICE-ST-01', 'comes, goes, comes back', 'the menu is registered once DSH\'s service is there, for the Projects\' target, withdrawn when it goes and registered again when it is back; the page\'s end withdraws it', async (c) => {
  const p = await projectPage(c, { projects: [project('a')], menus: false })
  const { menu } = p
  assert.equal(menu.log.registered.length, 0, 'no service')
  const withdraw = p.provide(MENU.service, menu.service)
  await p.settle()
  assert.deepEqual(menu.live().map(({ target }) => target), [TARGET])
  assert.deepEqual((await p.items(pid('a'))).map(({ id }) => id), [ITEM.edit, ITEM.archive])
  withdraw()
  await p.settle()
  assert.deepEqual([menu.live().length, menu.log.disposed.length], [0, 1], 'gone')
  p.provide(MENU.service, menu.service)
  await p.settle()
  assert.deepEqual([menu.live().length, menu.log.registered.length], [1, 2], 'back')
  await p.page.unmount()
  assert.deepEqual([menu.live().length, menu.log.disposed.length], [0, 2], 'the page ended')
})
caseTest('PMENU-SERVICE-EP-01', 'an older DSH', 'without the service the rows show as before and are bound to nothing, no button stands on them, and New Project, a kept icon and editProject work', async (c) => {
  const p = await projectPage(c, { projects: [project('a')], icons: [kept(1)], menus: false })
  assert.deepEqual([p.rows(), p.targets(), p.menuButtons()], [['main', pid('a'), 'create'], { main: null, [pid('a')]: null, create: null }, []])
  await p.create()
  await p.name('fbtest garden')
  await p.goal('Grow')
  await p.pick(kept(1).id)
  await p.submit()
  assert.equal(p.bodies(ROUTE.create).length, 1)
  assert.equal(p.view().editProject(pid('a')), true)
  await p.settle()
  assert.equal(p.form()?.for, FORM.edit(pid('a')))
})
