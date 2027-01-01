/** The page's route to the presets (DESIGN §51.5, fishball-shared `SEAM_PRESETS`): the owner's own browser only, as every route on `connection.fetch`. */
import { SEAM_PRESETS } from 'fishball-shared/ui-seam'
import { HTTP, jsonResponse, RouteRegistrationHelper } from '../http/routes.js'
import { ROUTE_REFUSAL, PRESET_RESULT } from './constants.js'
import { PresetError } from './store.js'

const STATUS = Object.freeze({ refused: 409, missing: 404, malformed: 400 })
const refused = (status, code) => jsonResponse(status, { ok: false, code })

/** @returns {() => Promise<void>} withdraws the route */
export const registerPresetRoutes = (ctx, presets) => new RouteRegistrationHelper(ctx.connection.fetch).install([{
  path: SEAM_PRESETS.route, methods: [HTTP.get, HTTP.post],
  async fetch(request) {
    if (request.method === HTTP.get) {
      const view = await presets.view(new URL(request.url).searchParams.get(SEAM_PRESETS.query.projectId))
      return view === undefined ? refused(STATUS.missing, ROUTE_REFUSAL.unknownProject) : jsonResponse(HTTP.ok, { ok: true, ...view })
    }
    const body = await request.json().catch(() => undefined)
    if (typeof body?.projectId !== 'string' || typeof body.reader !== 'string' || typeof body.remove !== 'string') return refused(STATUS.malformed, PRESET_RESULT.invalidArguments)
    if (presets.archived(body.projectId)) return refused(STATUS.refused, ROUTE_REFUSAL.archived)
    try { await presets.remove({ projectId: body.projectId, reader: body.reader, name: body.remove }) } catch (error) {
      if (!(error instanceof PresetError)) throw error
      return refused(STATUS.refused, error.code)
    }
    return jsonResponse(HTTP.ok, { ok: true })
  },
}])
