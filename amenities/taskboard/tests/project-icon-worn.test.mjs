// What main draws for itself is worn at once (docs/project-icon.md "Worn at once", core contracts/README.md "Main identity"; the owner,
// 2026-12-31): the real board row over ./project-icons/world.mjs, whose core answers `mainIcon.choice` and saves `mainIcon.choose`. Seen:
// core's choice, the drawing main has on the board and the tool's answers. Written from the contract alone. Techniques: ST over drawn,
// drawn again, redrawn and taken off step by step; DT over whom an act is for; EP over what core can do.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ICONS, LOOK, P, accepted, boardOf, drawingOf, filedWorld, iconWorld, json, keptOf, mainIconOf, svgOf } from './project-icons/world.mjs'

const { drawing: DRAWING } = LOOK
const { route: ROUTE } = ICONS
const ROCKET = Object.freeze({ icon: 'rocket', color: '#123abc' })
/** What main wears: core's choice, and its drawing on the board. */
const wears = (w) => [w.look.member.choice(), w.worn().drawnIcon]
const assertWears = (w, choice, n, label) => assert.deepEqual(wears(w), [choice, n === null ? null : drawingOf(n)], label)
/** `saved` null: an owner who never saved a choice. */
const world = (t, saved = ROCKET, more = {}) => iconWorld(t, { look: mainIconOf({ saved: saved ?? undefined }), ...more })

test('ICON-WORN-ST-01 the first drawing: stored, then core is asked once to save the drawing as the choice, with the colour in force and the icon worn until then as `before`; the drawing\'s own colour is not the theme', async (t) => {
  const w = await world(t)
  let stored
  w.look.onChoose = () => { stored = w.project().drawnIcon }
  const out = await w.drawn({ svg: svgOf(1), color: 'mint' })
  assert.deepEqual(w.look.chosen, [{ icon: DRAWING, color: ROCKET.color, before: ROCKET.icon }])
  assert.deepEqual(stored, drawingOf(1), 'after it was stored')
  assertWears(w, { icon: DRAWING, color: ROCKET.color, before: ROCKET.icon }, 1, 'worn')
  assert.deepEqual([out.id, out.projectId, out.revision, out.color, Object.hasOwn(out, 'next')], [w.icons()[0].id, P.default, 1, 'mint', false], json(out))
})

test('ICON-WORN-EP-01 the choice in force is what counts, saved or not: an owner who never saved one goes from the fish to the drawing, each preset is remembered', async (t) => {
  const fresh = await world(t, null)
  assert.deepEqual(fresh.look.member.choice(), LOOK.first, 'precondition: nothing saved')
  await fresh.drawn({ svg: svgOf(1) })
  assertWears(fresh, { icon: DRAWING, color: LOOK.first.color, before: LOOK.first.icon }, 1, 'never saved')
  const w = await world(t)
  for (const [i, icon] of LOOK.presets.entries()) {
    w.look.saved = { icon, color: 'leaf' }
    await w.drawn({ svg: svgOf(i + 1) })
    assertWears(w, { icon: DRAWING, color: 'leaf', before: icon }, i + 1, icon)
  }
})

test('ICON-WORN-ST-02 drawing again over the drawing worn, the same or a redraw of it, moves neither the colour nor `before`: taken off, main is back on the preset', async (t) => {
  const again = [['the same drawing', () => ({ svg: svgOf(1) }), 1], ['the same with a colour', () => ({ svg: svgOf(1), color: 'violet' }), 1], ['a redraw', (id) => ({ svg: svgOf(2), redraw: id }), 2], ['a redraw under a new name', (id) => ({ svg: svgOf(3), redraw: id, name: 'fbtest other' }), 3]]
  for (const [what, args, n] of [...again, ['all of them in turn', null, 3]]) {
    const w = await world(t)
    const { id } = await w.drawn({ svg: svgOf(1) })
    for (const step of args === null ? again.map(([, each]) => each) : [args]) await w.drawn(step(id))
    assertWears(w, { icon: DRAWING, color: ROCKET.color, before: ROCKET.icon }, n, what)
    await w.drawn({ svg: null })
    assertWears(w, ROCKET, null, what + ', then taken off')
  }
})

