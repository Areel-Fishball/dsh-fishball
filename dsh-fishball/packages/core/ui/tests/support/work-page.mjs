/**
 * The work session reader's live page: fishball-ui's shipped client files, unread, on the React and the primitives the
 * DSH under test ships, in the helpers' headless Chromium. Clicks, keys, focus, layout and scrolling are the browser's own.
 * Stand-ins, none of them an oracle: DSH's shell (its single and keyed slots, `layout.panelInfo` / `selectPanel` as DSH's
 * layout has them, the locale), the page's EventSource, and core's route (its POST, by fetch or beacon, is recorded and
 * answered 200), its GET answered by a model of the connector's
 * session record (dsh-connector mcp-schema index.d.ts `RecordPage`: newest page, `before`, `after`, `entry`).
 * Of the timers only a repeating one of 10 s or more is kept back, for the case to run (`work.beat()`).
 */
import fs from 'node:fs'
import path from 'node:path'
import { frontendStyles, startEnvironment, themeSheets } from 'fishball-test-helpers/browser'
import { dshPackageDir } from 'fishball-test-helpers/dsh'
import { until } from 'fishball-test-helpers/wait'
import { frameOf, targetView } from './b-targets.mjs'
import { SEAM_WORK_SESSION } from './seam.mjs'

const SIZE = Object.freeze({ width: 1100, height: 700, side: 300 })
const BUDGET_MS = 5000
const CLIENT = /^client(\.[\w-]+)?\.js$/
const DIRS = Object.freeze({
  react: path.join(dshPackageDir('dsh-client-ui-react'), 'lib'), primitives: path.join(dshPackageDir('dsh-client-ui-primitives'), 'lib'),
  ui: path.join(import.meta.dirname, '..', '..'),
})
/** The primitives' own chunks its entry needs; its many syntax grammars are left out. */
const PRIMITIVES = Object.freeze(['client.rolldown-runtime.js', 'client.json.js', 'client.shellscript.js', 'client.typescript.js', 'client.js'])
const scripts = () => Object.entries(DIRS).flatMap(([kind, dir]) => (kind === 'primitives' ? PRIMITIVES : fs.readdirSync(dir).filter((name) => CLIENT.test(name))).map((name) => '/' + kind + '/' + name))

/** The parts of fishball-ui these rows are about. */
const PARTS = Object.freeze(['fishball-ui: targets', 'fishball-ui: work session'])
export const HOOK = Object.freeze({ root: 'data-fishball-work-session', entry: 'data-fishball-work-entry', side: 'data-fishball-target-session' })
export const TARGET = Object.freeze({ targetId: targetView(0).targetId, endpointEpoch: targetView(0).endpointEpoch, name: 'Office-DSH' })

/** Page-side, before any script: DSH's module table. */
function installLoader() {
  const table = new Map(); const made = new Map(); const provides = new Map()
  window.__ModuleLoader__ = { load(entry) { table.set(entry.chunk ? entry.id + '/' + entry.chunk : entry.id, entry); for (const [name, get] of Object.entries(entry.provides ?? {})) provides.set(name, { get, id: entry.id }) } }
  const store = (value) => { const fns = new Set(); return { getSnapshot: () => value, subscribe(fn) { fns.add(fn); return () => fns.delete(fn) }, set(next) { value = next; for (const fn of [...fns]) fn() } } }
  const own = { '@deepseek-ai/dsh-client-store': { createSnapshotStore: store, notifySubscribers: (fns) => { for (const fn of [...fns]) fn() } } }
  const take = (key) => { if (!made.has(key)) { const entry = table.get(key); if (!entry) throw new Error('no module ' + key); made.set(key, entry.factory(requireOf(entry.id))) } return made.get(key) }
  function requireOf(id) {
    const require = (spec) => {
      if (spec.startsWith('./')) return take(id + '/' + spec.slice(2))
      if (own[spec]) return own[spec]
      if (provides.has(spec)) { const found = provides.get(spec); return found.get(requireOf(found.id)) }
      return take(spec.replace(/\/client$/, ''))
    }
    require.async = async (spec) => require(spec)
    require.asset = (reference) => reference
    return require
  }
  Object.assign(window, { hostRequire: requireOf('fbtest'), hostStore: store, hostModules: table })
}

