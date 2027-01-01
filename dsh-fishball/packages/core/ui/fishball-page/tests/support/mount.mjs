/** The shipped page client, applied over scripted DSH services with the sessions a case gives; nothing renders. */
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

export const PAGE_CLIENT = fileURLToPath(import.meta.resolve('fishball-page/client'))
export const PAGE = Object.freeze({
  module: 'fishball-page', primitives: '@deepseek-ai/dsh-client-ui-primitives', lang: 'en', ready: 'ready',
  localeForm: 'locale', loading: 'loading',
})
// Already-protected native commands let the real page open the conversation; DSH's search keeps its own keys.
const PARKED = Object.freeze({ codes: Object.freeze({
  'session.new': 'F13', 'session.fork': 'F15', 'session.archive': 'F16', 'workspace.add': 'F17', 'session.rename': 'F18',
}), modifiers: Object.freeze(['control', 'alt', 'shift', 'meta']) })
const SEARCH_KEYS = Object.freeze({ id: 'session.search', binding: Object.freeze({ code: 'KeyK', modifiers: Object.freeze(['alt', 'meta']) }) })

function store(value) {
  const listeners = new Set()
  return {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    getSnapshot: () => value,
    set(next) { value = next; for (const fn of [...listeners]) fn() },
  }
}

// Same public browser module, Cordis and session surfaces as the reply bubble tests.
export function mountPage(host, bindings, sessionId) {
  const modules = { react: { memo: (fn) => fn }, [PAGE.primitives]: new Proxy({}, { get: () => ({ width: 24, height: 24 }) }) }
  const registration = host.registrations.find(({ id }) => id === PAGE.module)
  const page = registration.factory((name) => {
    assert.ok(name in modules, `Unexpected page dependency ${name}`)
    return modules[name]
  })
  const current = store({ key: sessionId })
  const locale = store({ active: PAGE.lang, revision: 0 })
  const effects = []
  const register = () => () => {}
  const byId = Object.fromEntries([...bindings.keys()].map((id) => [id, { id }]))
  page.apply({
    effect(fn) { const cleanup = fn(); effects.push(cleanup); return cleanup },
    // No service beyond these: an injected callback never runs.
    get: () => undefined, inject: () => ({ async dispose() {} }),
    slots: { register, inject: (_, fn) => fn() ?? register(), entries: () => [], subscribe: register, getVersion: () => 0 },
    uiSession: { adapter: { current } },
    uiWorkspace: { async openSession(key) { current.set({ key }) }, async archiveSession() {}, async startSession() {}, async forkSession() {} },
    sessions: { list: store({ byId }), binding: (id) => bindings.get(id) },
    uiConversation: { events: { register }, userText: { register } },
    layout: { panelInfo: store({ activePanelId: null }), selectPanel() {}, toggleSidebar() {} },
    locale: { bind: () => (key) => key, subscribe: locale.subscribe, getLocale: locale.getSnapshot, setLocale() {} },
    shortcuts: {
      catalog: store([...Object.entries(PARKED.codes).map(([id, code]) => ({ id, binding: { code, modifiers: PARKED.modifiers } })), SEARCH_KEYS]),
      config: store({ status: PAGE.ready, revision: 1 }),
      describeBinding: (binding) => ({ binding, conflicts: [], issue: null }),
    },
    // DSH answers a ConfigForm for every namespace; only the locale form is loaded (its saved preference).
    configForms: { get: (namespace) => store(namespace === PAGE.localeForm
      ? { status: PAGE.ready, value: { preference: PAGE.lang } } : { status: PAGE.loading }) },
  })
  return () => { for (const cleanup of effects.reverse()) if (typeof cleanup === 'function') cleanup() }
}
