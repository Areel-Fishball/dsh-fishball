/**
 * fishball-page with a board and its sessions (DESIGN §45), at the component level: ./nav-page.mjs with
 * - DSH's session services: its list with projections (the last message, a failed reply), its status table, the session on screen;
 *   as DSH does, one that leaves the list is no longer shown;
 * - fishball-ui's page stream (`frame(topic, frame)`; a member joining gets its topic's last frame);
 * - DSH's `sessionPanelActivities` (dsh-client-ui-session-panel): an id registers once, `rows` is what a panel of a conversation
 *   lists; its sections are drawn with `sections(sessionId)`;
 * - the client services the page calls: the task board's view, and fishball-ui's work sessions, whose requests a case answers;
 * - DSH's conversation around a relayed session: its composer in the page's DOM (`composer`), which notes what DSH itself would
 *   send, and the header's crumb (`draw`);
 * - the owner's cards (`askOf`, `asksFrame`: core's topic `asks`);
 * - DSH's session search (`search`, fishball-test-helpers/client-context), the board's closed sessions (`closed`), and the timers on a
 *   virtual clock (`tick`).
 * The list's elements that take the focus are stand-ins, one for each place in it: `focused()` names the one that has it.
 */
import assert from 'node:assert/strict'
import { searchDone, searchService, servicesChanged } from 'fishball-test-helpers/client-context'
import { createEvent } from 'fishball-test-helpers/fake-dom'
import { findAll, textOf } from 'fishball-test-helpers/react-shim'
import { pageStream, store } from './appearance-page.mjs'
import { askCard, askFrame } from './ask-card.mjs'
import { virtualClock } from './brand-motion.mjs'
import { NAV_PAGE, navPage } from './nav-page.mjs'
import { SEAM_PAGE_STREAM, SEAM_WORK_SESSION } from './seam.mjs'

export const LANGS = NAV_PAGE.langs
export const MAIN = NAV_PAGE.manager
export const TOPIC = Object.freeze({ ...SEAM_PAGE_STREAM.topic, board: 'fishball-taskboard' })
export const SERVICE = Object.freeze({
  stream: SEAM_PAGE_STREAM.client, panel: 'sessionPanelActivities', board: 'fishballTaskboardView', work: SEAM_WORK_SESSION.client, view: 'fishballPageView',
})
export const SLOT = Object.freeze({
  list: 'sidebar.footer.action', section: 'conversation.session.panel.section', dock: 'conversation.input.dock',
  crumb: 'conversation.session.header.lineage', placeholder: 'conversation.input.placeholder',
})
/** <html> while a conversation shows (any), and which kind it is. */
export const VIEW = Object.freeze({ ready: 'data-fishball-session', main: 'data-fishball-main-view', project: 'data-fishball-project-view', work: 'data-fishball-work-view' })
/** The sidebar's hooks: a row's kind, and the task or Project that it is; the last row, New Project, is `create`. */
export const ROW = Object.freeze({ kind: 'data-fishball-session-kind', item: 'data-fishball-tree-item', main: 'main', create: 'create' })
/** The board's statuses. Only done and dropped close a task: one whose work is `submitted` waits for the owner's consent and is open. */
export const STATUS = Object.freeze({ open: 'in_progress', submitted: 'awaiting_review', done: 'done', dropped: 'dropped' })
export const DEFAULT = 'p_default'
/** The page's clock. */
export const NOW = new Date(2026, 11, 31, 15, 30).getTime()
export const MINUTE = 60_000
const PROJECTION = Object.freeze({ last: 'fishballLastMessageAt', failed: 'fishballReplyFailed' })
const ROUTE = Object.freeze({ closed: '/api/fishball-taskboard/closed-sessions' })
const PROJECT_SESSION = 'session-fishball-project-'
const DOCK = 'fbtest-dock'
const WORK_DOCK = 'fishball-page-work-session'
const TWISTIE = 'data-fishball-twistie'
const sectionKey = (id) => 'fbtest-section-' + id