/** Page-side: boots the shell and fishball-ui; `window.work` is what a case drives and reads. */
async function boot({ lang, sessions, strips, hook, route, parts }) {
  const React = hostRequire('react')
  const { createRoot } = hostRequire('react-dom/client')
  const h = React.createElement
  for (const entry of hostModules.values()) for (const sheet of Object.values(entry.meta?.().stylesheets ?? {})) document.head.append(Object.assign(document.createElement('style'), { textContent: typeof sheet.text === 'function' ? sheet.text({ asset: (r) => r }) : sheet.text }))
  document.documentElement.setAttribute('data-fishball-page', '')
  const errors = []
  addEventListener('error', (event) => errors.push(event.message))
  addEventListener('unhandledrejection', (event) => errors.push(String(event.reason?.stack ?? event.reason)))
  const consoleError = console.error
  console.error = (...args) => { errors.push(args.map(String).join(' ').slice(0, 300)); consoleError(...args) }

  // --- slow repeating timers, held for the case
  const beats = new Map()
  const [setNative, clearNative] = [window.setInterval, window.clearInterval]
  window.setInterval = (fn, ms, ...args) => { const id = setNative(ms >= 10_000 ? () => {} : fn, ms, ...args); if (ms >= 10_000) beats.set(id, { fn, ms }); return id }
  window.clearInterval = (id) => { beats.delete(id); clearNative(id) }

  // --- the page's one stream
  const sources = new Set()
  const frames = {}
  window.EventSource = class { constructor() { this.readyState = 1; sources.add(this); setTimeout(() => { for (const [topic, frame] of Object.entries(frames)) this.say(topic, frame) }) } say(topic, frame) { if (sources.has(this)) this.onmessage?.({ data: JSON.stringify({ topic, frame }) }) } close() { this.readyState = 2; sources.delete(this) } }
  const deliver = (topic, frame) => { frames[topic] = frame; for (const source of [...sources]) source.say(topic, frame) }

  // --- the connector's session record, as core relays it
  const model = new Map(Object.entries(sessions).map(([id, s]) => [id, { limit: 100, wholes: {}, refusal: null, ...s }]))
  const calls = []
  const counts = {}
  let hold = []
  const answerOf = (query) => {
    const session = model.get(query.sessionId)
    if (session.refusal) return { ok: false, code: session.refusal }
    const base = { ok: true, title: session.title, state: session.state, target: session.target }
    const all = [...session.entries].sort((a, b) => a.pos - b.pos)
    if (query.entry !== undefined) return { ...base, entries: all.filter((e) => e.id === query.entry).map(({ truncated: _cut, ...e }) => ({ ...e, ...session.wholes[e.id] })), more: false }
    if (query.before !== undefined) { const older = all.filter((e) => e.pos < Number(query.before)); return { ...base, entries: older.slice(-session.limit), more: older.length > session.limit } }
    const next = Math.max(0, ...all.map((e) => e.seq))
    if (query.after !== undefined) return { ...base, entries: all.filter((e) => e.seq > Number(query.after)), next, more: false }
    return { ...base, entries: all.slice(-session.limit), next, more: all.length > session.limit }
  }
  const partOf = (query) => ['before', 'after', 'entry'].find((name) => query[name] !== undefined) ?? 'newest'
  window.fetch = (input, init = {}) => {
    const url = new URL(String(input?.url ?? input), document.baseURI)
    const query = Object.fromEntries(url.searchParams)
    const call = { method: init.method ?? 'GET', path: url.pathname, query, part: partOf(query), keepalive: init.keepalive === true }
    calls.push(call)
    if (url.pathname !== route) return Promise.resolve(Response.json({}, { status: 404 }))
    if (call.method === 'POST') return Promise.resolve(Response.json({ ok: true }))
    // What the target answers is what it had when it was asked; a held answer only arrives later.
    if (model.get(query.sessionId).refusal === 'network') return Promise.reject(new TypeError('Failed to fetch'))
    const body = structuredClone(answerOf(query))
    const answer = () => Response.json(body, { status: body.ok ? 200 : 409 })
    if (!hold.includes(call.part)) return Promise.resolve(answer())
    return new Promise((resolve) => { call.release = () => { delete call.release; resolve(answer()) } })
  }

  navigator.sendBeacon = (url) => { window.fetch(url, { method: 'POST', keepalive: true }); return true }

  // --- DSH's shell
  let language = lang
  const languages = hostStore(lang)
  const panel = hostStore({ activePanelId: null })
  const slots = hostStore([])
  const services = {}
  const stops = []
  const ctx = {
    get: (name) => services[name], provide(name, value) { services[name] = value; return () => { delete services[name] } }, effect(fn) { const stop = fn(); if (typeof stop === 'function') stops.push(stop); return stop }, logger: { warn: (...args) => errors.push(args.map(String).join(' ')) },
    plugin(part) { if (parts.includes(part.name)) part.apply(ctx) },
    locale: { register: () => () => {}, bind: () => (key) => key, getLocale: () => ({ active: language }), subscribe: languages.subscribe },
    layout: {
      panelInfo: panel, toggleSidebar() {},
      selectPanel(id) { if (id !== null && id !== 'fbtest-other' && !slots.getSnapshot().some((e) => e.options.name === 'main' && e.options.key === id)) throw new Error('main panel "' + id + '" is not registered'); panel.set({ activePanelId: id }) },
    },
    slots: { inject(_name, fn) { return fn() }, register(options, Component) { const entry = { options, Component }; slots.set([...slots.getSnapshot(), entry]); return () => slots.set(slots.getSnapshot().filter((e) => e !== entry)) }, entries: () => slots.getSnapshot(), subscribe: () => () => {} },
  }
  hostRequire('fishball-ui').apply(ctx)
  const useSlots = () => React.useSyncExternalStore(slots.subscribe, slots.getSnapshot)
  const Side = () => useSlots().filter((e) => e.options.name === 'sidebar.workspaces').map((e, i) => h(e.Component, { key: i, wide: true, expandSidebar() {} }))
  function Centre() {
    const { activePanelId } = React.useSyncExternalStore(panel.subscribe, panel.getSnapshot)
    const entry = useSlots().find((e) => e.options.name === 'main' && e.options.key === activePanelId)
    return entry ? h(entry.Component, { key: activePanelId }) : h('div', { id: 'elsewhere' }, activePanelId === null ? 'the main conversation' : 'another panel')
  }
  createRoot(document.getElementById('side')).render(h(Side))
  createRoot(document.getElementById('centre')).render(h(Centre))
  deliver('strip', strips[lang])
  deliver('work-session', counts)

  // --- what a case does and reads
  const root = () => document.querySelector('#centre [' + hook.root + ']')
  const shown = (el) => el.getClientRects().length > 0 && el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
  const entryAt = (text) => { const found = [...root().querySelectorAll('[' + hook.entry + ']')].filter((el) => el.innerText.includes(text)); if (found.length !== 1) throw new Error(found.length + ' entries show ' + text + ':\n' + root().innerText); return found[0] }
  const scroller = () => [...root().querySelectorAll('*')].find((el) => el.scrollHeight > el.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) && el.querySelector('[' + hook.entry + ']')) ?? null
  const named = (label, within = document) => [...within.querySelectorAll('button, [role=button]')].filter((el) => shown(el) && (el.innerText.trim() === label || el.getAttribute('aria-label') === label))
  const centreOf = (el) => { el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + Math.min(r.height / 2, 12)] }
  const marked = new Map()
  window.work = {
    errors: () => errors, calls: () => calls.map(({ method, path, query, part, keepalive }) => ({ method, path, part, query, keepalive })), mark: () => calls.length,
    open(target) { services.fishballWorkSession.open(target); return true },
    openWithTask(target, title) { services.fishballWorkSession.open({ ...target, task: { title, open() { window.taskOpened = (window.taskOpened ?? 0) + 1 } } }); return true },
    taskOpened: () => window.taskOpened ?? 0,
    /** The plugin stops: what it had running is disposed, the last first. */
    stop() { for (const stop of stops.splice(0).reverse()) stop(); return true },
    /** The page is hidden by a navigation or shown again, `persisted` in the back/forward cache. */
    transition(type, persisted = true) { return dispatchEvent(new PageTransitionEvent(type, { persisted })) },
    select(id) { ctx.layout.selectPanel(id); return true }, panel: () => panel.getSnapshot().activePanelId,
    language(next) { language = next; deliver('strip', strips[next]); languages.set(next); return true },
    set(id, changes) { Object.assign(model.get(id), changes); return true },
    /** Entries added or replaced (by id) in the record, then the topic's new count, unless `quiet`. */
    change(id, entries, { state, quiet } = {}) { const s = model.get(id); s.entries = [...s.entries.filter((e) => !entries.some((n) => n.id === e.id)), ...entries]; if (state) s.state = state; if (!quiet) work.count(id); return true },
    count(id) { const key = [...Object.values(sessions)][0].epoch + '/' + id; counts[key] = (counts[key] ?? 0) + 1; deliver('work-session', { ...counts }); return true },
    hold(list) { hold = list; return true },
    held: () => calls.filter((c) => c.release).length,
    release(sessionId) { const list = calls.filter((c) => c.release && (sessionId === undefined || c.query.sessionId === sessionId)); for (const c of list) c.release(); return list.length },
    beats: () => [...beats.values()].map((b) => b.ms), beat() { for (const { fn } of [...beats.values()]) fn(); return beats.size },
    /** The reader as read: null when closed. */
    view() {
      const at = root()
      if (!at) return null
      return {
        title: at.querySelector('h1,h2,h3')?.innerText ?? null, text: at.innerText, status: [...at.querySelectorAll('[role=status]')].filter(shown).map((el) => el.innerText.trim()),
        entries: [...at.querySelectorAll('[' + hook.entry + ']')].map((el) => el.innerText), buttons: [...at.querySelectorAll('button')].filter(shown).map((el) => el.innerText.trim() || el.getAttribute('aria-label')),
      }
    },
    fields: () => root().querySelectorAll('input, textarea, select, [contenteditable]:not([contenteditable=false]), form').length,
    elsewhere: () => document.getElementById('elsewhere')?.innerText ?? null,
    /** The sidebar's session rows: title and whether each is the current one. */
    side: () => [...document.querySelectorAll('#side [' + hook.side + ']')].map((el) => ({ id: el.getAttribute(hook.side), text: el.innerText.trim(), current: [el, ...el.querySelectorAll('*')].some((n) => n.getAttribute('aria-current') === 'true') })),
    /** The line the targets are folded into, then the first target's own row. */
    ofTargetList: () => { const el = document.querySelector('#side button[data-fishball-targets-fold]'); return el && centreOf(el) },
    ofTarget: () => { const el = document.querySelector('#side button[aria-expanded]:not([data-fishball-targets-fold])'); return el && centreOf(el) },
    ofSide: (id) => centreOf(document.querySelector('#side [' + hook.side + '="' + id + '"] button')),
    ofButton(label) { const [el, ...more] = named(label); if (!el || more.length) throw new Error((more.length ? 'more than one' : 'no') + ' button ' + label + ': ' + document.body.innerText); return centreOf(el) },
    /** The point that opens an entry: its disclosure's header. */
    ofEntry(text) { const at = entryAt(text); const key = at.querySelector('[aria-expanded]'); return key ? centreOf(key) : null },
    focusEntry(text) { const key = entryAt(text).querySelector('[aria-expanded]'); key.focus(); return document.activeElement === key },
    entry(text) {
      const at = entryAt(text); const key = at.querySelector('[aria-expanded]'); const r = at.getBoundingClientRect(); const first = at.firstElementChild.getBoundingClientRect()
      return { text: at.innerText, open: key ? key.getAttribute('aria-expanded') === 'true' : null, top: r.top, bottom: r.bottom, left: first.left, moving: at.getAnimations({ subtree: true }).some((a) => a.effect.getComputedTiming().endTime === Infinity), loading: at.querySelector('[data-state=ongoing]') !== null }
    },
    /** The colour channels of the smallest element that reads exactly `word` in an entry. */
    colour(text, word) { const el = [...entryAt(text).querySelectorAll('*')].filter((n) => n.innerText?.trim() === word).at(-1); return el ? getComputedStyle(el).color.match(/[\d.]+/g).map(Number) : null },
    /** Keeps an entry's element, to see later whether it is still the same one on the page. */
    keep(text) { marked.set(text, entryAt(text)); return true }, kept: (text) => marked.get(text).isConnected ? marked.get(text).innerText : null,
    scroll() { const el = scroller(); return el && { top: el.scrollTop, end: el.scrollHeight - el.clientHeight, upper: el.getBoundingClientRect().top, lower: el.getBoundingClientRect().bottom } },
    scrollTo(top) { const el = scroller(); el.scrollTop = top; return el.scrollTop },
    hit: () => ({ ran: window.fbtestHit === true, elements: document.querySelectorAll('#centre img, #centre [data-planted], #side [data-planted]').length }),
  }
  return true
}