test('ICON-WORN-ST-03 one step back at a time: the drawing before the last one, then a preset without a drawing, then nothing more to take off; each step takes the next revision', async (t) => {
  const w = await world(t)
  await w.drawn({ svg: svgOf(1) })
  const { revision } = await w.drawn({ svg: svgOf(2) })
  assert.deepEqual([w.worn().drawnIcon, w.look.saved.icon, w.look.saved.color], [drawingOf(2), DRAWING, ROCKET.color], 'the second one is worn')
  const back = await w.drawn({ svg: null })
  assert.deepEqual([back.revision, Object.hasOwn(back, 'id')], [revision + 1, false], json(back))
  assert.deepEqual([w.worn().drawnIcon, w.look.saved.icon, w.look.saved.color], [drawingOf(1), DRAWING, ROCKET.color], 'back on the first')
  assert.equal((await w.drawn({ svg: null })).revision, revision + 2)
  assert.deepEqual([w.worn().drawnIcon, LOOK.presets.includes(w.look.saved.icon), w.look.saved.color], [null, true, ROCKET.color], 'on a preset: ' + json(w.look.saved))
  const still = w.still()
  assert.equal((await w.drawn({ svg: null })).revision, revision + 2)
  assert.deepEqual(w.still(), still, 'nothing stored: it changes nothing')
  assert.deepEqual(w.icons().map((icon) => icon.drawnIcon), [drawingOf(1), drawingOf(2)], 'kept drawings stay kept')
})

test('ICON-WORN-ST-04 a redraw between two steps: with the first drawing before it, the second redrawn and taken off, main is on the first one', async (t) => {
  const w = await world(t)
  await w.drawn({ svg: svgOf(1) })
  const { id } = await w.drawn({ svg: svgOf(2) })
  await w.drawn({ svg: svgOf(3), redraw: id })
  await w.drawn({ svg: svgOf(3) })
  await w.drawn({ svg: null })
  assert.deepEqual([w.worn().drawnIcon, w.look.saved.icon], [drawingOf(1), DRAWING])
})

test('ICON-WORN-ST-05 the owner has chosen another icon meanwhile: taking the drawing off leaves that choice, a new drawing goes over it and comes off to it', async (t) => {
  const w = await world(t)
  await w.drawn({ svg: svgOf(1) })
  const chosen = { icon: 'flag', color: 'coral' }
  w.look.saved = chosen
  await w.drawn({ svg: null })
  assertWears(w, chosen, null, 'taken off')
  await w.drawn({ svg: svgOf(2) })
  assertWears(w, { icon: DRAWING, color: 'coral', before: 'flag' }, 2, 'a new one')
  await w.drawn({ svg: null })
  assertWears(w, chosen, null, 'and off')
  // With two drawings behind it, the choice made between them is still the step before the last.
  await w.drawn({ svg: svgOf(3) })
  w.look.saved = { icon: 'book', color: 'coral' }
  await w.drawn({ svg: svgOf(4) })
  assertWears(w, { icon: DRAWING, color: 'coral', before: 'book' }, 4, 'over the book')
  await w.drawn({ svg: null })
  assert.deepEqual(w.look.member.choice(), { icon: 'book', color: 'coral' }, 'back on the book')
})

test('ICON-WORN-EP-02 core cannot switch (it answers false, or throws): the drawing is stored and kept, `next` says what to do, the choice stays; a refused drawing asks for nothing', async (t) => {
  for (const answer of ['refuse', 'throw']) {
    const w = await world(t)
    w.look.answer = answer
    const out = await w.drawn({ svg: svgOf(1), color: 'blue' })
    assert.deepEqual([out.projectId, out.revision, out.color, out.id], [P.default, 1, 'blue', w.icons()[0]?.id], answer + ': ' + json(out))
    assert.ok(typeof out.next === 'string' && /setting|pick|choose/i.test(out.next), answer + ': next: ' + out.next)
    assertWears(w, ROCKET, 1, answer)
    w.look.answer = 'save'
    assert.equal(Object.hasOwn(await w.drawn({ svg: svgOf(2) }), 'next'), false, answer + ': the next one works')
    assert.equal(w.look.saved.icon, DRAWING)
    const asked = w.look.chosen.length
    for (const bad of [{ svg: '<svg/>' }, { svg: svgOf(3), color: 'red' }, { svg: svgOf(3), foo: 1 }, { svg: null, color: 'mint' }]) assert.equal((await w.draw(bad)).ok, false, json(bad))
    assert.equal(w.look.chosen.length, asked, 'a refusal')
  }
})

