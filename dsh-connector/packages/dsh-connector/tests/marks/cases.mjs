/**
 * The marks part (DESIGN.md §28 "Hand over" row; the user's decisions of 2026-11-20): Hand over / Take back, "Managed
 * by <agent>" and the managed row mark are dsh-agent-connector's browser half (R1), the look is neutral (R3), the hooks
 * and names are the connector's (R4), nothing draws or errs without the connector's UI backend (R5), and a page opens
 * one snapshot stream (R6). Expected outcomes come from those requirements and the names the lead confirmed.
 *
 * Cases (technique → rows):
 * | Id | Technique | Rows |
 * |---|---|---|
 * | MARKS-DT-01 rules 2, 4 | Decision table | UI backend present or absent → marks entries or none; no page error |
 * | MARKS-EP-01 ids | EP (slot) | header.actions, header.utilities, row menu → dsh-connector-hand-over; shell.overlay → dsh-connector-hand-over-notice; row leading / trailing → dsh-connector-managed; no fishball-hand-over / fishball-managed |
 * | MARKS-EP-02 owner | EP (package) | the part is the chunk client.marks.js, loaded once |
 * | MARKS-EP-03 en / zh | EP (language) × BVA (targets 1 / 2) | "Hand over to {name}" / "Handover to…" / "Take back" / "Managed by {name}"; 交给 {name} / 交给… / 收回 / 由 {name} 管理; namespace dsh-connector-marks |
 * | MARKS-EP-04 hooks | EP (surface) | header, row menu, row mark, note dialog: every hook is data-dsh-connector-*, every class of the part dshc-* |
 * | MARKS-EP-05 icon idle / running | EP (row state) | the row mark draws the connector's plug (exactly its three strokes in currentColor, no tile); running → dshc-flip; idle → none |
 * | MARKS-EP-06 icon surfaces | EP (surface) | only the row seats draw the plug: header, row menu and overlay draw none |
 * | MARKS-DT-02 row states | Decision table (DSH row state → leading seat mounted × running) + ST | idle → one still mark in the leading seat; running → one flipping mark in the trailing seat; subagents running / pending / unviewed → one still mark in the trailing seat; idle → busy → idle moves it, never two or none |
 * | MARKS-ST-01 | State transition | Unmanaged –Hand over→ Managed: mark + Take back –Take back→ Unmanaged |
 * | MARKS-BVA-01 R5 | BVA (backend absent) | no marks entry, no POST, no page error or warning, no error log line |
 * | MARKS-R6 chunk missing | EP (load result) | the marks chunk fails to load → one 'part unavailable' warning, no marks entry |
 * | MARKS-R6 one stream | BVA (mounted surfaces) | every surface mounted → exactly one snapshot stream |
 * | MARKS-MULTI (multi-cases.mjs) | EP, BVA, DT, ST | several agents: each listed by its own key, label and light; the chosen one titles the dialog, is posted and named by the mark; the dialog across a rename, a swap, another going away, the chosen one going away |
 *
 * Level: integration (world.mjs).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { caseName } from 'dsh-connector-test-helpers/cases'
import {
  attrOf, byTag, confirmNote, handOverButtons, manyButtons, mountHeader, mountOverlay, mountRowMark, mountRowMenu, one, online, press, routePathOf, sessionProps,
  subtreeOf, textIn, withAttr, world,
} from './world.mjs'
import { ATTR, CLIENT, FIXTURE, MARKS, PLUG, PRESENCE, SLOT, TAG, TEXT, WAIT } from './constants.mjs'

const S1 = FIXTURE.sessions.s1
const P = FIXTURE
const row = (sdk, id, part, title, fn) => test(caseName(sdk, id, part, title), { timeout: WAIT.testMs }, fn)
const classesOf = (node) => String(node?.props?.className ?? '').split(/\s+/).filter(Boolean)
const nodesOf = (view) => subtreeOf({ props: {}, children: view.tree() }).slice(1).filter((n) => typeof n !== 'string')
const statusHook = (sessionId, running) => (select = (v) => v) => select(new Map([[sessionId, { running, pendingInteraction: undefined, completionUnread: false }]]))
const streamsOf = (page) => page.streams.filter((s) => new URL(s.url).pathname === routePathOf('events'))
const labelOf = (p) => (p.name === null ? TEXT.idLabel(p.id) : p.name)
/** Every surface of the part for S1 (header, row menu) and S2 (managed: header, both row seats). */
async function mountAll(page) {
  const S2 = P.sessions.s2
  const status = (id) => ({ ...sessionProps(id), useSessionStatus: statusHook(id, true) })
  return [
    await mountOverlay(page), await mountHeader(page), await mountRowMenu(page), await mountHeader(page, S2),
    await page.mount(SLOT.rowLeading, sessionProps(S2)), await page.mount(SLOT.rowTrailing, status(S2)),
  ]
}
/** DSH row states as its seats see them (MARKS-DT-02): is the leading seat mounted, does DSH read the session running. */
const ROW_STATES = Object.freeze([
  Object.freeze({ label: 'idle', leading: true, running: false }),
  Object.freeze({ label: 'running', leading: false, running: true }),
  Object.freeze({ label: 'subagents running, own turn ended', leading: false, running: false }),
  Object.freeze({ label: 'pending interaction or finished turn unviewed', leading: false, running: false }),
])
const fullWorld = (t, sdk, page = {}) => world(t, sdk, { principals: [online(P.navigator), [P.nameless, { online: false }]], managed: [[P.sessions.s2, P.navigator]], page })
/** The mark's view box: the icon's plug without the tile around it. */
const MARK_VIEW_BOX = '3 3 18 18'
const drawnIn = (svg) => subtreeOf(svg).slice(1).filter((n) => typeof n !== 'string')
/** The svg is the plain plug: exactly its strokes, nothing else. */
const isPlug = (svg) => JSON.stringify(drawnIn(svg).map((n) => [n.tag, n.props.d])) === JSON.stringify(PLUG.paths.map((d) => [TAG.path, d]))
/** The svg draws the plug's strokes in the text colour, with no fill and no tile. */
function assertPlug(svg, what) {
  assert.ok(isPlug(svg), what + ': not exactly the plug: ' + JSON.stringify(drawnIn(svg).map((n) => [n.tag, n.props.d])))
  assert.deepEqual([svg.props.viewBox, svg.props.fill, svg.props.stroke, svg.props.strokeWidth, svg.props.strokeLinecap, svg.props.strokeLinejoin],
    [MARK_VIEW_BOX, 'none', 'currentColor', PLUG.stroke, PLUG.cap, PLUG.join], what + ': how it is drawn')
}
/** Every marks entry, mounted on its surfaces with a managed session and a target in the props, renders no element. */
async function assertDrawsNothing(page) {
  const views = await mountAll(page)
  const drawn = views.flatMap((v) => v.tree()).filter((n) => typeof n !== 'string')
  assert.deepEqual(drawn.map((n) => n.tag), [], 'the part drew without the UI backend')
}

