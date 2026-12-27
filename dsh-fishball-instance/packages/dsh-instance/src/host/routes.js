/**
 * The instance's own settings-page routes (I-HOST; requirements 1.33 Q-D1 = B, R-ARCH-05: "its only
 * browser code is its own plugin settings page"; R-HOST-10). Owner-only DSH Fetch routes (`connection.fetch`: exact path, owner-only,
 * Host/Origin fenced by DSH), JSON, no-store. None carries a token, a ticket or an origin, except
 * `open`'s one admission URL, which is never logged.
 * - GET status → `{state, code, detail, notice, withoutPlugins, linked, launch}`. `withoutPlugins`: this start left
 *   the user's plugins out; `linked`: whether the connector has Fishball paired and online, or null
 *   when it cannot say.
 *   `launch` is the Fishball port row's `{requestedPort: number|null, port: number|null, busy,
 *   configuredPort: number|null}`: the last launch's requested port, the ready child's port, `busy`
 *   (always false since a busy fixed port fails the start; kept for older readers), and the
 *   instance's configured `childPort` the next start uses;
 * - POST restart `{withoutPlugins?: true}` → the status after the restart, with `refused: <code>` beside it when
 *   the restart was refused (`instance-disabled` while the instance is off) — the settings card's
 *   Restart, Start again and Disable third-party plugins;
 * - POST reconnect → `{ok: true, outcome, code?}` or `{ok: false, code}` (K3 `reconnect`);
 * - POST open `{lang, view}` → `{ok: true, url}`: one admission into the child's Fishball page or
 *   its Plugins page (LOOPBACK.openViews), under the page's own loopback hostname (Q-G3; the user's answer Q7 = A: a new tab).
 */
import { requestHostname } from '../lib/request-host.js'
import { INSTANCE_CODES, INSTANCE_STATES, LOOPBACK, REFUSAL } from '../native-runtime/constants.js'
import { statusLaunchDetail } from './launch-detail.js'
import { jsonResponse, readJsonObjectBody, registerGetRoute, registerPostRoutes } from './fetch-routes.js'

export const INSTANCE_ROUTE = Object.freeze({
  status: '/api/dsh-instance/status',
  restart: '/api/dsh-instance/restart',
  reconnect: '/api/dsh-instance/reconnect',
  open: '/api/dsh-instance/open',
  maxBodyBytes: 16384,
  ok: 200,
  badRequest: 400,
  headers: Object.freeze({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }),
  label: 'dsh-instance: settings page routes',
  // A state outside the instance's vocabulary, as the page reads it (§11).
  unavailable: 'unavailable',
})
const R = INSTANCE_ROUTE
const STATES = new Set(INSTANCE_STATES)
const CODES = new Set(INSTANCE_CODES)

/**
 * The instance's public `{state, code, detail}` (§11; moved here from src/native-web.js, whose V2
 * readers are gone): known states and codes only, and a failed start's cause after main's public
 * sanitizer runs again, so no answer carries the child's origin or more than its bounded first line.
 */
export function publicStatus(value) {
  return {
    state: STATES.has(value?.state) ? value.state : R.unavailable,
    code: CODES.has(value?.code) ? value.code : null,
    detail: statusLaunchDetail(value),
  }
}

const json = (value, status = R.ok) => jsonResponse(status, value, R.headers)

/** `{lang, view}` with a K3 language and a view the page opens, or undefined. */
async function openBody(request) {
  const body = await readJsonObjectBody(request, R.maxBodyBytes)
  return body && Object.keys(body).length === 2 && LOOPBACK.langs.includes(body.lang) && LOOPBACK.openViews.includes(body.view) ? body : undefined
}

/**
 * @param ctx - the host row's context (`connection`)
 * @param service - `{status(), notice(), withoutPlugins(), linked(), launch(), restart({withoutPlugins}),
 *   reconnect(), open({hostname, lang, view})}`; `restart()` resolves `{refused?: code}`.
 */
export function registerInstanceRoutes(ctx, service) {
  const current = () => ({ ...publicStatus(service.status()), notice: service.notice(), withoutPlugins: service.withoutPlugins(), linked: service.linked() ?? null, launch: service.launch() })
  registerGetRoute(ctx, { path: R.status, fetch: () => json(current()) })
  registerPostRoutes(ctx, [
    {
      path: R.restart,
      fetch: async (request) => {
        const withoutPlugins = (await readJsonObjectBody(request, R.maxBodyBytes))?.withoutPlugins === true
        let refused
        try { refused = (await service.restart({ withoutPlugins }))?.refused } catch { /* the status says what happened */ }
        return json(refused === undefined ? current() : { ...current(), refused })
      },
    },
    { path: R.reconnect, fetch: async () => { try { return json(await service.reconnect()) } catch { return json({ ok: false, code: REFUSAL.failed }) } } },
    {
      path: R.open,
      fetch: async (request) => {
        const body = await openBody(request)
        if (body === undefined) return json({ ok: false, code: REFUSAL.invalid }, R.badRequest)
        try { return json(await service.open({ hostname: requestHostname(request), lang: body.lang, view: body.view })) } catch { return json({ ok: false, code: REFUSAL.failed }) }
      },
    },
  ], R.label)
}