test('ICON-WORN-EP-03 an older core, with `set` alone or no mainIcon: the board only stores, keeps and takes off the drawing', async (t) => {
  for (const [label, look] of [['set alone', mainIconOf({ members: ['set'] })], ['no mainIcon', null]]) {
    const w = await iconWorld(t, { look })
    const out = await w.drawn({ svg: svgOf(1) })
    assert.deepEqual([out.projectId, out.revision, w.worn().drawnIcon, w.icons().length], [P.default, 1, drawingOf(1), 1], label)
    await w.drawn({ svg: svgOf(2) })
    await w.drawn({ svg: null })
    assert.deepEqual(w.worn().drawnIcon, drawingOf(1), label + ': one step back')
    await w.drawn({ svg: null })
    assert.equal(w.worn().drawnIcon, null, label + ': and off')
    if (look) assert.deepEqual([look.chosen, look.sets.at(-1).drawnIcon], [[], null], label)
  }
})

test('ICON-WORN-DT-01 only main\'s drawing for itself asks core to switch: not one for a Project, a Project session\'s, or the owner\'s own acts on the page', async (t) => {
  const w = await world(t, ROCKET, { doc: boardOf({ icons: [keptOf(1), keptOf(2)] }) })
  const [first, second] = w.icons()
  const acts = [
    ['main for a Project', () => w.drawn({ svg: svgOf(3), for: 'project' })], ['a Project session', () => w.drawn({ svg: svgOf(4) }, P.own)], ['its clear', () => w.drawn({ svg: null }, P.own)],
    ['icon/wear', () => w.page(ROUTE.wear, { id: first.id })], ['icon/remove', () => w.page(ROUTE.remove, { id: second.id })], ['project/edit', () => w.edit(P.own, { icon: first.id, color: 'slate' })],
    ['project-icon on Default', () => w.page(ROUTE.pick, { projectId: P.default, icon: 'flask' })], ['main\'s clear of nothing', () => w.drawn({ svg: null })],
  ]
  for (const [what, act] of acts) { accepted(await act(), what); assert.deepEqual([w.look.chosen, w.look.saved], [[], ROCKET], what) }
})

test('ICON-WORN-ST-06 a kept icon the owner put on main: main\'s clear goes back over it, to the drawing before or, without one, to the preset the settings card remembered', async (t) => {
  for (const [label, before, behind] of [['nothing drawn before', [], null], ['a drawing before', [{ svg: svgOf(5) }], 5]]) {
    const w = await world(t, ROCKET, { doc: boardOf({ icons: [keptOf(1)] }) })
    for (const args of before) await w.drawn(args)
    accepted(await w.page(ROUTE.wear, { id: keptOf(1).id }))
    // The settings card then saves the choice itself.
    w.look.saved = { icon: DRAWING, color: ROCKET.color, before: behind === null ? ROCKET.icon : DRAWING }
    await w.drawn({ svg: null })
    assert.deepEqual([w.worn().drawnIcon, w.look.saved.icon], behind === null ? [null, ROCKET.icon] : [drawingOf(behind), DRAWING], label)
  }
})

test('ICON-WORN-PER-01 the step back outlives a restart of the board', async (t) => {
  const w = await filedWorld(t, { look: mainIconOf({ saved: ROCKET }) })
  await w.drawn({ svg: svgOf(1), color: 'amber' })
  await w.drawn({ svg: svgOf(2) })
  const next = await w.restarted()
  assert.deepEqual(next.look.sets.at(-1), { drawnIcon: drawingOf(2), iconColor: 'amber', iconRevision: 2 }, 'core is given it again')
  await next.drawn({ svg: null })
  assert.deepEqual([next.worn().drawnIcon, next.look.saved.icon], [drawingOf(1), DRAWING])
  assert.deepEqual(next.look.sets.at(-1).drawnIcon, drawingOf(1), 'and what it is back on')
})
