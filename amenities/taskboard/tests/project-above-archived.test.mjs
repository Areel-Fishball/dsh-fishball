// A sub-Project is not restored while a Project above it is archived (owner, 2027-01-01: 「如果副项目没有被复原的话，那子项目也不许恢复」,
// 副项目 being dictation for 父项目; it replaces 2026-12-24, when one could be restored alone). DESIGN §42.1 item 4, §42.6.
// ABOVE-RULE: who is refused, and what the refusal says; ABOVE-BACK: what the restore of the Project above brings back; ABOVE-RACE: a
// restore and an archive at the same time; ABOVE-DSH, ABOVE-150: how one still comes to stand under an archived Project, and what it does.
// World: ./project-archive/world.mjs, ROOT (under main) > OWN > CHILD, SIB beside OWN; every task closed, unless the case needs one.
// Techniques: decision table (which of the Projects above is archived, and how), state transition, error guessing (the two calls overlap).
import assert from 'node:assert/strict'
import test from 'node:test'
import { until } from 'fishball-test-helpers/wait'
import { P, T1, accepted, json, refused } from './ps1-worker/world.mjs'
import { project } from './ps1-worker/unstarted.mjs'
import { archive, archiveWorld, finished, leftBy150, natively, restores } from './project-archive/world.mjs'

const ABOVE = 'project-above-archived'
const UNAVAILABLE = 'project-session-unavailable'
const ALL = Object.freeze([T1.own, T1.own2, T1.child, T1.sib])
const closed = (t) => archiveWorld(t, { doc: finished(ALL) })
const standing = (w) => Object.fromEntries(['root', 'own', 'child', 'sib'].map((name) => [name, w.archived(P[name])]))

/** The restore of `id` is refused for `above`, by id and name, with nothing written and core not asked. */
async function refusedFor(w, id, above, label = '') {
  const facts = () => ({ doc: json(w.doc()), writes: w.writes().length, asked: w.requests('unarchive').length, archived: standing(w), lanes: w.io.project.length + w.io.task.length })
  const before = facts()
  const out = refused(await w.restore(id, { instruction: 'fbtest go on' }), ABOVE, undefined, label)
  const { name } = project(w, above)
  assert.deepEqual(out.above, { id: above, name }, label + ': ' + json(out))
  assert.ok(out.hint.includes(name), label + ': the hint names it')
  assert.deepEqual(facts(), before, label + ': nothing changed')
}

// ------------------------------------------------------------------------------------------------ the rule
for (const [how, prepare, id, above] of [
  ['archived along with its parent', async (w) => { await archive(w, P.own) }, P.child, P.own],
  ['archived before its parent', async (w) => { await archive(w, P.child); await archive(w, P.own) }, P.child, P.own],
  ['archived with the two above it: the highest is named', async (w) => { await archive(w, P.root) }, P.child, P.root],
  ['archived under a parent that went before the one above: the highest is named', async (w) => { await archive(w, P.own); await archive(w, P.root) }, P.child, P.root],
  ['its parent is active and the one above that archived, in DSH\'s sidebar', async (w) => { await archive(w, P.child); await natively(w, P.root, true) }, P.child, P.root],
  ['archived alone, its parent in DSH\'s sidebar', async (w) => { await archive(w, P.child); await natively(w, P.own, true) }, P.child, P.own],
]) {
  test('ABOVE-RULE-DT-01 a sub-Project ' + how + ': its restore is refused project-above-archived, nothing written and core not asked', async (t) => {
    const w = await closed(t)
    await prepare(w)
    await refusedFor(w, id, above, how)
  })
}
test('ABOVE-RULE-DT-02 an active sub-Project under a Project that DSH\'s sidebar archived is refused the same way: no instruction reaches it past the rule', async (t) => {
  const w = await closed(t)
  await natively(w, P.own, true)
  await refusedFor(w, P.child, P.own)
})
test('ABOVE-RULE-EP-01 only a Project above counts: with a sibling, a Project below or nothing else archived it is restored', async (t) => {
  const w = await closed(t)
  await archive(w, P.sib)
  await archive(w, P.child)
  await archive(w, P.own)
  accepted(await w.restore(P.own), 'a sibling, and the one below, which was archived before')
  assert.deepEqual(standing(w), { root: false, own: false, child: true, sib: true })
  accepted(await w.restore(P.child))
  accepted(await w.restore(P.sib))
  assert.deepEqual(standing(w), { root: false, own: false, child: false, sib: false })
})

