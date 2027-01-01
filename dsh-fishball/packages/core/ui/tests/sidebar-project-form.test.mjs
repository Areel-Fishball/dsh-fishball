/**
 * The form of a Project in the sidebar: editing one, making one with an icon and a colour, the kept icons among its choices and the
 * choice that draws a new one (the owner, 2026-12-31). Requirements: DESIGN.md "Drawn icons" and §42.10 "Adding", "Menu and edit", "A form
 * that waits for an icon"; amenities/taskboard/docs/project-icon.md "Saved icons", "Editing", "Palette". Black-box over
 * ./support/project-form.mjs (fishball-page's real client on scripted DSH services); fishball-page/client.js is not the oracle. The menu
 * that opens the form is sidebar-project-menu.test.mjs.
 *
 * Rules:
 *  E1 Edit puts the form in the place of the row, filled with the name, icon, colour and what the Project is for (`GET project/goal`).
 *  E2 Save sends only what changed, in one write; it is off without a change and with a blank name or purpose. A refusal keeps the form
 *     and says so. Closing the form drops the changes.
 *  E3 A purpose that is still being read, or could not be, is never sent as the owner's.
 *  N1 New Project takes a name, an icon, a colour and what it is for; its draft is kept until the Project was made.
 *  K1 The choices are the built-in icons and the kept ones, the same in both forms; one Fishball would not draw is none of them. The
 *     drawing that the edited Project alone still has is the choice `current`.
 *  K2 A cross on a kept icon, or Delete on it, takes it off after a question; whoever wears it keeps its copy.
 *  D1 The choice that draws one asks for it with whom it is for and keeps the form. The first icon the owner keeps after that is chosen in
 *     the form, unless he picked another meanwhile; a closed form waits for nothing.
 * Techniques: decision tables (which fields changed; own icon x kept icons), state transitions (a refusal, a removal, a drawing on its way),
 * EP (blank text, refusals, unreadable purposes, hostile drawings, languages), BVA (a change taken back, one blank).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { MALICIOUS } from './project-icon/constants.mjs'
import { BUILT_IN, COLORS, FORM, ITEM, NO_ANSWER, NO_COLOR, OWN_DRAWING, ROUTE, drawing, iconId, kept, pid, project, projectPage, refusal } from './support/project-form.mjs'

const LANGS = Object.freeze(['en', 'zh'])
const A = pid('a')
const GOAL = 'Grow tomatoes.\n\nKeep the slugs out.'
/** Project a: a rocket in coral, with a purpose; the kept icons 1 and 2. */
const garden = (fields = {}) => project('a', { name: 'fbtest garden', icon: 'rocket', iconColor: 'coral', ...fields })
const FILLED = Object.freeze({ for: FORM.edit(A), name: 'fbtest garden', goal: GOAL, icon: 'rocket', color: 'coral', ready: false, alert: null })
const gardenPage = (c, { fields, ...options } = {}) => projectPage(c, { projects: [project('0'), garden(fields), project('b')], icons: [kept(1), kept(2)], goals: { [A]: GOAL, [pid('b')]: 'fbtest b\u2019s purpose' }, ...options })
const editing = async (c, options) => { const p = await gardenPage(c, options); await p.edit(A); return p }
const formOf = (p) => { const { submit, ...rest } = p.form(); return rest }
/** A created Project's body with its colour said, whether it was left out or null for none. */
const created = (p) => p.bodies(ROUTE.create).map((body) => ({ ...body, color: body.color ?? null }))

