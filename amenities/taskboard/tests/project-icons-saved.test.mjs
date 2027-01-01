// The drawn icons the owner keeps (docs/project-icon.md "Saved icons" and the tool's `name`, `redraw` and `for`; the owner, 2026-12-31):
// the real board row over ./project-icons/world.mjs, seen through the tool's answers, the owner's routes, the page frame and the board
// file. Written from the contract alone. Techniques: EP over who draws and whom for, BVA on the 24 icons and the 40 characters, DT over
// `for`, ST over an icon's life (drawn, redrawn, removed, worn) and over a board from before the list.
import assert from 'node:assert/strict'
import test from 'node:test'
import { indexWorld } from './tb2a/world.mjs'
import { settle, until } from './ps1-worker/world.mjs'
import { storedBoard } from './script-watch/world.mjs'
import { ICONS, P, accepted, boardOf, drawingOf, filedWorld, iconWorld, json, keptOf, mainIconOf, refusedStill, svgOf } from './project-icons/world.mjs'

const { code: CODE, route: ROUTE, max: MAX } = ICONS
const ids = (w) => w.icons().map((icon) => icon.id)
const names = (w) => w.icons().map((icon) => icon.name ?? null)
const drawings = (w) => w.icons().map((icon) => icon.drawnIcon)
/** A board that keeps the drawings 1 to `count`. */
const keeping = (count, more = {}) => boardOf({ icons: Array.from({ length: count }, (_, i) => keptOf(i + 1)), ...more })
/** Who draws: [label, the call's extra arguments, whose session]. */
const DRAWERS = Object.freeze([['main for itself', {}, P.default], ['main for a Project', { for: 'project' }, P.default], ['a Project session', {}, P.own]])

test('ICON-SAVED-ST-01 every accepted drawing of any session joins one list, oldest first: `ic_` ids that the answers name, a name only where one was given, the canonical drawing; each one reaches the page frame', async (t) => {
  const w = await iconWorld(t)
  assert.deepEqual(w.icons(), [], 'a new board keeps none')
  const calls = [[{ svg: svgOf(1), name: 'fbtest fish' }, P.default], [{ svg: svgOf(2), color: 'mint' }, P.own], [{ svg: svgOf(3), name: 'fbtest garden', for: 'project' }, P.default], [{ svg: svgOf(4), name: ' fbtest pot ' }, P.sib]]
  const made = []
  for (const [i, [args, who]] of calls.entries()) {
    const shown = w.published.count
    made.push((await w.drawn(args, who)).id)
    assert.equal(w.icons().length, i + 1, 'joined: ' + json(w.icons()))
    assert.ok(w.published.count > shown, 'a frame is published')
  }
  for (const id of made) assert.match(id, ICONS.id)
  assert.equal(new Set(made).size, made.length, 'ids of their own')
  assert.deepEqual(w.icons(), [
    { id: made[0], name: 'fbtest fish', drawnIcon: drawingOf(1) }, { id: made[1], drawnIcon: drawingOf(2) },
    { id: made[2], name: 'fbtest garden', drawnIcon: drawingOf(3) }, { id: made[3], name: 'fbtest pot', drawnIcon: drawingOf(4) },
  ])
  assert.deepEqual(w.doc().icons, w.icons(), 'the list on the board')
})

test('ICON-SAVED-EP-01 one that is there already is not saved twice, whoever draws it and however its text is written; the answer names the kept one', async (t) => {
  const w = await iconWorld(t)
  const { id } = await w.drawn({ svg: svgOf(1), name: 'fbtest first' })
  await w.drawn({ svg: svgOf(2) }, P.own)
  const kept = json(w.icons())
  const written = { 'the same text': svgOf(1), 'its paint spelled out': svgOf(1, ' fill="currentColor" stroke="none"'), 'other spaces and numbers': svgOf(1).replace('cx="12"', ' cx="1.2e1" ').replace('/>', ' />') }
  for (const [who, extra, caller] of DRAWERS) for (const [how, svg] of Object.entries(written)) {
    assert.equal((await w.drawn({ svg, ...extra }, caller)).id, id, who + ', ' + how)
    assert.equal(json(w.icons()), kept, who + ', ' + how + ': the list')
  }
})

