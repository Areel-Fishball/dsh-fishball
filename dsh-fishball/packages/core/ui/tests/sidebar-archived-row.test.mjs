/**
 * Archived Projects in the sidebar Project tree (the owner, 2026-12-26; written from the requirements alone): an archived Project stays
 * on the tree as history, folded and dimmed, after its live siblings, and says nothing of its session. Level: the live page of
 * ./support/tree-page.mjs. That the archive toggle, list and search are gone, and the empty text: sidebar-project-sessions.test.mjs.
 *
 * Techniques: decision table (parent live / archived x child live / archived; press, Enter, Space x what is shown), state transition
 * (archived in place, restored; folds), EP (what the row shows, en / zh; the rail; the dimming).
 */
import assert from 'node:assert/strict'
import { after } from 'node:test'
import { caseTest } from 'fishball-test-helpers/cases'
import { stopFrameEnvironment } from './package/narrow-frame.mjs'
import { STATUS, TREE, ago, defaultProject, forest, node, pid, rowLabel, sameColour, sid, treePage } from './support/tree-page.mjs'

after(stopFrameEnvironment)

const { open: OPEN, closed: CLOSED, none: NONE } = TREE.twistie
const OLD = 72
const GONE = Object.freeze({ archived: true })
/** Every fact a session can have at once. */
const BUSY = Object.freeze({ running: true, unread: true, failed: true, pending: TREE.pending.question })
const keys = (...names) => names.map(pid)
const pagesOf = (...names) => names.map((k) => ({ sessionId: TREE.main, projectId: pid(k) }))
/** `projects` with the records of `names` archived. */
const archiving = (projects, ...names) => projects.map((r) => (names.some((k) => pid(k) === r.id) ? { ...r, archived: true } : r))
async function page(c, projects, options) {
  const p = await treePage(c, projects, options)
  if (!p) c.skip('no Chromium on this machine')
  return p
}
const noErrors = async (p) => assert.deepEqual(await p.errors(), [], 'page errors')
/** A row's fold: [aria-expanded, triangle]. */
const foldOf = async (p, key) => { const r = await p.row(pid(key)); return [r?.expanded, r?.twistie] }
const FOLDED = Object.freeze(['false', CLOSED])
const UNFOLDED = Object.freeze(['true', OPEN])

caseTest('ARC-PLACE-DT-01', 'parent x child', 'an archived Project hangs from its own parent, live or archived, or from the first level below Home and p_default; a live one below an archived one from its nearest live ancestor, else the first level, so a folded archived row never hides it; siblings: live ones by time, then archived ones in board order, however new their messages', async (c) => {
  const ps = [defaultProject(), ...forest([
    node('d', { ...GONE, parent_project_id: TREE.defaultProject }),
    node('a', GONE, [node('aa', GONE, [node('aal')]), node('al')]),
    node('l', {}, [node('la2', GONE), node('la', GONE, [node('lal')]), node('ll')]),
    node('z', GONE),
  ])]
  const activity = { ll: 3, lal: 2, aal: 4, al: 5, la: 0.2, z: 0.1, aa: 0.3, a: 50 }
  const p = await page(c, ps, { activity: Object.fromEntries(Object.entries(activity).map(([k, h]) => [sid(k), ago(h)])) })
  if (!p) return
  const seen = async () => (await p.rows()).slice(1).map((r) => [r.key, r.level, r.archived])
  const row = (key, level, archived = null) => [pid(key), String(level), archived]
  const live = [row('l', 1), row('lal', 2), row('ll', 2), row('la2', 2, ''), row('la', 2, ''), row('aal', 1), row('al', 1)]
  assert.deepEqual(await seen(), [...live, row('d', 1, ''), row('a', 1, ''), row('z', 1, '')])
  await p.click(pid('a'), 'twistie')
  assert.deepEqual(await seen(), [...live, row('d', 1, ''), row('a', 1, ''), row('aa', 2, ''), row('z', 1, '')], 'a unfolded')
  await noErrors(p)
})