export function registerMarksCases(sdk) {
  // ---------------------------------------------------------------- DT-01: who draws the marks
  for (const r of PRESENCE) {
    row(sdk, 'MARKS-DT-01', 'rule ' + r.rule, `${r.label} → ${r.marks ? 'the marks part registers' : 'no marks entry'}; no page error`, async (t) => {
      const { page } = await world(t, sdk, { host: { backend: r.backend }, principals: [online(P.navigator)] })
      assert.deepEqual(page.errors, [], 'page errors')
      // R5 says the part draws nothing: an entry may stay registered as long as it renders nothing.
      if (!r.marks) { await assertDrawsNothing(page); return }
      for (const slot of SLOT.connectorSeats) assert.ok(page.marks().some((x) => x.slot === slot), 'no marks entry in ' + slot)
      const header = await mountHeader(page)
      assert.ok(await page.waitFor(() => handOverButtons(header).length > 0), 'no Hand over in the header')
    })
  }

  // ---------------------------------------------------------------- EP-01 / EP-02: ids and owner
  row(sdk, 'MARKS-EP-01', 'ids', 'slot entry ids: dsh-connector-hand-over (header seats, row menu), dsh-connector-hand-over-notice (shell.overlay), dsh-connector-managed (row seats); no fishball-* id', async (t) => {
    const { page } = await fullWorld(t, sdk)
    const ids = (slot) => page.live().filter((x) => x.slot === slot).map((x) => x.id)
    for (const slot of [SLOT.headerActions, SLOT.headerUtilities, SLOT.rowMenu]) assert.ok(ids(slot).includes(MARKS.ids.handOver), slot + ': ' + JSON.stringify(ids(slot)))
    assert.ok(ids(SLOT.overlay).includes(MARKS.ids.notice), 'shell.overlay: ' + JSON.stringify(ids(SLOT.overlay)))
    assert.ok(ids(SLOT.rowLeading).includes(MARKS.ids.managed), 'row leading: ' + JSON.stringify(ids(SLOT.rowLeading)))
    assert.deepEqual(page.live().filter((x) => MARKS.oldIds.includes(x.id)).map((x) => x.slot + '#' + x.id), [], 'old ids')
  })
  row(sdk, 'MARKS-EP-02', 'owner', "the marks part is the connector's chunk client.marks.js, loaded once, and its entries fill the marks' seats (R1)", async (t) => {
    const { page } = await fullWorld(t, sdk)
    assert.equal(page.chunks.filter((file) => file === CLIENT.marksChunk).length, 1, 'loads of ' + CLIENT.marksChunk)
    for (const slot of SLOT.connectorSeats) assert.deepEqual(page.live().filter((x) => x.slot === slot).length, page.marks().filter((x) => x.slot === slot).length, 'another entry in ' + slot)
  })

  // ---------------------------------------------------------------- EP-03: words, en and zh
  for (const lang of TEXT.langs) {
    const W = MARKS.words[lang]
    row(sdk, 'MARKS-EP-03', lang, `${lang}: "${MARKS.fill(W.handOverTo, P.navigator.name)}", "${W.handOverMany}", "${W.takeBack}", "${MARKS.fill(W.managedBy, P.navigator.name)}"; namespace ${MARKS.namespace}`, async (t) => {
      const one1 = await world(t, sdk, { principals: [online(P.navigator)], managed: [[P.sessions.s2, P.navigator]], page: { lang } })
      const single = await mountHeader(one1.page)
      assert.ok(await one1.page.waitFor(() => handOverButtons(single).length > 0), 'no Hand over')
      assert.ok(textIn(handOverButtons(single)[0]).includes(MARKS.fill(W.handOverTo, P.navigator.name)), 'button: ' + textIn(handOverButtons(single)[0]))
      const managed = await mountHeader(one1.page, P.sessions.s2)
      assert.ok(await one1.page.waitFor(() => withAttr(managed.tree(), ATTR.takeBack).length > 0), 'no Take back')
      assert.equal(textIn(withAttr(managed.tree(), ATTR.takeBack)[0]), W.takeBack)
      assert.equal(textIn(withAttr(managed.tree(), ATTR.managedBy)[0]), MARKS.fill(W.managedBy, P.navigator.name))
      const mark = await mountRowMark(one1.page, P.sessions.s2)
      assert.ok(await one1.page.waitFor(() => withAttr(mark.tree(), ATTR.managedRow).length > 0), 'no row mark')
      assert.equal(withAttr(mark.tree(), ATTR.managedRow)[0].props[ATTR.ariaLabel], MARKS.fill(W.managedBy, P.navigator.name))
      const two = await world(t, sdk, { principals: [online(P.navigator), online(P.indexer)], page: { lang } })
      const many = await mountHeader(two.page)
      assert.ok(await two.page.waitFor(() => manyButtons(many).length > 0), 'no several-targets control')
      assert.equal(textIn(manyButtons(many)[0]), W.handOverMany)
      const dicts = one1.page.dictionaries.filter((d) => d.ns === MARKS.namespace)
      assert.ok(dicts.some((d) => Object.values(d.dicts[lang] ?? {}).includes(W.handOverTo)), 'no ' + MARKS.namespace + ' dictionary in ' + lang)
    })
  }

  // ---------------------------------------------------------------- EP-04: hooks and classes
  row(sdk, 'MARKS-EP-04', 'hooks', 'every hook of the header, row menu, row marks and note dialog is data-dsh-connector-*, every class dshc-*; none is data-fishball-* or fb-*', async (t) => {
    const { page } = await fullWorld(t, sdk)
    const views = await mountAll(page)
    assert.ok(await page.waitFor(() => views.some((v) => withAttr(v.tree(), ATTR.handOver).length + withAttr(v.tree(), ATTR.handOverMany).length > 0)), 'no Hand over drawn')
    await press(page, withAttr(views[2].tree(), ATTR.handOver)[0])
    assert.ok(await page.waitFor(() => withAttr(page.tree(), ATTR.confirm).length > 0), 'no note dialog [' + ATTR.confirm + ']')
    const dialog = withAttr(page.tree(), ATTR.role, ATTR.dialog)
    const nodes = views.slice(1).flatMap(nodesOf).concat(dialog.flatMap((d) => subtreeOf(d)).filter((n) => typeof n !== 'string'))
    const old = nodes.flatMap((n) => Object.keys(n.props).filter((k) => k.startsWith(MARKS.oldHookPrefix)))
    assert.deepEqual([...new Set(old)], [], 'old data-fishball-* hooks')
    const own = views.slice(1).flatMap(nodesOf).flatMap((n) => classesOf(n))
    assert.deepEqual([...new Set(own.filter((c) => c.startsWith(MARKS.oldClassPrefix)))], [], 'old fb-* classes')
    assert.ok(own.some((c) => c.startsWith(MARKS.classPrefix)), 'no dshc-* class on the part')
    for (const hook of [ATTR.handOver, ATTR.target, ATTR.online, ATTR.takeBack, ATTR.managedBy, ATTR.managedRow, ATTR.rowState, ATTR.confirm]) {
      assert.ok(nodes.some((n) => n.props[hook] !== undefined), 'no element carries ' + hook)
    }
  })

  // ---------------------------------------------------------------- EP-05 / EP-06: the icon
  for (const running of [false, true]) {
    const state = running ? MARKS.rowState.running : MARKS.rowState.idle
    row(sdk, 'MARKS-EP-05', 'icon ' + state, `a managed row ${state} → its mark draws the connector's plug (three strokes in the text colour, no tile)${running ? ' and flips (dshc-flip)' : ', not flipping'}`, async (t) => {
      const { page } = await world(t, sdk, { principals: [online(P.navigator)], managed: [[S1, P.navigator]] })
      const view = await page.mount(running ? SLOT.rowTrailing : SLOT.rowLeading, { ...sessionProps(S1), useSessionStatus: statusHook(S1, running) })
      assert.ok(await page.waitFor(() => withAttr(view.tree(), ATTR.managedRow, S1).length > 0), 'no row mark')
      const mark = withAttr(view.tree(), ATTR.managedRow, S1)[0]
      assert.equal(attrOf(mark, ATTR.rowState), state, 'row state')
      const svg = one(byTag([mark], TAG.svg), 'svg in the row mark')
      assertPlug(svg, state)
      assert.equal(subtreeOf(mark).some((n) => classesOf(n).includes(MARKS.flip)), running, 'flip class ' + MARKS.flip)
    })
  }
  row(sdk, 'MARKS-EP-06', 'icon surfaces', 'only the row seats draw the plug; header, row menu and overlay draw none', async (t) => {
    const { page } = await fullWorld(t, sdk)
    const views = await mountAll(page)
    assert.ok(await page.waitFor(() => views.some((v) => withAttr(v.tree(), ATTR.managedRow).length > 0)), 'no row mark')
    // A row seat's view is the one holding a managed row mark; every other surface must draw no plug.
    const isRowSeat = (v) => withAttr(v.tree(), ATTR.managedRow).length > 0
    const plugIn = (list) => list.flatMap((v) => byTag(v.tree(), TAG.svg)).filter(isPlug)
    assert.equal(plugIn(views.filter((v) => !isRowSeat(v))).length, 0, 'a header, menu or overlay surface draws the plug')
    assert.ok(plugIn(views.filter(isRowSeat)).length > 0, 'no row seat draws the plug')
  })

  // ---------------------------------------------------------------- DT-02: one mark per managed row, whatever DSH's row state
  // DSH's seat rule (dsh-client-ui-workspace slots.d.ts / Rows.tsx): the leading seat is mounted only
  // while the row's primary state is idle; any other state (running, subagents running, a pending
  // interaction, a finished turn not yet viewed) puts DSH's own dot there. The trailing seat is
  // mounted in every state. The user's bug (2026-11-21): a managed session whose own turn had ended
  // while its subagents still ran showed no mark at all.
  for (const r of ROW_STATES) {
    row(sdk, 'MARKS-DT-02', r.label, `a managed row ${r.label} (leading seat ${r.leading ? 'mounted' : 'replaced by DSH\'s dot'}, session running: ${r.running}) → exactly one mark, ${r.leading ? 'in the leading seat' : 'in the trailing seat'}, flipping: ${r.running}`, async (t) => {
      const { page } = await world(t, sdk, { principals: [online(P.navigator)], managed: [[S1, P.navigator]] })
      const props = { ...sessionProps(S1), useSessionStatus: statusHook(S1, r.running) }
      const trailing = await page.mount(SLOT.rowTrailing, props)
      const lead = r.leading ? await page.mount(SLOT.rowLeading, props) : undefined
      const marks = () => [lead, trailing].filter(Boolean).flatMap((v) => withAttr(v.tree(), ATTR.managedRow, S1))
      assert.ok(await page.waitFor(() => marks().length > 0), 'no mark on the managed row')
      assert.equal(marks().length, 1, 'marks on the row: ' + marks().length)
      const holder = r.leading ? lead : trailing
      assert.equal(withAttr(holder.tree(), ATTR.managedRow, S1).length, 1, 'the mark is not in the ' + (r.leading ? 'leading' : 'trailing') + ' seat')
      assert.equal(subtreeOf(marks()[0]).some((n) => classesOf(n).includes(MARKS.flip)), r.running, 'flip class ' + MARKS.flip)
    })
  }
  row(sdk, 'MARKS-DT-02', 'idle → busy → idle', 'the row turns busy (DSH unmounts the leading seat) and idle again → the one mark moves to the trailing seat and back; never two, never none', async (t) => {
    const { page } = await world(t, sdk, { principals: [online(P.navigator)], managed: [[S1, P.navigator]] })
    const props = { ...sessionProps(S1), useSessionStatus: statusHook(S1, false) }
    const trailing = await page.mount(SLOT.rowTrailing, props)
    const count = (v) => withAttr(v.tree(), ATTR.managedRow, S1).length
    let lead = await page.mount(SLOT.rowLeading, props)
    assert.ok(await page.waitFor(() => count(lead) === 1 && count(trailing) === 0), 'idle: not one mark in the leading seat')
    await lead.unmount()
    assert.ok(await page.waitFor(() => count(trailing) === 1), 'busy: no mark in the trailing seat')
    lead = await page.mount(SLOT.rowLeading, props)
    assert.ok(await page.waitFor(() => count(lead) === 1 && count(trailing) === 0), 'idle again: not one mark in the leading seat')
  })

  // ---------------------------------------------------------------- ST-01: the whole flow
  row(sdk, 'MARKS-ST-01', 'connector only', 'only the connector: Unmanaged –Hand over→ Managed (row mark, Managed by, Take back) –Take back→ Unmanaged (R1)', async (t) => {
    const { w, page } = await world(t, sdk, { principals: [online(P.navigator)] })
    await mountOverlay(page)
    const header = await mountHeader(page)
    const mark = await mountRowMark(page)
    assert.ok(await page.waitFor(() => handOverButtons(header).length > 0), 'no Hand over')
    await press(page, handOverButtons(header)[0])
    await confirmNote(page, P.note)
    assert.ok(await page.waitFor(() => withAttr(header.tree(), ATTR.takeBack).length > 0), 'no Take back after Hand over')
    assert.deepEqual(w.handover.calls.handOver, [[S1, P.navigator.key, P.note]])
    assert.ok(textIn(withAttr(header.tree(), ATTR.managedBy)[0]).includes(labelOf(P.navigator)))
    assert.ok(await page.waitFor(() => withAttr(mark.tree(), ATTR.managedRow, S1).length > 0), 'no row mark')
    await press(page, withAttr(header.tree(), ATTR.takeBack)[0])
    assert.ok(await page.waitFor(() => handOverButtons(header).length > 0 && withAttr(mark.tree(), ATTR.managedRow).length === 0), 'not unmanaged after Take back')
    assert.deepEqual(w.handover.calls.takeBack, [[S1]])
  })

  // ---------------------------------------------------------------- BVA-01: R5, no UI backend
  row(sdk, 'MARKS-BVA-01', 'connector only', 'no connector UI backend → the part registers nothing, POSTs nothing, logs no error (R5)', async (t) => {
    const { page } = await world(t, sdk, { host: { backend: false } })
    await assertDrawsNothing(page)
    assert.deepEqual(page.requests.filter((r) => r.method === 'POST'), [], 'POSTs')
    assert.deepEqual(page.errors, [], 'page console errors')
    assert.deepEqual(page.logs.filter((l) => l.type === MARKS.errorType || l.type === MARKS.warnType), [], 'page warnings and error log lines')
  })

  // ---------------------------------------------------------------- R6: a failed chunk, and one stream
  row(sdk, 'MARKS-R6', 'chunk missing', "the marks chunk fails to load → the connector logs exactly one 'part unavailable' warning and no marks entry is registered", async (t) => {
    const { page } = await world(t, sdk, { principals: [online(P.navigator)], page: { failChunks: [CLIENT.marksChunk] } })
    assert.deepEqual(page.marks(), [], 'marks entries without their chunk')
    const warns = page.logsWith(MARKS.warnType, MARKS.unavailable)
    assert.equal(warns.length, 1, "'part unavailable' warnings: " + JSON.stringify(warns))
    assert.deepEqual(page.logs.filter((l) => l.type === MARKS.errorType), [], 'error log lines')
  })
  row(sdk, 'MARKS-R6', 'one stream (connector only)', 'overlay, header, row mark and row menu mounted → exactly one snapshot stream', async (t) => {
    const { page } = await fullWorld(t, sdk)
    await mountAll(page)
    assert.ok(await page.waitFor(() => streamsOf(page).some((s) => s.readyState === 1)), 'no open snapshot stream')
    assert.equal(streamsOf(page).length, 1, 'snapshot streams opened: ' + streamsOf(page).length)
  })
}
