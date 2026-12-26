/**
 * The marks world: the host half of the Hand over controls and one DSH page, both in this test process, per case.
 * Nothing is launched and nothing is written to disk.
 *
 * Host half (real): `provideUi` (src/ui/index.js, bound to the SDK under test) over a FakeHandover (K3, the
 * C-UI-BACKEND suite's fake) and a route table standing for DSH's `connection` service.
 *
 * Browser half (real code, scripted page): client.js and its chunks run unread in a node:vm page
 * (dsh-connector-test-helpers/page/browser-sandbox) through the module table DSH's loader gives a client
 * (page/client-graph), and the SDK's Cordis applies the plugin over the client services it uses. React is the hook shim
 * of page/react-shim. The page's `fetch` and `EventSource` are answered by the host's route table, so the page talks to
 * the real backend exactly through the routes.
 *
 * Observation points: the hand-over fake's call records, the page's requests and streams, slot registrations, rendered
 * trees and locale registrations.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { importSdk } from 'dsh-connector-test-helpers/sdk'
import { createBrowserSandbox } from 'dsh-connector-test-helpers/page/browser-sandbox'
import { createReactShim, findAll, textOf } from 'dsh-connector-test-helpers/page/react-shim'
import { fakePrimitives } from 'dsh-connector-test-helpers/page/primitives'
import { applyPlugins, moduleTable } from 'dsh-connector-test-helpers/page/client-graph'
import { pageServices } from 'dsh-connector-test-helpers/page/services'
import { sleep } from 'dsh-connector-test-helpers/wait'
import { FakeCtx, FakeHandover, row } from '../ui/fakes.mjs'
import { provideTo } from '../ui/subject.mjs'
import { ATTR, BACKEND, CLIENT, DSH, EXPECT, FIXTURE, MARKS, PAGE_HOST, SLOT, TAG, TEXT, WAIT } from './constants.mjs'

export { row }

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

// ---------------------------------------------------------------------------------------------
// The host half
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
    if (!route) return new Response(null, { status: PAGE_HOST.notFound })
    if (Array.isArray(route.methods) && !route.methods.includes(method)) return new Response(null, { status: PAGE_HOST.methodNotAllowed })
    const init = { method, headers: { host: target.host, ...headers } }
    if (body !== undefined && method !== 'GET') init.body = body
    return route.fetch(new Request(target, init))
  }
  return { service: { fetch: fetchFace }, dispatch }
}

/** `{handover, connection, request(method, path, body)}`. `backend: false`: the connector row is not loaded, so no route exists. */
export async function hostWorld(t, sdk, { backend = true } = {}) {
  const handover = new FakeHandover()
  const connection = createConnection()
  if (backend) {
    const ctx = new FakeCtx()
    ctx.connection = connection.service
    const { provide } = await provideTo(sdk, ctx, { handover })
    provide()
    t.after(() => ctx.dispose())
  }
  return {
    sdk, handover, connection,
    /** One request to a host route as the owner's page sends it: `{status, json}`. */
    async request(method, pathname, body) {
      const response = await connection.dispatch(method, PAGE_HOST.origin + pathname, { body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } })
      return { status: response.status, json: await response.json().catch(() => undefined) }
    },
  }
}

// ---------------------------------------------------------------------------------------------
// The scripted page
// ---------------------------------------------------------------------------------------------

/**
 * The primitives the browser half takes from `@deepseek-ai/dsh-client-ui-primitives`. The shared
 * fake makes Button a <button> and every other export a <div>; Menu and
 * Modal need behaviour to be observed, so they are modelled on their props as DSH's own clients
 * use them (dsh-client-ui-conversation Menu {open, onClose, items, onSelect, anchor}; Modal {open,
 * onClose, title, description, footer}). MenuItemButton is a role=menuitem <button> (the workspace
 * slot contract).
 */
