/**
 * The sidebar's Project menu and its forms at the component level (DESIGN.md §42.10 "Adding", "Menu and edit", "A form that waits for
 * an icon"; amenities/taskboard/docs/project-icon.md "Saved icons", "Editing"): fishball-page's real client in ./appearance-page.mjs with
 * - DSH's context menu service and the owner props its slots hand out (./context-services.mjs), or none of them (`menus: false`);
 * - the board's owner routes: what the page asked (`asked`), answered `{ok: true}`, a Project's purpose from `goals`, or as `answers(route, …)` says next;
 * - the window's events (`sent`) and animation frames, which run only on `frames()`;
 * - DSH's Modal drawn with its footer, and with `frame` DSH's layout frame with its sidebar attributes, which `toggleSidebar` flips.
 * What a case does goes the way of a browser: an event bubbles from the element up, a disabled control takes none, a radio that is
 * checked already changes nothing, and a form's submit button submits it.
 */
import assert from 'node:assert/strict'
import { primitivesFor } from 'fishball-test-helpers/dsh-primitives'
import { findAll, textOf } from 'fishball-test-helpers/react-shim'
import { appearancePage } from './appearance-page.mjs'
import { MENU, MENU_BUTTON, MENU_TARGET, contextMenus } from './context-services.mjs'
import { FOOTER_LOGO } from './brand.mjs'

export const DEFAULT_PROJECT = 'p_default'
export const BUILT_IN = Object.freeze(['folder', 'flag', 'rocket', 'book', 'wrench', 'flask'])
export const NO_COLOR = 'none'
/** The colours of Fishball's own appearance, in its order. */
export const COLORS = Object.freeze(['magenta', 'coral', 'amber', 'leaf', 'mint', 'blue', 'violet', 'slate'])
/** The radio of the drawing that only the edited Project still has. */
export const OWN_DRAWING = 'current'
/** DSH's target kind of a Project's row and the ids of its menu's items. */
export const TARGET = 'fishballProject'
export const ITEM = Object.freeze({ edit: 'edit', archive: 'archive', unarchive: 'unarchive' })
export const DRAW_EVENT = 'fishball:draw-icon'
export const FORM = Object.freeze({ create: 'create', edit: (id) => 'edit:' + id })
const BOARD = '/api/fishball-taskboard/'
export const ROUTE = Object.freeze({
  create: BOARD + 'project/create', edit: BOARD + 'project/edit', goal: BOARD + 'project/goal', archive: BOARD + 'project/archive',
  unarchive: BOARD + 'project/unarchive', remove: BOARD + 'icon/remove', wear: BOARD + 'icon/wear', task: BOARD + 'task/add',
})
export const HOOK = Object.freeze({
  form: 'data-fishball-session-form', kind: 'data-fishball-session-kind', project: 'data-fishball-project', item: 'data-fishball-tree-item', add: 'data-fishball-session-add',
  twistie: 'data-fishball-twistie', kept: 'data-fishball-saved-icon', ask: 'data-fishball-icon-ask', removeConfirm: 'data-fishball-icon-remove-confirm', draw: 'data-fishball-icon-draw',
  archive: 'data-fishball-archive-ask', tooltip: 'data-fbtest-tooltip',
})
/** DSH's layout frame is the element that holds this; its sidebar says by these that it is closed, or a drawer. */
const FRAME = Object.freeze({ holds: 'data-shell-bottom', collapsed: 'data-sidebar-collapsed', drawer: 'data-sidebar-drawer' })
export const WORDS = Object.freeze({
  en: Object.freeze({
    name: 'Name', goal: 'What is it for?', cancel: 'Cancel', save: 'Save', create: 'Create and start', edit: 'Edit', archive: 'Archive', unarchive: 'Unarchive', unnamed: 'Drawn icon', draw: 'Draw one in Everything',
    remove: (name) => 'Remove ' + name, archiveTitle: (name) => 'Archive \u201c' + name + '\u201d?', open: (count) => 'Unfinished tasks: ' + count, above: (name) => 'Unarchive \u201c' + name + '\u201d first',
    drawForNew: ' For a new Project: ', drawFor: (name) => ' For the Project \u201c' + name + '\u201d: ', taken: 'A Project with this name exists already.', archived: 'This Project is archived.',
  }),
  zh: Object.freeze({
    name: '名称', goal: '它是做什么的？', cancel: '取消', save: '保存', create: '新建并开始', edit: '编辑', archive: '归档', unarchive: '取消归档', unnamed: '画的图标', draw: '去 Everything 画一个',
    remove: (name) => '删掉' + name, archiveTitle: (name) => '归档\u201c' + name + '\u201d？', open: (count) => '还有 ' + count + ' 个未完成的任务', above: (name) => '先取消归档\u201c' + name + '\u201d',
    drawForNew: ' 给新项目用：', drawFor: (name) => ' 给项目「' + name + '」用：', taken: '已经有同名的项目。', archived: '这个项目已归档。',
  }),
})

