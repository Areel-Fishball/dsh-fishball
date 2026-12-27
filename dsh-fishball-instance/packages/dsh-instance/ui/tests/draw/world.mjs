/**
 * The sidebar world: one host and one main page, both in this test process, per case. Nothing is launched and nothing is
 * written to disk.
 *
 * Host half (real): the SDK's Cordis and plugin loader, and this component's own host entry (`ui/index.js`), loaded as a
 * loader row by file URL with the SDK's tag, so its `@deepseek-ai/*` imports bind to the SDK under test. The instance row
 * is a stand-in that provides a fake `dshInstanceChild` over the instance's real port for Fishball's calls and reports
 * (src/host/ui-port.js), so `call` enters where the wire's calls do. Fake too: DSH's `connection` (a route table) and
 * `appReady` (fired by the case).
 *
 * Browser half (real code, scripted page): every file of `src/client/` runs unread in a node:vm page through the module
 * table DSH's loader gives a client, and the SDK's Cordis applies the plugin over the client services it uses. React is
 * the hook shim. The page's `fetch` and `EventSource` are answered by the host's route table.
 *
 * Observation points: the host's log records, its route table, the calls' answers, the fake locator's call records, the
 * page's requests, slot registrations, rendered trees and the client service calls.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { SDK } from '@dsh-instance/test-helpers/constants'
import { fakePrimitives } from '@dsh-instance/test-helpers/primitives'
import { importSdk } from '@dsh-instance/test-helpers/sdk'
import { createBrowserSandbox } from 'dsh-test-support/browser-sandbox'
import { applyPlugins, moduleTable } from 'dsh-test-support/client-graph'
import { createReactShim, findAll, textOf } from 'dsh-test-support/react-shim'
import { createUiPort } from '../../../src/host/ui-port.js'
import { pageServices } from '../support/page-services.mjs'
import { ABSENT, ADMIT, CHILD, DIAGNOSTIC, DSH, FIXTURE, PAGE_HOST, PORTAL, ROUTE, SERVICE, SLOT, SSE, TEXT, UI, WAIT } from './constants.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))


const settle = async (rounds = WAIT.settleRounds) => { for (let i = 0; i < rounds; i++) await new Promise((resolve) => setImmediate(resolve)) }

/** Polls `predicate` until it holds or `ms` pass (a harness wait, never an oracle); returns its last value. */
export async function until(predicate, ms = WAIT.settleMs) {
  const end = Date.now() + ms
  for (;;) {
    const value = await predicate()
    if (value || Date.now() >= end) return value
    await sleep(WAIT.pollMs)
  }
}

/** The URL the host entry is loaded by: a file URL with the SDK's tag. */
const uiUrl = (sdk) => { const url = pathToFileURL(UI.hostEntry); url.searchParams.set(SDK.versionTag, sdk); return url.href }

// ---------------------------------------------------------------------------------------------
// Host fakes
// ---------------------------------------------------------------------------------------------

/**
 * DSH's `connection` service as the host rows see it: `fetch.register` adds a route and returns
 * its disposer. `dispatch` answers one request the way DSH routes it (by exact path, then method).
 * DSH's owner-only fence and Host/Origin checks are not modelled: no case here depends on them.
 */
function createConnection() {
  const routes = []
  const fetchFace = {
    register(route) {
      const entry = { ...route, live: true }
      routes.push(entry)
      return () => { entry.live = false }
    },
  }
  const live = () => routes.filter((r) => r.live)
  async function dispatch(method, url, { body, headers = {} } = {}) {
    const target = new URL(url)
    const route = live().find((r) => r.path === target.pathname)
    if (!route) return new Response(null, { status: ROUTE.notFound })
    if (Array.isArray(route.methods) && !route.methods.includes(method)) return new Response(null, { status: ROUTE.methodNotAllowed })
    const init = { method, headers: { host: target.host, ...headers } }
    if (body !== undefined && method !== 'GET') init.body = body
    return route.fetch(new Request(target, init))
  }
  return { service: { fetch: fetchFace }, routes: live, paths: () => live().map((r) => r.path), dispatch }
}

