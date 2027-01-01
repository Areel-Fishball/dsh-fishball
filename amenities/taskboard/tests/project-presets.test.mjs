/**
 * What the board does for the presets, which belong to Projects (dsh-fishball/DESIGN.md §50): a Project is created with one (§50.6), and with a
 * deleted Project core deletes its own (§50.1). World: ./accept/world.mjs, the board's real parts over core restated at its contract.
 * Techniques: BVA (none, one, several), DT (what core finds × what is stored), ST (an interrupted deletion, a replay), EP (core with and without presets).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { acceptWorld, json, P, STATUS } from './accept/world.mjs'

const ok = (out, what) => { assert.equal(out?.ok, true, what + ': ' + json(out)); return out }

/* ---- Deleting a Project ---- */

/** Core with presets: what it was asked, and the board as it stood when it was to delete. */
function library(of = {}) {
  const calls = { counted: [], removed: [] }
  const seat = {
    calls, w: undefined,
    members: {
      projectSessions: { archived: () => false, archive: async () => ({ ok: true }) },
      presets: {
        count(projectIds) { calls.counted.push([...projectIds].sort()); return projectIds.reduce((sum, id) => sum + (of[id] ?? 0), 0) },
        async removeProjects(projectIds) {
          const { projects, tasks } = seat.w.doc()
          calls.removed.push({ projectIds: [...projectIds].sort(), there: projects.map(({ id }) => id).sort(), open: tasks.filter(({ status }) => ![STATUS.done, STATUS.dropped].includes(status)).map(({ id }) => id) })
          await seat.during?.()
        },
      },
    },
  }
  return seat
}
const ALL = [P.main, P.top, P.mid, P.low, P.side].sort()
const remove = (w, body) => w.owner('deleteProject', body)

for (const [what, members, of, presets] of [
  ['a core without a library', { presets: undefined }, {}, 0],
  ['no preset', {}, {}, 0],
  ['one rule', {}, { [P.low]: 1 }, 1],
  ['presets of the Project, of one below it and of others', {}, { [P.mid]: 2, [P.low]: 1, [P.top]: 5, [P.main]: 7 }, 3],
]) {
  test('PPR-BVA-02 the preview of a deletion says how many presets go with the removed Projects, and deletes none: ' + what + ', ' + presets, async (t) => {
    const core = library(of)
    const w = core.w = await acceptWorld(t, { members: { ...core.members, ...members } })
    const shown = ok(await remove(w, { id: P.mid }), 'previewed').preview
    assert.deepEqual([shown.presets, shown.project_ids.toSorted()], [presets, [P.mid, P.low].sort()])
    const asked = ok(await w.owner('project', { action: 'delete', id: P.mid }), 'previewed for main').preview
    assert.equal(asked.presets, presets, 'main reads the same')
    assert.deepEqual(core.calls.removed, [])
  })
}

test('PPR-ST-03 a confirmed deletion deletes the presets of every removed Project once, when its tasks are closed and its Projects still stand', async (t) => {
  const core = library({ [P.mid]: 1 })
  const w = core.w = await acceptWorld(t, { members: core.members })
  const ids = [await w.add({ project: P.mid }), await w.add({ project: P.low })]
  const other = await w.add({ project: P.top })
  const { confirm_token: token } = ok(await remove(w, { id: P.mid }), 'previewed').preview
  const done = ok(await remove(w, { id: P.mid, confirm_token: token }), 'deleted')
  assert.deepEqual(core.calls.removed, [{ projectIds: [P.mid, P.low].sort(), there: ALL, open: [other] }])
  assert.deepEqual([w.doc().projects.map(({ id }) => id).sort(), ids.map((id) => w.task(id).status)], [[P.main, P.top, P.side].sort(), [STATUS.dropped, STATUS.dropped]])
  // The same token again answers the same receipt and deletes nothing more.
  assert.deepEqual(ok(await remove(w, { id: P.mid, confirm_token: token }), 'again').deleted, done.deleted)
  assert.equal(core.calls.removed.length, 1)
})

test('PPR-EP-03 with a core that has no library a Project is deleted as before', async (t) => {
  const w = await acceptWorld(t, { members: { ...library().members, presets: undefined } })
  const { confirm_token: token } = ok(await remove(w, { id: P.mid }), 'previewed').preview
  ok(await remove(w, { id: P.mid, confirm_token: token }), 'deleted')
  assert.equal(w.doc().projects.some(({ id }) => id === P.mid), false)
})

test('PPR-DT-02 a deletion that is refused (a stale token) deletes no preset', async (t) => {
  const core = library({ [P.mid]: 1 })
  const w = core.w = await acceptWorld(t, { members: core.members })
  const { confirm_token: token } = ok(await remove(w, { id: P.mid }), 'previewed').preview
  await w.add({ project: P.low })
  assert.equal((await remove(w, { id: P.mid, confirm_token: token })).ok, false)
  assert.deepEqual([core.calls.removed, w.doc().projects.some(({ id }) => id === P.mid)], [[], true])
})