// ------------------------------------------------------------------------------------------------ fixtures
export const pid = (key) => 'p_fbtest_' + key
/** A Project's board record; `parent` is another one's key. */
export const project = (key, { parent, ...fields } = {}) => ({
  id: pid(key), name: 'fbtest ' + key, parent_project_id: parent === undefined ? null : pid(parent), project_path: 'fbtest ' + key, archived: false,
  icon: 'folder', drawnIcon: null, iconColor: null, iconRevision: 0, projectSessionId: 'session-fbtest-' + key, projectSessionStatus: 'active', subtree: {}, ...fields,
})
export const defaultProject = () => project('default', { id: DEFAULT_PROJECT, name: 'Default' })
/** The `n`th of any number of different drawings, in the board's canonical form. */
export const drawing = (n) => ({ viewBox: [0, 0, 24, 24], shapes: [{ tag: 'path', attrs: { d: 'M' + n + ' 4 L20 20 Z', fill: 'none', stroke: 'currentColor', 'stroke-width': '2' } }] })
export const iconId = (n) => 'ic_fbtest_' + n
/** A kept icon: drawing `n`, named "fbtest icon <n>" unless `name` says otherwise (undefined: without one). */
export const kept = (n, ...name) => ({ id: iconId(n), ...(name.length > 0 && name[0] === undefined ? {} : { name: name[0] ?? 'fbtest icon ' + n }), drawnIcon: drawing(n) })

// ------------------------------------------------------------------------------------------------ the page
/** An answer of the board's routes: `{ok: false, code}` with the status the board gives a refusal. */
export const refusal = (code, fields = {}) => ({ ok: false, code, ...fields })
/** Answers of no use: the board is not there, answers something else, or cannot be reached. */
export const NO_ANSWER = Object.freeze({
  'not found': () => new Response('', { status: 404 }), 'not JSON': () => new Response('<html>', { status: 200 }), unreachable: () => { throw new TypeError('fbtest: Failed to fetch') },
})

/**
 * Options: `projects` (records; Default is always there), `tasks` (the board's cards), `icons` (the kept ones; undefined: an older board's frame), `goals` (Project
 * id → its purpose, "" without one), `lang`, `wide`, `menus` (false: a DSH without the service), `frame` ({collapsed, drawer}), `width`.
 */