// ---------------------------------------------------------------------------------------------- the board
/** A Project record; `parent` a record, `archived` one kept as history. */
export const projectOf = (key, name, { parent = null, archived = false } = {}) => Object.freeze({
  id: 'p_' + key, name, parent_project_id: parent?.id ?? null, project_path: parent === null ? name : parent.project_path + ' / ' + name, icon: 'folder',
  projectSessionId: PROJECT_SESSION + key, projectSessionStatus: 'active', archived, running: false,
})
/** A card of `project` (Default without one), with its own session. */
export const cardOf = (key, title, { project = null, status = STATUS.open, sessions = [], updatedAt = NOW, createdAt = NOW, ...more } = {}) => Object.freeze({
  id: 't_' + key, title, status, version: 1, project_id: project?.id ?? DEFAULT, project_path: project?.project_path ?? 'Default', updatedAt, createdAt,
  taskSessionId: 'session-task-' + key, sessions, ...more,
})
/** A work session as its card carries it. */
export const workOf = (key, title, { targetId = 'target-office', state = 'idle', ...more } = {}) => Object.freeze({
  bindingId: 'b_' + key, targetId, endpointEpoch: 'epoch-' + targetId, sessionId: 'work-' + key, title, state, kept: false, ...more,
})
export const TARGETS = Object.freeze([{ targetId: 'target-office', name: 'Office DSH', state: 'connected' }, { targetId: 'target-home', name: null, state: 'connected' }])
const isClosed = ({ status }) => status === STATUS.done || status === STATUS.dropped
/** These cards as the board has them once they are closed: it lets go of a closed task's work sessions. */
export const closedCards = (cards, status = STATUS.done) => cards.map((card) => Object.freeze({ ...card, status, sessions: Object.freeze([]) }))
/** Either half of a change may reach a page first: [what comes first, `setBoard`'s option]. */
export const ARRIVALS = Object.freeze([['DSH\'s list first', { listedAfter: false }], ['the board first', { listedAfter: true }]])
/** The board's frame, as fishball-taskboard's page topic sends it: only an open task's session is named. */
export const boardFrame = ({ projects = [], cards = [], targets = TARGETS } = {}) => ({
  managerSessionId: MAIN, projects, projectSessions: {},
  taskSessions: cards.filter((card) => !isClosed(card)).map(({ id, title, project_id, taskSessionId, createdAt }) => ({ taskId: id, title, projectId: project_id, sessionId: taskSessionId, createdAt })),
  board: { targets, tasks: cards.map(({ taskSessionId: _own, ...card }) => card) },
})
/**
 * One of the owner's open cards, as core's topic `asks` lists it: a question of the session of `card` (main's without one), which
 * stands in that task's Project, or with `approval` (a work session) core's card for a request of that very session.
 */
export const askOf = (card, { approval, ...more } = {}) => askCard({
  sessionId: card?.taskSessionId ?? MAIN, ...(card && { taskId: card.id, projectId: card.project_id }),
  ...(approval && { approval: { targetId: approval.targetId, endpointEpoch: approval.endpointEpoch, sessionId: approval.sessionId } }), ...more,
})
export const asksFrame = (...cards) => askFrame(cards, MAIN)
/** The relayed session of `work` (core's topic `work-session`): its id here, and what the topic says of it. */
export const relayId = (work) => SEAM_WORK_SESSION.idPrefix + work.sessionId
export const relayOf = (work, card, more = {}) => ({
  targetId: work.targetId, endpointEpoch: work.endpointEpoch, sessionId: work.sessionId, taskId: card?.id ?? null, target: 'Office DSH', agent: null, state: work.state, code: null, pending: [], ...more,
})

// ---------------------------------------------------------------------------------------------- the page
const below = (node) => (typeof node === 'string' ? [] : [node, ...(node.children ?? []).flatMap(below)])
const SEARCH_BOX = 'data-fishball-search'
const SEARCH_STOPS = Object.freeze({ input: `[${SEARCH_BOX}] input`, hits: '[data-fishball-search-hit]', open: '[data-fishball-search-open]' })
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })

/** DSH's Session panel service, as far as an activity meets it. */
function panelService() {
  const activities = new Map()
  return {
    activities,
    service: { register(activity) {
      if (activities.has(activity.id)) throw new Error(`activity "${activity.id}" is already registered`)
      activities.set(activity.id, activity)
      return () => { if (activities.get(activity.id) === activity) activities.delete(activity.id) }
    } },
  }
}