test('ICON-SAVED-BVA-01 the 24th is kept, the 25th is refused icons_full with a hint how the owner makes room, for each caller, and changes nothing; what needs no room still works', async (t) => {
  const look = mainIconOf({ saved: { icon: 'rocket', color: 'blue' } })
  const w = await iconWorld(t, { doc: keeping(MAX - 1), look })
  await w.drawn({ svg: svgOf(MAX) })
  assert.equal(w.icons().length, MAX, 'the 24th')
  for (const [who, extra, caller] of DRAWERS) for (const [what, args] of [['a new drawing', {}], ['one in the place of an icon that is not kept', { redraw: 'ic_fbtest_gone' }]]) {
    const before = w.still()
    const out = await w.draw({ svg: svgOf(100), ...args, ...extra }, caller)
    refusedStill(w, before, out, CODE.full, undefined, who + ', ' + what)
    assert.match(out.hint, /\bowner\b[^]*\bremove\b|\bremove\b[^]*\bowner\b/i, who + ': ' + out.hint)
  }
  // No room is needed for one that is kept, for a redraw of one, or to take main's drawing off.
  await w.drawn({ svg: svgOf(3) }, P.own)
  await w.drawn({ svg: svgOf(101), redraw: ids(w)[4] })
  await w.drawn({ svg: null })
  assert.equal(w.icons().length, MAX)
  // The owner makes room for one.
  accepted(await w.page(ROUTE.remove, { id: ids(w)[0] }))
  const { id } = await w.drawn({ svg: svgOf(100), for: 'project' })
  assert.deepEqual([w.icons().length, ids(w).at(-1)], [MAX, id], 'the new one comes last')
  assert.equal((await w.draw({ svg: svgOf(102) })).code, CODE.full, 'full again')
})

test('ICON-SAVED-ST-02 redraw of a kept icon: the same id, the same place and, without a new name, the same name; whoever wears it keeps its own copy', async (t) => {
  const w = await iconWorld(t, { doc: boardOf({ icons: [keptOf(1), keptOf(2, 'fbtest named'), keptOf(3)] }) })
  const [first, second, third] = ids(w)
  accepted(await w.edit(P.sib, { icon: second }))
  const steps = [
    ['no name', second, {}, 11, 'fbtest named'], ['a new name', second, { name: 'fbtest renamed' }, 12, 'fbtest renamed'], ['a name that shows nothing', second, { name: ' \u200B ' }, 13, 'fbtest renamed'],
    ['no name for one without', first, {}, 14, null], ['a first name for it', first, { name: 'fbtest late' }, 15, 'fbtest late'],
  ]
  for (const [i, [what, id, args, n, name]] of steps.entries()) {
    const [, extra, caller] = DRAWERS[i % DRAWERS.length]
    assert.equal((await w.drawn({ svg: svgOf(n), redraw: id, ...args, ...extra }, caller)).id, id, what)
    assert.deepEqual(ids(w), [first, second, third], what + ': its place')
    const icon = w.icons().find((x) => x.id === id)
    assert.deepEqual([icon.drawnIcon, icon.name ?? null], [drawingOf(n), name], what)
  }
  assert.deepEqual(w.worn(P.sib).drawnIcon, drawingOf(2), 'the Project that wears it')
})

test('ICON-SAVED-ST-03 redraw of an icon that is not kept (any more) saves the drawing anew, last and under an id of its own', async (t) => {
  const w = await iconWorld(t, { doc: keeping(3) })
  const gone = ids(w)[1]
  accepted(await w.page(ROUTE.remove, { id: gone }))
  const rest = ids(w)
  for (const [i, redraw] of [gone, 'ic_fbtest_never', 'fbtest no id at all', ''].entries()) {
    const { id } = await w.drawn({ svg: svgOf(20 + i), redraw })
    assert.match(id, ICONS.id)
    assert.ok(id !== redraw && !rest.includes(id), json(redraw) + ' -> ' + id)
    rest.push(id)
    assert.deepEqual([ids(w), drawings(w).at(-1)], [rest, drawingOf(20 + i)], json(redraw))
  }
})