function primitivesFor(React) {
  const base = fakePrimitives(React)
  const h = React.createElement
  const own = {
    Menu: function Menu({ open, onClose, items = [], onSelect, anchor, children }) {
      const list = open ? h('div', { role: 'menu' }, items.map((item) => h('button', { key: item.id, type: 'button', role: ATTR.menuitem, [ATTR.menuItemId]: item.id, onClick: () => onSelect?.(item.id) }, item.label))) : null
      return h(React.Fragment, null, anchor, children, list, open ? h('button', { type: 'button', 'data-fbtest-menu-close': true, onClick: () => onClose?.() }) : null)
    },
    Modal: function Modal({ open, onClose, title, description, footer, children }) {
      if (!open) return null
      return h('div', { role: ATTR.dialog }, title, description, children, footer, h('button', { type: 'button', 'data-fbtest-modal-close': true, onClick: () => onClose?.() }))
    },
    // DSH's own row-menu entries hand MenuItemButton `onSelect` (dsh-client-ui-workspace, both SDKs); a click selects.
    MenuItemButton: function MenuItemButton({ children, separatorBefore, onSelect, icon, shortcut, ...rest }) { return h('button', { type: 'button', role: ATTR.menuitem, ...rest, onClick: rest.onClick ?? (() => onSelect?.()) }, icon, children) },
  }
  return new Proxy(base, { get: (target, name) => (Object.hasOwn(own, name) ? own[name] : target[name]) })
}

/** `configForms` as the connector's settings page reads it: nothing served (that page is not under test here). */
const configForms = () => ({
  get: () => ({ getSnapshot: () => ({ value: {}, revision: 0 }), subscribe: () => () => {} }),
  whileServed: () => () => {},
})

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
          while ((at = buffer.indexOf(BACKEND.frame.end)) >= 0) {
            const frame = buffer.slice(0, at)
            buffer = buffer.slice(at + BACKEND.frame.end.length)
            const data = frame.split('\n').filter((line) => line.startsWith(BACKEND.frame.prefix.trim())).map((line) => line.slice(BACKEND.frame.prefix.trim().length).replace(/^ /, '')).join('\n')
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
 * Opens DSH's main page and applies the connector's client.
 * @param options.lang - the page language (TEXT.langs; default English).
 * @param options.hidden - whether the page starts hidden; `setHidden` changes it. `visibility: false` is a browser
 *   without the Page Visibility API.
 * @param options.timers - `{setTimeout, clearTimeout, …}` in place of the page's own.
 * @param options.failChunks - chunk files whose load rejects (a failed fetch).
 * @param options.beforeFrame - optional transport delay before delivering a real backend SSE frame.
 */
export async function openPage(t, world, { lang = TEXT.langs[0], hidden = false, visibility = true, timers, failChunks = [], beforeFrame } = {}) {
  const baseURI = PAGE_HOST.origin + '/'
  const page = { baseURI, requests: [], chunks: [], streams: [], dictionaries: [], errors: [], logs: [] }
  const pageFetch = async (input, init = {}) => {
    const url = new URL(String(input), baseURI)
    const method = String(init.method ?? 'GET').toUpperCase()
    page.requests.push({ method, path: url.pathname, body: init.body })
    return world.connection.dispatch(method, url.href, { body: init.body, headers: init.headers ?? {} })
  }
  const pageConsole = { ...console, error: (...args) => page.errors.push(args.map(String).join(' ')), warn() {}, log() {}, info() {}, debug() {} }
  const sandbox = createBrowserSandbox({ lang, baseURI, fetch: pageFetch, console: pageConsole })
  const setHidden = visibility ? scriptedVisibility(sandbox.document, hidden) : () => {}
  if (!visibility) delete sandbox.document.hidden
  if (timers) for (const target of [sandbox.sandbox, sandbox.window]) Object.assign(target, timers)
  const PageEventSource = eventSourceClass(world, page, sandbox.sandbox, beforeFrame)
  sandbox.sandbox.EventSource = PageEventSource
  sandbox.window.EventSource = PageEventSource

  const shim = createReactShim({ stale: () => {} })
  const { React } = shim
  const platform = { [DSH.react]: React, [DSH.primitives]: primitivesFor(React) }
  const graph = [{ id: CLIENT.moduleId, rev: CLIENT.rev }]
  const chunkLoads = new Set()
  const runFile = (file) => sandbox.run(fs.readFileSync(path.join(CLIENT.dir, file), 'utf8'), path.join(CLIENT.dir, file), new URL(file, baseURI).href)
  const loadChunk = (owner, file) => {
    page.chunks.push(file)
    const load = Promise.resolve().then(() => {
      if (failChunks.includes(file)) throw new TypeError('fbtest: failed to fetch ' + file)
      return runFile(file)
    })
    chunkLoads.add(load)
    load.finally(() => chunkLoads.delete(load)).catch(() => {})
    return load
  }
  runFile(CLIENT.entry)
  const table = moduleTable({ page: sandbox, platform, graph, loadChunk })

  const { Context } = await importSdk(world.sdk, DSH.cordis)
  const root = new Context()
  root.logger.exporter({ levels: { default: DSH.allLevels }, export: (m) => page.logs.push({ name: m.name, type: m.type, text: (m.args ?? []).map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : JSON.stringify(a))).join(' ') }) })
  const services = pageServices(shim, lang)
  const locale = { ...services.locale, register(ns, dicts) { page.dictionaries.push({ ns, dicts }); return services.locale.register(ns, dicts) } }
  const registrations = []
  const slots = {
    ...services.slots,
    register(options, Component) {
      const record = { slot: options.name, id: options.id, key: options.key, disposed: false }
      registrations.push(record)
      const dispose = services.slots.register(options, Component)
      return () => { record.disposed = true; dispose() }
    },
  }
  for (const [name, value] of Object.entries({ slots, locale, configForms: configForms(), layout: services.layout })) root.provide(name, value)
  const plugins = applyPlugins(root, graph, table, page.errors)
  t.after(async () => {
    for (const key of shim.roots()) shim.unmountRoot(key)
    for (const stream of page.streams) stream.close()
    sandbox.clearTimers()
    for (const p of plugins.reverse()) await p.fiber.dispose?.()?.catch?.(() => {})
  })
  const settleAll = async () => { await settle(); while (chunkLoads.size > 0) { await Promise.allSettled([...chunkLoads]); await settle() } }
  await settleAll()

  let mounted = 0
  const entries = (slot) => services.entries.get(slot) ?? []
  /** The entry's locale seat, as DSH's renderer passes it. */
  const seat = (entry) => (entry.options.locale === undefined ? {} : { t: locale.bind(entry.options.locale) })
  return {
    ...page, shim, entries, setHidden,
    live: () => registrations.filter((r) => !r.disposed),
    /** Live registrations of the marks part (its three slot entry ids). */
    marks: () => registrations.filter((r) => !r.disposed && Object.values(MARKS.ids).includes(r.id)),
    /** Page log lines of `type` holding `needle` (the clients' ctx.logger). */
    logsWith: (type, needle) => page.logs.filter((l) => l.type === type && l.text.includes(needle)),
    settle: settleAll,
    /**
     * Mount every entry of `slot` with `props` in one root; returns `{tree(), unmount()}`. `slot` may be a list of slots
     * (DSH draws the session header's actions and utilities seats in one header, so a case reads both as one header);
     * their entries mount in that order.
     */
    async mount(slot, props = {}) {
      const key = 'fbtest-' + ++mounted
      const seated = (Array.isArray(slot) ? slot : [slot]).flatMap(entries).map((entry) => ({ Component: entry.Component, seat: seat(entry) }))
      shim.mount(key, () => React.createElement(React.Fragment, null, seated.map(({ Component, seat: own }, i) => React.createElement(Component, { key: String(i), ...own, ...props }))))
      await settleAll()
      return { tree: () => shim.treeOf(key), unmount: async () => { shim.unmountRoot(key); await settleAll() } }
    },
    /** Every mounted host node. */
    tree: () => shim.tree(),
    /** The page's POSTs to one host route path. */
    posts: (pathname) => page.requests.filter((r) => r.method === 'POST' && r.path === pathname),
    /** Waits until `predicate()` holds, re-settling the page between polls. */
    async waitFor(predicate, ms = WAIT.settleMs) { return until(async () => { await settleAll(); return predicate() }, ms) },
  }
}