/**
 * DSH's composer of the session on screen, in the page's DOM: its card with the editor and a tool row that ends in Send.
 * `dock` is what DSH gives an entry of the dock above it; `sent` what DSH itself would send: what reaches its own listeners.
 */
function composerOf(page, React) {
  const { dom, window } = page
  const el = (tag, attributes = {}, ...children) => {
    const made = dom.createElement(tag)
    for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, value)
    made.append(...children)
    return made
  }
  const editor = el('div', { 'data-composer-input': '' })
  const send = el('button', { 'aria-busy': 'false' })
  const row = el('div', {}, el('button'), send)
  // The fake DOM holds no `lastElementChild` of its own.
  const card = Object.assign(el('div', { 'data-composer-card': '' }, editor, row), { lastElementChild: row })
  const seat = el('div')
  const column = el('div', {}, seat, card)
  dom.body.append(column)
  window.Element = window.Node = editor.constructor
  const input = store({ draft: '', draftRev: 0, phase: 'plain', occurrences: [], attachmentIds: [], queue: [] })
  const change = (next) => input.set({ ...input.getSnapshot(), ...next, draftRev: input.getSnapshot().draftRev + 1 })
  const composer = {
    seat, editor, sent: [], state: () => input.getSnapshot(), change,
    dock: {
      inputActions: { setDraft: (draft) => change({ draft }) },
      useInput: (pick) => pick(React.useSyncExternalStore(input.subscribe, input.getSnapshot)),
    },
    /** The owner's Enter (or another key), and press of Send. */
    key: (key = 'Enter', props = {}) => { const event = createEvent('keydown', { key, ...props }); editor.dispatchEvent(event); return event },
    click: () => { const event = createEvent('click'); send.dispatchEvent(event); return event },
    lock: (on) => { if (on) editor.setAttribute('aria-disabled', 'true'); else editor.removeAttribute('aria-disabled') },
    compose: () => editor.dispatchEvent(createEvent('compositionend')),
  }
  editor.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.shiftKey) composer.sent.push(composer.state().draft) })
  send.addEventListener('click', () => composer.sent.push(composer.state().draft))
  return composer
}

/**
 * One page. `board` (boardFrame) and `relays` ({relay id: relayOf}) are delivered once it shows main; `listed` more sessions of DSH's
 * list than theirs; `last` and `failed` ({session id: ms / true}) and `statuses` ({session id: DSH's status}) say how sessions are;
 * `answer(body)` what core says to a request of a relayed session; `search(request)` DSH's frames of a search; `closed` the
 * answer of the board's closed sessions (their own by default); `without` client services this page does not have; `listOwner` more owner props of the sidebar's list.
 * `intl` stands in for the page's own Intl.
 */
