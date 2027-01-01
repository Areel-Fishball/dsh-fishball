// The owner edits a Project on the page (docs/project-icon.md "Editing", DESIGN §42.10 "Menu and edit" and "Adding"; the owner, 2026-12-31):
// POST project/edit {projectId, name?, icon?, color?, goal?}, GET project/goal, the icon and colour of POST project/create, and what the
// Project's session is told. The real board row over ./project-icons/world.mjs. Written from the contract alone. Techniques: EP of each
// field, DT over the Project x what it is and over what one save changes, ST over an icon and over the notice (told, read, told again).
import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateContexts, projectRecord } from './tb2a/world.mjs'
import { withWords } from './ps1-worker/world.mjs'
import { shown } from './ps1-worker/unstarted.mjs'
import { ICONS, LEGACY, P, accepted, boardOf, clone, drawingOf, filedWorld, iconWorld, json, keptOf, mainIconOf, refusedStill, svgOf } from './project-icons/world.mjs'
import { HIDES } from './unseen-fixtures.mjs'

const { route: ROUTE, code: CODE, colors: COLORS, builtIns: BUILT_INS } = ICONS
const HEAD = 'The owner edited this Project on the page.'
const [KEPT, OTHER] = [keptOf(1, 'fbtest leaf'), keptOf(2)]
const NEW = Object.freeze({ name: 'fbtest edited', icon: 'rocket', color: 'violet', goal: 'Grow tomatoes.\nAnd beans, from April on.' })
const world = (t, more = {}) => iconWorld(t, { doc: boardOf({ icons: [KEPT, OTHER], ...more }) })
/** What a session was told of an edit and has not read: its lane's records. */
const told = (w, id = P.own) => w.managerLane(id).filter((r) => shown(w, r).includes(HEAD))
const toldAll = (w) => [P.default, P.root, P.own, P.sib, P.child].flatMap((id) => told(w, id))
const goalOf = async (w, id) => accepted(await w.goal('?projectId=' + id)).goal
const without = (value, ...keys) => Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)))

for (const [what, change, fields] of [
  ['the name', { name: NEW.name }, { name: NEW.name }], ['a built-in icon', { icon: NEW.icon }, { icon: NEW.icon }],
  ['a kept icon', { icon: KEPT.id }, { drawnIcon: KEPT.drawnIcon, iconRevision: 1 }], ['a colour on the built-in icon', { color: 'slate' }, { iconColor: 'slate' }],
  ['what it is for', { goal: NEW.goal }, { goal: NEW.goal }],
  ['everything', NEW, { name: NEW.name, icon: NEW.icon, iconColor: NEW.color, goal: NEW.goal }],
]) {
  test('PROJECT-EDIT-EP-01 ' + what + ': one write changes that and nothing else of the Project; the answer is that of project/rename; the frame and the session\'s binding follow', async (t) => {
    const w = await world(t)
    const renamed = await w.page(ROUTE.rename, { projectId: P.sib, name: 'fbtest shape of the answer' })
    const [before, revision, others] = [clone(w.project(P.own)), w.doc().revision, json(w.doc().projects.filter((p) => p.id !== P.own))]
    const out = await w.edit(P.own, change)
    assert.deepEqual([out.status, out.ok, out.revision], [ICONS.status.ok, true, w.doc().revision], json(out))
    assert.equal(w.doc().revision, revision + 1, 'one change of the board')
    assert.deepEqual(w.project(P.own), { ...before, ...fields })
    assert.equal(json(w.doc().projects.filter((p) => p.id !== P.own)), others, 'the other Projects')
    assert.deepEqual([Object.keys(out).sort(), Object.keys(out.project).sort()], [Object.keys(renamed).sort(), Object.keys(renamed.project).sort()], 'the answer')
    assert.deepEqual(out.project, w.frame().projects.find((p) => p.id === P.own), 'the Project as the frame has it')
    assert.equal(json(w.frame()).includes('Grow tomatoes'), false, 'no frame carries what it is for')
  })
}

test('PROJECT-EDIT-EP-02 each of the eight colours and none, on a built-in and on a drawn icon; a colour alone draws nothing, so the drawing\'s revision stays', async (t) => {
  const w = await world(t)
  for (const icon of [undefined, KEPT.id]) {
    if (icon) accepted(await w.edit(P.own, { icon }))
    const { iconRevision, drawnIcon } = w.worn(P.own)
    for (const color of [...COLORS, null, COLORS[0]]) {
      assert.equal((await w.edit(P.own, { color })).project.iconColor, color, json(color))
      assert.deepEqual(w.worn(P.own), { icon: 'folder', drawnIcon, iconColor: color, iconRevision }, json([icon, color]))
    }
  }
})

