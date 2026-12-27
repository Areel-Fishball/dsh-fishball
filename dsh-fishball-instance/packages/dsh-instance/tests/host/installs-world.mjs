/**
 * Fishball's side of Install to Fishball, on a real loopback HTTP server: the admission (child-row.js: a
 * single-use ticket, answered 303 with the child's own login cookie) and the child's plugin manager behind it
 * (dsh-client-connection's `client-request` on POST /api/<service>/<method>, answered `{result}`). A call without
 * the cookie its own admission gave is refused, as DSH's login does. And the main DSH's manager, which records
 * every method asked of it.
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { fetchRegistry, callRoute } from '@dsh-instance/test-helpers/routes'
import { ADMIT, HOSTNAME, INSTALLS, K3, TICKET } from './constants.mjs'
import { load, ROUTE_ORIGIN, scopeOf } from './worlds.mjs'

/** A child answer that never comes: the connection ends in the middle of the call. */
export const DROPPED = Symbol('dropped')
/** A child answer that is no answer of a plugin manager. */
export const NOT_JSON = Symbol('not json')
/** DSH's plugin manager threw: `{ok: false, error}` in place of a value. */
export const threw = (code, message) => ({ [threw.key]: { code, message } })
threw.key = Symbol('threw')

const SECRET = Object.freeze({ ticket: 'FBTEST-INSTALL-TICKET-', cookie: 'FBTEST-INSTALL-COOKIE-' })

/**
 * @param options.mine - the main DSH's BundleInfo list; null: the main DSH has no plugin manager.
 * @param options.theirs - the child's BundleInfo list.
 * @param options.answers - `{method: value | (args) => value}` of the child's manager beside listBundles.
 * @param options.running - false: the child does not run, so the admission rejects `not-ready`.
 * @param options.login - false: the child's login gives no cookie.
 */
export async function installsWorld(t, sdk, { mine = [], theirs = [], answers = {}, running = true, login = true } = {}) {
  const { createFishballInstalls, registerFishballInstalls } = await load(sdk, 'installs')
  const calls = []
  const issued = []
  const open = new Set()
  const cookiesOf = (n) => [`dsh_session=${SECRET.cookie}${n}`, `dsh_owner=${SECRET.cookie}${n}-b`]

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://child')
    if (request.method === 'GET') {
      const ticket = url.searchParams.get(TICKET.param)
      if (url.pathname !== TICKET.path || !open.delete(ticket) || !login) return response.writeHead(ADMIT.forbidden).end()
      const n = issued.indexOf(ticket)
      return response.writeHead(ADMIT.seeOther, { location: ADMIT.landing(K3.views[0], K3.langs[0]), 'set-cookie': cookiesOf(n).map((c) => c + '; HttpOnly; SameSite=Strict; Path=/') }).end()
    }
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const { cookie, origin } = request.headers
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    const method = url.pathname.slice(`/api/${INSTALLS.service}/`.length)
    assert.equal(url.pathname, `/api/${INSTALLS.service}/${method}`)
    const signedIn = cookie === cookiesOf(issued.length - 1).join('; ')
    calls.push({ method, args: body.payload.args, signedIn, origin, type: body.type, named: body.method })
    if (!signedIn) return response.writeHead(401).end('signed out')
    const named = body.payload.args.options?.names
    const answer = method === 'listBundles' ? theirs.filter(({ name }) => named === undefined || named.includes(name)) : answers[method]
    const value = typeof answer === 'function' ? answer(body.payload.args) : answer
    if (value === DROPPED) return request.socket.destroy()
    if (value === NOT_JSON) return response.writeHead(200).end('<!doctype html>')
    const failure = value?.[threw.key]
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'server-response', rpcId: body.rpcId, result: failure ? { ok: false, error: failure } : { ok: true, value } }))
  })
  server.listen(0, HOSTNAME.ipv4)
  await once(server, 'listening')
  const origin = `http://${HOSTNAME.ipv4}:${server.address().port}`
  const stop = async () => { if (server.listening) { server.closeAllConnections(); server.close(); await once(server, 'close') } }
  scopeOf(t).defer(stop)

  const asked = []
  const manager = new Proxy({}, {
    get: (_target, method) => (...args) => {
      asked.push([method, ...args])
      assert.equal(method, 'listBundles', 'the main DSH\'s plugin manager is only read')
      return Promise.resolve(mine.filter(({ name }) => args[0].names.includes(name)))
    },
  })
  const admit = async () => {
    if (!running) throw Object.assign(new Error(K3.refusal.notReady), { code: K3.refusal.notReady })
    const ticket = SECRET.ticket + issued.length
    issued.push(ticket)
    open.add(ticket)
    return { url: `${origin}${TICKET.path}?${TICKET.param}=${ticket}` }
  }
  const { routes, fetch } = fetchRegistry()
  registerFishballInstalls({ connection: { fetch }, effect: (fn) => fn() }, createFishballInstalls({ main: () => (mine === null ? undefined : manager), admit }))
  return {
    routes, calls, asked, issued, origin, stop,
    /** The child's calls of one method: what each was asked. */
    callsOf: (method) => calls.filter((call) => call.method === method).map((call) => call.args),
    /** One page request, `{status, json}`; whatever it answers, it names no admission and no cookie. */
    async ask(operation, body) {
      const out = await callRoute(routes, 'POST', INSTALLS[operation], { origin: ROUTE_ORIGIN, body })
      const said = out.text + JSON.stringify([...out.headers])
      for (const secret of [...Object.values(SECRET), TICKET.path, origin]) assert.equal(said.includes(secret), false, 'the answer names ' + secret + ': ' + said)
      return { status: out.status, json: out.json }
    },
  }
}