/**
 * `dshInstanceChild` (src/host/locator.js): the rules the cases lean on, and a record of every call. `generation()` names
 * the launch that is ready now, else null: a real child becomes ready only by a new launch, so each change into ready is
 * one, with an id of its own. `generation: ABSENT` is an older locator without it. What Fishball sends goes through the
 * instance's real port, which a restart of the child does not empty.
 */
function createChild({ apiVersion = SERVICE.apiVersion, status = CHILD.ready, generation } = {}) {
  const listeners = new Set()
  const notify = () => { for (const fn of [...listeners]) { try { fn() } catch { /* a listener's failure is its own */ } } }
  const child = {
    status: { ...status },
    admissions: [],
    retries: 0,
    launches: 1,
    port: ADMIT.port,
    /** A ready child whose launch id cannot be told for now: generation() answers null (restart-cases.mjs, restart-recovery-cases.mjs). */
    generationUnknown: false,
    /** Called once an admission is minted and before it is answered (restart-recovery-cases.mjs: the launch changes in between). */
    duringAdmit: undefined,
    /** Changes the state and notifies, as the locator does on a lifecycle change. */
    set(next) {
      if (next.state === CHILD.ready.state && child.status.state !== CHILD.ready.state) child.launches++
      child.status = { ...next }
      notify()
    },
    /** One complete restart, each state announced; the new launch listens on another port unless `samePort` (a fixed Fishball port). */
    restart({ samePort = false } = {}) {
      for (const state of CHILD.restarting) child.set({ state, code: null })
      if (!samePort) child.port++
      child.set(CHILD.ready)
    },
    /** The locator gains generation(): an older instance upgraded in place, under a page opened before. */
    upgrade() {
      child.service.generation = () => (child.status.state === CHILD.ready.state && !child.generationUnknown ? FIXTURE.launch + child.launches : null)
    },
    /** Announces a change that changed nothing: the drawing row publishes its snapshot again. */
    notify,
  }
  const uiPort = createUiPort(notify)
  child.ui = uiPort
  const refusal = (code) => Object.assign(new Error(code), { code })
  child.service = {
    apiVersion,
    status: () => ({ ...child.status }),
    onChange(fn) { listeners.add(fn); return () => { listeners.delete(fn) } },
    origin: (hostname) => (child.status.state === CHILD.ready.state ? `http://${hostname}:${child.port}` : null),
    async admit(request) {
      if (child.status.state !== CHILD.ready.state) throw refusal('not-ready')
      const url = `http://${request.hostname}:${child.port}${ADMIT.path}?${ADMIT.ticketParam}=${ADMIT.ticketPrefix}${child.admissions.length + 1}`
      child.admissions.push({ ...request, url })
      child.duringAdmit?.()
      return { url }
    },
    // The row has no Retry of its own; a call here is a defect the cases count.
    async retry() { child.retries++ },
    targetStatus: () => ({ ...CHILD.connectedTarget }),
    agentEntry: () => FIXTURE.hostedEntry,
    serveUi: (handler) => uiPort.serve(handler),
    exposure: () => uiPort.exposure(),
  }
  if (generation !== ABSENT) child.upgrade()
  return child
}

/** `appReady` (dsh-cmdline AppReady): listeners wait until the case fires it. */
function createAppReady() {
  const listeners = new Set()
  return {
    service: { onReady(fn) { listeners.add(fn); return () => { listeners.delete(fn) } } },
    fire() { for (const fn of [...listeners]) fn(); listeners.clear() },
  }
}

// ---------------------------------------------------------------------------------------------
// The host world
// ---------------------------------------------------------------------------------------------