test('PROJECT-EDIT-ST-01 the icon: built-in, kept, another kept, built-in; a drawing and a clear of one each take the next revision, a colour that is not in the save stays, and the kept list is as before', async (t) => {
  const w = await world(t)
  const list = json(w.icons())
  accepted(await w.edit(P.own, { color: 'coral' }))
  const steps = [[{ icon: 'flag' }, 'flag', null, 0], [{ icon: KEPT.id }, 'flag', 1, 1], [{ icon: OTHER.id }, 'flag', 2, 2], [{ icon: 'flag' }, 'flag', null, 3], [{ icon: 'book' }, 'book', null, 3], [{ icon: KEPT.id }, 'book', 1, 4], [{ icon: 'wrench' }, 'wrench', null, 5]]
  for (const [change, icon, n, iconRevision] of steps) {
    accepted(await w.edit(P.own, change))
    assert.deepEqual(w.worn(P.own), { icon, drawnIcon: n === null ? null : drawingOf(n), iconColor: 'coral', iconRevision }, json(change))
  }
  accepted(await w.edit(P.own, { icon: OTHER.id, color: null }))
  assert.deepEqual(w.worn(P.own), { icon: 'wrench', drawnIcon: drawingOf(2), iconColor: null, iconRevision: 6 }, 'icon and colour in one save')
  assert.equal(json(w.icons()), list, 'the kept icons')
})

test('PROJECT-EDIT-ST-06 the owner\'s colour and the session\'s own drawing: a clear with no drawing leaves the colour, a drawing without one keeps it, the clear of that drawing takes both', async (t) => {
  const w = await world(t)
  accepted(await w.edit(P.own, { icon: 'flag', color: 'leaf' }))
  const still = w.still()
  assert.deepEqual([(await w.drawn({ svg: null }, P.own)).revision, w.still()], [0, still], 'nothing drawn')
  assert.equal((await w.drawn({ svg: svgOf(5) }, P.own)).color, 'leaf')
  assert.deepEqual(w.worn(P.own), { icon: 'flag', drawnIcon: drawingOf(5), iconColor: 'leaf', iconRevision: 1 })
  assert.deepEqual([(await w.drawn({ svg: null }, P.own)).color, w.worn(P.own)], [null, { icon: 'flag', drawnIcon: null, iconColor: null, iconRevision: 2 }])
})

// ------------------------------------------------------------------------------- refusals
/** Values no save takes: [field, value]; each also beside three good fields, of which then none is written. */
const BAD = Object.freeze([
  ...['', '   ', null, 7, ['x'], 'a/b', 'x'.repeat(201), '\u3164'].map((value) => ['name', value]),
  ...['', null, 7, 'drawing', 'current', 'drawn', 'Rocket', ' rocket', 'ic_fbtest_never', { id: KEPT.id }].map((value) => ['icon', value]),
  ...['', 'none', 'red', 'Mint', ' mint', '#ec0a6e', 7, ['mint']].map((value) => ['color', value]),
  ...['', ' \n ', null, 7, ['x']].map((value) => ['goal', value]),
  ['parent_project_id', P.sib], ['background', 'x'], ['iconColor', 'mint'],
])
test('PROJECT-EDIT-DT-01 a field no save takes is invalid-input on it, alone and beside good ones: all or nothing, and nobody is told', async (t) => {
  const w = await world(t)
  for (const [field, value] of BAD) for (const good of [{}, NEW]) refusedStill(w, w.still(), await w.edit(P.own, { ...without(good, field), [field]: value }), CODE.input, field, json([field, value, Object.keys(good).length]))
  // An icon the owner has removed is no choice any more.
  accepted(await w.page(ROUTE.remove, { id: OTHER.id }))
  refusedStill(w, w.still(), await w.edit(P.own, { ...NEW, icon: OTHER.id }), CODE.input, 'icon', 'a removed icon')
  for (const [body, label] of [[{}, 'none'], [{ projectId: '' }, 'empty'], [{ projectId: null }, 'null'], [{ projectId: 7 }, 'a number']]) refusedStill(w, w.still(), await w.page(ROUTE.edit, { ...NEW, ...body }), CODE.input, 'projectId', 'projectId ' + label)
})