test('ICON-SAVED-DT-01 redraw of an icon that is not kept, with a drawing that is: it is there already, so it is not saved twice', async (t) => {
  const w = await iconWorld(t, { doc: keeping(3) })
  const kept = json(w.icons())
  const out = await w.drawn({ svg: svgOf(2), redraw: 'ic_fbtest_gone' })
  assert.equal(json(w.icons()), kept, 'the list')
  assert.equal(out.id, keptOf(2).id, 'the answer names the kept one')
})

test('ICON-SAVED-BVA-02 a name of up to 40 characters is kept whole, a longer one is shortened and not refused, one that shows nothing is none; no text is a name', async (t) => {
  const w = await iconWorld(t)
  let n = 0
  const named = async (name) => { n += 1; await w.drawn({ svg: svgOf(n), name, ...DRAWERS[n % DRAWERS.length][1] }); return w.icons().at(-1) }
  const text = 'fbtest a caption that goes on and on for quite some length'
  for (const name of ['x', text.slice(0, ICONS.nameChars - 1), text.slice(0, ICONS.nameChars), '画的图标', '\u{1F431}'.repeat(ICONS.nameChars)]) assert.equal((await named(name)).name, name, json(name))
  for (const name of [text.slice(0, ICONS.nameChars + 1), text, '\u{1F431}'.repeat(ICONS.nameChars + 1), '画'.repeat(1000)]) {
    const { name: kept } = await named(name)
    assert.ok([...kept].length <= ICONS.nameChars && [...kept].length >= ICONS.nameChars - 1, json(kept) + ' has ' + [...kept].length)
    assert.ok(name.startsWith([...kept].slice(0, ICONS.nameChars - 1).join('').trimEnd()) && kept.isWellFormed(), 'its beginning: ' + json(kept))
  }
  for (const name of ['', '   ', '\n\t', '\u200B', '\u2060\u200E ']) assert.equal(Object.hasOwn(await named(name), 'name'), false, json(name) + ' is no name')
  const bad = [null, 7, true, ['fbtest'], { name: 'fbtest' }]
  for (const field of ['name', 'redraw']) for (const value of bad) for (const [who, , caller] of DRAWERS.toSpliced(1, 1)) {
    const before = w.still()
    // Checked before the SVG, which is refused for itself otherwise.
    refusedStill(w, before, await w.draw({ svg: '<svg/>', [field]: value }, caller), CODE.input, field, who + ', ' + field + ' ' + json(value))
  }
})

// The characters that make a Project's name show nothing (project-name-unseen NAME-UNSEEN-EP-03).
test('ICON-SAVED-EP-02 a name that is only a filler, a blank braille pattern, a soft hyphen or a lone combining mark shows nothing, so it is none', async (t) => {
  const w = await iconWorld(t)
  const seen = {}
  for (const [i, name] of ['\u3164', '\u3164\u3164', '\uFFA0', '\u2800', '\u00AD', '\u0301'].entries()) {
    await w.drawn({ svg: svgOf(i + 1), name })
    if (Object.hasOwn(w.icons().at(-1), 'name')) seen['U+' + name.codePointAt(0).toString(16).toUpperCase() + ' x' + name.length] = w.icons().at(-1).name
  }
  assert.deepEqual(Object.keys(seen), [], 'kept as names')
})