const html = () => ['<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="/">', ...[...frontendStyles().sheets, ...themeSheets()].map((css) => '<style>' + css + '</style>'),
  '</head><body style="margin:0"><div style="display:flex;height:' + SIZE.height + 'px"><div id="side" style="width:' + SIZE.side + 'px;flex:none"></div><div id="centre" style="flex:1;min-width:0;height:100%"></div></div>',
  '<script>(' + installLoader + ')()</script>', ...scripts().map((src) => '<script src="' + src + '"></script>'), '<script>window.boot = ' + boot + '</script></body></html>'].join('\n')
function serve(url) {
  const [, kind, name] = url.pathname.split('/')
  if (DIRS[kind] && name) return { body: fs.readFileSync(path.join(DIRS[kind], path.basename(name))), type: 'text/javascript' }
  return url.pathname === '/' ? { body: html(), type: 'text/html' } : undefined
}

let environment
/** Stop the shared browser; for the file's after(). */
export async function stopWorkPage() { await (await environment)?.stop(); environment = undefined }

const KEYS = Object.freeze({ enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' }, space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' } })
/**
 * The page with one connected target, whose sidebar row lists `sessions` ({id: {title, state, entries, limit?, wholes?}});
 * null when no Chromium exists. `still` false keeps the motion (reduced otherwise, so places are read at rest).
 */
