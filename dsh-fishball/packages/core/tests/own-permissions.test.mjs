// A task session's own permission request held by src/asks/own-permissions.js, over stand-ins for the queue and DSH's request:
// the directory its card names, and the time its manager has to answer (the owner's review points of 2026-12-25).
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mock, test } from 'node:test'

// DSH's package is not installed beside core's source: its definition helper only hands the definition back.
registerHooks({ resolve: (specifier, context, next) => (specifier === '@deepseek-ai/dsh-tools' ? { url: 'data:text/javascript,export const defineTool = (tool) => tool', shortCircuit: true } : next(specifier, context)) })
const { createOwnPermissions } = await import('../src/asks/own-permissions.js')

const LIMIT_MS = 10 * 60_000
const CWD = '/tasks/one'
const SECRET = 'hunter2'

function world({ reachable = true } = {}) {
  const wakes = []
  const own = createOwnPermissions({
    mode: 'workspace-write', isBound: () => true, projectOf: () => 'proj', sessionOf: () => 'session', titleOf: () => 'Title', reachable: () => reachable,
    enqueueForProject: async (_projectId, input) => { wakes.push(input) }, enqueueForTask: async (_taskId, input) => { wakes.push(input) },
  })
  let listener
  own.hold({ on: (_event, fn) => { listener = fn } }, { taskId: 't1' })
  const tool = own.toolFor(() => 'proj')
  return {
    own, wakes, cards: () => own.cards.questions.list(),
    /** DSH asks for the call. */
    ask(toolName, args, { place = '', signal } = {}) {
      const events = [{ type: 'assistant/message', data: { message: { content: [{ type: 'tool-call', id: 'call', name: toolName, arguments: args }] } } }]
      return listener({ toolName, callId: 'call', signal, reason: `escalate sandbox to danger-full-access${place}: why`, agent: { id: 's1', session: { header: { cwd: CWD }, snapshotEvents: () => events } } }, () => 'next')
    },
    answer: (args) => tool.execute(args, {}),
  }
}
const flush = () => new Promise((resolve) => { setImmediate(resolve) })

for (const [note, toolName, args, place, expected] of [
  ['no directory of its own', 'bash', { command: 'ls' }, '', CWD],
  ['an absolute one', 'bash', { command: 'rm -rf build', workdir: '/Users/x/app' }, '', '/Users/x/app'],
  ['a relative one', 'bash', { command: 'ls', workdir: 'sub' }, '', CWD + '/sub'],
  ['pwsh', 'pwsh', { command: 'ls', workdir: '/Users/x/app' }, '', '/Users/x/app'],
  ['a tool that takes none', 'write', { file_path: '/x', content: 'y', workdir: '/Users/x/app' }, '', CWD],
  ['another machine', 'bash', { command: 'ls', host: 'box' }, ' on box in /srv', 'box:/srv'],
  ['another machine, a relative one', 'bash', { command: 'ls', host: 'box', workdir: 'sub' }, ' on box in /srv', 'box:/srv/sub'],
  ['one with a credential', 'bash', { command: 'ls', workdir: '/x/token=' + SECRET }, '', undefined],
]) test('OWN-DIR-DT-01 the call names ' + note + ' → the card names the directory it runs in', async () => {
  const w = world({ reachable: false })
  void w.ask(toolName, args, { place })
  await flush()
  const [card] = w.cards()
  assert.equal(card.approval.assessment.workdir, expected)
  assert.equal(card.approval.reason, 'why')
  assert.equal(JSON.stringify(card).includes(SECRET), false)
})

/** One request asked under mocked time; the timers are real again after the test. */
async function timed(t, options) {
  mock.timers.enable({ apis: ['setTimeout'] })
  t.after(() => mock.timers.reset())
  const w = world()
  const outcome = w.ask('bash', { command: 'ls' }, options)
  await flush()
  return { w, outcome, id: w.wakes[0].key }
}
test('OWN-TIME-BVA-01 the manager does not answer → no card just before 10 minutes, one at 10 minutes; its late answer is not taken; the owner\'s allow is', async (t) => {
  const { w, outcome, id } = await timed(t)
  mock.timers.tick(LIMIT_MS - 1)
  assert.equal(w.cards().length, 0)
  mock.timers.tick(1)
  assert.deepEqual(w.cards().map(({ cardId }) => cardId), [id])
  assert.equal(w.own.wakeSource.isCurrent({ payloadRef: { asked: id } }), false, 'an unread wake is no longer told')
  assert.equal((await w.answer({ requestId: id, action: 'refuse', reason: 'late' })).ok, false)
  mock.timers.tick(LIMIT_MS)
  assert.equal(w.cards().length, 1, 'once')
  await w.own.cards.questions.onAnswer({ cardId: id, selected: ['Allow once'] })
  assert.equal(await outcome, 'allowed-once')
  assert.equal(w.cards().length, 0)
})
test('OWN-TIME-ST-01 refused, sent up, or stopped before the 10 minutes → they change nothing later', async (t) => {
  const refused = await timed(t)
  assert.equal((await refused.w.answer({ requestId: refused.id, action: 'refuse', reason: 'no' })).ok, true)
  mock.timers.tick(LIMIT_MS)
  assert.deepEqual([await refused.outcome, refused.w.cards().length], ['rejected', 0])
  mock.timers.reset()
  const up = await timed(t)
  assert.equal((await up.w.answer({ requestId: up.id, action: 'ask_owner' })).ok, true)
  mock.timers.tick(LIMIT_MS)
  assert.equal(up.w.cards().length, 1)
  mock.timers.reset()
  const stop = new AbortController()
  const stopped = await timed(t, { signal: stop.signal })
  stop.abort()
  mock.timers.tick(LIMIT_MS)
  assert.deepEqual([await stopped.outcome, stopped.w.cards().length], ['cancelled', 0])
})