/**
 * @param options.child - `null` for no instance row, else `{apiVersion, status, disabled, generation}`.
 * @param options.hosted - what Fishball reported before the page opens: `{url, name}`; undefined: nothing yet.
 * @param options.appReady - `'none'` (no service: the diagnostic at once) or `'pending'`.
 * @param options.uiFirst - load the drawing row before the instance row.
 * @param options.ui - false leaves the drawing row uninstalled.
 * @param options.uiConfig - the config of the drawing row; none by default.
 */
export async function hostWorld(t, sdk, options = {}) {
  const { child: childOptions = {}, hosted, appReady = 'none', uiFirst = false, ui = true, uiConfig } = options
  const [{ Context }, { Loader }] = await Promise.all([importSdk(sdk, DSH.cordis), importSdk(sdk, DSH.loader)])
  const ctx = new Context()
  const logs = []
  ctx.logger.exporter({ levels: { default: DIAGNOSTIC.allLevels }, export: (m) => logs.push({ name: m.name, type: m.type, text: (m.args ?? []).map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ') }) })
  await ctx.plugin(Loader)
  const loader = ctx.loader
  const connection = createConnection()
  ctx.provide(SERVICE.connection, connection.service)
  const ready = createAppReady()
  if (appReady === 'pending') ctx.provide(SERVICE.appReady, ready.service)
  const child = childOptions === null ? null : createChild(childOptions)
  const world = {
    sdk, logs, connection, child, ready,
    /** What Fishball reports about itself, `{url, name}`, as its process sends it. */
    publishHosted: ({ url = null, name = null }) => child.ui.report({ exposedUrl: url, name }),
    /** One sidebar call by Fishball, as the wire hands it to the instance; `call` also checks that it was accepted. */
    send: (name, args = {}) => child.ui.call(name, args),
    call(name, args) {
      const answer = world.send(name, args)
      assert.equal(answer.ok, true, name + ' refused: ' + JSON.stringify(answer))
      return answer.data
    },
    /** What the browser is told now: the first frame of a new stream. */
    async snapshot() {
      const response = await connection.dispatch('GET', PAGE_HOST.scheme + PAGE_HOST.loopback + ':' + PAGE_HOST.port + ROUTE.events)
      const reader = response.body.getReader()
      const { value } = await reader.read()
      await reader.cancel()
      return JSON.parse(new TextDecoder().decode(value).slice(SSE.prefix.length, -SSE.end.length))
    },
    warns: () => logs.filter((l) => l.type === DIAGNOSTIC.warnType && l.text.includes(DIAGNOSTIC.instanceMissing)),
    errors: () => logs.filter((l) => l.type === DIAGNOSTIC.errorType),
    /** Every log record mentioning the diagnostic, any level. */
    diagnostics: () => logs.filter((l) => l.text.includes(DIAGNOSTIC.instanceMissing)),
    /** One request to a host route as the owner's page at `host` sends it: `{status, json, text}`. */
    async request(method, pathname, body, host = PAGE_HOST.loopback) {
      const url = PAGE_HOST.scheme + host + ':' + PAGE_HOST.port + pathname
      const response = await connection.dispatch(method, url, { body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } })
      const text = await response.text()
      let json
      try { json = JSON.parse(text) } catch { json = undefined }
      return { status: response.status, json, text }
    },
    /** The drawing row switched off or on again. */
    async setUi(disabled) { await loader.update(world.uiId, { disabled: disabled ? true : null }); await loader.await() },
    /** The instance row switched off (no dshInstanceChild) or on again. */
    async setInstance(disabled) { await loader.update(world.instanceId, { disabled: disabled ? true : null }); await loader.await() },
  }
  t.after(() => ctx.fiber.dispose())
  if (hosted) world.publishHosted(hosted)

  loader.builtins.instance = { name: FIXTURE.instanceRow, apply(cctx) { cctx.provide(SERVICE.child, child.service) } }
  const instanceRow = async () => { if (child) world.instanceId = await loader.create({ name: FIXTURE.builtinPrefix + 'instance', ...(childOptions.disabled ? { disabled: true } : {}) }) }
  const uiRow = async () => { if (ui) world.uiId = await loader.create({ name: uiUrl(sdk), ...(uiConfig ? { config: uiConfig } : {}) }) }
  for (const step of uiFirst ? [uiRow, instanceRow] : [instanceRow, uiRow]) { await step(); await loader.await() }
  await settle()
  return world
}

// ---------------------------------------------------------------------------------------------
// The scripted page
// ---------------------------------------------------------------------------------------------

/**
 * The page's EventSource: a GET of the host route, read as server-sent events. Each `data:` frame
 * is one `message` event, as a browser's EventSource delivers it.
 */
function eventSourceClass(world, page, timers, beforeFrame) {
  return class PageEventSource {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSED = 2
    constructor(url) {
      this.url = new URL(String(url), page.baseURI).href
      this.readyState = 0
      this.listeners = new Map()
      this.closed = false
      page.streams.push(this)
      this.pump()
    }
    addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(fn) }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn) }
    emit(type, event) {
      if (!this.closed) this.deliver(type, event)
    }
    // A test can deliver a task from the old transport after close, without reopening its reader.
    deliver(type, event) {
      this['on' + type]?.(event)
      for (const fn of [...(this.listeners.get(type) ?? [])]) fn(event)
    }
    async pump() {
      const response = await world.connection.dispatch('GET', this.url)
      page.requests.push({ method: 'GET', path: new URL(this.url).pathname, body: undefined, stream: true })
      if (this.closed) { await response.body?.cancel(); return }
      if (response.status !== 200 || !response.body) { this.readyState = 2; this.emit('error', {}); return }
      this.readyState = 1
      this.emit('open', {})
      this.reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      try {
        for (;;) {
          const chunk = await this.reader.read()
          if (chunk.done) break
          buffer += decoder.decode(chunk.value, { stream: true })
          let at
          while ((at = buffer.indexOf(SSE.end)) >= 0) {
            const frame = buffer.slice(0, at)
            buffer = buffer.slice(at + SSE.end.length)
            const data = frame.split('\n').filter((line) => line.startsWith(SSE.prefix.trim())).map((line) => line.slice(SSE.prefix.trim().length).replace(/^ /, '')).join('\n')
            if (beforeFrame) await beforeFrame(this.url)
            this.emit('message', { data })
          }
        }
      } catch { /* a cancelled read ends the stream */ }
      if (!this.closed) {
        // A lost SSE transport goes back to CONNECTING; native retry uses the same EventSource.
        this.readyState = PageEventSource.CONNECTING
        this.retry = timers.setTimeout(() => { if (!this.closed) this.pump() }, WAIT.quietMs)
        this.emit('error', {})
      }
    }
    loseConnection() { return this.reader.cancel() }
    close() { this.closed = true; this.readyState = PageEventSource.CLOSED; timers.clearTimeout(this.retry); this.reader?.cancel().catch(() => {}) }
  }
}