// ------------------------------------------------------------------------------------------------ E1: filled
for (const lang of LANGS) {
  caseTest('PEDIT-UC-01', lang, '(' + lang + ') Edit: the form stands where the row stood, filled with the name, icon, colour and the whole purpose, Save off; a changed name saved posts it once and the row is back', async (c) => {
    const p = await gardenPage(c, { lang })
    const rows = p.rows()
    await p.edit(A)
    assert.deepEqual(p.rows(), rows.map((row) => (row === A ? FORM.edit(A) : row)), 'in the row\u2019s place')
    assert.deepEqual(p.form(), { ...FILLED, submit: p.words.save })
    assert.deepEqual(p.bodies(ROUTE.goal), [{ projectId: A }], 'the purpose is read once')
    await p.name('fbtest orchard')
    assert.equal(p.form().ready, true)
    await p.submit()
    assert.deepEqual([p.writes(), p.form(), p.rows()], [[[ROUTE.edit, { projectId: A, name: 'fbtest orchard' }]], null, rows])
  })
}
/** What the record holds -> the icon and colour the form shows. Kept icon 1 is drawing 1. */
const WORN = Object.freeze([
  ['a built-in icon', { icon: 'flask', iconColor: null }, 'flask', null], ['with a colour', { icon: 'book', iconColor: 'slate' }, 'book', 'slate'],
  ['an unknown built-in one', { icon: 'banana', iconColor: null }, 'folder', null], ['a colour that is none', { icon: 'flag', iconColor: 'red' }, 'flag', null],
  ['a kept drawing', { drawnIcon: drawing(1), iconColor: 'mint', iconRevision: 3 }, iconId(1), 'mint'],
  ['a drawing that is not kept', { drawnIcon: drawing(9), iconColor: null, iconRevision: 1 }, OWN_DRAWING, null],
])
caseTest('PEDIT-DT-01', 'what it wears', 'the form shows the Project\'s own look as chosen: a built-in icon (folder for an unknown one), the kept icon it wears a copy of, or a drawing that it alone has; its colour or none', async (c) => {
  const p = await gardenPage(c)
  for (const [label, fields, icon, color] of WORN) {
    await p.show([garden(fields)])
    await p.edit(A)
    const form = p.form()
    assert.deepEqual([form.icon, form.color, form.ready], [icon, color, false], label)
    assert.equal(p.icons().some(([value]) => value === OWN_DRAWING), icon === OWN_DRAWING, label + ': the choice of its own drawing')
    await p.cancel()
  }
})

