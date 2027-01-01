/**
 * The panel of the presets (DESIGN §50.5) on the scripted page (./ui-page.mjs): fishball-ui's real browser half, core's route and
 * fishball-page's service scripted at their contracts. As DSH's renderer does, the panel is drawn only while it is the active one. Time is
 * the test's own (`p.pass`).
 */
import assert from 'node:assert/strict'
import { findAll, snapshotStore, textOf } from 'fishball-test-helpers/react-shim'
import { uiPage } from './ui-page.mjs'

export const PRESETS = Object.freeze({
  panel: 'fishball-presets', service: 'fishballPresets', route: 'api/fishball/presets', changed: 'fishball:presets',
  preset: 'data-fishball-preset', level: 'data-fishball-presets-level', filter: 'data-fishball-presets-filter', action: 'data-fishball-presets-action',
})
const DOCK = 'conversation.input.dock'
const HOME = Object.freeze({ attribute: 'data-fishball-nav', value: 'fishball' })
/** Everything, and a Project below another one. */
export const P = Object.freeze({
  main: Object.freeze({ id: 'p_default', name: 'Everything', parentId: null, archived: false, sessionId: 'session-main' }),
  top: Object.freeze({ id: 'p_top', name: 'fbtest Top', parentId: 'p_default', archived: false, sessionId: 'session-fishball-project-top' }),
  own: Object.freeze({ id: 'p_own', name: 'fbtest Own', parentId: 'p_top', archived: false, sessionId: 'session-fishball-project-own' }),
})
export const preset = (project, name, more = {}) => ({
  projectId: project.id, reader: 'work', name, title: 'title of ' + name, when: 'about ' + name, body: 'body of ' + name, updatedAt: '2027-03-05T12:00:00.000Z', ...more,
})
export const ok = (projects, presets, unreadable = []) => ({ status: 200, json: { ok: true, projects, presets, unreadable } })
export const refused = (status = 409) => ({ status, json: { ok: false, code: 'fbtest-refused' } })

/**
 * @param options.read - `(projectId) => answer` of the route's GET; `options.post` - `(body) => answer` of its POST.
 * @param options.panel - the panel that is open before this one. @param options.opens - what `openProjectSession` answers.
 */
export async function presetsPage(t, { read, post = () => ({ status: 200, json: { ok: true } }), panel = null, opens = true, lang = 'en' }) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] })
  const sent = []
  const opened = []
  const reads = []
  const posts = []
  let homePresses = 0
  const ui = await uiPage(t, {
    lang, activePanel: panel,
    services: { fishballPageView: { openProjectSession: async (target) => { opened.push({ ...target }); return opens } } },
    prepareWorld(world) {
      world.onSandbox = (page) => { page.CustomEvent = CustomEvent; page.dispatchEvent = (event) => { sent.push(event.type); world.page.dispatchWindow(event.type); return true } }
      const home = world.dom.createElement('button')
      home.setAttribute(HOME.attribute, HOME.value)
      home.addEventListener('click', () => { homePresses += 1 })
      world.dom.body.append(home)
      world.route(PRESETS.route, (call) => { const id = new URL(call.url).searchParams.get('projectId'); reads.push(id); return read(id) }, { method: 'GET' })
      world.route(PRESETS.route, (call) => { posts.push(call.json()); return post(call.json()) }, { method: 'POST' })
    },
  })
  const { world } = ui
  const { layout } = world.services
  const ofPanel = (entries) => (layout.panelInfo.getSnapshot().activePanelId === PRESETS.panel ? entries.find(({ options }) => options.key === PRESETS.panel) : undefined)
  await ui.mount(PRESETS.panel, 'main', {}, ofPanel)
  const p = {
    ui, sent, opened, reads, posts, homePresses: () => homePresses, panelNow: () => layout.panelInfo.getSnapshot().activePanelId,
    service: () => world.root.get(PRESETS.service),
    async open(project = P.own) { p.service().open({ projectId: project.id }); await ui.settle() },
    /** DSH shows another panel. */
    async leave(to) { world.setActivePanel(to); world.shim.rerender(); await ui.settle() },
    async pass(ms) { for (let gone = 0; gone < ms; gone += 100) { t.mock.timers.tick(100); await ui.settle() } },
    text: () => ui.text(),
    title: () => textOf(findAll(ui.tree(), (n) => n.tag === 'h2')[0]),
    /** What is drawn: `[level, [names], open]` of each level, as its heading or its button says. */
    levels: () => ui.byHook(PRESETS.level).map((node) => ({
      id: node.props[PRESETS.level], head: textOf(node.children[0]), folds: node.children[0].tag === 'button', open: node.children[0].props['aria-expanded'],
      presets: findAll([node], (n) => n.props[PRESETS.preset] !== undefined).map((n) => n.props[PRESETS.preset].split('/').slice(1).join(' ')),
    })),
    shown: () => p.levels().flatMap(({ presets }) => presets),
    async pressLevel(project) { await ui.press(ui.byHook(PRESETS.level, project.id)[0].children[0]) },
    async pressPreset(project, name, reader = 'work') { await ui.press(ui.byHook(PRESETS.preset, project.id + '/' + reader + '/' + name)[0]) },
    row: (project, name, reader = 'work') => textOf(ui.byHook(PRESETS.preset, project.id + '/' + reader + '/' + name)[0]),
    filters: () => ui.byHook(PRESETS.filter).map((n) => [textOf(n), n.props['aria-pressed']]),
    async filter(value) { await ui.press(ui.byHook(PRESETS.filter, value)[0]) },
    field: () => findAll(ui.tree(), (n) => n.tag === 'input' && n.props.type === 'search')[0],
    async search(words) { await ui.page.edit(p.field(), words) },
    /** The actions on the page, `back` left out; a press of one. */
    actions: () => ui.byHook(PRESETS.action).map((n) => n.props[PRESETS.action]).filter((name) => name !== 'back'),
    async act(name) { const [node] = ui.byHook(PRESETS.action, name); assert.ok(node && !node.props.disabled, 'precondition: ' + name + ' can be pressed'); await ui.press(node) },
    alerts: () => findAll(ui.tree(), (n) => n.props.role === 'alert').map(textOf),
    /** The text of the open rule, as it is given to DSH's Markdown. */
    body: () => findAll(ui.tree(), (n) => n.props['data-primitive'] === 'MarkdownText' || n.props['data-fbtest-primitive'] === 'MarkdownText').map((n) => n.props.text),
    /** The composer of a conversation that is now on the page; `held`: what it holds. */
    async composer(sessionId, held = {}) {
      const input = snapshotStore({ draft: '', attachmentIds: [], ...held })
      const typed = []
      const useInput = (select) => world.shim.React.useSyncExternalStore(input.subscribe, () => select(input.getSnapshot()))
      const entry = (entries) => entries.find(({ options }) => options.id === 'fishball-presets-input')
      await ui.mount(DOCK + sessionId, DOCK, { sessionId, inputActions: { setDraft: (text) => typed.push(text) }, useInput }, entry)
      return typed
    },
  }
  return p
}
