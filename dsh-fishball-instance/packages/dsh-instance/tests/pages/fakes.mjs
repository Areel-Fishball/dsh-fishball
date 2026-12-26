/**
 * A scripted instance behind the page's fetch, answering the documented route contract (README
 * "Settings card"; routes.js JSDoc):
 * - GET status → `{state, code, detail, notice, withoutPlugins, linked, launch}`; `world.status = null` holds every read;
 * - POST restart → the status after it (may carry `refused`);
 * - POST reconnect → `{ok, outcome}`; POST open `{lang, view}` → `{ok, url}`.
 * Each handler can be replaced per case; anything else is a 404. Also the readers of the rendered card.
 */
import { json } from '@dsh-instance/test-helpers/page'
import { findAll } from '@dsh-instance/test-helpers/react-shim'
import { NO_PORT } from '../support/constants.mjs'
import { ACTIONS, HOOK, OPEN, RECONNECT, ROUTE, STATE } from './constants.mjs'

/** A status answer: connected, plugins loaded, an automatic port, unless `extra` says otherwise. */
export const statusOf = (state, extra = {}) => ({
  state, code: state === STATE.failed ? 'NATIVE_CHILD_EXITED' : null, detail: null, notice: null, withoutPlugins: false, linked: true, launch: { ...NO_PORT, configuredPort: null }, ...extra,
})

export function scriptedInstance(overrides = {}) {
  const world = { status: statusOf(STATE.ready), ...overrides }
  const handlers = {
    ['GET ' + ROUTE.status]: () => (world.status === null ? new Promise(() => {}) : world.status),
    ['POST ' + ROUTE.restart]: () => world.status,
    ['POST ' + ROUTE.reconnect]: () => RECONNECT.rebound,
    ['POST ' + ROUTE.open]: () => ({ ok: true, url: OPEN.url }),
    ...(world.handlers ?? {}),
  }
  world.respond = async (request) => {
    const handler = handlers[request.method + ' ' + request.path]
    if (!handler) return new Response('', { status: 404 })
    return json(structuredClone(await handler(request)))
  }
  return world
}

/** Requests of one method and path. */
export const requestsTo = (page, method, path) => page.requests.filter((r) => r.method === method && r.path === path)
/** The bodies POSTed to one path. */
export const posted = (page, path) => requestsTo(page, 'POST', path).map((r) => JSON.parse(r.body))

/** Every rendered node carrying a hook, with `value` when given. */
export const hooked = (nodes, name, value) => findAll(nodes, (n) => n.props[name] !== undefined && n.props[name] !== false && (value === undefined || String(n.props[name]) === String(value)))
/** One action button by its name in HOOK, or undefined; never more than one. */
export function button(nodes, name) {
  const found = hooked(nodes, HOOK[name])
  if (found.length > 1) throw new Error(found.length + ' ' + name + ' buttons')
  return found[0]
}
/** Every action as a user sees it: only those shown, each 'enabled' or 'disabled'. */
export const actionsView = (nodes) => Object.fromEntries(ACTIONS.filter((name) => button(nodes, name)).map((name) => [name, button(nodes, name).props.disabled ? 'disabled' : 'enabled']))
/** Open dialogs (DSH's Modal renders nothing while closed). */
export const openDialogs = (nodes) => findAll(nodes, (n) => n.props.role === 'dialog')
export const alerts = (nodes) => findAll(nodes, (n) => n.props.role === 'alert')