for (const lang of ['en', 'zh']) {
  caseTest('ARC-SAYS-EP-01', lang, '(' + lang + ') whatever its session does, a card asks or its start did, an archived row, folded or a leaf, shows its name alone: no light, time, state word, unread or held marks; its accessible name and tooltip are its path and "' + TREE.copy[lang].archived + '"', async (c) => {
    const ps = forest([node('a', GONE, [node('b', GONE)]), node('s', { ...GONE, projectSessionStatus: TREE.projectStatus.failed }), node('n', { ...GONE, projectSessionId: null })])
    const busy = ['a', 'b', 's'].map(sid)
    const each = (value) => Object.fromEntries(busy.map((id) => [id, value]))
    const card = { cardId: 'fbtest-archived', version: 'v1', state: 'open', kind: 'question', sessionId: sid('a'), projectId: pid('a'), askedAt: 1, questions: [{ id: 'q1', question: 'FBTEST question?' }] }
    const p = await page(c, ps, { lang, status: each(BUSY), running: each(true), activity: each(ago(0.1)), failed: each(true), cards: [card] })
    if (!p) return
    const says = async (names) => {
      const rows = await p.rows()
      for (const key of names) {
        const r = rows.find((x) => x.key === pid(key))
        const record = ps.find((x) => x.id === pid(key))
        const label = rowLabel(record.project_path, { state: TREE.copy[lang].archived }, lang)
        assert.deepEqual([r?.archived, r?.label, r?.tip, r?.text, r?.name], ['', label, label, record.name, record.name], key)
        assert.deepEqual([r.signal, r.light?.marks ?? 0, r.time, r.state, r.waiting, r.unread, r.held, r.heldLights, r.badges], [null, 0, null, null, null, false, null, [], 0], key)
      }
    }
    await says(['a', 's', 'n'])
    await p.click(pid('a'), 'twistie')
    await says(['a', 'b'])
    await noErrors(p)
  })
}

caseTest('ARC-COUNT-ST-01', 'the parent above', 'an archived child in every state changes nothing of its live parent, folded or not: its lights, spinner, count, time, name and place are those without that child; it is never read cold, nor is one whose row was never drawn', async (c) => {
  const ps = forest([node('p', {}, [node('k'), node('x', GONE, [node('y', GONE)])]), node('o')])
  const hidden = ['x', 'y']
  const p = await page(c, ps.filter((r) => !hidden.some((k) => pid(k) === r.id)), {
    listed: [TREE.main, ...ps.map((r) => r.projectSessionId)], activity: { [sid('p')]: ago(OLD), [sid('k')]: ago(OLD + 1), [sid('o')]: ago(OLD - 1), [sid('x')]: ago(0.1) },
  })
  if (!p) return
  // Its session is feeding the page all along, so that only the record makes the difference.
  await p.status(Object.fromEntries(hidden.map((k) => [sid(k), BUSY])))
  const seen = async () => (await p.rows()).filter((r) => r.archived === null).map(({ nameCut: _cut, icon: _icon, ...r }) => r)
  const folded = await seen()
  assert.deepEqual(folded.map((r) => r.key), [TREE.kind.main, ...keys('o', 'p')], 'precondition: p is folded, the older')
  await p.click(pid('p'), 'twistie')
  const unfolded = await seen()
  await p.deliver(ps)
  assert.deepEqual(await p.order(), keys('o', 'p', 'k', 'x'), 'x is there')
  assert.deepEqual(await seen(), unfolded, 'unfolded')
  await p.click(pid('p'), 'twistie')
  assert.deepEqual(await seen(), folded, 'folded')
  const reads = await p.refreshes()
  assert.deepEqual([reads.includes(sid('k')), ...hidden.map((k) => reads.includes(sid(k)))], [true, false, false], 'cold reads')
  await noErrors(p)
})

