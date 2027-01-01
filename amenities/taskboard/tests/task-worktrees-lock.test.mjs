// A work session belongs to its task for good (fishball-core's DESIGN §47): only core's guarded start attaches one, through the
// board's task port; no manager has a tool for it, and a task that moves takes its sessions with it. Black box, from the
// requirements only; world: ./task-worktrees/world.mjs. The port's own refusals are required-task-port's.
// Techniques: EP (each manager's tools and words), ST (attached -> moved -> closed).
import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateContexts } from './tb2a/world.mjs'
import { P, T1, TARGET, W1, accepted, fixture, json, refused, seedSession } from './ps1-worker/world.mjs'
import { S, accept, board, branchOf, entries, entry, kept, notices, quiet, unmerged, working } from './task-worktrees/world.mjs'

const REMOVED = /taskboard_(?:attach|detach)/

test('LOCK-EP-01 main and a Project session have no tool to attach or detach a work session, and nothing they read names one: tools, guide, snapshot, wakes', async (t) => {
  // Nobody leads these tasks yet, so each manager is woken to staff its own.
  const w = await board(t, { doc: fixture() })
  for (const manager of [P.default, P.own]) {
    const info = await w.infoOf(manager)
    const wakes = [...await w.projectTurn(manager), ...await w.projectTurn(manager)].map(({ text }) => text)
    assert.ok(info.sections.length > 0 && info.contexts.length > 0 && wakes.length > 0, 'precondition: a guide, a snapshot and a wake of ' + manager)
    const words = [
      ...[...info.tools].map(([name, { description, parameters }]) => json([name, description, parameters])),
      ...info.sections.map(({ text }) => String(typeof text === 'function' ? text({}) : text)),
      ...evaluateContexts(info).map(({ text }) => text),
      ...wakes,
    ]
    assert.deepEqual(words.filter((text) => REMOVED.test(text)), [], manager)
  }
})

test('LOCK-ST-01 a task moved to another Project keeps its task session, its work sessions and its worktrees; none of those sessions can come to another task, of either Project; its new manager ends it with its worktree and hears of it', async (t) => {
  const w = await board(t, { answer: () => kept('conflict') })
  const sessions = [await working(w, T1.own), await working(w, T1.own)]
  const bindings = json(w.doc().bindings)
  accepted(await w.manage(P.own, W1.update, { id: T1.own, project_id: P.sib }))
  await quiet(w)
  assert.equal(w.task(T1.own).project_id, P.sib, 'precondition: moved')
  assert.deepEqual([json(w.doc().bindings), entries(w), w.sessionOf(T1.own)], [bindings, [entry(T1.own)], seedSession(T1.own)])
  for (const taskId of [T1.own2, T1.sib]) for (const sessionId of sessions) {
    refused(await w.port().attach({ taskId, targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch, sessionId }), 'SESSION_ALREADY_BOUND', 'sessionId')
  }
  assert.equal(json(w.doc().bindings), bindings, 'refused without a trace')
  await accept(w, T1.own, P.sib)
  await quiet(w)
  assert.deepEqual([w.task(T1.own).status, entries(w)], [S.done, [unmerged(T1.own)]])
  assert.deepEqual([(await notices(w, P.own)).length, (await notices(w, P.sib)).filter(({ text }) => text.includes(branchOf(T1.own))).length], [0, 1])
})