test('PROJECT-EDIT-DT-02 which Project: Default is default-project, an unknown one project-not-found, an archived one project-archived, with nothing written; a name in use is refused as in a rename; restored, it is edited', async (t) => {
  const w = await world(t)
  // Its open tasks go to the Project above it first: with one it could not be archived (DESIGN §42.1).
  accepted(await w.manage(P.root, 'taskboard_project', { action: 'archive', id: P.sib, takeTasks: true }))
  await w.settle(12)
  for (const [projectId, code] of [[P.default, CODE.isDefault], ['p_10000000-0000-4000-8000-0000000000ff', CODE.unknown], [P.sib, CODE.archived]]) {
    for (const change of [NEW, { color: 'mint' }, { goal: NEW.goal }]) {
      const before = w.still()
      const out = await w.edit(projectId, change)
      assert.deepEqual([out.ok, out.code, out.status >= 400], [false, code, true], json([projectId, out]))
      assert.deepEqual(w.still(), before, code)
    }
  }
  // OWN's sister Project, archived or not, is no reason against its own name; ROOT's other child is.
  accepted(await w.ownerPost('/api/fishball-taskboard/project/unarchive', { projectId: P.sib }))
  await w.settle(12)
  const taken = { name: w.project(P.own).name }
  const [renamed, edited] = [await w.page(ROUTE.rename, { projectId: P.sib, ...taken }), await w.edit(P.sib, { ...NEW, ...taken })]
  assert.deepEqual([edited.ok, edited.code, edited.field], [false, CODE.taken, renamed.field], json([renamed, edited]))
  assert.equal(w.worn(P.sib).icon, 'folder', 'nothing of it was written')
  accepted(await w.edit(P.sib, NEW))
  assert.equal(w.project(P.sib).name, NEW.name)
})

test('PROJECT-EDIT-DT-03 a Project that is being deleted is project-deleting', async (t) => {
  const w = await world(t)
  const { preview } = accepted(await w.ownerPost('/api/fishball-taskboard/project/delete', { id: P.sib }))
  const gate = Promise.withResolvers()
  const { archive } = w.core.instance.projectSessions
  w.core.instance.projectSessions.archive = async (request) => { await gate.promise; return archive(request) }
  const deleting = w.ownerPost('/api/fishball-taskboard/project/delete', { id: P.sib, confirm_token: preview.confirm_token })
  try {
    for (let i = 0; i < 200 && !w.doc().deletion; i += 1) await w.settle(1)
    assert.ok(w.doc().deletion, 'precondition: the deletion holds the Project')
    const before = json(w.project(P.sib))
    const out = await w.edit(P.sib, NEW)
    assert.deepEqual([out.ok, out.code, json(w.project(P.sib)) === before], [false, CODE.deleting, true], json(out))
  } finally { gate.resolve() }
  accepted(await deleting)
})

test('PROJECT-EDIT-EP-03 an edit that changes nothing writes nothing and tells nobody: no field, each field as it is, and all of them', async (t) => {
  const w = await world(t)
  accepted(await w.edit(P.own, { ...NEW, icon: KEPT.id }))
  await w.projectTurn(P.own)
  const same = { ...NEW, icon: KEPT.id }
  for (const change of [{}, ...Object.entries(same).map(([key, value]) => ({ [key]: value })), same]) {
    const before = w.still()
    const out = await w.edit(P.own, change)
    assert.deepEqual([out.status, out.ok, out.revision, out.project], [ICONS.status.ok, true, w.doc().revision, w.frame().projects.find((p) => p.id === P.own)], json(out))
    assert.deepEqual(w.still(), before, json(change))
  }
  // A Project as it was made: its icon, its missing colour and its brief's own goal.
  for (const change of [{ icon: 'folder' }, { color: null }, { goal: await goalOf(w, P.sib) }]) {
    const before = w.still()
    accepted(await w.edit(P.sib, change))
    assert.deepEqual(w.still(), before, json(change))
  }
})

test('PROJECT-EDIT-EP-04 a name\'s marks that nobody sees are left out, as in a rename', async (t) => {
  const w = await world(t)
  for (const [i, [label, typed, name]] of HIDES.entries()) {
    const [edited, renamed] = [' ' + i, ' r' + i].map((end) => typed + end)
    assert.equal(accepted(await w.edit(P.own, { name: edited }), label).project.name, (name + ' ' + i).normalize('NFC'), label)
    assert.equal(accepted(await w.page(ROUTE.rename, { projectId: P.sib, name: renamed }), label).project.name, (name + ' r' + i).normalize('NFC'), label + ': rename')
  }
})

