/**
 * What every client context of DSH's Cordis has and a hand-made one lacks: `get` and `inject`, and of DSH's `sessions` service
 * its `searchStream`; and what DSH draws a slot's entry with (`seatProps`). Imports nothing, so a page in a real browser can load it too.
 *
 * As the real ones (`@deepseek-ai/cordis` registry.ts `inject`, fiber.ts `_reload` and `dispose`, reflect.ts `get`):
 * - `get(name)` answers the service, or undefined; a dotted name is a service of its own, here also found along its path;
 * - `inject(names, callback)` never calls back at once: a turn later, once every named service is there, with a scope of the
 *   context whose effects and slot entries go with it; again when a service comes back. Without them it never calls back.
 *   It answers a fiber: `dispose()` ends the scope for good.
 * A hand-made context cannot tell when a service comes or goes: a case that changes one says so with `servicesChanged`.
 */
const fibers = new WeakMap()

const lookUp = (ctx, name) => (Object.hasOwn(ctx, name) ? ctx[name] : name.split('.').reduce((at, part) => at?.[part], ctx))
const disposerOf = (out) => (typeof out === 'function' ? out : typeof out?.dispose === 'function' ? () => out.dispose() : () => {})

/** One run of an injected callback: its scope, and what ends it, last entry first. */
function openScope(ctx) {
  const owned = []
  const own = (out) => {
    const dispose = disposerOf(out)
    let live = true
    const once = () => { if (live) { live = false; return dispose() } return undefined }
    owned.push(once)
    return once
  }
  const slots = ctx.slots === undefined ? {} : { slots: { ...ctx.slots, inject: (name, fn) => own(ctx.slots.inject(name, fn)) } }
  const scope = { ...ctx, ...slots, get: (name) => ctx.get(name), effect: (run) => own(run()) }
  return { scope, close() { for (const dispose of owned.splice(0).reverse()) dispose() } }
}

/** Gives `ctx` the `get` and `inject`, and its `sessions` the `searchStream`, that it lacks, and answers it; what it has of its own stays. */
export function clientContext(ctx) {
  ctx.get ??= (name) => lookUp(ctx, name)
  if (ctx.sessions !== undefined) ctx.sessions.searchStream ??= searchService().searchStream
  if (ctx.inject !== undefined) return ctx
  const live = new Set()
  fibers.set(ctx, live)
  ctx.inject = (names, callback) => {
    let open = null
    let disposed = false
    const settle = () => {
      const served = !disposed && names.every((name) => ctx.get(name) !== undefined)
      if (served === (open !== null)) return
      if (!served) { const { close } = open; open = null; close(); return }
      open = openScope(ctx)
      callback(open.scope)
    }
    const refresh = async () => { await null; settle() }
    live.add(refresh)
    void refresh()
    return { async dispose() { disposed = true; live.delete(refresh); settle() } }
  }
  return ctx
}

/** Tells a context made by `clientContext` that a service of it came or went. */
export const servicesChanged = async (ctx) => { await Promise.all([...fibers.get(ctx) ?? []].map((refresh) => refresh())) }

/** The composer's input as DSH gives it to every session slot (dsh-client-ui-conversation `InputState`): nothing typed. */
export const EMPTY_INPUT = Object.freeze({ draft: '', draftRev: 0, phase: 'plain', occurrences: Object.freeze([]), attachmentIds: Object.freeze([]), queue: Object.freeze([]) })
const SESSION_INPUT = Object.freeze({ inputActions: Object.freeze({ setDraft() {} }), useInput: (pick) => pick(EMPTY_INPUT) })
const INPUT_DOCK = 'conversation.input.dock'
/**
 * The props DSH draws an entry of a slot with, `owner` the owner's: an entry of the composer's dock always has the session's input;
 * null for an entry DSH does not draw there, one of a chain slot whose `select` declines (or that no conversation asks: no `sessionId`).
 */
export function seatProps({ name, select }, owner = {}) {
  if (select !== undefined && (owner.sessionId === undefined || select(owner) === null)) return null
  return name === INPUT_DOCK ? { ...SESSION_INPUT, ...owner } : owner
}

/** The frames of DSH's session search (dsh-api-session-controller `SessionSearchFrame`): one batch of matches, and the end of an answer. */
export const searchMatches = (...items) => ({ type: 'matches', items })
export const searchDone = (more = {}) => ({ type: 'done', hasMore: false, available: true, complete: true, ...more })

/**
 * DSH's `sessions.searchStream` and what it was asked, `asked: [{query, archived, expanded, continuation, signal}]`. `answer(request)` gives
 * the frames of one search, or a promise of them; one that throws or rejects fails the search. By default nothing is found.
 */
export function searchService(answer = () => [searchDone()]) {
  const asked = []
  async function* searchStream(request, signal) {
    asked.push({ ...request, signal })
    yield* await answer(request)
  }
  return { asked, searchStream }
}