caseTest('ARC-FOLD-ST-01', 'triangle and keys', 'an archived Project with archived children, and a live one with none but archived children, start folded with a triangle; triangle, Right and Left fold them as any row and open nothing; an archived row without children has no triangle', async (c) => {
  const ps = forest([node('v', {}, [node('w', GONE)]), node('a', GONE, [node('b', GONE)])])
  const p = await page(c, ps, { activity: Object.fromEntries(['w', 'b'].map((k) => [sid(k), ago(0.1)])) })
  if (!p) return
  assert.deepEqual(await p.order(), keys('v', 'a'))
  for (const [parent, child] of [['v', 'w'], ['a', 'b']]) {
    assert.deepEqual(await foldOf(p, parent), FOLDED, parent)
    await p.click(pid(parent), 'twistie')
    assert.deepEqual([await foldOf(p, parent), await foldOf(p, child)], [UNFOLDED, [null, NONE]], parent + ' by the triangle')
    await p.focus(pid(parent))
    for (const [key, at, fold] of [['left', parent, FOLDED], ['right', parent, UNFOLDED], ['right', child, UNFOLDED], ['left', parent, UNFOLDED]]) {
      await p.key(key)
      assert.deepEqual([await p.activeKey(), await foldOf(p, parent)], [pid(at), fold], parent + ' ' + key)
    }
  }
  await p.key('end')
  await p.key('up')
  assert.equal(await p.activeKey(), pid('b'), 'the last Project, above the row that makes one')
  assert.deepEqual([await p.boardOpens(), await p.current()], [[], TREE.main], 'nothing opened')
  await noErrors(p)
})

for (const [how, hours] of [['by hand', OLD], ['by a recent message', 1]]) {
  caseTest('ARC-FOLD-ST-02', 'unfolded ' + how, 'a row unfolded ' + how + ' folds when its Project is archived with what is below it; unfolded again it stays so over later frames', async (c) => {
    const ps = forest([node('p', {}, [node('k')])])
    const p = await page(c, ps, { activity: { [sid('p')]: ago(OLD), [sid('k')]: ago(hours) } })
    if (!p) return
    if (hours === OLD) await p.click(pid('p'), 'twistie')
    assert.deepEqual(await foldOf(p, 'p'), UNFOLDED, 'precondition')
    const gone = archiving(ps, 'p', 'k')
    await p.deliver(gone)
    assert.deepEqual([await foldOf(p, 'p'), await p.order()], [FOLDED, keys('p')], 'archived')
    await p.click(pid('p'), 'twistie')
    await p.deliver(gone.map((r) => ({ ...r, icon: 'flag' })))
    assert.deepEqual([await foldOf(p, 'p'), await p.order()], [UNFOLDED, keys('p', 'k')], 'a later frame')
  })
}

caseTest('ARC-OPEN-DT-01', 'press, Enter, Space', 'each opens the archived Project\u2019s page on main\u2019s board, at the first level and below, with main or a Project\u2019s session shown: the board service once, main shown, its own session never opened', async (c) => {
  const p = await page(c, forest([node('o'), node('a', GONE, [node('b', GONE)])]), { activity: { [sid('o')]: ago(1) } })
  if (!p) return
  assert.deepEqual(await p.order(), keys('o', 'a'), 'precondition')
  await p.click(pid('a'), 'twistie')
  const asked = []
  for (const from of [TREE.kind.main, pid('o')]) {
    for (const key of ['a', 'b']) {
      for (const how of ['press', 'enter', 'space']) {
        await p.click(from)
        if (how === 'press') await p.click(pid(key)); else { await p.focus(pid(key)); await p.key(how) }
        asked.push(key)
        assert.deepEqual([await p.boardOpens(), await p.current()], [pagesOf(...asked), TREE.main], [how, key, 'from', from].join(' '))
      }
    }
  }
  assert.deepEqual((await p.opens()).filter((id) => [sid('a'), sid('b')].includes(id)), [])
  await noErrors(p)
})