// ------------------------------------------------------------------------------- what it is for
test('PROJECT-EDIT-EP-05 project/goal: the whole text, however long, as the brief had it or as edited; "" for a Project that never had one; refusals', async (t) => {
  const w = await world(t)
  assert.deepEqual(await w.goal('?projectId=' + P.own), { status: ICONS.status.ok, ok: true, projectId: P.own, goal: w.project(P.own).brief.goal })
  const long = 'fbtest 目标 ' + 'and so on, '.repeat(300) + '\n\n- end'
  accepted(await w.edit(P.own, { goal: long }))
  assert.equal(await goalOf(w, P.own), long)
  assert.equal(await goalOf(w, LEGACY.id), '')
  for (const query of ['', '?projectId=', '?projectId=p_fbtest_never']) {
    const out = await w.goal(query)
    assert.deepEqual([out.ok, out.status >= 400, Object.hasOwn(out, 'goal')], [false, true, false], query + ': ' + json(out))
    if (query.includes('never')) assert.equal(out.code, CODE.unknown)
  }
})

test('PROJECT-EDIT-ST-02 a new purpose stands over the brief wherever the board shows what the Project is for, its session\'s live board as goalEditedByOwner; the brief itself stays word for word', async (t) => {
  const w = await world(t)
  const live = async (id) => evaluateContexts(await w.infoOf(id)).map((context) => context.text).join('\n')
  const { brief } = clone(w.project(P.own))
  assert.equal((await live(P.own)).includes('goalEditedByOwner'), false, 'not before the edit')
  accepted(await w.edit(P.own, { name: NEW.name, color: 'mint' }))
  assert.equal((await live(P.own)).includes('goalEditedByOwner'), false, 'nor for another change')
  accepted(await w.edit(P.own, { goal: NEW.goal }))
  assert.deepEqual(w.project(P.own).brief, brief, 'the brief as it was handed over')
  const own = await live(P.own)
  assert.ok(own.includes('"goalEditedByOwner":' + json(NEW.goal)) || own.includes('"goalEditedByOwner": ' + json(NEW.goal)), own.slice(0, 600))
  for (const id of [P.sib, P.child]) assert.equal((await live(id)).includes('goalEditedByOwner'), false, 'another Project\'s session')
  // Main reads the board: each Project's goal, shortened there.
  const read = accepted(await w.manage(P.default, 'taskboard_read', {})).projects.find((p) => p.id === P.own)
  assert.ok(read.goal.startsWith('Grow tomatoes.') && !read.goal.includes(brief.goal), json(read))
  // The archive tells the session above what the Project was for.
  accepted(await w.manage(P.root, 'taskboard_project', { action: 'archive', id: P.own, takeTasks: true }))
  await w.settle(12)
  const final = w.managerLane(P.root).map((r) => shown(w, r)).filter((text) => text.includes(P.own))
  assert.ok(final.some((text) => text.includes('Grow tomatoes.')) && !json(final).includes(brief.goal), json(final))
})

test('PROJECT-EDIT-PER-01 the edit outlives a restart: name, look, purpose and the brief', async (t) => {
  const w = await filedWorld(t, { doc: boardOf({ icons: [KEPT] }) })
  accepted(await w.edit(P.own, { ...NEW, icon: KEPT.id, color: 'magenta' }))
  const [record, worn] = [clone(w.project(P.own)), w.worn(P.own)]
  const next = await w.restarted()
  assert.deepEqual([next.project(P.own).brief, next.worn(P.own), await goalOf(next, P.own), next.project(P.own).name], [record.brief, worn, NEW.goal, NEW.name])
  accepted(await next.edit(P.own, { color: null, icon: 'folder' }))
  assert.deepEqual(next.worn(P.own), { icon: 'folder', drawnIcon: null, iconColor: null, iconRevision: 2 })
})