test('ICON-SAVED-DT-02 `for`: fishball is the default and main\'s own; project only keeps the drawing, takes no colour and no svg null; any other value, and `for` from a Project session, is invalid-input on it, before the SVG', async (t) => {
  const w = await iconWorld(t, { look: mainIconOf({ saved: { icon: 'flag', color: 'leaf' } }) })
  const own = await w.drawn({ svg: svgOf(1), for: 'fishball', color: 'amber' })
  assert.deepEqual([own.projectId, own.revision, own.color, w.worn().drawnIcon], [P.default, 1, 'amber', drawingOf(1)], 'fishball: ' + json(own))
  // Kept only: main's record, core's look and every Project stay as they are.
  const [projects, sets, chosen] = [json(w.doc().projects), w.look.sets.length, w.look.chosen.length]
  const { id, ...rest } = await w.drawn({ svg: svgOf(2), for: 'project', name: 'fbtest kept' })
  assert.deepEqual([Object.keys(rest).sort(), typeof rest.next, rest.next.trim() !== ''], [['next', 'ok'], 'string', true], 'the answer: ' + json(rest))
  assert.deepEqual(w.icons().at(-1), { id, name: 'fbtest kept', drawnIcon: drawingOf(2) })
  assert.deepEqual([json(w.doc().projects), w.look.sets.length, w.look.chosen.length], [projects, sets, chosen], 'nobody wears it')
  const rows = [
    ...[...ICONS.modelColors, 'red', null].map((color) => [{ svg: svgOf(3), for: 'project', color }, CODE.color, 'color', P.default]),
    [{ svg: null, for: 'project' }, CODE.input, 'for', P.default],
    ...['Fishball', 'PROJECT', '', ' project', P.own, null, 1, true, ['project']].map((value) => [{ svg: '<svg/>', for: value }, CODE.input, 'for', P.default]),
    ...['project', 'fishball', '', null].map((value) => [{ svg: '<svg/>', for: value }, CODE.input, 'for', P.own]),
  ]
  for (const [args, code, field, caller] of rows) refusedStill(w, w.still(), await w.draw(args, caller), code, field, json([caller, args]))
})

test('ICON-SAVED-ST-04 the owner removes one: off the choices for good, an unknown id changes nothing, main and the Project that wear it keep it', async (t) => {
  const w = await iconWorld(t)
  const { id } = await w.drawn({ svg: svgOf(1) })
  await w.drawn({ svg: svgOf(2) }, P.sib)
  accepted(await w.edit(P.own, { icon: id }))
  const worn = [w.worn(), w.worn(P.own)]
  const shown = w.published.count
  const out = await w.page(ROUTE.remove, { id })
  assert.deepEqual(out, { status: ICONS.status.ok, ok: true, revision: w.doc().revision })
  assert.deepEqual([ids(w).includes(id), w.icons().length, w.published.count > shown], [false, 1, true])
  assert.deepEqual([w.worn(), w.worn(P.own)], worn, 'each wears its own copy')
  for (const unknown of [id, 'ic_fbtest_never', P.own]) {
    const before = w.still()
    assert.deepEqual(await w.page(ROUTE.remove, { id: unknown }), { status: ICONS.status.ok, ok: true, revision: w.doc().revision }, unknown)
    assert.deepEqual(w.still(), before, unknown)
  }
  for (const [body, field] of [[{}, 'id'], [{ id: '' }, 'id'], [{ id: null }, 'id'], [{ id: 4 }, 'id'], [{ id, all: true }, 'all']]) refusedStill(w, w.still(), await w.page(ROUTE.remove, body), CODE.input, field, json(body))
  // Drawn once more it is a new one.
  const again = await w.drawn({ svg: svgOf(1) })
  assert.deepEqual([again.id !== id, ids(w).at(-1)], [true, again.id])
})

test('ICON-SAVED-ST-05 icon/wear gives main a copy: the drawing alone, one revision on, core\'s choice untouched; an unknown id is not-found', async (t) => {
  const w = await iconWorld(t, { doc: boardOf({ icons: [keptOf(1), keptOf(2)] }), look: mainIconOf({ saved: { icon: 'book', color: 'slate' } }) })
  const [first, second] = ids(w)
  for (const [i, id] of [first, second].entries()) {
    const out = await w.page(ROUTE.wear, { id })
    assert.deepEqual(out, { status: ICONS.status.ok, ok: true, revision: w.doc().revision })
    assert.deepEqual([w.worn().drawnIcon, w.worn().iconRevision], [drawingOf(i + 1), i + 1])
    assert.deepEqual(w.look.sets.at(-1), { drawnIcon: drawingOf(i + 1), iconColor: null, iconRevision: i + 1 }, 'core is given it')
  }
  assert.deepEqual([w.look.chosen, w.look.saved], [[], { icon: 'book', color: 'slate' }], 'the settings card saves the choice itself')
  assert.deepEqual(ids(w), [first, second], 'the list')
  accepted(await w.page(ROUTE.remove, { id: second }))
  assert.deepEqual(w.worn().drawnIcon, drawingOf(2), 'main keeps its copy')
  for (const id of [second, 'ic_fbtest_never']) {
    const before = w.still()
    const out = await w.page(ROUTE.wear, { id })
    assert.deepEqual([out.status, out.ok, out.code], [ICONS.status.notFound, false, CODE.notFound], json(out))
    assert.deepEqual(w.still(), before)
  }
})