/**
 * Open the main page at `host` and apply the browser half.
 * @param options.host - the page's hostname (PAGE_HOST).
 * @param options.ui - false: a page without this row's client.
 * @param options.failServices - the services read fails (a network error).
 * @param options.lang - the page language (TEXT.langs; default English).
 * @param options.holdChunks - chunk files whose load waits until `releaseChunk(file)` (a chunk that arrives late).
 * @param options.prepareBrowser - install the case's browser APIs before any client module loads.
 * @param options.beforeFrame - optional transport delay before delivering a snapshot frame.
 * @param options.onStale - called when an unmounted component sets state.
 * The page records every window.open call's arguments in `opened`.
 */
export async function openPage(t, world, { host = PAGE_HOST.loopback, ui = true, failServices = false, lang = TEXT.langs[0], holdChunks = [], interceptFetch, hidden = false, timers, onCommit, prepareBrowser, beforeFrame, prepare = () => {}, adaptReact, onStale = () => {} } = {}) {
  const baseURI = PAGE_HOST.scheme + host + ':' + PAGE_HOST.port + ROUTE.absolutePrefix
  const page = { baseURI, requests: [], chunks: [], streams: [], navigations: [], dictionaries: [], errors: [], opened: [] }
  const pageFetch = async (input, init = {}) => {
    const url = new URL(String(input instanceof Request ? input.url : input), baseURI)
    const method = String(init.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const body = typeof init.body === 'string' ? init.body : undefined
    page.requests.push({ method, path: url.pathname, body })
    if (failServices && url.pathname === ROUTE.services) throw new TypeError('fbtest: network error')
    const send = () => world.connection.dispatch(method, url.href, { body, headers: init.headers ?? {} })
    return interceptFetch ? interceptFetch(url.pathname, init.signal ?? input?.signal, send) : send()
  }
  page.warnings = []
  const pageConsole = { ...console, error: (...args) => page.errors.push(args.map(String).join(' ')), warn: (...args) => page.warnings.push(args.map(String).join(' ')), log() {}, info() {}, debug() {} }
  const sandbox = createBrowserSandbox({ lang, baseURI, fetch: pageFetch, console: pageConsole })
  const frames = scriptedFrames(sandbox)
  const setHidden = prepareBrowser ? undefined : scriptedVisibility(sandbox.document, frames, hidden)
  if (timers) for (const target of [sandbox.sandbox, sandbox.window]) Object.assign(target, timers)
  const PageEventSource = eventSourceClass(world, page, sandbox.sandbox, beforeFrame)
  sandbox.sandbox.EventSource = PageEventSource
  sandbox.window.EventSource = PageEventSource
  // window.open records its arguments (Open in new window) and opens nothing.
  sandbox.sandbox.open = sandbox.window.open = (...args) => { page.opened.push(args); return null }
  prepareBrowser?.(sandbox, frames)

  prepare(sandbox)
  const shim = createReactShim({ stale: onStale, commit: onCommit })
  const React = adaptReact ? adaptReact(shim.React) : shim.React
  const platform = { [DSH.react]: React, [DSH.reactDom]: { createPortal: (node) => node }, [DSH.primitives]: fakePrimitives(React) }
  const graph = ui ? [{ id: UI.name, rev: UI.rev }] : []
  const chunkLoads = new Set()
  const runFile = (file) => sandbox.run(fs.readFileSync(path.join(UI.clientDir, file), 'utf8'), path.join(UI.clientDir, file), new URL(file, baseURI).href)
  const track = (load) => { chunkLoads.add(load); load.finally(() => chunkLoads.delete(load)).catch(() => {}) }
  // A held chunk's load is tracked only once released, so settling the page does not wait for it.
  const held = new Map()
  const loadChunk = (_id, file) => {
    page.chunks.push(file)
    if (holdChunks.includes(file)) {
      let release
      const gate = new Promise((resolve) => { release = resolve })
      const load = gate.then(() => runFile(file))
      held.set(file, () => { track(load); release() })
      return load
    }
    const load = Promise.resolve().then(() => runFile(file))
    track(load)
    return load
  }
  if (ui) runFile(UI.clientEntry)
  const table = moduleTable({ page: sandbox, platform, graph, loadChunk })

  const { Context } = await importSdk(world.sdk, DSH.cordis)
  const root = new Context()
  // The page's own log records.
  page.logs = []
  root.logger.exporter({ levels: { default: DIAGNOSTIC.allLevels }, export: (m) => page.logs.push({ name: m.name, type: m.type, text: (m.args ?? []).map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : JSON.stringify(a))).join(' ') }) })
  const services = pageServices(shim, lang)
  const locale = { ...services.locale, register(ns, dicts) { page.dictionaries.push({ ns, dicts }); return services.locale.register(ns, dicts) } }
  const registrations = []
  const slots = {
    ...services.slots,
    register(options, Component) {
      const record = { slot: options.name, id: options.id, key: options.key, options, disposed: false }
      registrations.push(record)
      const dispose = services.slots.register(options, Component)
      return () => { record.disposed = true; dispose() }
    },
  }
  const pluginNavigation = { openBundle: (name) => page.navigations.push({ openBundle: name }), openList: () => page.navigations.push({ openList: true }) }
  for (const [name, value] of Object.entries({ slots, locale, pluginNavigation, layout: services.layout })) root.provide(name, value)
  const plugins = applyPlugins(root, graph, table, page.errors)
  t.after(async () => {
    for (const key of shim.roots()) shim.unmountRoot(key)
    for (const stream of page.streams) stream.close()
    sandbox.clearTimers()
    for (const p of plugins.reverse()) await p.fiber.dispose?.()?.catch?.(() => {})
  })
  const settleAll = async () => { await settle(); while (chunkLoads.size > 0) { await Promise.allSettled([...chunkLoads]); await settle() } }
  await settleAll()
  // The browser half reads services, then opens its stream: give both their round trips.
  await until(async () => { await settleAll(); return registrations.length > 0 || page.requests.some((r) => r.path === ROUTE.services) }, WAIT.quietMs)
  await sleep(WAIT.quietMs)
  await settleAll()

  let mounted = 0
  const entries = (slot) => services.entries.get(slot) ?? []
  // dsh-client-ui-renderer's localeSeat: the same `t` on ordinary rerenders, a new one on a host switch.
  const localeSeats = new Map()
  function injectedProps({ options: { locale: namespace } }) {
    if (namespace === undefined) return {}
    if (!localeSeats.has(namespace)) localeSeats.set(namespace, locale.bind(namespace))
    return { t: localeSeats.get(namespace) }
  }
  const api = {
    ...page, shim, plugins, registrations,
    portal: () => root.get(PORTAL.serviceName),
    layout: services.layout,
    activePanel: () => services.layout.panelInfo.getSnapshot().activePanelId,
    /** The registrations that are not disposed. */
    live: () => registrations.filter((r) => !r.disposed),
    /** The page's document (a case may answer its queries, e.g. where the sidebar fish is on screen). */
    document: sandbox.document,
    setHidden,
    entries,
    settle: settleAll,
    setLang(next, { syncDocument = true } = {}) {
      if (next === locale.getSnapshot().active) return
      localeSeats.clear()
      if (syncDocument) sandbox.document.documentElement.lang = next
      services.setLang(next)
      root.emit('locale/change', locale.getSnapshot())
    },
    /** Mount every entry of `slot` that `pick` takes with `props` in one root; returns `{tree(), unmount()}`. */
    async mount(slot, props = {}, pick = () => true) {
      const key = 'fbtest-' + ++mounted
      const seated = entries(slot).filter(pick)
      shim.mount(key, () => React.createElement(React.Fragment, null, seated.map((entry, i) => React.createElement(entry.Component, { key: String(i), ...injectedProps(entry), ...props }))))
      await settleAll()
      return { tree: () => shim.treeOf(key), unmount: async () => { shim.unmountRoot(key); await settleAll() } }
    },
    /** Every mounted host node. */
    tree: () => shim.tree(),
    /** The POSTs the page sent to one host route. */
    posts: (pathname) => page.requests.filter((r) => r.method === 'POST' && r.path === pathname),
    /** Waits until `predicate()` holds, re-settling the page between polls. */
    async waitFor(predicate, ms = WAIT.settleMs) { return until(async () => { await settleAll(); return predicate() }, ms) },
    /** Whether `file`'s load was asked for and is still held (holdChunks). */
    isHeld: (file) => held.has(file),
    /** Lets a held chunk load (UI-06), then settles the page. */
    async releaseChunk(file) {
      assert.ok(held.has(file), 'harness: ' + file + ' was never asked for or is not held')
      held.get(file)()
      held.delete(file)
      await settleAll()
    },
    /** The page's animation frames and window events (R-FIX-CUI UI-07; scriptedFrames). */
    frames,
  }
  return api
}

