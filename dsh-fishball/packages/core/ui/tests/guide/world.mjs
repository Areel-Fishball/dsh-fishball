/**
 * The guide's model part alone (client.guide-model.js, run unread in fishball-test-helpers' browser sandbox) over
 * stand-ins of what it talks to, and its words. No drawing, no DSH process; the drawn guide is ./page.mjs.
 *
 * - `guideWorld(t)`: `sent` holds every request in order: core's routes as `{path, body}` (`body` undefined for a
 *   read) and DSH's Remote calls as `{call, args}`. Timers and Date are node:test's mocked ones, set before the page
 *   exists; `pass(ms)` lets virtual time go by, promises between its steps.
 * - `targetsStandIn(world, answers)`: core's target routes. A target has the state `answers.link({token, waited})` says, where
 *   `token` is what its credential holds and `waited` the time since its last retry; an address that is listed is refused as a duplicate, as core does.
 * - `managerStandIn(world)`: DSH's plugin manager with DSH's argument counts, and core's two plugin routes.
 */
import assert from 'node:assert/strict'
import { createBrowserSandbox } from 'fishball-test-helpers/browser-sandbox'
import { remoteMethod } from 'fishball-test-helpers/remote-method'
import { settle, snapshotForm } from './form.mjs'
import { recommendedList } from 'fishball-shared/recommended'
import { UI } from '../support/ui-page.mjs'
import { PLUGIN, TARGET, TIME } from './constants.mjs'

const BASE = 'http://fbtest.example/fishball-child/'
const PART = Object.freeze({ words: 'client.guide-words.js', model: 'client.guide-model.js' })
const ok = (value) => ({ ok: true, value })
const FAILED = Object.freeze({ ok: false, error: { message: 'fbtest refusal' } })

function loadPart(file, options, kit) {
  const page = createBrowserSandbox({ lang: 'en', baseURI: BASE, ...options })
  page.runFile(UI.file(file))
  return page.registrations[0].factory(() => { throw new Error(file + ' requires a module') }).part(kit)
}
export const guideWords = () => loadPart(PART.words, {}, {}).WORDS

export function guideWorld(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] })
  const world = { sent: [], routes: {}, remote: { $on: (event, listener) => { world.listeners.push({ event, listener }); return () => {} } }, listeners: [], forms: {} }
  const answer = async (path, body) => {
    world.sent.push({ path, body })
    const route = world.routes[path]
    return route === undefined ? { status: TARGET.http.notFound, json: undefined } : route(body)
  }
  const relative = (url) => { const { href } = new URL(url); assert.ok(href.startsWith(BASE), 'a request outside the page: ' + href); return href.slice(BASE.length) }
  const kit = loadPart(PART.model, {
    fetch: async (url) => { const { status, json } = await answer(relative(url)); return new Response(JSON.stringify(json ?? null), { status }) },
  }, { async press(path, body) { const { status, json } = await answer(path, structuredClone(body)); return { status, body: json } } })
  /** One Remote method: recorded, DSH's argument count, then `run`. */
  world.method = (call, count, run) => remoteMethod(call, count, async (...args) => { world.sent.push({ call, args: structuredClone(args) }); return run(...args) })
  world.kit = kit
  world.ctx = { remote: world.remote, configForms: { get: (name) => (world.forms[name] ??= snapshotForm({})) } }
  world.calls = (call) => world.sent.filter((one) => one.call === call).map(({ args }) => args)
  world.posts = (path) => world.sent.filter((one) => one.path === path && one.body !== undefined).map(({ body }) => body)
  world.pass = async (ms) => {
    await settle()
    for (let gone = 0; gone < ms; gone += TIME.stepMs) { t.mock.timers.tick(TIME.stepMs); await settle() }
  }
  return world
}

/** The page's lists and records are another realm's, which a deep comparison tells apart: `get()` answers a copy of this one's. */
export const ownRealm = (store) => ({ ...store, get: () => structuredClone(store.get()) })

