/**
 * A Project's page shows its whole branch (TBSUB-*; the owner, 2027-01-02): the open tasks of the Project and of every one below it in the
 * status sections, counted as listed; a card from below names its Project and leads there; the owner's actions on it are those of its own page.
 * An archived Project below counts as not there, with all under it. The bar and the counts as disclosures: TBBAR-DT-01; the empty line:
 * TBUI-PAGE-EMPTY-DT-01; Home's zones: TBH-STATUS-*. Techniques: DT, ST, UC. A row's motion and the focus that goes with a card are the board pane's
 * own (getSnapshotBeforeUpdate), which the scripted page does not run.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { findAll, textOf } from 'fishball-test-helpers/react-shim'
import { AP, BAR, HARNESS, HOME, HOOK, Q, SHARE, V3, V4 } from './constants.mjs'
import { boardTab, task, watchOf } from './page.mjs'
import { actionIn, clickBubbling, current, id, legendOf, norm, ownBy, rowOf, sectionToggle, segments, summary, tally } from './board-readers.mjs'
import { TBUI } from './tbui-constants.mjs'
import { callShape, callsTo, tbuiFrame, tbuiProject } from './tbui-page.mjs'
import { glyphIdsIn } from './tbui-readers.mjs'

// ------------------------------------------------------------------------------- the fixture (test data)
const top = tbuiProject('p_sub_top', 'Top bench')
const mid = tbuiProject('p_sub_mid', 'Mid bench', { parent: top, icon: 'rocket' })
const low = tbuiProject('p_sub_low', 'Low bench', { parent: mid, icon: 'flag' })
const side = tbuiProject('p_sub_side', 'Side bench', { parent: top, icon: 'book' })
const gone = tbuiProject('p_sub_gone', 'Gone bench', { parent: top, archived: true })
const kept = tbuiProject('p_sub_kept', 'Kept bench', { parent: gone })
const beside = tbuiProject('p_sub_beside', 'Beside bench')
const TREE = Object.freeze([top, mid, low, side, gone, kept, beside])
const FIRED = Object.freeze({ watch: watchOf(0, { state: V4.state.fired }) })
const REVIEW = Object.freeze({ whatToReview: 'fbtest check', howToVerify: 'fbtest compare', createdAt: 1 })
const inReview = (n) => ({ review: { id: 'r_fbtest_sub_' + n, ...REVIEW } })
const AP_STATUS = SHARE.approves
/** Task numbers by Project: one of each open status (from `base`), a done and a dropped one. */
const BASE = new Map([[top, 10], [mid, 20], [low, 30], [side, 40], [gone, 50], [kept, 60], [beside, 70]])
const tasksOf = (project) => {
  const base = BASE.get(project)
  return [...Q.open, ...Q.closed].map((status, i) => task(base + i, { project, status, ...(status === AP_STATUS ? inReview(base + i) : {}) }))
}
// The board's order of tasks is not that of the tree.
const TASKS = [...BASE.keys()].toReversed().flatMap(tasksOf)

/** The page of `project`: on main's board, or (`own`) the root of its own session's board. */
async function pageOf(c, project, { own = false, tasks = TASKS, projects = TREE, ...options } = {}) {
  const tab = await boardTab(c, { open: null, ...(own ? { sessionId: project.projectSessionId } : {}), ...options })
  await tab.deliver(tbuiFrame(tasks, projects))
  if (!own) await tab.openProject(project.id)
  return tab
}
const cardsIn = (tab, status) => tab.byAttr(Q.hook.task, undefined, tab.byAttr(V3.hook.section, status)).map((n) => n.props[Q.hook.task])
const pathsIn = (row) => ownBy(row, HOME.hook.projectPath)
const place = (tab) => current(tab) || norm(textOf(findAll(tab.tree(), (n) => n.tag === HOOK.heading)[0] ?? { children: [] }))
const WHERE = Object.freeze([['on main\'s board', false], ['on its session\'s board', true]])