// ------------------------------------------------------------------------------------------------ E2: saving
const CHANGE = Object.freeze({
  name: [(p) => p.name('fbtest orchard'), 'fbtest orchard'], icon: [(p) => p.pick('flag'), 'flag'], color: [(p) => p.pick('leaf'), 'leaf'], goal: [(p) => p.goal('Grow apples'), 'Grow apples'],
})
const SUBSETS = Object.freeze([['name'], ['icon'], ['color'], ['goal'], ['name', 'goal'], ['icon', 'color'], ['name', 'icon', 'color', 'goal']])
for (const fields of SUBSETS) {
  caseTest('PEDIT-SAVE-DT-01', fields.join(' + '), 'with ' + fields.join(', ') + ' changed, Save posts those alone, in one write', async (c) => {
    const p = await editing(c)
    for (const field of fields) await CHANGE[field][0](p)
    await p.submit()
    assert.deepEqual(p.writes(), [[ROUTE.edit, { projectId: A, ...Object.fromEntries(fields.map((field) => [field, CHANGE[field][1]])) }]])
    assert.equal(p.form(), null)
  })
}
caseTest('PEDIT-SAVE-EP-01', 'a kept icon, no colour', 'a kept icon is sent by its id and "no colour" as null', async (c) => {
  const p = await editing(c)
  await p.pick(iconId(2))
  await p.pick(NO_COLOR)
  assert.deepEqual([p.form().icon, p.form().color], [iconId(2), null])
  await p.submit()
  assert.deepEqual(p.writes(), [[ROUTE.edit, { projectId: A, icon: iconId(2), color: null }]])
})
caseTest('PEDIT-SAVE-BVA-01', 'taken back', 'each change taken back leaves nothing to save', async (c) => {
  const p = await editing(c)
  for (const [change, back] of [[CHANGE.name[0], () => p.name(FILLED.name)], [CHANGE.icon[0], () => p.pick(FILLED.icon)], [CHANGE.color[0], () => p.pick(FILLED.color)], [CHANGE.goal[0], () => p.goal(GOAL)]]) {
    await change(p)
    assert.equal(p.form().ready, true)
    await back()
    assert.deepEqual(formOf(p), FILLED)
  }
  assert.deepEqual(p.writes(), [])
})
caseTest('PEDIT-SAVE-EP-02', 'blank', 'a blank name or a purpose made blank cannot be saved, whatever else has changed; a name with something in it can', async (c) => {
  const p = await editing(c)
  await p.pick('flag')
  for (const blank of ['', ' ', ' \t\n ']) {
    await p.name(blank)
    assert.equal(p.form().ready, false, 'name ' + JSON.stringify(blank))
    await p.name(FILLED.name)
    await p.goal(blank)
    assert.equal(p.form().ready, false, 'purpose ' + JSON.stringify(blank))
    await p.goal(GOAL)
    assert.equal(p.form().ready, true)
  }
  await p.name('x')
  assert.equal(p.form().ready, true)
})
caseTest('PEDIT-SAVE-EP-03', 'never had a purpose', 'a Project that never had a purpose shows none, and its name, icon or colour can be changed without giving it one', async (c) => {
  const p = await editing(c, { goals: {} })
  assert.deepEqual(formOf(p), { ...FILLED, goal: '' })
  await p.name('fbtest orchard')
  await p.submit()
  assert.deepEqual(p.writes(), [[ROUTE.edit, { projectId: A, name: 'fbtest orchard' }]])
})
caseTest('PEDIT-SAVE-ST-01', 'changed elsewhere meanwhile', 'the Project gets another name, colour and icon on the board while the form is open: Save still sends what the owner changed alone', async (c) => {
  const p = await editing(c)
  await p.goal('Grow apples')
  await p.show([project('0'), garden({ name: 'fbtest renamed', iconColor: 'blue', icon: 'book' }), project('b')])
  assert.equal(p.form().goal, 'Grow apples')
  await p.submit()
  assert.deepEqual(p.writes(), [[ROUTE.edit, { projectId: A, goal: 'Grow apples' }]])
})
for (const lang of LANGS) {
  caseTest('PEDIT-REFUSED-EP-01', lang, '(' + lang + ') each refusal, an answer that is none and an unreachable board keep the form and what was changed and say so in words of the page\'s language; sent again and taken, it closes', async (c) => {
    const p = await editing(c, { lang })
    await p.name('fbtest b')
    await p.pick('leaf')
    const kept = { ...FILLED, name: 'fbtest b', color: 'leaf', ready: true }
    const said = {}
    for (const [label, answer] of [...['project-name-taken', 'project-archived', 'project-deleting', 'project-not-found', 'something-new'].map((code) => [code, refusal(code)]), ['invalid-input', refusal('invalid-input', { field: 'name' })], ...Object.entries(NO_ANSWER)]) {
      p.answers(ROUTE.edit, answer)
      await p.submit()
      const { alert, ...rest } = formOf(p)
      said[label] = alert
      assert.deepEqual({ ...rest, alert: null }, kept, label)
      assert.match(alert ?? '', lang === 'zh' ? /[\u4e00-\u9fff]/ : /^[A-Z][^\u4e00-\u9fff]+\.$/, label)
      assert.ok(!alert.includes(label), 'the code itself: ' + alert)
    }
    assert.deepEqual([said['project-name-taken'], said['project-archived']], [p.words.taken, p.words.archived])
    await p.submit()
    assert.equal(p.form(), null)
    assert.deepEqual([...new Set(p.bodies(ROUTE.edit).map((body) => JSON.stringify(body)))], [JSON.stringify({ projectId: A, name: 'fbtest b', color: 'leaf' })], 'the same each time')
  })
}
const CLOSE = Object.freeze([
  ['Cancel', (p) => p.cancel()], ['Escape', (p) => p.key('Escape')], ['the New Project form', (p) => p.create()], ['another Project\u2019s edit form', (p) => p.edit(pid('b'))],
])
for (const [label, close] of CLOSE) {
  caseTest('PEDIT-CLOSE-ST-01', label, 'closed by ' + label + ', the changes are dropped: nothing is posted and Edit opens the form as the Project is', async (c) => {
    const p = await editing(c)
    await p.name('fbtest orchard')
    await p.goal('Grow apples')
    await p.pick('flag')
    await p.pick('leaf')
    await close(p)
    assert.notEqual(p.form()?.for, FORM.edit(A), 'closed')
    assert.ok(p.rows().includes(A), 'its row is back')
    await p.edit(A)
    assert.deepEqual([formOf(p), p.writes()], [FILLED, []])
  })
}
caseTest('PEDIT-CLOSE-ST-02', 'the rail and back', 'the rail draws no form; back in the column the open form still has what was changed', async (c) => {
  const p = await editing(c)
  await p.name('fbtest orchard')
  await p.wide(false)
  assert.equal(p.form(), null)
  await p.wide(true)
  assert.deepEqual(formOf(p), { ...FILLED, name: 'fbtest orchard', ready: true })
})
caseTest('PEDIT-CLOSE-EP-01', 'an input method\u2019s Escape', 'Escape while an input method composes leaves the edit form and what was changed', async (c) => {
  const p = await editing(c)
  await p.name('fbtest orchard')
  for (const composing of [{ nativeEvent: { isComposing: true } }, { keyCode: 229 }]) await p.key('Escape', undefined, composing)
  assert.deepEqual(formOf(p), { ...FILLED, name: 'fbtest orchard', ready: true })
})

