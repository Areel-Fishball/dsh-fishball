// A block may not wait for a dropped task (requirement only): that is never done, and nobody would hear of the card again. A task dropped
// after the block was set tells the manager as before (other suites). EP: who sets the wait: a manager's update, add and, since a task names
// no other task itself (DESIGN §46.4), its `block` and its approval of what the task asked to wait for.
import assert from 'node:assert/strict'
import test from 'node:test'
import { P, S, T1, accepted, json, watchWorld } from './simple-watch/world.mjs'

const block = (taskId) => ({ reason: 'fbtest waits', hook: { kind: 'dependency', taskId } })
const item = { title: 'fbtest new', goal: 'g', criteria: 'c', background: 'b', status: S.blocked }
const lead = (w, action, args) => w.manage(P.own, 'taskboard_task', { action, taskId: T1.own, ...args })
/** The task asked to wait for what it needs first; answers the request's id. */
const asked = async (w) => accepted(await w.own(T1.own, 'taskboard_block_own', { taskId: T1.own, block: { reason: 'fbtest waits', hook: { kind: 'prerequisites', needs: ['fbtest the other result'] } } })).requestId
for (const [how, { given = () => {}, call, field = 'block.hook.taskId' }] of Object.entries({
  'its manager\'s update': { call: (w, on) => w.change(T1.own, { status: S.blocked, block: block(on) }) },
  'a new task': { call: (w, on) => w.manage(P.own, 'taskboard_add', { tasks: [{ ...item, block: block(on) }] }) },
  'its manager\'s own block': { call: (w, on) => lead(w, 'block', { taskIds: [on], reason: 'fbtest waits' }), field: 'taskIds' },
  'the approved wait of the task': { given: asked, call: (w, on, requestId) => lead(w, 'approve_block', { requestId, taskIds: [on] }), field: 'taskIds' },
})) {
  test('DEP-DROPPED-EP-01 ' + how + ' that waits for a dropped task is refused with the field and a hint, and nothing is written; one on an open task is taken', async (t) => {
    const w = await watchWorld(t)
    accepted(await w.change(T1.own2, { status: S.dropped }))
    const kept = await given(w)
    const before = json(w.doc().tasks)
    const out = await call(w, T1.own2, kept)
    assert.deepEqual([out.ok, out.code, String(out.field).endsWith(field), /dropped/.test(out.hint)], [false, 'invalid-input', true, true], json(out))
    assert.equal(json(w.doc().tasks), before)
    const { created: [open] } = accepted(await w.manage(P.own, 'taskboard_add', { tasks: [{ ...item, status: S.inProgress }] }))
    accepted(await call(w, open.id, kept))
  })
}