// ------------------------------------------------------------------------------- what its session is told
/** `text` says `what` changed, before -> after. */
const says = (text, before, after) => assert.ok(text.includes(before + ' -> ' + after), json([before, after]) + ' in ' + json(text))
test('PROJECT-EDIT-ST-03 a new name, icon and colour: one notice for the save, each change before -> after, that wakes nobody and is read with the session\'s next message, once', async (t) => {
  const w = await world(t)
  const was = w.project(P.own).name
  accepted(await w.edit(P.own, { name: NEW.name, icon: NEW.icon, color: NEW.color }))
  assert.deepEqual([toldAll(w).length, told(w).map((r) => r.wake)], [1, [false]], 'its own session alone, not woken')
  const text = shown(w, told(w)[0])
  assert.ok(text.includes(HEAD), text)
  says(text, json(was), json(NEW.name)); says(text, 'folder', NEW.icon); says(text, 'none', NEW.color)
  assert.equal(/purpose|is for/i.test(text), false, 'nothing of what did not change: ' + text)
  assert.equal(withWords(await w.projectTurn(P.own), HEAD).length, 1, 'read')
  assert.equal(withWords(await w.projectTurn(P.own), HEAD).length, 0, 'once')
  // Only what the next save changes; a kept icon by its name.
  accepted(await w.edit(P.own, { icon: KEPT.id, color: NEW.color }))
  const [{ text: next }] = withWords(await w.projectTurn(P.own), HEAD)
  assert.match(next, /rocket -> [^.]*fbtest leaf/)
  assert.deepEqual([next.includes(NEW.name), next.includes('violet')], [false, false], next)
  accepted(await w.edit(P.own, { icon: OTHER.id }))
  accepted(await w.edit(P.own, { color: null }))
  const two = withWords(await w.projectTurn(P.own), HEAD)
  assert.equal(two.map((r) => r.text).join('\n').split(HEAD).length - 1, 2, 'two saves, each told')
})

test('PROJECT-EDIT-ST-04 a new purpose wakes the session with the old and the new text and has it bring its running tasks in line; what else that save changed is in the same notice', async (t) => {
  for (const more of [{}, { name: NEW.name, color: 'mint' }]) {
    const w = await world(t)
    const [was, name] = [await goalOf(w, P.own), w.project(P.own).name]
    accepted(await w.edit(P.own, { goal: NEW.goal, ...more }))
    assert.deepEqual([toldAll(w).length, told(w).map((r) => r.wake)], [1, [true]], 'one, and it wakes')
    const text = shown(w, told(w)[0])
    assert.ok(text.indexOf(was) >= 0 && text.indexOf('Grow tomatoes.') > text.indexOf(was) && text.includes('And beans, from April on.'), 'before, then after: ' + text)
    assert.match(text, /task/i, text)
    if (more.name) { says(text, json(name), json(NEW.name)); says(text, 'none', 'mint') } else assert.equal(text.includes(' -> '), false, text)
    assert.equal(withWords(await w.projectTurn(P.own), HEAD).length, 1)
  }
})

test('PROJECT-EDIT-EP-06 a Project without a session is edited like any other and nobody is told', async (t) => {
  const w = await world(t)
  const lanes = w.io.project.length
  accepted(await w.edit(LEGACY.id, NEW))
  await w.settle(12)
  assert.deepEqual([w.project(LEGACY.id).name, w.worn(LEGACY.id).icon, w.worn(LEGACY.id).iconColor, await goalOf(w, LEGACY.id)], [NEW.name, NEW.icon, NEW.color, NEW.goal])
  assert.equal(w.io.project.length, lanes, 'no message')
  assert.equal(json([w.doc().facts ?? {}, w.doc().outbox ?? []]).includes(HEAD), false, 'none waits on the board')
})

test('PROJECT-EDIT-ST-05 a Project whose start failed is edited too; once its session has started it is told of that edit, once', async (t) => {
  const X = 'p_10000000-0000-4000-8000-000000000098'
  const doc = boardOf()
  const w = await iconWorld(t, { doc: { ...doc, projects: [...doc.projects, projectRecord({ id: X, name: 'fbtest failed', parent: P.own, status: 'start-failed' })] } })
  accepted(await w.edit(X, { name: NEW.name, goal: NEW.goal }))
  await w.settle(12)
  assert.deepEqual([w.project(X).name, await goalOf(w, X), told(w, X)], [NEW.name, NEW.goal, []], 'nobody is there to tell yet')
  w.planEnsure(() => ({ admitted: true, briefAdmitted: true }))
  accepted(await w.page('/api/fishball-taskboard/project/start', { projectId: X }))
  await w.settle(30)
  assert.equal(told(w, X).length, 1)
  assert.ok(shown(w, told(w, X)[0]).includes('Grow tomatoes.'))
})