/**
 * The page's animation frames and window events, scripted (R-FIX-CUI UI-07): requestAnimationFrame
 * queues a callback that runs only on `runFrame()`, cancelAnimationFrame drops it; window listeners
 * are kept, so `dispatch(type)` fires one event (e.g. `resize`). The page sees the same functions as
 * globals and as `window` members (in a browser `window` is the global object).
 */
function scriptedFrames(sandbox) {
  const queued = new Map()
  let next = 0
  const listeners = new Map()
  const requestAnimationFrame = (fn) => { next += 1; queued.set(next, fn); return next }
  const cancelAnimationFrame = (id) => { queued.delete(id) }
  const addEventListener = (type, fn) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn) }
  const removeEventListener = (type, fn) => { listeners.get(type)?.delete(fn) }
  for (const target of [sandbox.sandbox, sandbox.window]) Object.assign(target, { requestAnimationFrame, cancelAnimationFrame, addEventListener, removeEventListener })
  return {
    /** Callbacks waiting for the next frame. */
    pending: () => queued.size,
    /** Runs the callbacks queued before this frame (those they queue wait for the next one). */
    runFrame() { const due = [...queued.values()]; queued.clear(); for (const fn of due) fn(performance.now()) },
    /** How many listeners of `type` the page holds on window. */
    listening: (type) => listeners.get(type)?.size ?? 0,
    dispatch(type, fields = {}) { for (const fn of [...(listeners.get(type) ?? [])]) fn({ ...fields, type }) },
  }
}