// ------------------------------------------------------------------------------------------------ E3: the purpose
/** A purpose whose answer comes when the case says so. */
const held = (p) => { let give; p.answers(ROUTE.goal, () => new Promise((resolve) => { give = resolve })); return (goal) => give({ ok: true, projectId: A, goal }) }
caseTest('PEDIT-GOAL-ST-01', 'still being read', 'while the purpose is read nothing can be typed there, the rest can be changed and saved without it; once read it is there, and what was changed meanwhile stays', async (c) => {
  const p = await gardenPage(c)
  const give = held(p)
  await p.edit(A)
  assert.equal(p.goalField().disabled, true)
  assert.deepEqual([p.form().name, p.form().ready], [FILLED.name, false])
  await p.name('fbtest orchard')
  assert.equal(p.form().ready, true)
  give(GOAL)
  await p.settle()
  assert.equal(p.goalField().disabled, false)
  assert.deepEqual(formOf(p), { ...FILLED, name: 'fbtest orchard', ready: true })
})
caseTest('PEDIT-GOAL-ST-02', 'saved before it was read', 'saved while the purpose is still being read, only the changed name goes', async (c) => {
  const p = await gardenPage(c)
  held(p)
  await p.edit(A)
  await p.name('fbtest orchard')
  await p.submit()
  assert.deepEqual([p.writes(), p.form()], [[[ROUTE.edit, { projectId: A, name: 'fbtest orchard' }]], null])
})
caseTest('PEDIT-GOAL-ST-03', 'a late answer', 'the purpose of a Project whose form was left does not get into the form of the next one', async (c) => {
  const p = await gardenPage(c)
  const give = held(p)
  await p.edit(A)
  await p.cancel()
  await p.edit(pid('b'))
  give(GOAL)
  await p.settle()
  assert.deepEqual([p.form().goal, p.form().ready], ['fbtest b\u2019s purpose', false])
})
for (const [label, answer] of [['refused', refusal('project-not-found')], ['no text in it', { ok: true, projectId: A }], ...Object.entries(NO_ANSWER)]) {
  caseTest('PEDIT-GOAL-EP-01', label, 'the purpose cannot be read (' + label + '): the empty field says that and takes a new one; a save without one sends none, a save with one sends it', async (c) => {
    const p = await gardenPage(c)
    p.answers(ROUTE.goal, answer, answer)
    await p.edit(A)
    const { value, disabled, placeholder } = p.goalField()
    assert.deepEqual([value, disabled ?? false, p.form().ready], ['', false, false])
    assert.ok(placeholder && placeholder !== p.words.goal, 'says so: ' + placeholder)
    await p.pick('leaf')
    await p.submit()
    await p.edit(A)
    await p.goal('Grow apples')
    await p.submit()
    assert.deepEqual(p.writes(), [[ROUTE.edit, { projectId: A, color: 'leaf' }], [ROUTE.edit, { projectId: A, goal: 'Grow apples' }]])
  })
}