/** Where the program was cut off, by what the board had stored then. */
const CUTS = Object.freeze({
  'before its first task was closed': ({ deletion }) => deletion.closed.length === 0,
  'when its tasks were closed, before the Projects were gone': ({ deletion }) => deletion.closed.length === deletion.task_ids.length,
})
for (const [where, cut] of Object.entries(CUTS)) {
  test('PPR-ST-04 a deletion that was interrupted ' + where + ' deletes the presets when it goes on', async (t) => {
    const core = library({ [P.mid]: 1 })
    const w = core.w = await acceptWorld(t, { members: core.members })
    const id = await w.add({ project: P.low })
    const { confirm_token: token } = ok(await remove(w, { id: P.mid }), 'previewed').preview
    const writes = w.writes()
    ok(await remove(w, { id: P.mid, confirm_token: token }), 'deleted')
    const stored = writes.map(({ doc }) => doc).find((doc) => doc.deletion && cut(doc))
    assert.ok(stored?.deletion, 'precondition: the board was stored at that point')
    const again = library({ [P.mid]: 1 })
    const { next } = await w.restart(stored, { members: again.members })
    again.w = next
    await next.service.recoverDeletion()
    assert.deepEqual(again.calls.removed, [{ projectIds: [P.mid, P.low].sort(), there: ALL, open: [] }])
    assert.deepEqual([next.doc().projects.some((project) => project.id === P.mid), next.task(id).status, next.doc().deletion ?? null], [false, STATUS.dropped, null])
  })
}

/* ---- A Project created with a preset (§50.6) ---- */

const BRIEF = Object.freeze({ goal: 'fbtest goal', criteria: 'fbtest criteria', background: 'fbtest background' })
/** Core that finds the preset `ui` from the top Project, and each look for one. */
async function creating(t, { presets = {} } = {}) {
  const looked = []
  const members = {
    projectSessions: {
      archived: () => false, reserve: ({ requestId }) => ({ sessionId: 'session-fishball-project-' + requestId }),
      ensure: async ({ sessionId }) => ({ ok: true, sessionId, state: 'admitted' }),
    },
    presets: { count: () => 0, removeProjects: async () => {}, async choose(args) { looked.push(args); return args.name === 'ui' ? { projectId: P.top, name: 'ui' } : undefined }, ...presets },
  }
  const w = await acceptWorld(t, { members })
  const create = (args, requestId = 'call-1') => w.service.project({ action: 'create', name: 'fbtest new', parent_project_id: P.mid, ...BRIEF, ...args }, { scope: { role: 'main', projectId: P.main }, sessionId: 'session-fbtest-accept-main', requestId })
    .catch((error) => ({ ok: false, code: error.code, field: error.field }))
  return { w, looked, create, made: () => w.doc().projects.find(({ name }) => name === 'fbtest new') }
}

test('PPR-DT-01 a create with a preset stores the one core finds from the parent up, and the port names it; without one it stores none', async (t) => {
  const { w, looked, create, made } = await creating(t)
  ok(await create({ preset: 'ui' }), 'created')
  assert.deepEqual([looked, made().preset], [[{ parentId: P.mid, name: 'ui' }], { projectId: P.top, name: 'ui' }])
  assert.deepEqual(w.service.taskPort.projectPresets(), { [made().id]: { projectId: P.top, name: 'ui' } })
  const plain = await creating(t)
  ok(await plain.create({ parent_project_id: undefined }), 'created')
  assert.deepEqual([plain.looked, Object.hasOwn(plain.made(), 'preset'), plain.w.service.taskPort.projectPresets()], [[], false, {}])
})

for (const [what, args, presets] of [['a name that core does not find', { preset: 'nobody' }, {}], ['null', { preset: null }, {}], ['a core that has no presets', { preset: 'ui' }, { choose: undefined }]]) {
  test('PPR-DT-02 a create is refused by the field for ' + what + ', and no Project is made', async (t) => {
    const { create, made } = await creating(t, { presets })
    const out = await create(args)
    assert.deepEqual([out.ok, out.field, made()], [false, 'preset', undefined], json(out))
  })
}

test('PPR-ST-01 a replayed create finds its Project though the preset is gone since; one with another preset is refused', async (t) => {
  let there = true
  const { create, made } = await creating(t, { presets: { choose: async ({ name }) => (there ? { projectId: P.top, name } : undefined) } })
  ok(await create({ preset: 'ui' }), 'created')
  const { id } = made()
  there = false
  assert.equal(ok(await create({ preset: 'ui' }), 'replayed').project.id, id)
  const other = await create({ preset: 'other' })
  assert.deepEqual([other.ok, other.field], [false, 'preset'])
})

test('PPR-EP-04 a Project session opens a sub-Project with a preset, found from its own Project up (§49.1)', async (t) => {
  const { w, looked, made } = await creating(t)
  const sessionId = w.doc().projects.find(({ id }) => id === P.mid).projectSessionId
  const open = (args, requestId) => w.service.project({ action: 'create', name: 'fbtest new', ...BRIEF, ...args }, { scope: { role: 'project', projectId: P.mid }, sessionId, requestId, ownerWords: [{ type: 'text', text: 'fbtest open one' }] })
  await assert.rejects(open({ preset: 'nobody' }, 'call-1'), { field: 'preset' })
  assert.equal(made(), undefined)
  ok(await open({ preset: 'ui' }, 'call-2'), 'opened')
  assert.deepEqual([looked, made().parent_project_id, made().preset], [[{ parentId: P.mid, name: 'nobody' }, { parentId: P.mid, name: 'ui' }], P.mid, { projectId: P.top, name: 'ui' }])
})

test('PPR-EP-05 the owner\'s own form creates a Project with a preset beside its icon and colour', async (t) => {
  const { w, looked, made } = await creating(t)
  ok(await w.owner('createProjectRoute', { name: 'fbtest new', goal: 'fbtest goal', icon: 'rocket', color: 'leaf', preset: 'ui' }), 'created')
  assert.deepEqual([looked, made().icon, made().preset], [[{ parentId: P.main, name: 'ui' }], 'rocket', { projectId: P.top, name: 'ui' }])
})
