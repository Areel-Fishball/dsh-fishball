// A block may not wait for a dropped task (requirement only): that is never done, and nobody would hear of the card again. A task dropped
// after the block was set tells the manager as before (other suites). EP: who blocks (a manager's update and add, a task's own block).
import assert from 'node:assert/strict'
import test from 'node:test'
import { P, S, T1, accepted, json, watchWorld } from './simple-watch/world.mjs'

const block = (taskId) => ({ reason: 'fbtest waits', hook: { kind: 'dependency', taskId } })
const item = { title: 'fbtest new', goal: 'g', criteria: 'c', background: 'b', status: S.blocked }
for (const [how, call] of Object.entries({
  'its manager\'s update': (w, on) => w.change(T1.own, { status: S.blocked, block: block(on) }),
  'a new task': (w, on) => w.manage(P.own, 'taskboard_add', { tasks: [{ ...item, block: block(on) }] }),
  'the task\'s own block': (w, on) => w.own(T1.own, 'taskboard_block_own', { taskId: T1.own, block: block(on) }),
})) {
  test('DEP-DROPPED-EP-01 ' + how + ' that waits for a dropped task is refused with the field and a hint, and nothing is written; one on an open task is taken', async (t) => {
    const w = await watchWorld(t)
    accepted(await w.change(T1.own2, { status: S.dropped }))
    const before = json(w.doc().tasks)
    const out = await call(w, T1.own2)
    assert.deepEqual([out.ok, out.code, String(out.field).endsWith('block.hook.taskId'), /dropped/.test(out.hint)], [false, 'invalid-input', true, true], json(out))
    assert.equal(json(w.doc().tasks), before)
    const { created: [open] } = accepted(await w.manage(P.own, 'taskboard_add', { tasks: [{ ...item, status: S.inProgress }] }))
    accepted(await call(w, open.id))
  })
}
