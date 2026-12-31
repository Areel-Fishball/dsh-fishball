/**
 * The sidebar's search as it is laid out and used in a browser (DESIGN §45.4): the page unread in the shared headless Chromium on
 * DSH's own sidebar frame (support/tree-page.mjs). What it finds and when is sidebar-search.test.mjs. Expected: the magnifier
 * stands in Everything's row beside its plus, the field under that row, the results in the tree's place; nothing meets, leaves the
 * list or scrolls it sideways, whatever the words; the arrows move the real focus and Enter opens what has it.
 * Techniques: BVA (DSH's narrowest and widest column), EP (long words, spaced and unbroken), UC (by the keys alone).
 */
import assert from 'node:assert/strict'
import { after } from 'node:test'
import { BROWSER, chromeBinary } from 'fishball-test-helpers/browser'
import { caseTest } from 'fishball-test-helpers/cases'
import { stopFrameEnvironment } from './package/narrow-frame.mjs'
import { TREE, ago, defaultProject, forest, node, pid, sid, treePage } from './support/tree-page.mjs'

after(stopFrameEnvironment)
const browserCase = (id, row, title, fn) => caseTest(id, row, title, async (t) => { if (!chromeBinary()) { t.skip(BROWSER.skipNoChrome); return } await fn(t) })

/** The widths of DSH's sidebar column (CSS px), and the rounding a measured box may have. */
const COLUMNS = Object.freeze([264, 280, 420])
const NEAR = 1
const HOOK = Object.freeze({ list: TREE.hooks.list, main: `[${TREE.hooks.kind}=main]`, name: '.' + TREE.hooks.name, plus: `[${TREE.hooks.add}]`, open: `[${TREE.hooks.search}]`, box: '[data-fishball-search]', hit: '[data-fishball-search-hit]' })
const LONG = Object.freeze({ spaced: 'website '.repeat(30).trim(), unbroken: 'website' + 'x'.repeat(200) })
const task = (key, title, status) => ({ id: 't_search_' + key, title, status, version: 1, project_id: TREE.defaultProject, project_path: 'Default', updatedAt: ago(1), createdAt: ago(2), sessions: [] })

/** Page-side: the boxes of the main row's parts, the field and the results, and what a pointer reaches at the two buttons. */
const MEASURE = String(function measure(hook) {
  const section = document.querySelector('section[' + hook.list + ']')
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, right: r.right, bottom: r.bottom } }
  const reached = (el) => { const r = el.getBoundingClientRect(); const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return el === at || el.contains(at) }
  const row = section.querySelector(hook.main)
  const [open, plus] = [hook.open, hook.plus].map((one) => row.parentElement.querySelector(one))
  return {
    list: box(section), row: box(row), name: box(row.querySelector(hook.name)), open: box(open), plus: box(plus), reach: [open, plus].map(reached),
    field: box(section.querySelector(hook.box)), hits: [...section.querySelectorAll(hook.hit)].map(box), tree: section.querySelector('ul[role=tree]') !== null,
    sideways: [section, ...section.querySelectorAll('*')].filter((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth).map((el) => el.className),
  }
})
const measured = (p) => p.tab.evaluate(`(${MEASURE})(${JSON.stringify(HOOK)})`)
const resize = (p, width) => p.tab.evaluate(`document.querySelector('[data-slot=sidebar]').parentElement.parentElement.style.gridTemplateColumns = '${width}px minmax(0px,1fr) minmax(0px,0px)', true`)
/** What has the focus: the field, a result by its place from 0, or null. */
const focused = (p) => p.tab.evaluate(`(() => { const at = document.activeElement; const n = [...document.querySelectorAll(${JSON.stringify(HOOK.hit)})].indexOf(at); return at?.closest(${JSON.stringify(HOOK.box)}) ? 'field' : n < 0 ? null : n })()`)

/** A page with two Projects and one closed task whose names hold `website`, the search open. */
async function searchPage(t, name = 'website') {
  const projects = [defaultProject(), ...forest([node('a', { name: 'Alpha ' + name }), node('b')])]
  const p = await treePage(t, projects, { activity: { [sid('a')]: ago(1) }, dsh: true })
  await p.deliver(projects, { board: { tasks: [task('done', 'Closed ' + name, 'done')], targets: [] } })
  await p.tab.evaluate(`document.querySelector('${HOOK.open}').click()`)
  await p.tick()
  return p
}

for (const width of COLUMNS) {
  for (const [kind, name] of Object.entries(LONG)) {
    browserCase('SEARCH-LAYOUT-BVA-01', `${width}px, ${kind}`, `${width}px wide, long names (${kind}): the row's name, the magnifier and the plus stand side by side and can be pressed, the field is under the row, the results under the field; nothing leaves the list or scrolls it sideways`, async (t) => {
      const p = await searchPage(t, name)
      await resize(p, width)
      await p.type('website')
      await p.tick()
      const at = await measured(p)
      const said = JSON.stringify(at)
      assert.ok(at.name.right <= at.open.x + NEAR && at.open.right <= at.plus.x + NEAR && at.plus.right <= at.list.right + NEAR, 'one beside the other: ' + said)
      assert.deepEqual(at.reach, [true, true], 'a pointer reaches both')
      assert.ok(at.row.bottom <= at.field.y + NEAR, 'the field is under the row: ' + said)
      assert.deepEqual([at.hits.length, at.tree], [2, false])
      for (const box of [at.field, ...at.hits]) assert.ok(box.x >= at.list.x - NEAR && box.right <= at.list.right + NEAR, 'inside the list: ' + said)
      let above = at.field
      for (const hit of at.hits) { assert.ok(above.bottom <= hit.y + NEAR, 'one under the other: ' + said); above = hit }
      assert.deepEqual(at.sideways, [])
      assert.deepEqual(await p.errors(), [])
    })
  }
}
browserCase('SEARCH-LAYOUT-UC-01', 'by the keys alone', 'the field has the focus when the search opens; Down and Up move it through the results; Enter opens the result that has it', async (t) => {
  const p = await searchPage(t)
  assert.equal(await focused(p), 'field')
  await p.type('website')
  await p.tick()
  await p.key('down')
  assert.equal(await focused(p), 0)
  await p.key('down')
  assert.equal(await focused(p), 1)
  await p.key('up')
  assert.equal(await focused(p), 0)
  await p.key('enter')
  await p.settle()
  assert.deepEqual([await p.current(), (await measured(p)).field], [sid('a'), null])
  assert.equal((await p.row(pid('a'))).current, 'true')
  assert.deepEqual(await p.errors(), [])
})
