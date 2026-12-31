/**
 * The owner-only route that tells the settings page and the first-run guide which coding agents this computer has: whether each is
 * there, its version, and why it cannot be used. It only looks: nothing is installed, signed in or read of a sign-in, and no model runs.
 */
import { SEAM_ENGINES } from 'fishball-shared/ui-seam'
import { HTTP, jsonResponse, RouteRegistrationHelper } from '../http/routes.js'

/**
 * @param ctx - core's main row context (`connection.fetch`)
 * @param look - `() => Promise<engines>` (index.js `look`)
 * @returns {() => Promise<void>} withdraws the route
 */
export const registerEngineRoutes = (ctx, look) => new RouteRegistrationHelper(ctx.connection.fetch).install([{
  path: SEAM_ENGINES.route, methods: [HTTP.get], fetch: async () => jsonResponse(HTTP.ok, { engines: await look() }),
}])
