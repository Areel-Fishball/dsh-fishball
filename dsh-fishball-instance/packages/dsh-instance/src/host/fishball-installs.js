/**
 * "Install to Fishball" on a plugin's page in the main DSH (README "Plugins for Fishball"). The instance
 * installs nothing itself: it asks the child's own plugin manager, which does what Fishball's Plugins page
 * does, signed in as that page is, with one admission ticket per call and nothing kept.
 *
 * The browser names a plugin of the main DSH, never a package spec; the spec is the one the main DSH's own
 * manager lists as that plugin's source. The main DSH's copy is only read.
 *
 * Owner-only POST routes (routes.js says what fences them), JSON, `{ok: true, …}` or `{ok: false, code}`:
 * - look `{name}` → `{offer: 'install' | 'use' | 'present' | null, ready?, enabled?}`; `ready`: Fishball runs, so it can. `use`: DSH ships this
 *   plugin, so Fishball only has to turn it on; `present`: Fishball has it, `enabled` there or not;
 *   null: nothing to offer (not installed here, or a part of Fishball);
 * - check `{name}` → `{name, version?, description?, source, folder}`, what an install would take, for the owner to confirm;
 * - install `{name, requestId}` → `{restart}`, installed or turned on; `restart`: it runs from Fishball's next
 *   start. A failure has DSH's code and, in `reason`, what DSH or pnpm said;
 * - cancel `{requestId}` → DSH's own answer, `cancelled`, `too-late` or `not-running`, as `outcome`.
 */
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import { CHILD_OWN_BUNDLES, LOOPBACK, REFUSAL, RUNTIME } from '../native-runtime/constants.js'
import { jsonResponse, readJsonObjectBody, registerPostRoutes } from './fetch-routes.js'

export const FISHBALL_INSTALLS = Object.freeze({
  route: Object.freeze({
    look: '/api/dsh-instance/plugins/look', check: '/api/dsh-instance/plugins/check',
    install: '/api/dsh-instance/plugins/install', cancel: '/api/dsh-instance/plugins/cancel',
  }),
  label: 'dsh-instance: Install to Fishball routes',
  offer: Object.freeze({ install: 'install', use: 'use', present: 'present' }),
  /** DSH's plugin manager as its own page calls it: dsh-client-connection's `client-request` on /api/<service>/<method>. */
  service: 'pluginManager',
  rpc: Object.freeze({ type: 'client-request', path: '/api/', json: 'application/json' }),
  /** DSH's own words (dsh-plugin-manager types). */
  shipped: 'installation', accepted: 'accepted', registry: 'registry', folder: 'path', restart: 'restart-required', cancelled: 'cancelled',
  notDone: Object.freeze(['failed', 'cancelled']),
  code: Object.freeze({ notInstallable: 'not-installable', alreadyInstalled: 'already-installed', noAnswer: 'no-answer', failed: REFUSAL.failed }),
  /** The end of what pnpm printed is where the reason is. */
  reasonChars: 1500,
})
const F = FISHBALL_INSTALLS
/** Parts of Fishball itself, and the all-in-one bundle that holds this instance: a Fishball inside Fishball. */
const OWN = new Set([...CHILD_OWN_BUNDLES, 'dsh-fishball-bundle'])

const refusal = (code, reason) => Object.assign(new Error(code), { code, ...(reason ? { reason: String(reason).trim().slice(-F.reasonChars) } : {}) })
const text = (value) => (typeof value === 'string' && value !== '' ? value : undefined)

/**
 * One call of the child's plugin manager.
 * @param admit - `() => Promise<{url}>`, one admission (locator.js); rejects `not-ready` while Fishball does not run
 */
async function askChild(admit, method, args) {
  const { url } = await admit()
  const admitted = await fetch(url, { redirect: 'manual' }).catch(() => { throw refusal(F.code.noAnswer) })
  const cookie = admitted.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ')
  if (cookie === '') throw refusal(REFUSAL.notReady)
  const { origin } = new URL(url)
  const name = `${F.service}/${method}`
  const body = JSON.stringify({ type: F.rpc.type, rpcId: randomUUID(), method: name, payload: { args } })
  // node:http, because fetch gives up on an answer after 300 s and an install answers only when pnpm is done.
  const answer = await new Promise((resolve, reject) => {
    const failed = () => reject(refusal(F.code.noAnswer))
    http.request(new URL(F.rpc.path + name, origin), {
      method: 'POST', agent: false,
      headers: { cookie, origin, 'sec-fetch-site': 'same-origin', 'content-type': F.rpc.json, 'content-length': Buffer.byteLength(body) },
    }, (response) => {
      let received = ''
      response.on('error', failed)
      response.setEncoding('utf8').on('data', (chunk) => { received += chunk }).on('end', () => resolve(received))
    }).on('error', failed).end(body)
  })
  let result
  try { ({ result } = JSON.parse(answer)) } catch { throw refusal(F.code.noAnswer) }
  if (result?.ok !== true) throw refusal(text(result?.error?.code) ?? F.code.failed, result?.error?.message)
  return result.value
}