// ------------------------------------------------------------------------------------------------ N1: New Project
for (const lang of LANGS) {
  caseTest('PNEW-UC-01', lang, '(' + lang + ') New Project opens with a built-in icon chosen and no colour, and needs a name and what it is for; an icon and a colour chosen are posted with them once', async (c) => {
    const p = await gardenPage(c, { lang })
    await p.create()
    const first = p.form()
    assert.ok(BUILT_IN.includes(first.icon), first.icon)
    assert.deepEqual(first, { for: FORM.create, name: '', goal: '', icon: first.icon, color: null, submit: p.words.create, ready: false, alert: null })
    await p.pick('wrench')
    await p.pick('violet')
    assert.equal(p.form().ready, false, 'an icon and a colour alone')
    await p.name('fbtest workshop')
    assert.equal(p.form().ready, false, 'without what it is for')
    await p.goal('Mend things')
    await p.submit()
    assert.deepEqual([p.writes(), p.form()], [[[ROUTE.create, { name: 'fbtest workshop', goal: 'Mend things', icon: 'wrench', color: 'violet' }]], null])
    await p.create()
    assert.deepEqual(p.form(), first, 'the next one starts empty')
  })
}
caseTest('PNEW-DT-01', 'icon x colour', 'untouched: the icon that is shown and no colour; a kept icon: its id; a colour chosen and taken back: none', async (c) => {
  const p = await gardenPage(c)
  const rows = [[[], null], [[iconId(2), 'mint'], 'mint'], [['book', 'coral', NO_COLOR], null], [['flask', NO_COLOR], null]]
  const expected = []
  for (const [i, [picks, color]] of rows.entries()) {
    await p.create()
    const shown = p.form().icon
    for (const value of picks) await p.pick(value)
    await p.name('fbtest ' + i)
    await p.goal('Why ' + i)
    await p.submit()
    expected.push({ name: 'fbtest ' + i, goal: 'Why ' + i, icon: picks[0] ?? shown, color })
  }
  assert.deepEqual(created(p), expected)
})
for (const [label, close] of [CLOSE[0], CLOSE[1], CLOSE[3]]) {
  caseTest('PNEW-DRAFT-ST-01', label, 'closed by ' + label + ', New Project keeps its text, icon and colour until the Project was made', async (c) => {
    const p = await gardenPage(c)
    await p.create()
    await p.name('fbtest workshop')
    await p.pick(iconId(1))
    await p.pick('amber')
    const before = p.form()
    await close(p)
    assert.notEqual(p.form()?.for, FORM.create)
    if (p.form() !== null) await p.cancel()
    await p.create()
    assert.deepEqual(p.form(), before)
  })
}