test('PROJECT-EDIT-ST-07 a Project without a session, its purpose edited, is for what the brief says that it is started with after that', async (t) => {
  const w = await world(t)
  accepted(await w.edit(LEGACY.id, { goal: NEW.goal }))
  assert.equal(await goalOf(w, LEGACY.id), NEW.goal)
  w.planEnsure(() => ({ admitted: true, briefAdmitted: true }))
  const brief = { goal: 'fbtest the later brief', criteria: 'fbtest criteria', background: 'fbtest background' }
  accepted(await w.page('/api/fishball-taskboard/project/start', { projectId: LEGACY.id, ...brief }))
  assert.equal(await goalOf(w, LEGACY.id), brief.goal)
  const live = evaluateContexts(await w.infoOf(LEGACY.id)).map((context) => context.text).join('\n')
  assert.equal(live.includes('goalEditedByOwner'), false, live.slice(0, 600))
})

test('PROJECT-EDIT-EP-07 main is told nothing of an edit, and a Project session\'s own drawing or main\'s is no edit', async (t) => {
  const w = await world(t)
  await w.drawn({ svg: svgOf(5) }, P.own)
  await w.drawn({ svg: svgOf(6), for: 'project' })
  assert.deepEqual(toldAll(w), [])
  accepted(await w.edit(P.own, NEW))
  assert.deepEqual([P.default, P.root, P.sib, P.child].map((id) => told(w, id).length), [0, 0, 0, 0])
})

// ------------------------------------------------------------------------------- a new Project's look
test('PROJECT-CREATE-LOOK-EP-01 project/create takes an icon and a colour as the edit does: built-in, kept, each colour, none, or neither', async (t) => {
  const w = await world(t)
  const rows = [
    [{}, 'folder', null, null], [{ icon: 'flask' }, 'flask', null, null], [{ color: 'leaf' }, 'folder', null, 'leaf'], [{ icon: 'book', color: null }, 'book', null, null],
    [{ icon: KEPT.id, color: 'magenta' }, 'folder', 1, 'magenta'], [{ icon: OTHER.id }, 'folder', 2, null], ...COLORS.map((color) => [{ icon: 'flag', color }, 'flag', null, color]),
  ]
  for (const [i, [look, icon, n, color]] of rows.entries()) {
    const starts = w.projectCalls.ensure.length
    const out = await w.page(ROUTE.create, { name: 'fbtest new ' + i, goal: 'fbtest goal', ...look })
    assert.deepEqual([out.status, out.ok], [ICONS.status.ok, true], json(out))
    const { iconRevision, ...worn } = w.worn(out.project.id)
    assert.deepEqual(worn, { icon, drawnIcon: n === null ? null : drawingOf(n), iconColor: color }, json(look))
    assert.equal(iconRevision, n === null ? 0 : 1, json(look) + ': the revision')
    assert.deepEqual([out.project.icon, out.project.iconColor, out.project.drawnIcon], [worn.icon, worn.iconColor, worn.drawnIcon], 'the answer')
    assert.equal(w.projectCalls.ensure.length, starts + 1, 'its session starts')
  }
  assert.deepEqual(toldAll(w), [], 'no edit')
})

test('PROJECT-CREATE-LOOK-DT-01 a look no edit takes makes no Project: invalid-input on the field, nothing written or started', async (t) => {
  const w = await world(t)
  const starts = w.projectCalls.ensure.length
  for (const [field, value] of BAD.filter(([field]) => ['icon', 'color'].includes(field))) refusedStill(w, w.still(), await w.page(ROUTE.create, { name: 'fbtest new', goal: 'fbtest goal', [field]: value }), CODE.input, field, json([field, value]))
  assert.equal(w.projectCalls.ensure.length, starts)
})

test('PROJECT-EDIT-EP-08 built-in ids and kept ids never meet: a kept icon is chosen by its own id and main\'s choices stay out of an edit', async (t) => {
  const w = await iconWorld(t, { doc: boardOf({ icons: [KEPT] }), look: mainIconOf({ saved: { icon: 'chat', color: 'blue' } }) })
  for (const icon of BUILT_INS) assert.equal(accepted(await w.edit(P.own, { icon })).project.icon, icon)
  // Fishball's own presets that no Project has.
  for (const icon of ['fishball', 'chat']) refusedStill(w, w.still(), await w.edit(P.own, { icon }), CODE.input, 'icon', icon)
})
