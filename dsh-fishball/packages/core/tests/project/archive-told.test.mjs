/**
 * The session above an archived Project is told at that moment, also when it is asleep (the owner, 2026-12-25): the real core and the
 * real fishball-taskboard row in one booted DSH; only the model is scripted. Which other sessions hear nothing, and the deletion of an
 * archived Project, are in the taskboard's archive-told suite.
 */
import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { board, boot, call, carrying, createProject, history, idle, next, restart, when } from './owner-answer/harness.mjs'

const BRIEF = Object.freeze({ goal: 'fbtest goal', criteria: 'fbtest criteria', background: 'fbtest background' })
const TOLD = 'archived. Its final status'
let h, main, project
const below = []
before(async () => {
  ({ h, main } = await boot({ taskSessions: true }, { quietWindowSeconds: 1 }))
  project = await createProject()
  for (const _ of 'ab') {
    const name = next('below')
    await call(main, 'taskboard_project', { action: 'create', name, parent_project_id: project.id, ...BRIEF })
    const made = await when(async () => (await board()).projects.find((p) => p.name === name && p.projectSessionStatus === 'active' && p.projectHandoff.state === 'admitted'), 'the sub-Project has its brief')
    await idle(made.projectSessionId)
    below.push({ id: made.id, session: made.projectSessionId })
  }
  await idle(project.session)
}, { timeout: 200_000 })
after(() => h?.stop())

for (const [i, way] of ['DSH\'s own sidebar', 'the owner\'s page'].entries()) {
  test('ARCHIVE-TOLD-CORE archived by ' + way + ' while the session above is not even loaded: that session wakes and reads it, once', { timeout: 200_000 }, async () => {
    ;({ h, main } = await restart())
    assert.equal((await history(project.session)).live, null, 'precondition: asleep')
    const { id, session } = below[i]
    if (i === 0) assert.equal(await h.call('oaNativeArchive', { sessionId: session, archived: true }), true)
    else assert.equal((await h.request('/api/fishball-taskboard/project/archive', { method: 'POST', body: { id } })).json?.ok, true)
    const mine = async () => (await carrying(project.session, id)).filter((m) => m.text.includes(TOLD))
    await when(async () => (await mine()).length > 0, 'told')
    await idle(project.session)
    assert.equal((await mine()).length, 1)
  })
}