// ------------------------------------------------------------------------------------------------ K1: the choices
for (const lang of LANGS) {
  caseTest('PICON-CHOICE-DT-01', lang, '(' + lang + ') both forms offer the built-in icons, then the kept ones in the board\'s order by their names, one without a name by a word for it, and no colour with the eight of Fishball\'s own look; each has a name of its own, which DSH\'s Tooltip shows too', async (c) => {
    const p = await gardenPage(c, { lang, icons: [kept(1), kept(2, undefined), kept(3, 'fbtest 星星')] })
    const names = [[iconId(1), 'fbtest icon 1'], [iconId(2), p.words.unnamed], [iconId(3), 'fbtest 星星']]
    for (const open of [() => p.create(), () => p.edit(A)]) {
      await open()
      const icons = p.icons()
      assert.deepEqual(icons.slice(BUILT_IN.length), names)
      assert.deepEqual(icons.slice(0, BUILT_IN.length).map(([value]) => value).toSorted(), BUILT_IN.toSorted())
      const colors = p.colors()
      assert.deepEqual(colors.map(([value]) => value).toSorted(), [NO_COLOR, ...COLORS].toSorted())
      for (const group of [icons, colors]) {
        assert.equal(new Set(group.map(([, name]) => name)).size, group.length, 'names: ' + JSON.stringify(group))
        for (const [value, name] of group) assert.deepEqual([Boolean(name?.trim()), p.tooltip(value)], [true, name], value)
      }
      await p.cancel()
    }
  })
}
caseTest('PICON-CHOICE-EP-01', 'kept icons that are none', 'a kept icon Fishball will not draw, or without an id, is no choice; the good ones around it stay; an older board\'s frame without a list offers the built-in ones alone', async (c) => {
  const p = await gardenPage(c, { icons: [kept(1), ...MALICIOUS.map(([name, value], i) => ({ id: 'ic_fbtest_bad_' + i, name, drawnIcon: value.drawnIcon })), { name: 'fbtest no id', drawnIcon: drawing(5) }, null, kept(2)] })
  await p.create()
  const offered = () => p.icons().map(([value]) => value).filter((value) => !BUILT_IN.includes(value))
  assert.deepEqual(offered(), [iconId(1), iconId(2)])
  for (const list of [null, [], 'fbtest']) { await p.show(undefined, list); assert.deepEqual(offered(), [], JSON.stringify(list)) }
  const old = await gardenPage(c, { icons: null })
  await old.p.projects([garden()])
  await old.create()
  assert.deepEqual(old.icons().map(([value]) => value).toSorted(), BUILT_IN.toSorted())
})
caseTest('PICON-OWN-ST-01', 'its own drawing', 'a Project\'s drawing that is not kept is a choice of its form alone, without a cross; left for another and taken again it is no change; a colour is saved without it', async (c) => {
  const p = await gardenPage(c, { fields: { drawnIcon: drawing(9), iconColor: null, iconRevision: 2 } })
  await p.edit(pid('b'))
  assert.ok(!p.icons().some(([value]) => value === OWN_DRAWING), 'not in another Project\u2019s form')
  await p.edit(A)
  assert.equal(p.form().icon, OWN_DRAWING)
  assert.ok(p.icons().find(([value]) => value === OWN_DRAWING)[1].trim(), 'named')
  assert.deepEqual(p.crosses(), [iconId(1), iconId(2)], 'no cross on it')
  await p.pick('flag')
  assert.equal(p.form().ready, true)
  await p.pick(OWN_DRAWING)
  assert.equal(p.form().ready, false, 'as it was')
  await p.pick('blue')
  await p.submit()
  assert.deepEqual(p.writes(), [[ROUTE.edit, { projectId: A, color: 'blue' }]])
})

