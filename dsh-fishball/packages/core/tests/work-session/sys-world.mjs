/**
 * Relayed work sessions on a real DSH, child side of ../work-session-system.test.mjs: core's ops plus what DSH itself holds of a
 * session (in memory, stored, cached), DSH's own prompt, and a stand-in of the task board's port. Harness only.
 */
import { randomUUID } from 'node:crypto'
import { CORE_WORLD } from '../support/core-world-names.mjs'
import { ops as coreOps } from '../support/core-world-ext.mjs'
import { SYS } from './sys-names.mjs'
export { prepare, ready } from '../support/core-world-ext.mjs'

export function ops(input) {
  const { ctx, model } = input
  const cache = () => ctx.get('storageDomain')?.get(SYS.cache.domain)?.table(SYS.cache.table)
  let withdraw
  return {
    ...coreOps(input),
    /** Every session id DSH has: in memory, stored, and in its projection cache. */
    async everywhere() {
      return { live: ctx.sessions.list().map(({ id }) => id), stored: (await ctx.sessionPersistence.list()).map(({ header }) => header.id), cached: [...cache().keys()] }
    },
    /** A session of DSH's own under a given id. */
    async createNamed({ sessionId, cwd }) { return (await ctx.sessionController.create({ cwd, sessionId })).sessionId },
    /** What DSH's own conversation page reads of a session. */
    pageEvents: async ({ sessionId }) => (await ctx.sessionController.events({ address: { kind: 'session', sessionId } }, new AbortController().signal)).records.map((record) => record.event ?? record),
    titleOf: async ({ sessionId }) => (await ctx.sessionController.projections({ sessionId }, new AbortController().signal)).values?.[SYS.title] ?? null,
    /** The owner's prompt through DSH's own controller; `{ok}` or its refusal's code. */
    async prompt({ sessionId, text }) {
      const before = model.requests.length
      const told = (error) => ({ ok: false, code: error?.code ?? error?.kind ?? null, message: String(error?.message ?? error) })
      let answer
      try {
        const result = await ctx.sessionController.prompt({ sessionId, requestId: randomUUID(), mode: 'queue', content: [{ type: 'text', text }] }, new AbortController().signal)
        answer = result?.error === undefined ? { ok: true } : told(result.error)
      } catch (error) { answer = told(error) }
      return { ...answer, agent: ctx.agents.get(sessionId) !== undefined, requests: model.requests.slice(before).filter((request) => request.sessionId === sessionId).length }
    },
    /** The board's port: every work session is `taskId`'s, whose own session is `session`. */
    holdTask({ taskId, session }) {
      withdraw?.()
      withdraw = ctx.get(CORE_WORLD.services.instance).taskPort.register({
        check: async () => ({ ok: true }), attach: async () => ({ ok: true, bindingId: 'fbtest-binding' }),
        workOwner: () => ({ taskId, stepId: null, bindingId: 'fbtest-binding' }), taskSessionIdFor: () => session,
        taskStanding: () => ({ taskSessionId: session, generation: 1, open: true }), ownerTold: async () => ({ ok: true }),
      })
      return true
    },
    dropTask() { withdraw?.(); withdraw = undefined; return true },
  }
}