export async function workPage(t, sessions, { lang = 'zh', still = true } = {}) {
  environment ??= startEnvironment({ origins: { app: serve } })
  const env = await environment
  if (!env) return null
  const listed = Object.entries(sessions).filter(([, s]) => s.state !== 'idle').map(([sessionId, { title, state }]) => ({ sessionId, title, state }))
  const targets = [targetView(0, { name: TARGET.name, serverName: TARGET.name, runningSessions: listed })]
  const strips = { en: await frameOf(targets, 'en'), zh: await frameOf(targets, 'zh') }
  const tab = await env.open('app', '/', { configure: async (one) => { await one.resize(SIZE.width, SIZE.height); if (still) await env.devtools.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }, one.sessionId) } })
  t.after(() => tab.close?.())
  const world = { lang, strips, hook: HOOK, route: SEAM_WORK_SESSION.route, parts: PARTS, sessions: Object.fromEntries(Object.entries(sessions).map(([id, s]) => [id, { epoch: TARGET.endpointEpoch, target: TARGET.name, ...s }])) }
  await tab.call('(world) => boot(world)', world)
  const read = (name, ...args) => tab.call('(name, args) => work[name](...args)', name, args)
  /** Lets the page's answers, renders, layout and any motion that ends come to rest. */
  const settle = () => tab.evaluate('(async () => { for (let n = 0; n < 3; n += 1) { await new Promise((r) => setTimeout(r, 20)); await new Promise(requestAnimationFrame) } await Promise.allSettled(document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime !== Infinity).map((a) => a.finished)); return true })()')
  const p = {
    read, settle,
    async ask(name, ...args) { const out = await read(name, ...args); await settle(); return out },
    async click(at) { if (!at) throw new Error('nothing to click'); await tab.click(at[0], at[1]); await settle() },
    async button(label) { await p.click(await read('ofButton', label)) },
    async toggle(text) { await p.click(await read('ofEntry', text)) },
    async key(name) { await tab.press(KEYS[name]); await settle() },
    /** Opens a session the way the owner does: its row in the sidebar. */
    async openFromSide(id) { await p.click(await read('ofSide', id)) },
    entry: (text) => read('entry', text), view: () => read('view'),
    target: (id) => ({ targetId: TARGET.targetId, endpointEpoch: TARGET.endpointEpoch, sessionId: id, title: sessions[id].title }),
    /** The reads of the record since `from` (`work.mark()`), as [part, value]. */
    async reads(from = 0) { return (await read('calls')).slice(from).filter((c) => c.method === 'GET').map(({ part, query }) => [part, query[part] ?? null]) },
    /** The reads since `from` that follow a session, as [session, reader]. */
    async follows(from = 0) { return (await read('calls')).slice(from).filter((c) => c.method === 'GET' && ['newest', 'after'].includes(c.part)).map(({ query }) => [query.sessionId, query.reader]) },
    /** The POSTs since `from`, as their queries. */
    async posts(from = 0) { return (await read('calls')).slice(from).filter((c) => c.method === 'POST').map(({ path, query }) => { if (path !== SEAM_WORK_SESSION.route) throw new Error('a POST to ' + path); return query }) },
    screenshot: () => tab.screenshot(),
  }
  // The owner opens the list of targets, then the target's row, which lists its sessions.
  if (!await until(() => read('ofTargetList').catch(() => null), BUDGET_MS)) throw new Error('the sidebar drew no targets: ' + JSON.stringify(await read('errors')))
  await p.click(await read('ofTargetList'))
  if (!await until(() => read('ofTarget').catch(() => null), BUDGET_MS)) throw new Error('the sidebar drew no target: ' + JSON.stringify(await read('errors')))
  await p.click(await read('ofTarget'))
  if (!await until(async () => (await read('side')).length === listed.length, BUDGET_MS)) throw new Error('the sidebar never listed the sessions: ' + JSON.stringify([await read('side'), await read('errors')]))
  await settle()
  return p
}

/** Entries of a record: `entry(pos, fields)` with a seq of its pos unless given. */
export const entry = (pos, fields) => ({ id: 'e' + pos, pos, seq: pos, at: 1_766_000_000_000 + pos, turn: 1, ...fields })
export const say = (pos, text, fields = {}) => entry(pos, { type: 'message', role: 'assistant', text, ...fields })
export const tool = (pos, kind, title, fields = {}) => entry(pos, { type: 'tool', name: 'fbtest_' + kind, kind, title, status: 'done', ...fields })
