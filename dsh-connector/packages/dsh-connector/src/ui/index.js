/**
 * The host half of the owner's Hand over controls: which sessions an agent manages, who can take one, and the
 * Hand over and Take back operations, over `dshConnectorHandover`. The browser half is client.marks.js; it keeps no
 * state of its own.
 */
import { UI_LABEL } from './constants.js'
import { createStreams, registerUiRoute, uiRoutes } from './routes.js'

export { UI_ROUTE } from './constants.js'

/**
 * What the browser draws. `marks`: every managed session with its principal, as the service lists it, so names always
 * match it. `targets`: who a session can be handed to: enabled and paired, online or not, in `principals()` order
 * (R-UI-10).
 */
const snapshotOf = (handover) => Object.freeze({
  marks: Object.freeze(handover.managed().map(({ sessionId, principal }) => Object.freeze({ sessionId, principal }))),
  targets: Object.freeze(handover.principals().filter(({ enabled, paired }) => enabled && paired)
    .map(({ key, name, id, online }) => Object.freeze({ key, name, id, online }))),
})

/**
 * Serves the routes for the context's life.
 * @param ctx - the connector row's context
 * @param {object} deps
 * @param deps.handover - the routing module's hand-over service
 * @param deps.maxNoteBytes - `() => number`: the live note bound in UTF-8 bytes (the connector's `maxMessageBytes`)
 * @param deps.logger - `{warn}`
 * @returns the disposer: the routes leave and every open stream ends
 */
export function provideUi(ctx, { handover, maxNoteBytes, logger }) {
  const snapshot = () => snapshotOf(handover)
  return ctx.effect(() => {
    const streams = createStreams(snapshot, logger)
    const disposers = [() => streams.close(), handover.onChange(() => streams.publish())]
    const end = () => { for (const dispose of disposers.splice(0).reverse()) dispose?.() }
    try {
      for (const route of uiRoutes({ handover, snapshot, streams, maxNoteBytes, logger })) disposers.push(registerUiRoute(ctx, route))
    } catch (error) {
      // A route path another row holds: nothing of this stays.
      end()
      throw error
    }
    return end
  }, UI_LABEL)
}