/**
 * @param options.main - `() => object | undefined`, the main DSH's own plugin manager
 * @param options.admit - see askChild
 */
export function createFishballInstalls({ main, admit }) {
  const child = (method, args) => askChild(admit, method, args)
  const named = (bundles, name) => (Array.isArray(bundles) ? bundles : []).find((bundle) => bundle?.name === name)

  /** What Fishball can be offered of the main DSH's plugin `name`: `{offer, spec?, ready?, enabled?}`. */
  async function look(name) {
    if (OWN.has(name)) return { offer: null }
    const mine = named(await main()?.listBundles({ names: [name] }), name)
    const spec = text(mine?.source)
    const shipped = mine?.availability === F.shipped && (mine.official === true || mine.optional === true)
    if (spec === undefined && !shipped) return { offer: null }
    const offer = shipped ? { offer: F.offer.use } : { offer: F.offer.install, spec }
    let theirs
    try { theirs = named(await child('listBundles', { options: { names: [name] } }), name) } catch (error) {
      if (error?.code === REFUSAL.notReady) return { ...offer, ready: false }
      throw error
    }
    return theirs?.installed || theirs?.enabled ? { offer: F.offer.present, enabled: theirs.enabled === true } : { ...offer, ready: true }
  }
  /** look(), for a plugin that is about to go into Fishball. */
  async function wanted(name) {
    const found = await look(name)
    if (found.offer === F.offer.present) throw refusal(F.code.alreadyInstalled)
    if (found.offer === null) throw refusal(F.code.notInstallable)
    if (!found.ready) throw refusal(REFUSAL.notReady)
    return found
  }

  return Object.freeze({
    async look({ name }) {
      const { spec, ...found } = await look(name)
      return found
    },
    async check({ name }) {
      const { spec } = await wanted(name)
      if (spec === undefined) throw refusal(F.code.notInstallable)
      const read = await child('inspect', { spec })
      if (read?.status !== F.accepted) throw refusal(text(read?.problem) ?? F.code.failed, read?.reason)
      return { name: text(read.name) ?? name, version: text(read.version), description: text(read.description), source: (read.kind === F.registry ? text(read.registry) : text(read.host)) ?? spec, folder: read.kind === F.folder }
    },
    async install({ name, requestId }) {
      const { spec } = await wanted(name)
      const result = await (spec === undefined
        ? child('setBundleEnabled', { name, enabled: true })
        : child('installBundle', { spec, options: { requestId } }))
      if (F.notDone.includes(result?.application)) {
        throw refusal(result.application === F.cancelled ? F.cancelled : text(result.packageResult?.kind) ?? text(result.error?.code) ?? F.code.failed, result.error?.diagnostic || result.packageResult?.output)
      }
      return { restart: result?.application === F.restart }
    },
    async cancel({ requestId }) {
      return { outcome: (await child('cancelInstall', { requestId }))?.status }
    },
  })
}

/** The routes; each takes a body of exactly the text fields its operation names. */
export function registerFishballInstalls(ctx, installs) {
  const route = (operation, fields) => ({
    path: F.route[operation],
    fetch: async (request) => {
      const body = await readJsonObjectBody(request)
      if (body === undefined || Object.keys(body).length !== fields.length || !fields.every((field) => text(body[field]))) return jsonResponse(400, { ok: false, code: REFUSAL.invalid })
      try { return jsonResponse(200, { ok: true, ...await installs[operation](body) }) } catch (error) {
        return jsonResponse(200, { ok: false, code: text(error?.code) ?? F.code.failed, ...(text(error?.reason) ? { reason: error.reason } : {}) })
      }
    },
  })
  registerPostRoutes(ctx, [route('look', ['name']), route('check', ['name']), route('install', ['name', 'requestId']), route('cancel', ['requestId'])], F.label)
}

/** The admission these calls use: the chat page's, on the address the child listens on. */
export const installAdmission = Object.freeze({ view: LOOPBACK.openView, lang: LOOPBACK.langs[0], hostname: RUNTIME.host })