export async function projectPage(t, { projects = [], tasks = [], icons = [], goals = {}, lang = 'en', wide = true, menus = true, frame, width, prepare } = {}) {
  const words = WORDS[lang]
  const menu = contextMenus()
  const asked = []
  const sent = []
  const queued = new Map()
  const due = new Map()
  let frameId = 0
  const box = {}
  const h = (...args) => box.React.createElement(...args)
  const layout = frame === undefined ? null : new Set(Object.entries(frame).filter(([, on]) => on).map(([name]) => FRAME[name]))
  const frameElement = layout && { matches: (selector) => [...selector.matchAll(/\[([\w-]+)\]/g)].every(([, name]) => layout.has(name)), contains: () => false, closest: () => null, querySelector: () => null }
  const p = await appearancePage(t, {
    lang, wide, ...(width === undefined ? {} : { width }), owner: menus ? menu.owner(h) : {}, ...(menus ? { services: { [MENU.service]: menu.service } } : {}),
    react(React) { box.React = React; box.primitives = primitivesFor(React, { modal: true }) },
    primitives: { Modal: (props) => box.primitives.Modal(props) },
    prepare(page, ctx, served) {
      const { sandbox } = page
      const native = sandbox.fetch
      sandbox.fetch = async (input, init) => {
        const url = new URL(String(input?.url ?? input), page.document.baseURI)
        if (!url.pathname.startsWith(BOARD)) return native(input, init)
        const query = Object.fromEntries(url.searchParams)
        const method = String(init?.method ?? 'GET').toUpperCase()
        asked.push({ route: url.pathname, method, body: method === 'GET' ? query : JSON.parse(init.body) })
        const next = queued.get(url.pathname)?.shift()
        const answer = next !== undefined ? await (typeof next === 'function' ? next() : next)
          : url.pathname === ROUTE.goal ? { ok: true, projectId: query.projectId, goal: goals[query.projectId] ?? '' } : { ok: true, revision: asked.length }
        return answer instanceof Response ? answer : new Response(JSON.stringify(answer), { status: answer.ok ? 200 : 409, headers: { 'content-type': 'application/json' } })
      }
      sandbox.CustomEvent = CustomEvent
      sandbox.dispatchEvent = (event) => { sent.push(event); for (const listener of [...(page.listeners.get(event.type) ?? [])]) listener(event); return true }
      sandbox.requestAnimationFrame = (run) => { due.set(++frameId, run); return frameId }
      sandbox.cancelAnimationFrame = (id) => { due.delete(id) }
      if (layout) {
        const own = page.document.querySelector.bind(page.document)
        page.document.querySelector = (selector) => (String(selector).includes(FRAME.holds) ? frameElement : own(selector))
        const toggle = ctx.layout.toggleSidebar.bind(ctx.layout)
        ctx.layout.toggleSidebar = () => { toggle(); if (!layout.delete(FRAME.collapsed)) layout.add(FRAME.collapsed) }
      }
      box.provide = served.provide
      prepare?.(page, ctx, served)
    },
  })
  const { page } = p
  const show = async (records = projects, keptIcons = icons) => { await p.projects([defaultProject(), ...records], { board: { tasks }, ...(keptIcons === undefined ? {} : { icons: keptIcons }) }) }
  await show()

  /** Every element with the elements around it, the outermost first. */
  function* places(nodes = page.composed(), above = []) {
    for (const node of nodes) if (typeof node !== 'string') { const at = [...above, node]; yield at; yield* places(node.children, at) }
  }
  const all = (test, within) => [...places()].filter((at) => test(at.at(-1)) && (within === undefined || at.slice(0, -1).some(within)))
  const find = (test, what, within) => {
    const found = all(test, within)
    assert.equal(found.length, 1, what + ': ' + found.length + ' found')
    return found[0]
  }
  const has = (hook, value) => (node) => node.props[hook] !== undefined && (value === undefined || String(node.props[hook]) === String(value))
  /** One event from the last element of `at` up; answers it. */
  const fire = async (at, handler, init = {}) => {
    let stopped = false
    const event = { target: at.at(-1), defaultPrevented: false, nativeEvent: { isComposing: false }, preventDefault() { event.defaultPrevented = true }, stopPropagation() { stopped = true }, ...init }
    for (const node of at.toReversed()) {
      if (stopped) break
      event.currentTarget = node
      node.props[handler]?.(event)
    }
    await page.settle()
    return event
  }
  const press = async (at) => {
    const node = at.at(-1)
    assert.ok(!node.props.disabled, 'pressed a disabled control: ' + textOf(node))
    const form = at.findLast(({ tag }) => tag === 'form')
    const { defaultPrevented } = await fire(at, 'onClick', { button: 0 })
    if (!defaultPrevented && node.tag === 'button' && form !== undefined && (node.props.type ?? 'submit') === 'submit') await fire(at.slice(0, at.indexOf(form) + 1), 'onSubmit')
  }
  const inForm = has(HOOK.form)
  const field = (tag, label) => find((n) => n.tag === tag && n.props['aria-label'] === label, tag + ' ' + label, inForm)
  const radios = () => all((n) => n.tag === 'input' && n.props.type === 'radio', inForm)
  const isColor = (node) => node.props.value === NO_COLOR || COLORS.includes(node.props.value)
  const radio = (value) => { const at = radios().find((one) => one.at(-1).props.value === value); assert.ok(at, 'no radio ' + value); return at }
  const button = (text, within) => find((n) => n.tag === 'button' && textOf(n) === text, 'button ' + text, within)
  const alertIn = (within) => { const at = all((n) => n.props.role === 'alert', within)[0]; return at ? textOf(at.at(-1)) : null }
  const dialog = () => all((n) => n.props.role === 'dialog')[0]?.at(-1) ?? null

  const face = {
    p, page, words, menu, asked, sent, show,
    /** What the page asked of `route` until now. */
    bodies: (route) => asked.filter((one) => one.route === route).map(({ body }) => body),
    /** Every write the page made until now, as [route, body]. */
    writes: () => asked.filter(({ method }) => method !== 'GET').map(({ route, body }) => [route, body]),
    /** The next answers of `route`: an object, a Response, or a function of either (which may throw or wait). */
    answers(route, ...next) { queued.set(route, [...(queued.get(route) ?? []), ...next]) },
    view: () => p.view(),
    provide: (name, service) => box.provide(name, service),
    async settle() { await page.settle() },
    async frames() { for (const [id, run] of [...due]) { due.delete(id); run(0) } await page.settle() },
    toggles: () => page.log.toggles,
    async wide(on) { await page.setOwner(FOOTER_LOGO.slot, { wide: on }) },

    // --- rows and their menu
    /** Every row of the list in order: a Project's id, else its kind ('main', 'create'), and the open form as its hook's value. */
    rows: () => all((n) => has(HOOK.kind)(n) || inForm(n)).map((at) => at.at(-1).props).map((props) => props[HOOK.form] ?? props[HOOK.project] ?? props[HOOK.kind]),
    /** The menu target each row is bound to, by the row's name in `rows()`; null for none. */
    targets: () => Object.fromEntries(all(has(HOOK.kind)).map((at) => at.at(-1).props).map((props) => [props[HOOK.project] ?? props[HOOK.kind], props[MENU_TARGET] === undefined ? null : JSON.parse(props[MENU_TARGET])])),
    /** DSH's menu buttons for a touch screen: [the row's name, target, label]. */
    menuButtons: () => all(has(MENU_BUTTON)).map((at) => [at.findLast(has(HOOK.kind))?.props[HOOK.project] ?? null, JSON.parse(at.at(-1).props[MENU_BUTTON]), at.at(-1).props['aria-label']]),
    /** The items of `id`'s menu. */
    items: (id) => menu.items({ kind: TARGET, value: { projectId: id } }),
    /** Chooses `item` in `id`'s menu; answers what its run answers. */
    async choose(id, item) {
      const found = (await face.items(id)).find((one) => one.id === item)
      assert.ok(found, 'no ' + item + ' in the menu of ' + id)
      assert.ok(!found.disabled, item + ' is off for ' + id)
      const ran = found.run()
      await page.settle()
      return ran
    },
    async edit(id) { await face.choose(id, ITEM.edit); assert.equal(face.form()?.for, FORM.edit(id), 'the edit form') },
    async create() { await press(find(has(HOOK.kind, 'create'), 'the New Project row')); assert.equal(face.form()?.for, FORM.create, 'the New Project form') },

    // --- the open form
    /** What the open form shows, or null; `color` null for none. */
    form() {
      const at = all(inForm)
      if (at.length === 0) return null
      assert.equal(at.length, 1, 'open forms')
      const value = (tag, label) => { const found = all((n) => n.tag === tag && n.props['aria-label'] === label, inForm)[0]; return found?.at(-1).props.value ?? null }
      const nodes = radios().map((one) => one.at(-1))
      const chosen = (group) => { const on = group.filter((n) => n.props.checked); assert.equal(on.length, 1, 'chosen of a group: ' + on.map((n) => n.props.value)); return on[0].props.value }
      const [icons, colors] = [nodes.filter((n) => !isColor(n)), nodes.filter(isColor)]
      const submit = all((n) => n.tag === 'button' && n.props.type === 'submit', inForm).map((one) => one.at(-1))
      assert.equal(submit.length, 1, 'submit buttons')
      const color = colors.length === 0 ? null : chosen(colors)
      return {
        for: String(at[0].at(-1).props[HOOK.form]), name: value('input', words.name), goal: value('textarea', words.goal),
        icon: icons.length === 0 ? null : chosen(icons), color: color === NO_COLOR ? null : color, submit: textOf(submit[0]), ready: !submit[0].props.disabled, alert: alertIn(inForm),
      }
    },
    /** The choices of the open form, [value, name] each. */
    icons: () => radios().map((at) => at.at(-1)).filter((n) => !isColor(n)).map((n) => [n.props.value, n.props['aria-label']]),
    colors: () => radios().map((at) => at.at(-1)).filter(isColor).map((n) => [n.props.value, n.props['aria-label']]),
    tooltip: (value) => radio(value).findLast(has(HOOK.tooltip))?.props[HOOK.tooltip],
    goalField: () => field('textarea', words.goal).at(-1).props,
    async type(label, value) {
      const at = field(label === words.name ? 'input' : 'textarea', label)
      assert.ok(!at.at(-1).props.disabled, 'typed into a disabled field: ' + label)
      await fire(at, 'onChange', { target: { value } })
    },
    name: (value) => face.type(words.name, value),
    goal: (value) => face.type(words.goal, value),
    async pick(value) {
      const at = radio(value)
      assert.ok(!at.at(-1).props.disabled, 'picked a disabled choice: ' + value)
      if (!at.at(-1).props.checked) await fire(at, 'onChange', { target: { value, checked: true } })
    },
    async submit() { await press(find((n) => n.tag === 'button' && n.props.type === 'submit', 'submit', inForm)) },
    cancel: () => press(button(words.cancel, inForm)),
    /** `key` on the form's radio `value`, or in its name field. */
    async key(key, value, init = {}) { return fire(value === undefined ? field('input', words.name) : radio(value), 'onKeyDown', { key, ...init }) },
    draw: () => press(find(has(HOOK.draw), 'the choice that draws one')),
    /** The words that went with each ask for a drawing until now. */
    drawn: () => sent.filter(({ type }) => type === DRAW_EVENT).map(({ detail }) => detail),

    // --- a kept icon taken off the choices
    cross: (id) => press(find((n) => n.tag === 'button', 'the cross of ' + id, has(HOOK.kept, id))),
    /** The choices that have a cross. */
    crosses: () => all(has(HOOK.kept)).map((at) => at.at(-1).props[HOOK.kept]),
    crossName: (id) => find((n) => n.tag === 'button', 'the cross of ' + id, has(HOOK.kept, id)).at(-1).props['aria-label'],
    /** The question that is open: its icon's id, all it says and whether it is an alert; null for none. */
    question() { const at = all(has(HOOK.ask))[0]; return at ? { id: at.at(-1).props[HOOK.ask], text: textOf(at.at(-1)), alert: alertIn(has(HOOK.ask)) } : null },
    confirmRemove: () => press(find(has(HOOK.removeConfirm), 'the confirm button')),
    /** The question's other button. */
    keepIcon: () => press(find((n) => n.tag === 'button' && n.props[HOOK.removeConfirm] === undefined, 'the harmless answer', has(HOOK.ask))),
    questionKey: (key) => fire(find(has(HOOK.removeConfirm), 'the confirm button'), 'onKeyDown', { key }),

    // --- the question before an archive
    /** The dialog: its title, the rest of what it says without its buttons, whether it says that something failed; null for none. */
    dialog() {
      const node = dialog()
      if (node === null) return null
      const said = findAll([node], (n) => n.tag === 'p').map(textOf)
      return { title: findAll([node], (n) => n.tag === 'h2').map(textOf).join(), said, alert: alertIn((n) => n.props.role === 'dialog') }
    },
    confirmArchive: (id) => press(find(has(HOOK.archive, id), 'the archive button')),
    cancelArchive: () => press(button(words.cancel, (n) => n.props.role === 'dialog')),
  }
  assert.deepEqual(page.log.errors, [], 'page errors')
  return face
}
