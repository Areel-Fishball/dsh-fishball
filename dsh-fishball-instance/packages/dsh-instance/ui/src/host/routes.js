/**
 * The host half's own Fetch routes. They re-serve the instance locator `dshInstanceChild` to the web client, which can
 * never call a host-only service itself, and the sidebar state (state.js). The locator is looked up per request, so a
 * route always answers for what is provided now; without a usable one the child routes answer REFUSAL.unavailable.
 * There is no Retry route: Retry is on the instance's own settings page.
 *
 * Security:
 * - DSH's `connection.fetch` is owner-only and applies its Host/Origin fence first;
 * - admit's hostname is the main page's own request Host, never a client field, so the ticket is
 *   bound to the name the page was opened under; any name but the three loopback names is refused
 *   here, before the locator is called (`hostname-refused`);
 * - the admission URL goes only into the admit answer: it is never logged, stored or put in an error;
 * - a locator failure without a known code answers REFUSAL.failed and never echoes its message.
 */
import { ADMIT, FETCH, HTTP, LOG, LOOPBACK, REFUSAL, ROUTE, ROUTE_PREFIX } from './constants.js'
import { requestHostname } from '../../../src/lib/request-host.js'
import { isRecord } from './icon.js'
import { usableChild } from './services.js'

const json = (status, value) => new Response(JSON.stringify(value), { status, headers: HTTP.headers })
const refused = (status, code) => json(status, { ok: false, code })

/**
 * The main page's hostname from its request's Host header (src/lib/request-host.js), if it
 * is one of the loopback names; else undefined.
 */
export function loopbackHostname(request) {
  const hostname = requestHostname(request)
  return LOOPBACK.hostnames.includes(hostname) ? hostname : undefined
}

/** The request body as JSON, or undefined when unreadable, over the bound or not JSON. */
async function jsonBody(request) {
  let text
  try { text = await request.text() } catch { return undefined }
  if (Buffer.byteLength(text) > HTTP.maxBodyBytes) return undefined
  try { return JSON.parse(text) } catch { return undefined }
}

/** Admit's closed body `{view, lang}` with the locator's values, or undefined. */
function admitBody(value) {
  if (!isRecord(value) || Object.keys(value).length !== ADMIT.bodyKeys.length || !ADMIT.bodyKeys.every((key) => Object.hasOwn(value, key))) return undefined
  return ADMIT.views.includes(value.view) && ADMIT.langs.includes(value.lang) ? { view: value.view, lang: value.lang } : undefined
}

/** A known admit rejection keeps its code (409); anything else is REFUSAL.failed (502). */
const admitRefusal = (error) => (Object.values(ADMIT.code).includes(error?.code)
  ? refused(HTTP.conflict, error.code)
  : refused(HTTP.badGateway, REFUSAL.failed))

/** A route path as the browser resolves it against DSH's page (ROUTE_PREFIX dropped). */
const pageRelative = (path) => path.slice(ROUTE_PREFIX.length)
/** Every route, by its ROUTE key, page-relative. */
const pageRoutes = Object.freeze(Object.fromEntries(Object.entries(ROUTE).map(([key, path]) => [key, pageRelative(path)])))

/**
 * Runs `answer(child)` with the usable locator, or answers REFUSAL.unavailable without one. A throw is REFUSAL.failed
 * with no detail (it may name a path or a URL).
 */
function withChild(ctx, answer) {
  return async (request) => {
    const child = usableChild(ctx)
    if (child === undefined) return refused(HTTP.unavailable, REFUSAL.unavailable)
    try { return await answer(child, request) } catch { return refused(HTTP.badGateway, REFUSAL.failed) }
  }
}

/** The ready launch's id (`generation()`), or null: none is ready, or an older locator without it. */
const generationOf = (child) => child.generation?.() ?? null
/**
 * The child's status as the window shows it beside its Retry link (decided #77): no token, no origin.
 * By `generation` the window notices a restart it did not see.
 */
const statusOf = (child) => ({ ok: true, status: child.status(), target: child.targetStatus(), generation: generationOf(child) })

/** The routes, as `{path, methods, fetch}`. */
export function routes(ctx, { state, streams }) {
  /** A state change with no body: its answer is the new snapshot. */
  const change = (apply) => () => { apply(); return json(HTTP.ok, { ok: true, state: state.snapshot() }) }
  return [
    { path: ROUTE.services, methods: [FETCH.get], fetch: () => json(HTTP.ok, { ok: true, page: usableChild(ctx) !== undefined, routes: pageRoutes }) },
    { path: ROUTE.status, methods: [FETCH.get], fetch: withChild(ctx, (child) => json(HTTP.ok, statusOf(child))) },
    {
      path: ROUTE.admit,
      methods: [FETCH.post],
      fetch: withChild(ctx, async (child, request) => {
        const hostname = loopbackHostname(request)
        if (hostname === undefined) return refused(HTTP.conflict, ADMIT.code.hostnameRefused)
        const body = admitBody(await jsonBody(request))
        if (body === undefined) return refused(HTTP.badRequest, REFUSAL.invalid)
        const before = generationOf(child)
        let admitted
        try { admitted = await child.admit({ ...body, hostname }) } catch (error) { return admitRefusal(error) }
        if (typeof admitted?.url !== 'string') return refused(HTTP.badGateway, REFUSAL.failed)
        // `admit` answers the URL alone. No id ever returns, so the same id on both sides of it is
        // the launch the ticket belongs to; when the child changed meanwhile, that can't be told.
        const generation = before === generationOf(child) ? before : null
        return json(HTTP.ok, { ok: true, url: admitted.url, generation })
      }),
    },
    { path: ROUTE.events, methods: [FETCH.get], fetch: async (request) => streams.open(request) },
    { path: ROUTE.dismiss, methods: [FETCH.post], fetch: change(() => state.dismiss()) },
    { path: ROUTE.opened, methods: [FETCH.post], fetch: change(() => state.opened()) },
  ]
}

/**
 * Registers every route for the row's life. An absent registry, or a path another row already
 * claimed, leaves that route out and logs it (the client then reads "unavailable"); it never
 * fails the row, as the instance's own routes do (src/host/fetch-routes.js).
 */
export function registerRoutes(ctx, { state, streams, logger }) {
  for (const route of routes(ctx, { state, streams })) {
    try { ctx.connection.fetch.register({ ...route, requestBody: FETCH.body }) } catch (error) { logger.warn(LOG.routeUnavailable, route.path, error?.message ?? String(error)) }
  }
}