export async function sessionPage(t, { lang = LANGS[0], wide = true, board = boardFrame(), relays = {}, listed = [], last = {}, failed = {}, statuses = {}, answer = () => ({ ok: true }), search, closed, without = [], listOwner = {}, intl, ...nav } = {}) {
  const clock = virtualClock()
  const now = NOW - clock.now
  const stream = pageStream()
  const panel = panelService()
  const searching = searchService(search ?? (() => [searchDone()]))
  const state = { opens: [], requests: [], opened: [], boardAsks: [], closedReads: 0, focus: null, board, relays, provided: new Map(), ids: new Set(), last: { ...last }, failed: { ...failed } }
  const services = {
    [SERVICE.stream]: stream.service, [SERVICE.panel]: panel.service,
    [SERVICE.board]: Object.fromEntries(['openRoot', 'openProject', 'openTask'].map((name) => [name, (target) => { state.boardAsks.push([name, { ...target }]) }])),
    [SERVICE.work]: {
      open: (target) => { state.opened.push({ ...target }) }, explain: (code) => 'refused: ' + code,
      request: async (body) => { state.requests.push(structuredClone(body)); return answer(body, state.requests.length) },
    },
  }
  for (const name of without) delete services[name]
  const list = store(null)
  const current = store({ key: null })
  const sessionStatus = store(new Map(Object.entries(statuses)))
  const sessionsOf = (frame, relayed) => [MAIN, ...frame.projects.map((project) => project.projectSessionId).filter((id) => id !== null), ...frame.taskSessions.map((task) => task.sessionId), ...Object.keys(relayed), ...listed]
  const publish = () => {
    const ids = [...state.ids]
    const valuesOf = (id) => ({ ...(state.last[id] === undefined ? {} : { [PROJECTION.last]: state.last[id] }), ...(state.failed[id] === undefined ? {} : { [PROJECTION.failed]: state.failed[id] }) })
    list.set({
      ids, phase: 'ready', projectionsBySession: Object.fromEntries(ids.map((id) => [id, { asOfSeq: 1, values: valuesOf(id), meta: {} }])),
      byId: Object.fromEntries(ids.map((id) => [id, { id, displayTitle: id, running: false, blank: false, updatedAt: 0, retainedBy: {} }])),
    })
    if (current.getSnapshot().key !== null && !state.ids.has(current.getSnapshot().key)) current.set({ key: null })
  }
  state.ids = new Set(sessionsOf(board, relays))
  publish()
  const bindings = new Map()
  const events = { getSnapshot: () => EMPTY_EVENTS, subscribe: () => () => {} }
  const entries = []
  let React
  let sandbox
  let context
  let native
  /** The list's stand-in elements by their place: `focus`, `click` and `select` act on what is drawn there. */
  const places = new Map()
  const placeOf = (name, node) => {
    if (!places.has(name)) places.set(name, { name, focus() { state.focus = name }, select() {}, click() { nodeAt(name)?.props.onClick?.({}) }, animate() {}, querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ x: 0, y: 0, width: 0, height: 0 }), contains: () => false, addEventListener() {}, removeEventListener() {} })
    return node === undefined ? null : places.get(name)
  }
  const nodeAt = (name) => (name === SEARCH_STOPS.input ? field() : name === SEARCH_STOPS.open ? opener() : hits()[Number(name)])
  const listRoot = {
    ...placeOf('list', {}),
    querySelector: (selector) => (selector === SEARCH_STOPS.input ? placeOf(selector, field()) : selector === SEARCH_STOPS.open ? placeOf(selector, opener()) : null),
    querySelectorAll: (selector) => (selector === SEARCH_STOPS.hits ? hits().map((node, at) => placeOf(String(at), node)) : []),
  }
  const page = await navPage(t, {
    lang, ...nav, owner: { [SLOT.list]: { wide, ...listOwner } },
    react(shim) { React = shim },
    // The dock's entry stands in the composer's own seat, from which it finds DSH's composer.
    element: (at, tag) => (at.startsWith('root:' + DOCK) ? state.seat : tag === 'section' ? listRoot : tag === 'input' ? placeOf(SEARCH_STOPS.input, {}) : undefined),
    prepare(given, ctx) {
      sandbox = given
      native = [...(given.listeners.get('keydown') ?? [])]
      context = ctx
      clock.install(given.sandbox)
      given.sandbox.Date = class extends Date { constructor(...args) { if (args.length === 0) super(now + clock.now); else super(...args) } static now() { return now + clock.now } }
      if (intl !== undefined) given.sandbox.Intl = intl
      const fetchOwn = given.sandbox.fetch
      given.sandbox.fetch = async (input, init) => {
        if (new URL(String(input), NAV_PAGE.baseURI).pathname !== ROUTE.closed) return fetchOwn(input, init)
        state.closedReads += 1
        return closed ? closed(state.closedReads) : json({ ok: true, sessions: state.closedSessions ?? [] })
      }
      ctx.get = (name) => (Object.hasOwn(services, name) ? services[name] : Object.hasOwn(ctx, name) ? ctx[name] : undefined)
      ctx.provide = (name, service) => { state.provided.set(name, service); return () => { if (state.provided.get(name) === service) state.provided.delete(name) } }
      ctx.sessions = {
        list, searchStream: searching.searchStream, refreshProjections: async () => {},
        binding: (id) => { if (!bindings.has(id)) bindings.set(id, { sessionId: id, eventSource: events }); return bindings.get(id) },
      }
      ctx.uiSession = { adapter: { current }, sessionStatus: { ...sessionStatus, async mark() {} } }
      ctx.uiWorkspace = { ...ctx.uiWorkspace, async openSession(id) { state.opens.push(id); if (!state.ids.has(id) || state.refused === id) throw new Error('unknown session'); current.set({ key: id }) } }
      const register = ctx.slots.register
      ctx.slots.register = (options, Component) => {
        const entry = { options, Component }
        entries.push(entry)
        const off = register(options, Component)
        return () => { if (entries.includes(entry)) entries.splice(entries.indexOf(entry), 1); off() }
      }
    },
  })
  const settle = () => page.settle()
  const nodes = () => findAll(page.shim.treeOf(SLOT.list + ':fishball-page.sessions'), () => true)
  const hits = () => nodes().filter((n) => n.props['data-fishball-search-hit'] !== undefined)
  const field = () => nodes().filter((n) => n.props[SEARCH_BOX] !== undefined).flatMap(below).find((n) => n.tag === 'input')
  const opener = () => nodes().find((n) => n.props['data-fishball-search-open'] !== undefined)
  const root = page.html
  const drawn = (key) => findAll(page.shim.treeOf(key), () => true)
  const p = {
    page, state, clock, stream, search: searching, settle, nodes, hits, field, opener, places,
    current: () => current.getSnapshot().key,
    view: () => state.provided.get(SERVICE.view),
    /** Which conversation <html> says that it is, null while none shows. */
    kind: () => (!root.hasAttribute(VIEW.ready) ? null : ['main', 'project', 'work'].find((kind) => root.hasAttribute(VIEW[kind])) ?? 'task'),
    async frame(topic, frame) { stream.deliver(topic, frame); await settle() },
    /** The board (its frame and its closed sessions, which are one store) and what DSH lists change together, as when the server has written both. */
    async setBoard(next, { listedAfter = false } = {}) {
      state.board = next
      state.closedSessions = closedOf(next)
      const ids = () => { state.ids = new Set(sessionsOf(next, state.relays)); publish() }
      if (!listedAfter) ids()
      await p.frame(TOPIC.board, next)
      if (listedAfter) { ids(); await settle() }
    },
    async setRelays(next) {
      state.relays = next
      state.ids = new Set(sessionsOf(state.board, next))
      publish()
      await p.frame(TOPIC.workSession, next)
    },
    /** What DSH lists changes alone. */
    async setListed(change) { state.ids = new Set(change([...state.ids])); publish(); await settle() },
    async setLast(id, at) { state.last[id] = at; publish(); await settle() },
    async setStatus(id, status) { sessionStatus.set(new Map([...sessionStatus.getSnapshot(), [id, status]])); await settle() },
    /** DSH does not open this session from now on. */
    refuse(id) { state.refused = id },
    /** DSH's own act shows another session. */
    async drift(id) { current.set({ key: id }); await settle() },
    /** A client service comes (`service`) or goes (undefined). */
    async serve(name, service = panel.service) { if (service === null) delete services[name]; else services[name] = service; await servicesChanged(context); await settle() },
    activities: () => [...panel.activities.values()],
    /** What the panel of `sessionId` lists under activity `id`, followed live: `rows()` now, `stop()`. */
    follow(sessionId, id) {
      const list = panel.activities.get(id).observe(sessionId)
      const stop = list.subscribe(() => {})
      t.after(stop)
      return { rows: () => Array.from(list.getSnapshot(), ownRealm), stop }
    },
    /** The panel's own sections (DSH's slot) for `sessionId`, drawn until the next call: `{id: {label, priority, order, text}}`. */
    async sections(sessionId) {
      const own = entries.filter(({ options }) => options.name === SLOT.section)
      for (const { options, Component } of own) page.shim.mount(sectionKey(options.id), () => React.createElement(Component, { key: sessionId, sessionId, presentation: 'docked', dismissOverlay() {} }))
      await settle()
      // React reads a store once more when it has subscribed; the shim does not.
      page.shim.rerender()
      await settle()
      return Object.fromEntries(own.map(({ options }) => [options.id, { label: options.label(), priority: options.priority ?? 0, order: options.order, text: page.shim.treeOf(sectionKey(options.id)).map(textOf).join('') }]))
    },
    entry: (name, id) => entries.find(({ options }) => options.name === name && (id === undefined || options.id === id)),
    /** Draws the page's entry `id` of a slot as `key` with DSH's owner props; answers its nodes, read anew each time. */
    async draw(key, name, props, id) {
      const { Component } = p.entry(name, id)
      page.shim.mount(key, () => React.createElement(Component, props))
      await settle()
      return () => drawn(key)
    },
    undraw: async (key) => { page.shim.unmountRoot(key); await settle() },
    /** DSH's composer of the session `sessionId` with the page's entry `id` of the dock above it: the composer, and `dock()` the entry's nodes. */
    async composer(sessionId, id = WORK_DOCK) {
      const composer = composerOf(sandbox, React)
      state.seat = composer.seat
      return { ...composer, dock: await p.draw(DOCK, SLOT.dock, { sessionId, ...composer.dock }, id) }
    },
    /** A `document` event of `type`, as the page's own listeners get it. */
    fireDocument(type, props) { const event = Object.assign(createEvent(type), props); for (const { fn } of page.documentListeners(type)) fn(event); return event },
    dom: sandbox.dom,
    /** A key anywhere in the window, as the page's own listeners get it, before DSH's shortcuts do (theirs is no capture): one that is `stopped` never reaches DSH. */
    windowKey(props) {
      const event = createEvent('keydown', { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...props })
      for (const fn of (sandbox.listeners.get('keydown') ?? []).filter((one) => !native.includes(one))) fn(event)
      return event
    },
    async tick(ms) { clock.tick(ms); await settle() },
    async press(node) { assert.ok(node, 'nothing to press'); node.props.onClick({ preventDefault() {}, stopPropagation() {}, currentTarget: node, target: node }); await settle() },
    /** The sidebar's row of a task, of a Project, or of main (ROW.main) or New Project (ROW.create); `openRow` presses it. */
    row: (key) => nodes().find((n) => ([ROW.main, ROW.create].includes(n.props[ROW.kind]) ? n.props[ROW.kind] : n.props[ROW.item]) === key),
    openRow: (key) => { const row = p.row(key); return p.press(row.props.onClick ? row : below(row).find((n) => typeof n.props.onClick === 'function' && !below(n).some((one) => one.props[TWISTIE] !== undefined))) },
    /** What has the focus: `field`, `open` (the magnifier), or a result by its place from 0; null when nothing of the list has. */
    focused: () => ({ [SEARCH_STOPS.input]: 'field', [SEARCH_STOPS.open]: 'open' })[state.focus] ?? (state.focus === null ? null : Number(state.focus)),
    /** The owner types into the search's field. */
    async type(value) { field().props.onChange({ target: { value } }); await settle() },
    /** A key where the focus is, as React hands it to the list. */
    async key(key, { isComposing = false, keyCode = 0 } = {}) {
      const event = createEvent('keydown', { key, keyCode, nativeEvent: { isComposing } })
      event.target = places.get(state.focus)
      nodes().find((n) => n.props.onKeyDown !== undefined && n.tag === 'section').props.onKeyDown(event)
      await settle()
      return event
    },
    text: (among) => among.map((n) => (n.children ?? []).filter((child) => typeof child === 'string').join('')).filter(Boolean),
  }
  state.closedSessions = closedOf(board)
  await settle()
  assert.deepEqual(page.log.errors, [], 'page errors')
  assert.equal(p.current(), MAIN, 'the page opens main')
  await p.frame(TOPIC.board, board)
  await p.frame(TOPIC.workSession, relays)
  return p
}
/** A row the page made in its own realm, as one of this realm: deepEqual tells the two apart. */
const ownRealm = ({ details, action, ...row }) => ({ ...row, ...(action && { action: { ...action } }), details: { ...details, ...(details.description && { description: [...details.description] }) } })
const EMPTY_EVENTS = Object.freeze({ revision: 1, entries: Object.freeze([]), change: Object.freeze({ kind: 'append', entries: Object.freeze([]) }), hasMore: false })
const closedOf = (frame) => frame.board.tasks.filter(isClosed).map(({ id }) => ({ taskId: id, sessionId: 'session-task-' + id.slice('t_'.length) }))
export { below, textOf }
