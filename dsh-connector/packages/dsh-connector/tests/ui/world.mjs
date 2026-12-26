/**
 * The UI backend over a real K3 hand-over service: `routeWorld` (the C-ROUTE suite's world, reused as is) gives the
 * service over fake pairs, tokens and presence.
 */
import { routeWorld } from '../routing/subject.mjs'
import { FakeCtx, requestOf } from './fakes.mjs'
import { provideTo } from './subject.mjs'

export async function routedBackend(t, sdk) {
  const w = await routeWorld(t, sdk)
  const ctx = new FakeCtx()
  const { provide } = await provideTo(sdk, ctx, { handover: w.handover })
  provide()
  t.after(() => ctx.dispose())
  /** The snapshot the state route answers now. */
  const snapshot = async () => (await (await ctx.route('state').fetch(requestOf('state'))).json()).state
  return { w, ctx, snapshot }
}
