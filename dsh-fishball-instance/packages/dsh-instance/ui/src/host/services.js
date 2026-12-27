/**
 * The instance's locator, looked up afresh by each caller (a route per request, the client once per page load), so a
 * service that appears, is replaced or goes is seen at the next lookup, without a timer or a gating inject.
 */
import { LABEL, LOG, SERVICE } from './constants.js'
import { uiCalls } from './tools.js'

/** Whether a service object carries the contract's version (any other value is the service absent). */
const isUsable = (service) => service?.apiVersion === SERVICE.apiVersion

/** The usable `dshInstanceChild`, or undefined. */
export function usableChild(ctx) {
  const child = ctx.get(SERVICE.child)
  return isUsable(child) ? child : undefined
}

/**
 * Logs one `instance-missing` warning per row activation when the instance is not usable once the app is ready (its
 * row may load after this one in the same boot; a DSH with no app-ready service is checked at once).
 */
export function reportMissing(ctx, logger) {
  let reported = false
  const check = () => {
    if (reported) return
    reported = true
    if (usableChild(ctx) === undefined) logger.warn(LOG.instanceMissing, SERVICE.apiVersion)
  }
  const appReady = ctx.get(SERVICE.appReady)
  if (typeof appReady?.onReady === 'function') ctx.effect(() => appReady.onReady(check), LABEL.ready)
  else check()
}

/**
 * While the locator is there: Fishball's sidebar tools are answered here (tools.js), and what it reports about itself
 * (its page and its name) publishes a new snapshot. When the instance goes, the light and the prompt go with it.
 */
export function followChild(ctx, state, changed) {
  ctx.inject([SERVICE.child], (scope) => {
    const child = scope[SERVICE.child]
    if (!isUsable(child)) return
    scope.effect(() => {
      const offCalls = child.serveUi(uiCalls(state))
      const offChange = child.onChange(changed)
      changed()
      return () => { offCalls(); offChange(); state.opened() }
    }, LABEL.child)
  })
}