/** `link` decides a listed target's `{state, link}`; the default DSH takes `accepts` and answers after TIME.answersMs. */
export function targetsStandIn(world, { accepts, failure = TARGET.unreachable, link, add } = {}) {
  const { route, state: STATE, http } = TARGET
  const targets = new Map()
  const credentials = new Map()
  let made = 0
  const done = { status: http.ok, json: { ok: true } }
  const usual = ({ token, waited }) => (waited < TIME.answersMs ? { state: STATE.connecting } : token === accepts ? { state: STATE.connected } : { state: STATE.failed, link: failure })
  world.targets = targets
  world.credentials = credentials
  world.routes[route.list] = () => ({ status: http.ok, json: { version: 1, targets: [...targets.values()].map(({ retried, ...view }) => ({
    ...view, state: STATE.notSet,
    ...(retried === undefined ? {} : (link ?? usual)({ token: credentials.get(TARGET.tokenRef(view.order)), waited: Date.now() - retried })),
  })) } })
  world.routes[route.add] = ({ url }) => {
    const refused = add?.(url) ?? ([...targets.values()].some((one) => one.url === url) ? { status: http.conflict, json: { ok: false, code: TARGET.refusals[0] } } : undefined)
    if (refused !== undefined) return refused
    const targetId = TARGET.id(++made)
    targets.set(targetId, { targetId, endpointEpoch: TARGET.epoch, kind: 'remote', url, order: made, name: null })
    return { status: http.ok, json: { ok: true, targetId } }
  }
  world.routes[route.retry] = ({ targetId }) => { targets.get(targetId).retried = Date.now(); return done }
  world.routes[route.remove] = ({ targetId, confirmed }) => (confirmed === true && targets.delete(targetId) ? done : { status: http.conflict, json: { ok: false, code: 'confirmation-required' } })
  world.remote.credentials = { set: world.method('credentials.set', 2, (ref, value) => { credentials.set(ref, value); return ok(undefined) }) }
  return ownRealm(world.kit.createAgents(world.ctx))
}

/**
 * `next.inspect` / `next.install` / `next.folder`: the answers of the next calls, each a value or a function (which may wait or throw);
 * with none left, the package is accepted, installed at once, or packed. `bundles` is what DSH lists, null for a failed read.
 */
export function managerStandIn(world, { bundles = [], recommended = recommendedList() } = {}) {
  const next = { inspect: [], install: [], folder: [] }
  const answered = async (name, args, usual) => { const own = next[name].shift(); return own === undefined ? usual : typeof own === 'function' ? own(...args) : own }
  world.next = next
  world.installed = []
  world.routes[PLUGIN.route.list] = () => (recommended === null ? { status: TARGET.http.unavailable } : { status: TARGET.http.ok, json: recommended })
  world.routes[PLUGIN.route.folder] = ({ folder }) => answered('folder', [folder], { status: TARGET.http.ok, json: { ok: true, name: 'fbtest-folder', version: '1.0.0', spec: PLUGIN.spec(folder) } })
  const value = (result) => (result === null ? FAILED : ok(result))
  world.remote.pluginManager = {
    listBundles: world.method('listBundles', 1, () => value(bundles)),
    inspect: world.method('inspect', 2, async (...args) => value(await answered('inspect', args, { status: 'accepted', kind: 'registry', name: args[0], bundle: true, registry: null }))),
    installBundle: world.method('installBundle', 2, async (...args) => value(await answered('install', args, { changed: true, application: 'applied', stage: 'enable', target: args[0] }))),
  }
  const plugins = ownRealm(world.kit.createPlugins(world.ctx, { onInstalled: (name) => world.installed.push(name) }))
  return { ...plugins, row: (name) => plugins.get().items.find((item) => item.name === name) }
}

/** DSH's answers to a change that did not work. */
export const failed = (code, more = {}) => ({ changed: false, application: 'failed', stage: 'install', target: 'fbtest', error: { code }, ...more })
export const scriptsWait = (pendingBuilds) => failed('operation-error', { pendingBuilds, packageResult: { exitCode: 1, output: '[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: ' + pendingBuilds.join(', '), kind: 'build-blocked', truncated: false, logPath: '/fbtest.log' } })