/** Models the Page Visibility API of `doc`; returns `setHidden(next)`. */
function scriptedVisibility(doc, hidden) {
  const events = new EventTarget()
  doc.addEventListener = events.addEventListener.bind(events)
  doc.removeEventListener = events.removeEventListener.bind(events)
  doc.hidden = hidden
  Object.defineProperty(doc, 'visibilityState', { get: () => doc.hidden ? 'hidden' : 'visible' })
  return (next) => {
    if (doc.hidden === next) return
    doc.hidden = next
    events.dispatchEvent(new Event('visibilitychange'))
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

/** Type `value` into a text field as a user does (React's onChange with the new value). */
export async function type(page, node, value) {
  assert.ok(node, 'no text field')
  const target = { value }
  ;(node.props.onChange ?? node.props.onInput)?.({ target, currentTarget: target, preventDefault() {} })
  await page.settle()
}

/** The light of a principal under `node`: `{online, label}` from its light's element. */
export function lightOf(node) {
  const [light] = withAttr([node], ATTR.online)
  return light ? { online: attrOf(light, ATTR.online), label: light.props[ATTR.ariaLabel] ?? textIn(light) } : undefined
}

/** Whether `node` shows the bold `ID:` prefix (a <strong> whose text is exactly `ID:`). */
export const hasBoldId = (node) => byTag([node], TAG.strong).some((n) => textIn(n) === TEXT.idPrefix)

/** The standard props a session-scoped or row-scoped slot entry receives (DSH slot contracts). */
export const sessionProps = (sessionId) => ({ sessionId, displayTitle: FIXTURE.title, useMenuOpenState: () => [true, () => {}] })

// ---------------------------------------------------------------------------------------------
// Worlds, mounts and readers the case files share
// ---------------------------------------------------------------------------------------------

const S1 = FIXTURE.sessions.s1
/** Host + page; `principals` are fixture principals (`{online}` per row via `over`), `managed` maps session → principal. */
export async function world(t, sdk, { host, page: pageOptions, principals = [], managed = [] } = {}) {
  const w = await hostWorld(t, sdk, host)
  w.handover.set({ principals: principals.map(([p, over]) => row(p, over)), managed: managed.map(([sessionId, p]) => ({ sessionId, principal: p })) })
  const page = await openPage(t, w, pageOptions)
  return { w, page }
}
export const online = (p) => [p, { online: true }]
export const routePathOf = (key) => BACKEND.routes[key][1]
export const mountOverlay = (page) => page.mount(SLOT.overlay)
export const mountHeader = (page, sessionId = S1) => page.mount(SLOT.header, sessionProps(sessionId))
export const mountRowMark = (page, sessionId = S1) => page.mount(SLOT.rowLeading, sessionProps(sessionId))
export const mountRowMenu = (page, sessionId = S1) => page.mount(SLOT.rowMenu, sessionProps(sessionId))
export const one = (nodes, what) => { assert.equal(nodes.length, 1, what + ': ' + nodes.length); return nodes[0] }
export const alerts = (page) => findRole(page.tree(), ATTR.alert)
export const findRole = (nodes, role) => withAttr(nodes, ATTR.role, role)
export const handOverButtons = (view) => withAttr(view.tree(), ATTR.handOver)
export const manyButtons = (view) => withAttr(view.tree(), ATTR.handOverMany)
export const menuItems = (view) => withAttr(view.tree(), ATTR.menuItemId)
const confirmButton = (page) => withAttr(page.tree(), ATTR.confirm)[0]
const noteField = (page) => byTag(page.tree(), TAG.textarea)[0]

/** Opens the "Handover to…" menu (if closed) and returns its items. */
export async function openMenu(page, view) {
  if (menuItems(view).length === 0) await press(page, one(manyButtons(view), 'Handover to… buttons'))
  return menuItems(view)
}
/** Confirms the note dialog with `note` (typed when given). */
export async function confirmNote(page, note) {
  assert.ok(await page.waitFor(() => confirmButton(page)), 'no note dialog with a confirm button [' + ATTR.confirm + ']')
  if (note !== undefined) await type(page, noteField(page), note)
  await press(page, confirmButton(page))
}
/** The page's POSTs to one backend route, with their JSON bodies. */
export const bodiesOf = (page, key) => page.posts(routePathOf(key)).map((r) => JSON.parse(r.body))
/** Waits for one POST to a backend route (a harness wait). */
export const posted = (page, key, n = EXPECT.once) => page.waitFor(() => page.posts(routePathOf(key)).length >= n)

/** The single Hand over button's text equals `label`, and its light says `isOnline`. */
export function assertSingle(view, p, isOnline) {
  const button = one(handOverButtons(view), 'Hand over buttons')
  assert.equal(attrOf(button, ATTR.target), p.key)
  assert.equal(labelText(button), TEXT.handOverTo(labelOf(p)))
  assertLight(button, isOnline)
  return button
}
/** The visible label of a control without its light's text alternative. */
export const labelText = (node) => textIn(stripLight(node))
/** The node without its light (the element that itself carries the light's hook), whose text alternative is not the label. */
const stripLight = (node) => ({ ...node, children: (node.children ?? []).filter((c) => typeof c === 'string' || c.props[ATTR.online] === undefined).map((c) => (typeof c === 'string' ? c : stripLight(c))) })
export const labelOf = (p) => (p.name === null ? TEXT.idLabel(p.id) : p.name)
export function assertLight(node, isOnline) {
  assert.deepEqual(lightOf(node), { online: isOnline ? ATTR.yes : ATTR.no, label: isOnline ? TEXT.online : TEXT.offline }, 'light of ' + textIn(node))
}
export const assertBold = (node, p) => assert.equal(hasBoldId(node), p.name === null, 'bold ID: prefix only for a nameless principal (' + JSON.stringify(p.name) + ')')