/** The page lists and counts exactly the tasks of `projects`, each Project's together in this order; `all`: every task of the board. */
function assertBranch(tab, projects, all, what) {
  const scope = projects.flatMap((project) => all.filter((t) => t.project_id === project.id))
  const open = Q.open.map((status) => [status, scope.filter((t) => t.status === status)]).filter(([, rows]) => rows.length > 0)
  assert.deepEqual(tab.byAttr(V3.hook.section).map((n) => [n.props[V3.hook.section], cardsIn(tab, n.props[V3.hook.section])]), open.map(([status, rows]) => [status, rows.map((t) => t.id)]), what + ': the sections and their cards')
  for (const [status, rows] of open) {
    assert.ok(norm(textOf(sectionToggle(tab, status))).includes(BAR.name(status, rows.length)), what + ': the heading of ' + status + ': ' + norm(textOf(sectionToggle(tab, status))))
    assert.equal(legendOf(tab, status).props[HOOK.ariaLabel], BAR.name(status, rows.length), what + ': the count of ' + status)
  }
  assert.equal(tab.byAttr(Q.hook.legend, undefined, [summary(tab)]).length, open.length, what + ': no other count')
  assert.deepEqual(segments(tab).map((n) => [n.props[BAR.hook.segment], Number(n.props[BAR.hook.count])]), open.filter(([status]) => BAR.order.includes(status)).map(([status, rows]) => [status, rows.length]), what + ': the bar')
  const text = norm(textOf(summary(tab)))
  assert.ok(text.includes(V3.copy.scope) && text.includes(tally(scope)), what + ': the tally, closed tasks too, is ' + tally(scope) + ': ' + text)
}