/** Model the Page Visibility API, including visibilitychange bubbling from document to window. */
function scriptedVisibility(doc, frames, hidden) {
  const events = new EventTarget()
  doc.addEventListener = events.addEventListener.bind(events)
  doc.removeEventListener = events.removeEventListener.bind(events)
  doc.hidden = hidden
  Object.defineProperty(doc, 'visibilityState', { get: () => doc.hidden ? 'hidden' : 'visible' })
  return (next) => {
    if (doc.hidden === next) return
    doc.hidden = next
    events.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
    frames.dispatch('visibilitychange')
  }
}

// ---------------------------------------------------------------------------------------------
// Tree queries and user actions
// ---------------------------------------------------------------------------------------------

/** Nodes with `attr` (equal to `value` when given) under `nodes`. */
export const withAttr = (nodes, attr, value) => findAll(nodes, (n) => n.props[attr] !== undefined && n.props[attr] !== false && (value === undefined || String(n.props[attr]) === String(value)))
export const byTag = (nodes, tag) => findAll(nodes, (n) => n.tag === tag)
/** A node's text with runs of whitespace collapsed (a bold prefix and its id are separate text nodes). */
export const textIn = (node) => (Array.isArray(node) ? node.map(textIn).join(' ') : typeof node === 'string' ? node : textOf(node)).replace(/\s+/g, ' ').trim()
export const subtreeOf = (node) => [node, ...findAll(node.children ?? [], () => true)]
/**
 * An attribute as the DOM would carry it: React writes a `data-*` boolean `true` as the string
 * "true" and a number as its decimal text, so the contract's `="true"` matches either spelling.
 */
export const attrOf = (node, attr) => (node?.props[attr] === undefined || node.props[attr] === false || node.props[attr] === null ? undefined : String(node.props[attr]))

/** Click `node` as a user does. */
export async function press(page, node) {
  assert.ok(node, 'nothing to press')
  assert.equal(typeof node.props.onClick, 'function', 'the node has no click handler: ' + JSON.stringify(node.props))
  node.props.onClick({ preventDefault() {}, stopPropagation() {}, currentTarget: node, target: node })
  await page.settle()
}

/** The props DSH's sidebar gives a row's icon. */
export const fishProps = () => ({ size: SLOT.fishSize, active: false })
