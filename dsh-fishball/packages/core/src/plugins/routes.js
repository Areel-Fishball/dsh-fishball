/**
 * The first-run guide's folder route (docs/design/first-run-guide), on DSH's authenticated `connection.fetch` like core's
 * other routes: POST `PLUGINS.route.folder` `{folder}` packs that folder (installs.js `pack`): 200 `{ok: true, name,
 * version, spec}`, and the page then has DSH's plugin manager install `spec`; 409 `{ok: false, code}` when the folder
 * cannot be installed or another installation runs; 400 for a body without a folder.
 */
import { codeOf } from '../events/diagnostics.js'
import { HTTP, jsonResponse as json, RouteRegistrationHelper } from '../http/routes.js'
import { PLUGINS } from './constants.js'

const ROUTE = PLUGINS.route

/**
 * @param {object} ctx core's main row context (`connection.fetch`)
 * @param {{pack: (folder: string) => Promise<object>}} installs
 * @returns {() => Promise<void>} withdraws the route
 */
export function registerPluginRoutes(ctx, installs) {
  const folder = async (request) => {
    const text = (await request.json().catch(() => undefined))?.[ROUTE.field]
    if (typeof text !== 'string') return json(ROUTE.malformed, { ok: false, code: PLUGINS.code.input })
    try { return json(HTTP.ok, { ok: true, ...await installs.pack(text) }) } catch (error) { return json(ROUTE.refused, { ok: false, code: codeOf(error) }) }
  }
  return new RouteRegistrationHelper(ctx.connection.fetch).install([{ path: ROUTE.folder, methods: [HTTP.post], fetch: folder }])
}
