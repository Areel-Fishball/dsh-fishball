// Who hears that a Project was archived (the owner, 2026-12-25: "the moment of the archive tells the session above"; requirement only).
// Level: the real board row over ./project-archive/world.mjs (ROOT > OWN > CHILD, SIB beside OWN); with the real core and a session above
// that is not loaded: core's project/archive-told. Techniques: EP (each way into the archive), state transition (archived, restored, again).
import assert from 'node:assert/strict'
import test from 'node:test'
import { TB2A } from './tb2a/world.mjs'
import { P, T1, accepted, json, withWords } from './ps1-worker/world.mjs'
import { project, shown } from './ps1-worker/unstarted.mjs'
import { archive, archiveWorld, finished, natively } from './project-archive/world.mjs'

const SESSIONS = Object.freeze([P.default, P.root, P.own, P.sib, P.child])
/** The records on the lane of `session` that tell of the archive of Project `id`. */
const toldOf = (w, session, id) => w.managerLane(session).filter((r) => shown(w, r).includes(id) && /archived\. Its final status/.test(shown(w, r)))
/** `parent`'s session, and no other, has one waking notice of the archive of `id`; answers its text. */
function assertTold(w, id, parent) {
  assert.deepEqual(SESSIONS.map((session) => [session, toldOf(w, session, id).map((r) => r.wake)]), SESSIONS.map((session) => [session, session === parent ? [true] : []]))
  return shown(w, toldOf(w, parent, id)[0])
}
const BOARD = Object.freeze({ finished: () => finished([T1.own, T1.own2, T1.child, T1.sib]), open: () => finished([]) })
const WAYS = Object.freeze({
  'the owner\'s page': { id: P.own, run: (w) => archive(w, P.own) },
  'DSH\'s own sidebar': { id: P.own, doc: BOARD.open, run: (w) => natively(w, P.own, true) },
  'the tool of the session above': { id: P.sib, run: async (w) => { accepted(await w.manage(P.root, TB2A.tool.project, { action: 'archive', id: P.sib })); await w.settle(12) } },
})
for (const [way, { id, doc = BOARD.finished, run }] of Object.entries(WAYS)) {
  test('ARCHIVE-TOLD-EP-01 archived by ' + way + ': the session above is told at once, once, with a waking notice, and nobody else; asleep, it reads it in its next turn', async (t) => {
    const w = await archiveWorld(t, { doc: doc() })
    await run(w)
    assert.equal(w.archived(id), true, 'precondition')
    const text = assertTold(w, id, P.root)
    assert.ok(text.includes(project(w, id).name), text)
    // Nobody is in a turn there: core keeps it on that session's lane until it is.
    const got = await w.projectTurn(P.root)
    assert.equal(withWords(got, id).length, 1, json(got.map((r) => r.text)))
    assert.deepEqual(withWords(await w.projectTurn(P.root), id), [], 'not again')
  })
}
test('ARCHIVE-TOLD-EP-02 a sub-Project taken along: the session above the archived Project is told of that one, with what was done below it too; of the sub-Project itself no session is told', async (t) => {
  const w = await archiveWorld(t, { doc: BOARD.finished() })
  await archive(w, P.own)
  assert.equal(w.archived(P.child), true, 'precondition')
  // OWN has three done tasks and a dropped one, CHILD one done.
  const text = assertTold(w, P.own, P.root)
  assert.match(text, /\b4 done, 1 dropped/)
  assert.doesNotMatch(text, /unfinished/)
  assert.deepEqual(SESSIONS.flatMap((session) => toldOf(w, session, P.child)), [])
})
test('ARCHIVE-TOLD-EP-03 DSH\'s sidebar takes no sub-Project along: the notice counts the archived Project\'s own tasks only, and the sub-Project goes on', async (t) => {
  const w = await archiveWorld(t)
  await natively(w, P.own, true)
  assert.match(assertTold(w, P.own, P.root), /\b2 unfinished/)
  assert.equal(w.archived(P.child), false)
})
test('ARCHIVE-TOLD-ST-01 archived by the sidebar, restored and archived again: told once each time; a session that is no Project\'s tells nobody', async (t) => {
  const w = await archiveWorld(t)
  await natively(w, P.own, true)
  await natively(w, P.own, false)
  // The board looks a moment after DSH announced the restore.
  await new Promise((resolve) => setTimeout(resolve, 400))
  await natively(w, P.own, true)
  assert.equal(toldOf(w, P.root, P.own).length, 2)
  const before = w.frozen()
  w.hostEmit('workspace/session-archived', { sessionId: 'session-fbtest-other' })
  await w.settle(12)
  assert.equal(w.frozen(), before)
})
test('ARCHIVE-TOLD-EP-04 a Project whose parent session is itself archived: the notice waits there for the restore', async (t) => {
  const w = await archiveWorld(t)
  await natively(w, P.own, true)
  await natively(w, P.child, true)
  assertTold(w, P.child, P.own)
})
