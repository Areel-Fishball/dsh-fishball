/**
 * A stand-in instance row for the layout rows, linked into a real DSH as a bundle (cordis.patch.yml, which also inserts
 * the shipped `dsh-instance-ui` row). It provides `dshInstanceChild` with a stopped child, so the shell draws the
 * Fishball row and its window header while no child is launched and nothing is framed. Any use a stopped child refuses
 * throws. Two owner-only test routes play Fishball: `call` sends one sidebar tool call, `child` changes the state.
 */
const FIXTURE = Object.freeze({ name: 'fbtest-look-instance', service: 'dshInstanceChild', apiVersion: 1, state: 'stopped', refusal: 'not-ready', hosted: 'Look Hosted', call: '/api/fbtest-look/call', child: '/api/fbtest-look/child' })

export const name = FIXTURE.name
export const inject = ['connection']

export function apply(ctx) {
  const listeners = new Set()
  let state = FIXTURE.state
  let handler
  const refuse = async () => { throw Object.assign(new Error(FIXTURE.refusal), { code: FIXTURE.refusal }) }
  const exposure = Object.freeze({ exposedUrl: null, name: FIXTURE.hosted })
  ctx.provide(FIXTURE.service, Object.freeze({
    apiVersion: FIXTURE.apiVersion,
    status: () => ({ state, code: null }),
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    origin: () => null,
    generation: () => null,
    admit: refuse,
    retry: refuse,
    reconnect: refuse,
    agentEntry: () => null,
    targetStatus: () => ({ state: 'target-unset', code: null }),
    serveUi(fn) { handler = fn; return () => { if (handler === fn) handler = undefined } },
    exposure: () => exposure,
    providerSync: Object.freeze({ status: () => ({ state: 'inactive' }), check: refuse, add: refuse }),
  }))
  const route = (path, answer) => ctx.connection.fetch.register({
    path, methods: ['POST'], requestBody: 'buffered',
    fetch: async (request) => Response.json(answer(await request.json())),
  })
  route(FIXTURE.call, ({ tool, args }) => handler?.(tool, args) ?? { ok: false, code: 'no-handler' })
  route(FIXTURE.child, (next) => { state = next.state; for (const fn of listeners) fn(); return { ok: true } })
}