// ------------------------------------------------------------------------------------------------ K2: off the choices
for (const lang of LANGS) {
  caseTest('PICON-REMOVE-UC-01', lang, '(' + lang + ') the cross, named with the icon, asks first, by its name; the harmless answer keeps it and posts nothing; the other posts its id once, and the choice is gone with the board\'s next frame', async (c) => {
    const p = await gardenPage(c, { lang, icons: [kept(1), kept(2, undefined)] })
    await p.create()
    assert.deepEqual([p.crossName(iconId(1)), p.crossName(iconId(2))], [p.words.remove('fbtest icon 1'), p.words.remove(p.words.unnamed)])
    await p.cross(iconId(1))
    assert.deepEqual([p.question().id, p.question().text.includes('fbtest icon 1'), p.question().alert], [iconId(1), true, null])
    await p.keepIcon()
    assert.deepEqual([p.question(), p.writes(), p.icons().length], [null, [], BUILT_IN.length + 2], 'kept')
    await p.cross(iconId(1))
    await p.confirmRemove()
    assert.deepEqual([p.question(), p.writes()], [null, [[ROUTE.remove, { id: iconId(1) }]]])
    await p.show(undefined, [kept(2, undefined)])
    assert.deepEqual(p.icons().slice(BUILT_IN.length).map(([value]) => value), [iconId(2)])
    assert.equal(p.form().for, FORM.create, 'the form is still open')
  })
}
caseTest('PICON-REMOVE-DT-01', 'keys', 'Delete or Backspace on a kept icon asks as the cross does; any other key there, and Delete on a built-in icon, asks nothing; Escape closes the question alone', async (c) => {
  const p = await editing(c)
  for (const key of ['Enter', ' ', 'x', 'd']) { await p.key(key, iconId(1)); assert.equal(p.question(), null, JSON.stringify(key)) }
  await p.key('Delete', 'rocket')
  assert.equal(p.question(), null, 'a built-in icon')
  for (const key of ['Delete', 'Backspace']) {
    await p.key(key, iconId(2))
    assert.equal(p.question()?.id, iconId(2), key)
    await p.questionKey('Escape')
    assert.deepEqual([p.question(), p.form()?.for], [null, FORM.edit(A)], 'Escape')
  }
  assert.deepEqual(p.writes(), [])
})
caseTest('PICON-REMOVE-EP-01', 'refused', 'a refusal, an answer that is none and an unreachable board keep the question, say so and take no choice away; asked again and taken, it is done', async (c) => {
  const p = await editing(c)
  await p.pick(iconId(1))
  await p.cross(iconId(1))
  const calm = p.question().text
  for (const answer of [refusal('write_failed'), ...Object.values(NO_ANSWER)]) {
    p.answers(ROUTE.remove, answer)
    await p.confirmRemove()
    const { id, text, alert } = p.question()
    assert.deepEqual([id, Boolean(alert?.trim()), text === calm, p.form().icon], [iconId(1), true, false, iconId(1)])
  }
  await p.confirmRemove()
  assert.equal(p.question(), null)
})
caseTest('PICON-REMOVE-ST-01', 'the chosen one', 'a kept icon chosen in an edit form and then removed: the choice goes back to the Project\'s own icon and there is nothing to save; in New Project to the icon it opened with, which is what is made', async (c) => {
  const p = await editing(c)
  await p.pick(iconId(1))
  await p.cross(iconId(1))
  await p.confirmRemove()
  await p.show(undefined, [kept(2)])
  assert.deepEqual(formOf(p), FILLED)
  await p.cancel()
  await p.create()
  const { icon } = p.form()
  await p.pick(iconId(2))
  await p.name('fbtest workshop')
  await p.goal('Mend things')
  await p.cross(iconId(2))
  await p.confirmRemove()
  await p.show(undefined, [])
  assert.equal(p.form().icon, icon)
  await p.submit()
  assert.deepEqual(created(p), [{ name: 'fbtest workshop', goal: 'Mend things', icon, color: null }])
})
caseTest('PICON-REMOVE-ST-02', 'worn by the Project', 'the kept icon a Project wears is removed: the Project keeps its copy, now its own drawing, still chosen, and nothing is to save', async (c) => {
  const p = await editing(c, { fields: { drawnIcon: drawing(1), iconColor: 'mint', iconRevision: 1 } })
  assert.equal(p.form().icon, iconId(1))
  await p.cross(iconId(1))
  await p.confirmRemove()
  await p.show(undefined, [kept(2)])
  assert.deepEqual([p.form().icon, p.form().ready], [OWN_DRAWING, false])
})