export function registerBranchCases() {
  // ================================================================ what the page lists and counts
  for (const [label, project, branch] of [
    ['two levels, one archived branch', top, [top, mid, low, side]],
    ['a middle Project', mid, [mid, low]],
    ['the lowest Project', low, [low]],
    ['an archived Project has it above', kept, [kept]],
  ]) {
    for (const [where, own] of WHERE) {
      caseTest('TBSUB-DT-01', label + ', ' + where, project.name + '\'s page ' + where + ': the sections hold the open tasks of ' + branch.map((p) => p.name).join(', ') + ', each Project\'s together in the tree\'s order; the headings, the counts, the bar and the tally (closed tasks too) count exactly those: none above, beside, archived or under an archived one', async (c) => {
        assertBranch(await pageOf(c, project, { own }), branch, TASKS, project.name)
      })
    }
  }
  caseTest('TBSUB-DT-02', 'fired first', 'Watching on the page of the Project above: the watches that found stand first, its own and then the lower ones\', before every running one; each group keeps the tree\'s order', async (c) => {
    const rows = [[1, low, FIRED], [2, low], [3, mid, FIRED], [4, top], [5, mid], [6, top, FIRED]]
    const tab = await pageOf(c, top, { tasks: rows.map(([n, project, more]) => task(n, { project, status: V4.kind.watching, ...more })) })
    assert.deepEqual(cardsIn(tab, V4.kind.watching), [6, 3, 1, 4, 5, 2].map(id))
  })

  // ================================================================ the line of a card from below
  for (const [where, own] of WHERE) {
    caseTest('TBSUB-DT-03', where, 'decision table kind of card (each open status, work and watching) × how deep its Project is, on Top bench ' + where + ': an own card has no line; one from below has one button with its Project\'s icon and the path from this page; the middle Project\'s page has the path from there', async (c) => {
      const expected = new Map([[top, null], [mid, 'Mid bench'], [low, 'Mid bench / Low bench'], [side, 'Side bench']])
      const read = (row) => pathsIn(row).map((n) => [n.tag, n.props[HOME.hook.projectPath], norm(textOf(n)), glyphIdsIn(n)])
      const tab = await pageOf(c, top, { own })
      for (const [project, path] of expected) {
        for (const t of tasksOf(project).filter((one) => Q.open.includes(one.status))) {
          assert.deepEqual(read(tab.byAttr(Q.hook.task, t.id)[0]), path === null ? [] : [[HOOK.button, project.id, path, [project.icon]]], t.status + ' of ' + project.name)
        }
      }
      const middle = await pageOf(c, mid, { own })
      assert.deepEqual([mid, low].map((project) => read(rowOf(middle, BASE.get(project)))), [[], [[HOOK.button, low.id, 'Low bench', [low.icon]]]], 'from the middle Project')
    })
  }
  for (const [where, own] of WHERE) {
    for (const [kind, at] of [['a work card', 0], ['a watching card', Q.open.indexOf(V4.kind.watching)]]) {
      caseTest('TBSUB-UC-01', kind + ', ' + where, 'a press on that line of ' + kind + ' two levels below opens its Project\'s place on the board and quotes nothing, the click going up through the card as in a browser', async (c) => {
        const tab = await pageOf(c, top, { own })
        assert.equal(place(tab), top.name, 'precondition')
        await clickBubbling(tab, pathsIn(rowOf(tab, BASE.get(low) + at))[0])
        assert.deepEqual([place(tab), tab.quotes.calls.length], [low.name, 0])
        assertBranch(tab, [low], TASKS, 'its page')
        assert.deepEqual(pathsIn(rowOf(tab, BASE.get(low) + at)), [], 'there the card is the page\'s own')
      })
    }
  }

  // ================================================================ the owner's actions
  /** What the owner can do on the card of task `n`: the action hooks drawn on it. */
  const offered = (tab, n) => ownBy(rowOf(tab, n), HOOK.action).map((node) => [node.tag, node.props[HOOK.action], node.props[HOOK.ariaLabel], Boolean(node.props.disabled)])
  const PRESSES = Object.freeze({ [Q.route.drop]: [Q.action.drop, Q.action.confirmDrop], [AP.route]: [AP.action] })
  for (const [at, status] of Q.open.entries()) {
    caseTest('TBSUB-DT-04', status, 'the card of a ' + status + ' task two levels below offers on Top bench\'s page just what it offers on its own Project\'s, and ' + (status === AP_STATUS ? 'Drop and Approve send' : 'Drop sends') + ' the same request', async (c) => {
      const n = BASE.get(low) + at
      const outcome = async (project, route) => {
        const tab = await pageOf(c, project)
        const before = offered(tab, n)
        tab.answer(route, () => ({ status: HARNESS.ok, json: { ok: true, revision: 2, task: { ...TASKS.find((t) => t.id === id(n)), version: 2 }, sessions: [] } }))
        for (const action of PRESSES[route]) await tab.press(actionIn(rowOf(tab, n), action)[0], action)
        return { before, calls: callsTo(tab, route).map(callShape) }
      }
      for (const route of status === AP_STATUS ? [Q.route.drop, AP.route] : [Q.route.drop]) {
        const [above, there] = [await outcome(top, route), await outcome(low, route)]
        assert.equal(above.calls.length, 1, route + ': one request')
        assert.equal(above.calls[0].body.taskId, id(n))
        assert.ok(above.before.length > 0, 'something to press')
        assert.deepEqual(above, there, route)
      }
    })
  }

  // ================================================================ live
  for (const [where, own] of WHERE) {
    caseTest('TBSUB-ST-01', where, 'Top bench\'s page ' + where + ' follows the tasks below with each frame, without a remount (its own card stays the same element): added, moved between sub-Projects, out of the branch and back, restatused, closed; the sub-Project renamed, archived, restored', async (c) => {
      const tab = await pageOf(c, top, { own, tasks: [task(1, { project: top })], dom: true })
      const kept = tab.elementOf(rowOf(tab, 1))
      assert.ok(kept, 'precondition: the own card')
      const other = (change) => TREE.map((p) => (p === mid ? Object.freeze({ ...mid, ...change }) : p))
      let revision = 1
      /** One frame with the own task and `more`; `projects` the tree, `branch` what of it the page shows. */
      const step = async (what, more, { projects = TREE, branch = [top, mid, low, side], path } = {}) => {
        const tasks = [...more, task(1, { project: top })]
        await tab.deliver(tbuiFrame(tasks, projects, { revision: ++revision }))
        assertBranch(tab, branch, tasks, what)
        assert.equal(tab.elementOf(rowOf(tab, 1)), kept, what + ': no remount')
        if (path !== undefined) assert.deepEqual(pathsIn(rowOf(tab, 2)).map((n) => norm(textOf(n))), [path], what + ': its path')
      }
      await step('added', [task(2, { project: mid })], { path: 'Mid bench' })
      await step('moved below', [task(2, { project: low })], { path: 'Mid bench / Low bench' })
      await step('moved beside', [task(2, { project: beside })])
      await step('moved back', [task(2, { project: low })], { path: 'Mid bench / Low bench' })
      await step('restatused', [task(2, { project: low, status: 'blocked', version: 2 })], { path: 'Mid bench / Low bench' })
      await step('closed', [task(2, { project: low, status: 'done', version: 3 })])
      await step('another one', [task(2, { project: low, version: 4 })], { path: 'Mid bench / Low bench' })
      const renamed = other({ name: 'Mid renamed' })
      await step('renamed', [task(2, { project: mid })], { projects: renamed, path: 'Mid renamed' })
      await step('archived', [task(2, { project: low })], { projects: other({ archived: true }), branch: [top, side] })
      await step('restored', [task(2, { project: low })], { path: 'Mid bench / Low bench' })
    })
  }
}