// ------------------------------------------------------------------------------------------------ from the top down
test('ABOVE-BACK-ST-01 the restore of the Project above brings back what was archived along with it; one that went before stays, and can then be restored', async (t) => {
  const w = await closed(t)
  await archive(w, P.sib)
  await archive(w, P.root)
  accepted(await w.restore(P.root))
  assert.deepEqual(standing(w), { root: false, own: false, child: false, sib: true })
  accepted(await w.restore(P.sib))
  assert.equal(w.archived(P.sib), false)
})
test('ABOVE-BACK-ST-02 level by level: each archived by itself is restored once the one above it is back, also over a restart', async (t) => {
  const first = await closed(t)
  for (const id of [P.child, P.own, P.root]) await archive(first, id)
  const w = await first.restarted()
  await refusedFor(w, P.child, P.root)
  await refusedFor(w, P.own, P.root)
  accepted(await w.restore(P.root))
  await refusedFor(w, P.child, P.own)
  accepted(await w.restore(P.own))
  accepted(await w.restore(P.child))
  assert.deepEqual(standing(w), { root: false, own: false, child: false, sib: false })
})

// ------------------------------------------------------------------------------------------------ at the same time
/** Core's next `method` waits until `go()`; `reached`: core was asked. */
function hold(w, method) {
  const [gate, reached] = [Promise.withResolvers(), Promise.withResolvers()]
  const member = w.core.instance.projectSessions
  const original = member[method]
  member[method] = async (request) => { member[method] = original; reached.resolve(); await gate.promise; return original(request) }
  return { reached: reached.promise, go: gate.resolve }
}
test('ABOVE-RACE-EG-01 DSH is still archiving the Project above: the restore below is refused, and after it too', async (t) => {
  const w = await closed(t)
  await archive(w, P.child)
  const held = hold(w, 'archive')
  const going = w.byOwner(P.own)
  await held.reached
  await refusedFor(w, P.child, P.own, 'under way')
  held.go()
  accepted(await going)
  await refusedFor(w, P.child, P.own, 'archived')
})
for (const who of ['the owner', 'the parent\'s session']) {
  test('ABOVE-RACE-EG-02 DSH is still restoring a sub-Project: the archive of the one above, by ' + who + ', is refused project-session-unavailable; after it the archive takes both', async (t) => {
    const w = await closed(t)
    const by = () => (who === 'the owner' ? w.byOwner(P.own) : w.manage(P.root, 'taskboard_project', { action: 'archive', id: P.own }))
    await archive(w, P.child)
    const held = hold(w, 'unarchive')
    const going = w.restore(P.child)
    await held.reached
    refused(await by(), UNAVAILABLE)
    held.go()
    accepted(await going)
    accepted(await by())
    assert.deepEqual([P.own, P.child].map(w.archived), [true, true])
  })
}

// ------------------------------------------------------------------------------------------------ how one still stands there
const told = (w, id, count) => until(() => restores(w, id).length === count, 5_000, 20)
test('ABOVE-DSH-ST-01 DSH\'s own sidebar asks nobody: a sub-Project restored there goes on by itself under the archived Project, its task told once; the page\'s restore of the one above leaves it as it is', async (t) => {
  const w = await archiveWorld(t, { doc: finished([T1.own, T1.own2, T1.sib]) })
  await leftBy150(w, P.own)
  await natively(w, P.child, false)
  assert.ok(await told(w, T1.child, 1), 'told to go on')
  assert.deepEqual([w.archived(P.own), w.archived(P.child), w.standing(T1.child)], [true, false, false])
  accepted(await w.restore(P.own))
  assert.deepEqual([w.requests('unarchive').at(-1).projectSessionIds, restores(w, T1.child).length], [[w.session(P.own)], 1])
})
test('ABOVE-150-ST-01 a 1.5.0 board on which a sub-Project was restored alone is left as it is: it stays active over the start, its task is at work; archived again it waits for the one above', async (t) => {
  const first = await archiveWorld(t, { doc: finished([T1.own, T1.own2, T1.sib]) })
  await leftBy150(first, P.own)
  first.state.archivedProjects.delete(first.session(P.child))
  const w = await first.restarted()
  assert.deepEqual([w.archived(P.own), w.archived(P.child), w.standing(T1.child)], [true, false, false])
  accepted(await w.finish(P.child, T1.child))
  accepted(await w.byOwner(P.child))
  await refusedFor(w, P.child, P.own)
})
