/**
 * A Session that lives for one question: it is made through the shared factory (task-session.js), gets one message, and is closed as
 * soon as its first turn has ended, its time is up or the caller gives up. Users: one check of a board watch (check-session.js) and
 * the search for a plugin (../plugins/find-session.js). It is an ordinary stored Session marked as a child (`profile.origin`), so
 * DSH's sidebar leaves it out, gives it no title and never resumes it after a restart. DSH deletes no Session, so each stays in its
 * log. What it may use is its preset and the root its setup mounts; whatever needs a permission is refused at once, because nobody is
 * there to ask (`profile.approval`).
 */
import { freezeMessage } from '@deepseek-ai/dsh-llm'
import { createOrdinarySessionFactory } from './task-session.js'

/** What such a Session reads of DSH: its log events and how a turn ended. */
const HOST = Object.freeze({ event: 'session/event', turnEnd: 'turn/end', completed: 'completed' })

/**
 * @param {object} ctx - core main's row context; it owns the Sessions.
 * @param {{model: Function, follow(agentCtx: object, live: object): Promise<void>, profile: object, limitMs: number, closeMs: number, cancel: object,
 *   code: {timeout: string, noResult: string, cancelled: string, failed: string}}} options
 *   `model`/`follow`: the task-session model (task-model.js); `profile`: the factory's role profile; `cancel`: the cause a close gives
 *   DSH; `code`: how an end without an answer is named.
 * @returns {(request: {id: string, cwd: () => string, text: string, sourceKind: string, setup(agentCtx: object, answer: object): void, signal?: AbortSignal}) =>
 *   Promise<{code: string, given?: unknown}>} One Session, never rejected. `setup` mounts its root and tools; the tool that ends it puts
 *   its answer into `answer.given`. `code` is why the Session ended, even when an answer was given: DSH's own error code, or one of
 *   `code`. It settles once the Session is closed, so the caller's count of running ones is true.
 */
export function createOneShotSessions(ctx, { model, follow, profile, limitMs, closeMs, cancel, code }) {
  const codeOf = (error) => (typeof error?.code === 'string' && error.code !== '' ? error.code : code.failed)
  return async function run({ id, cwd, text, sourceKind, setup, signal }) {
    const answer = {}
    const over = new AbortController()
    const ended = Promise.withResolvers()
    const stop = (why) => { over.abort(); ended.resolve(why) }
    const cancelled = () => stop(code.cancelled)
    const timer = setTimeout(() => stop(code.timeout), limitMs)
    if (signal?.aborted) cancelled()
    else signal?.addEventListener('abort', cancelled, { once: true })
    let handle
    try {
      const { create } = createOrdinarySessionFactory(ctx, {
        model,
        async setup(agentCtx, live) {
          // The nearest root counts: this one may add to what the preset's allows.
          setup(agentCtx, answer)
          await follow(agentCtx, live)
          agentCtx.on(HOST.event, (session, event) => {
            if (session !== live.session || event.type !== HOST.turnEnd) return
            const reason = event.data?.reason
            ended.resolve(reason?.kind === HOST.completed ? code.noResult : codeOf(reason?.error))
          })
        },
      }, profile)
      ;({ handle } = await create({ taskId: id, cwd: cwd(), signal: over.signal }))
      const { agent } = handle
      if (!over.signal.aborted) agent.followup(freezeMessage({ id: agent.id + ':' + sourceKind, role: 'user', content: [{ type: 'text', text }], source: { kind: sourceKind, taskId: id } }))
      const end = await ended.promise
      return { code: end, given: answer.given }
    } catch (error) {
      return { code: over.signal.aborted ? await ended.promise : codeOf(error) }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancelled)
      if (handle !== undefined) await close(handle, cancel, closeMs)
    }
  }
}

/** Ends the Session; a tool that never returns must not hold the caller, so only `closeMs` is waited for. */
async function close(handle, cancel, closeMs) {
  handle.agent.cancel(cancel)
  const late = Promise.withResolvers()
  const timer = setTimeout(late.resolve, closeMs)
  await Promise.race([Promise.resolve(handle.dispose()).catch(() => {}), late.promise])
  clearTimeout(timer)
}