// ------------------------------------------------------------------------------- a board from before the list
const LEGACY_MAIN = Object.freeze({ main: { drawnIcon: drawingOf(1), iconColor: 'mint', iconRevision: 4 }, own: { drawnIcon: drawingOf(2), iconRevision: 1 } })
/** [what the first change is, how, the drawings kept after it]. */
const FIRST_CHANGES = Object.freeze([
  ['main draws another', (w) => w.drawn({ svg: svgOf(3) }), [1, 3]],
  ['main draws one for a Project', (w) => w.drawn({ svg: svgOf(3), for: 'project' }), [1, 3]],
  ['a Project session draws', (w) => w.drawn({ svg: svgOf(3) }, P.own), [1, 3]],
  ['main draws the same again', (w) => w.drawn({ svg: svgOf(1) }), [1]],
  ['main redraws it', (w) => w.drawn({ svg: svgOf(3), redraw: ids(w)[0] }), [3]],
  ['the owner removes it', (w) => w.page(ROUTE.remove, { id: ids(w)[0] }), []],
  // "Kept drawings stay kept" and "Every drawing is kept for the owner to pick again" hold for this one too.
  ['main takes it off', (w) => w.drawn({ svg: null }), [1]],
  ['the owner picks a built-in icon for main', (w) => w.page(ROUTE.pick, { projectId: P.default, icon: 'flag' }), [1]],
])
test('ICON-SAVED-ST-06 a board without the list reads as main\'s own drawing alone, and as nothing when main has none; reading writes nothing', async (t) => {
  const w = await filedWorld(t, { doc: boardOf(LEGACY_MAIN) })
  const bytes = w.disk.bytes()
  assert.equal(Object.hasOwn(w.disk.read(), 'icons'), false, 'precondition: no list')
  const [icon, ...others] = w.icons()
  assert.deepEqual([others, icon.drawnIcon, Object.hasOwn(icon, 'name')], [[], drawingOf(1), false], json(w.icons()))
  assert.match(icon.id, ICONS.id)
  assert.equal(w.disk.bytes(), bytes, 'the file')
  assert.deepEqual((await w.restarted()).icons(), [icon], 'the same id at the next start')
  assert.deepEqual((await iconWorld(t, { doc: boardOf({ own: LEGACY_MAIN.own }) })).icons(), [], 'main has none')
})
for (const [what, change, left] of FIRST_CHANGES) {
  test('ICON-SAVED-ST-07 a board from before the list, ' + what + ': the first change writes the list out', async (t) => {
    const w = await filedWorld(t, { doc: boardOf(LEGACY_MAIN) })
    const [{ id }] = w.icons()
    accepted(await change(w))
    const expected = left.map(drawingOf)
    assert.deepEqual(drawings(w), expected, 'the choices')
    if (left[0] === 1 || left[0] === 3) assert.equal(ids(w)[0], id, 'main\'s own keeps the id it was offered under')
    assert.deepEqual(drawings(await w.restarted()), expected, 'after a restart')
  })
}

// ------------------------------------------------------------------------------- the board file
test('ICON-SAVED-PER-01 the list, its order, names and ids are read back from the board file, and the icons go on from there', async (t) => {
  const w = await filedWorld(t)
  await w.drawn({ svg: svgOf(1), name: 'fbtest 鱼' })
  await w.drawn({ svg: svgOf(2) }, P.own)
  await w.drawn({ svg: svgOf(3), for: 'project' })
  accepted(await w.page(ROUTE.remove, { id: ids(w)[1] }))
  const [kept, worn] = [w.icons(), [w.worn(), w.worn(P.own)]]
  const next = await w.restarted()
  assert.deepEqual([next.icons(), [next.worn(), next.worn(P.own)]], [kept, worn])
  assert.deepEqual(names(next), ['fbtest 鱼', null])
  assert.equal((await next.drawn({ svg: svgOf(3) }, P.own)).id, kept[1].id, 'known again')
  accepted(await next.page(ROUTE.remove, { id: kept[0].id }))
  accepted(await next.page(ROUTE.remove, { id: kept[1].id }))
  assert.deepEqual((await w.restarted()).icons(), [], 'an emptied list stays empty, though main has a drawing')
})