caseTest('ARC-STATE-ST-01', 'archived in place and restored', 'a board frame turns the row of an archived Project, the shown one too (main comes back), into an archived one after its live siblings, in board order there, unmoved by a new message; the restore gives it its place, light, time and read back', async (c) => {
  const ps = forest([node('a'), node('b'), node('c')])
  const p = await page(c, ps, { activity: { [sid('a')]: ago(3), [sid('b')]: ago(2), [sid('c')]: ago(1) }, status: { [sid('a')]: STATUS.unread } })
  if (!p) return
  const state = async () => (await p.rows()).slice(1).map((r) => [r.key, r.archived, r.signal])
  const live = (key, light = null) => [pid(key), null, light]
  const gone = (key) => [pid(key), '', null]
  assert.deepEqual(await state(), [live('c'), live('b'), live('a', TREE.signal.done)], 'precondition')
  await p.click(pid('c'))
  await p.deliver(archiving(ps, 'c'))
  assert.deepEqual([await state(), await p.current()], [[live('b'), live('a', TREE.signal.done), gone('c')], TREE.main], 'the shown one')
  await p.deliver(archiving(ps, 'a', 'c'))
  await p.activity({ [sid('c')]: ago(0.01) })
  assert.deepEqual(await state(), [live('b'), gone('a'), gone('c')], 'a too, then a message in c')
  await p.deliver(ps)
  assert.deepEqual(await state(), [live('c'), live('b'), live('a', TREE.signal.done)], 'restored')
  assert.ok((await p.row(pid('c'))).time?.text, 'its time')
  assert.equal(await p.current(), TREE.main, 'the restore opens nothing')
  await noErrors(p)
})
caseTest('ARC-STATE-ST-02', 'read when it comes back', 'a Project archived when the page opened is read once restored, and shows the failed reply that its log holds', async (c) => {
  const ps = forest([node('a')])
  const p = await page(c, archiving(ps, 'a'), { stored: { [sid('a')]: { values: { [TREE.failedKey]: true } } } })
  if (!p) return
  assert.equal((await p.refreshes()).includes(sid('a')), false, 'archived')
  await p.deliver(ps)
  await p.settle()
  assert.deepEqual([(await p.refreshes()).filter((id) => id === sid('a')).length, (await p.row(pid('a'))).signal], [1, TREE.signal.error])
})

caseTest('ARC-RAIL-EP-01', 'the rail', 'the rail shows main and the first-level live Projects alone, one below an archived Project among them; no archived one, nor a badge for it on its parent', async (c) => {
  const ps = forest([node('a', GONE, [node('al')]), node('l', {}, [node('x', GONE)])])
  const p = await page(c, ps, { collapsed: true, activity: { [sid('l')]: ago(1), [sid('al')]: ago(2) }, status: { [sid('a')]: BUSY, [sid('x')]: BUSY } })
  if (!p) return
  assert.deepEqual((await p.rows()).map((r) => [r.key, r.badge]), [[TREE.kind.main, null], ...keys('l', 'al').map((k) => [k, null])])
  await noErrors(p)
})

caseTest('ARC-DIM-EP-01', 'light and dark', 'an archived row\u2019s name takes var(--dsw-alias-label-tertiary) and its icon half opacity, with a coloured tile or without; a live row keeps both; the page\u2019s own rules for the hook say so', async (c) => {
  const p = await page(c, forest([node('l'), node('a', GONE), node('t', { ...GONE, iconColor: 'violet' })]))
  if (!p) return
  assert.deepEqual(await p.order(), keys('l', 'a', 't'), 'precondition')
  for (const dark of [false, true]) {
    await p.call('darkTheme', dark)
    const ink = await p.call('colour', 'var(--dsw-alias-label-tertiary)')
    const live = await p.call('dimming', pid('l'))
    assert.deepEqual([sameColour(live.name, ink), live.icon], [false, 1], 'live, dark ' + dark)
    for (const key of ['a', 't']) {
      const { name, icon } = await p.call('dimming', pid(key))
      assert.ok(sameColour(name, ink), key + ': ' + name + ', expected ' + ink)
      assert.ok(Math.abs(icon - 0.5) < 0.01, key + ' icon opacity ' + icon)
    }
  }
  const rules = (await p.call('rules')).filter(({ selector }) => selector.includes(TREE.hooks.archived)).map(({ text }) => text)
  for (const part of [/color:\s*var\(--dsw-alias-label-tertiary\)/, /opacity:\s*0?\.5/]) assert.ok(rules.some((text) => part.test(text)), String(part) + ' in ' + JSON.stringify(rules))
})