// ------------------------------------------------------------------------------------------------ D1: a new drawing
for (const lang of LANGS) {
  caseTest('PDRAW-DT-01', lang, '(' + lang + ') the choice that draws one says whom it is for: a new Project without a name, one with a name, the edited Project; nothing is posted and the form stays with its text', async (c) => {
    const p = await gardenPage(c, { lang })
    await p.create()
    await p.goal('Mend things')
    await p.draw()
    await p.name('  ')
    await p.draw()
    await p.name('fbtest workshop')
    await p.draw()
    assert.deepEqual([p.form().name, p.form().goal], ['fbtest workshop', 'Mend things'])
    await p.edit(A)
    await p.draw()
    assert.deepEqual(p.drawn(), [p.words.drawForNew, p.words.drawForNew, p.words.drawFor('fbtest workshop'), p.words.drawFor('fbtest garden')])
    assert.deepEqual([formOf(p), p.writes()], [FILLED, []])
  })
}
/** The forms that may wait: how one is opened, and the icon it shows until then. */
const WAITING = Object.freeze([['New Project', (p) => p.create()], ['an edit', (p) => p.edit(A)]])
for (const [label, open] of WAITING) {
  caseTest('PDRAW-ST-01', label, label + ' asked for a drawing: the board\'s frames without a new icon change nothing; the first icon kept after that is chosen, with all that was typed; it is saved only by the owner', async (c) => {
    const p = await gardenPage(c)
    await open(p)
    const before = p.form()
    await p.name('fbtest workshop')
    await p.goal('Mend things')
    await p.pick('amber')
    await p.draw()
    await p.show()
    await p.show(undefined, [kept(2), kept(1)])
    await p.show(undefined, [kept(2)])
    assert.equal(p.form().icon, before.icon, 'nothing new yet')
    await p.show(undefined, [kept(2), kept(7)])
    assert.deepEqual(p.form(), { ...before, name: 'fbtest workshop', goal: 'Mend things', color: 'amber', icon: iconId(7), ready: true })
    assert.deepEqual(p.writes(), [], 'waits for the owner\u2019s save')
    await p.submit()
    assert.equal(p.writes()[0][1].icon, iconId(7))
  })
  caseTest('PDRAW-ST-02', label, label + ' asked for a drawing and the owner picked an icon meanwhile: the new one is not taken; asked again, the next one is', async (c) => {
    const p = await gardenPage(c)
    await open(p)
    await p.draw()
    await p.pick('flask')
    await p.show(undefined, [kept(1), kept(2), kept(7)])
    assert.equal(p.form().icon, 'flask')
    await p.draw()
    await p.show(undefined, [kept(1), kept(2), kept(7), kept(8)])
    assert.equal(p.form().icon, iconId(8))
  })
  caseTest('PDRAW-ST-03', label, label + ' took the first icon kept after it asked: one kept later is not chosen in its place', async (c) => {
    const p = await gardenPage(c)
    await open(p)
    await p.draw()
    await p.show(undefined, [kept(1), kept(2), kept(7)])
    assert.equal(p.form().icon, iconId(7), 'the first')
    await p.show(undefined, [kept(1), kept(2), kept(7), kept(8)])
    assert.equal(p.form().icon, iconId(7), 'still the first')
  })
  for (const [how, close] of [CLOSE[0], CLOSE[1], label === 'an edit' ? CLOSE[2] : CLOSE[3]]) {
    caseTest('PDRAW-ST-04', label + ', ' + how, label + ' asked for a drawing and was closed by ' + how + ': the next icon is not its own when it is opened again', async (c) => {
      const p = await gardenPage(c)
      await open(p)
      const { icon } = p.form()
      await p.draw()
      await close(p)
      await p.show(undefined, [kept(1), kept(2), kept(7)])
      if (p.form() !== null) await p.cancel()
      await open(p)
      assert.equal(p.form().icon, icon)
      await p.show(undefined, [kept(1), kept(2), kept(7), kept(8)])
      assert.equal(p.form().icon, icon, 'nor a later one')
    })
  }
}
caseTest('PDRAW-ST-05', 'two at once', 'two new icons that come in one frame: the first of them (the board lists the oldest first) is chosen', async (c) => {
  const p = await gardenPage(c)
  await p.create()
  await p.draw()
  await p.show(undefined, [kept(1), kept(2), kept(7), kept(8)])
  assert.equal(p.form().icon, iconId(7))
})
caseTest('PDRAW-ST-06', 'never asked', 'a form that did not ask for a drawing leaves its choice alone when icons come', async (c) => {
  const p = await editing(c)
  await p.show(undefined, [kept(1), kept(2), kept(7)])
  assert.deepEqual([formOf(p), p.icons().at(-1)[0]], [FILLED, iconId(7)])
})
/** The sidebar over the conversation, or not -> how often DSH is asked to toggle it once the page has come back to Everything. */
const COVERED = Object.freeze([
  ['a narrow sheet', { frame: {}, width: 390 }, 1], ['DSH\'s drawer', { frame: { drawer: true }, width: 600 }, 1],
  ['the column of a wide page', { frame: {}, width: 1280 }, 0],
  ['a narrow sheet that is closed', { frame: { collapsed: true }, width: 390 }, 0], ['a drawer that is closed', { frame: { drawer: true, collapsed: true }, width: 600 }, 0],
])
for (const [label, options, toggled] of COVERED) {
  caseTest('PDRAW-DT-02', label, 'asked for a drawing from ' + label + ' → the sidebar is ' + (toggled ? 'closed, so that the page shows Everything' : 'left as it is'), async (c) => {
    const p = await gardenPage(c, options)
    await p.create()
    await p.draw()
    for (let i = 0; i < 3; i += 1) await p.frames()
    assert.equal(p.toggles(), toggled)
  })
}