test('ICON-SAVED-PER-02 a drawing whose write fails is write_failed: not kept, not worn, core\'s choice untouched', async (t) => {
  const w = await filedWorld(t, { doc: keeping(1), look: mainIconOf({ saved: { icon: 'rocket', color: 'blue' } }) })
  const before = json([w.icons(), w.worn(), w.look.chosen])
  const bytes = w.disk.bytes()
  w.disk.refuse = () => true
  for (const [who, extra, caller] of DRAWERS) assert.deepEqual(await w.draw({ svg: svgOf(2), ...extra }, caller), { ok: false, code: 'write_failed' }, who)
  assert.deepEqual([json([w.icons(), w.worn(), w.look.chosen]), w.disk.bytes() === bytes], [before, true])
  // The board writes nothing more after a failed write until it starts again.
  w.disk.refuse = () => false
  const next = await w.restarted()
  await next.drawn({ svg: svgOf(2) })
  assert.equal(next.icons().length, 2, 'the next start works')
})

/** Lists no board writes: [label, `icons`]. */
const BROKEN = Object.freeze([
  ['no list', {}], ['null', null], ['an entry that is none', [null]], ['no id', [{ drawnIcon: drawingOf(1) }]], ['a blank id', [{ ...keptOf(1), id: ' ' }]],
  ['one id twice', [keptOf(1), { ...keptOf(2), id: keptOf(1).id }]], ['a name that is no text', [{ ...keptOf(1), name: 7 }]], ['no drawing', [{ id: 'ic_fbtest_1' }]],
  ['a script for a shape', [{ ...keptOf(1), drawnIcon: { viewBox: [0, 0, 24, 24], shapes: [{ tag: 'script', attrs: { fill: 'none', stroke: 'none' } }] } }]],
  ['a handler on a shape', [{ ...keptOf(1), drawnIcon: { viewBox: [0, 0, 24, 24], shapes: [{ tag: 'circle', attrs: { ...drawingOf(1).shapes[0].attrs, onclick: 'alert(1)' } }] } }]],
])
// The contract does not name this case; a hand-changed board is refused whole, as for a broken drawing of a Project (ICON-FOR-01).
test('ICON-SAVED-PER-03 a board file with a broken list is not taken in: the board is unavailable, nothing of the list reaches the page and the file stays as it is', async (t) => {
  for (const [label, icons] of BROKEN) {
    const disk = storedBoard(t, boardOf({ icons }))
    const bytes = disk.bytes()
    const w = await indexWorld(t, { disk, attaches: false })
    await until(() => w.warnings.length > 0 || w.state.mainSetups.length > 0, label + ': the start ended')
    await settle(12)
    const route = '/api/fishball-taskboard/board'
    const response = await w.state.routes.get('GET ' + route)(new Request('http://localhost' + route))
    const { code } = await response.json()
    assert.deepEqual([response.status, code, w.state.mainSetups.length, disk.bytes() === bytes], [503, 'board-unavailable', 0, true], label)
    w.stopRow()
  }
  const w = await filedWorld(t, { doc: keeping(MAX) })
  assert.equal(w.icons().length, MAX, 'control: a whole list of 24')
})

test('ICON-SAVED-EP-03 no session reads the list off its board: main\'s and a Project session\'s taskboard_read carry no drawing', async (t) => {
  const w = await iconWorld(t, { doc: keeping(2) })
  for (const manager of [P.default, P.own]) assert.equal(json(accepted(await w.manage(manager, 'taskboard_read', {}))).includes(keptOf(1).id), false, manager)
})
