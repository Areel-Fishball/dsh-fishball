/**
 * What the suites on the drawn icons and the edit form share (../project-icons-saved.test.mjs, ../project-icon-worn.test.mjs,
 * ../project-edit.test.mjs): the contract's values (docs/project-icon.md), the real board row over ../ps1-worker/world.mjs (ROOT > OWN >
 * CHILD, SIB beside OWN), and core's `fishballInstance.mainIcon` as its contracts/README.md "Main identity" publishes it.
 * Fixtures, calls and readers only; expectations are in the suites.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { TB2A, clone, projectRecord } from '../tb2a/world.mjs'
import { P, T1, accepted, fixture, json, world } from '../ps1-worker/world.mjs'
import { storedBoard } from '../script-watch/world.mjs'
import { PROJECT } from '../system/constants/projects.mjs'

export { P, T1, accepted, clone, json }
const api = (path) => '/api/fishball-taskboard/' + path
export const ICONS = Object.freeze({
  tool: TB2A.tool.setProjectIcon, id: /^ic_./, max: 24, nameChars: 40, ns: 'http://www.w3.org/2000/svg',
  builtIns: PROJECT.icons,
  /** The four a model may give, and the eight the owner may. */
  modelColors: Object.freeze(['blue', 'amber', 'violet', 'mint']),
  colors: Object.freeze(['magenta', 'coral', 'amber', 'leaf', 'mint', 'blue', 'violet', 'slate']),
  route: Object.freeze({ remove: api('icon/remove'), wear: api('icon/wear'), edit: api('project/edit'), goal: api('project/goal'), create: api('project/create'), pick: PROJECT.routes.icon, rename: PROJECT.routes.rename }),
  code: Object.freeze({
    svg: 'invalid_svg', color: 'invalid_color', full: 'icons_full', input: 'invalid-input', notFound: 'not-found',
    isDefault: PROJECT.code.isDefault, unknown: PROJECT.code.notFound, archived: PROJECT.code.archived, deleting: PROJECT.code.deleting, taken: PROJECT.code.nameTaken,
  }),
  status: Object.freeze({ ok: 200, notFound: 404 }),
})
/** Core's words for main's icon: the drawing, and an owner's look who never saved one (DESIGN "Fishball appearance"). */
export const LOOK = Object.freeze({ drawing: 'drawing', first: Object.freeze({ icon: 'fishball', color: 'magenta' }), presets: Object.freeze(['fishball', 'chat', 'folder', 'flag', 'rocket', 'book', 'wrench', 'flask']) })

/** The `n`th drawing (1 to 512), no two alike: its SVG text, and its canonical form as the board stores and publishes it. */
export const svgOf = (n, paint = '') => '<svg xmlns="' + ICONS.ns + '" viewBox="0 0 24 24"><circle cx="12" cy="12" r="' + n + '"' + paint + '/></svg>'
export const drawingOf = (n) => ({ viewBox: [0, 0, 24, 24], shapes: [{ tag: 'circle', attrs: { cx: '12', cy: '12', r: String(n), fill: 'currentColor', stroke: 'none' } }] })
/** A kept icon as a board file holds it. */
export const keptOf = (n, name) => ({ id: 'ic_fbtest_' + n, ...(name === undefined ? {} : { name }), drawnIcon: drawingOf(n) })
/** A Project from before Projects had sessions, under Home. */
export const LEGACY = projectRecord({ id: 'p_10000000-0000-4000-8000-000000000099', name: 'fbtest without a session', status: 'legacy' })
/** The worker suites' board, every task with its own session, plus LEGACY. `main`: fields of the Default Project; `own`: of OWN. */
export function boardOf({ main = {}, own = {}, ...more } = {}) {
  const doc = fixture({ led: [T1.own, T1.own2, T1.sib, T1.child, T1.def], ...more })
  const patched = doc.projects.map((p) => ({ ...p, ...(p.id === P.default ? main : p.id === P.own ? own : {}) }))
  return { ...doc, projects: [...patched, LEGACY] }
}

/**
 * Core's mainIcon. `saved`: the owner's saved choice, or none yet: then the one in force is the drawing while there is one, else the
 * fish. `answer`: what `choose` does: save, refuse (false) or throw. `members`: which of the three it has (an older core has `set` alone).
 */
export function mainIconOf({ saved, members = ['set', 'choice', 'choose'] } = {}) {
  const state = { sets: [], chosen: [], saved, answer: 'save', onChoose: () => {} }
  const all = {
    set(value) { state.sets.push(clone(value)) },
    choice: () => clone(state.saved ?? { ...LOOK.first, ...(state.sets.at(-1)?.drawnIcon == null ? {} : { icon: LOOK.drawing }) }),
    async choose(choice) {
      state.chosen.push(clone(choice))
      state.onChoose()
      if (state.answer === 'throw') throw new Error('fbtest settings are away')
      if (state.answer === 'refuse') return false
      state.saved = clone(choice)
      return true
    },
  }
  state.member = Object.freeze(Object.fromEntries(members.map((name) => [name, all[name]])))
  return state
}

/** options: `look` (mainIconOf; null: a core without mainIcon), `disk` (storedBoard's, kept over restarts) and those of ../ps1-worker/world.mjs. */
export async function iconWorld(t, { doc = boardOf(), look = mainIconOf(), ...options } = {}) {
  const w = await world(t, { doc, member: (instance) => (look === null ? instance : { ...instance, mainIcon: look.member }), ...options })
  // A Project's session is set up by its first call; that shows a frame of its own, before anything is counted here.
  for (const id of [P.default, P.own, P.sib]) await w.infoOf(id)
  await w.settle(12)
  const published = { count: 0 }
  w.state.page.spec.onChange(() => { published.count += 1 })
  const send = async (method, route, request) => {
    const handler = w.state.routes.get(method + ' ' + route)
    assert.ok(handler, 'route ' + method + ' ' + route)
    const response = await handler(request)
    const out = { status: response.status, ...(await response.json()) }
    await w.settle()
    return out
  }
  return Object.assign(w, {
    look, published,
    project: (id = P.default) => w.doc().projects.find((p) => p.id === id),
    frame: () => w.state.page.spec.frame('http://localhost/'),
    icons: () => w.state.page.spec.frame('http://localhost/').icons,
    /** The icon a Project wears: the fields of its frame entry. */
    worn(id = P.default) { const { icon, drawnIcon, iconColor, iconRevision } = w.frame().projects.find((p) => p.id === id); return { icon, drawnIcon, iconColor, iconRevision } },
    /** set_project_icon, by main or by `id`'s own session. */
    draw: (args, id = P.default) => w.manage(id, ICONS.tool, args),
    async drawn(args, id) { return accepted(await w.draw(args, id), 'drawing ' + json(args).slice(0, 200)) },
    /** The owner's page: a POST, and what a Project is for. */
    page: (route, body) => send('POST', route, new Request('http://localhost' + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: json(body) })),
    goal: (query) => send('GET', ICONS.route.goal, new Request('http://localhost' + ICONS.route.goal + query)),
    edit: (projectId, change) => w.page(ICONS.route.edit, { projectId, ...change }),
    /** All that a refusal must leave, each part by its digest: the stored board, its writes, the frames, the sessions' lanes, core's look. */
    still: () => ({
      ...Object.fromEntries(Object.entries(w.doc()).map(([key, value]) => ['board.' + key, digest(value)])), writes: w.writes().length, published: published.count,
      lanes: digest(w.io.project.map((r) => r.key)), look: look && digest([look.sets, look.chosen, look.saved]),
    }),
  })
}
const digest = (value) => createHash('sha256').update(json(value) ?? 'none').digest('hex').slice(0, 12)
/** A board on a file of its own, and the next start over what the first left there. */
export async function filedWorld(t, { doc = boardOf(), ...options } = {}) {
  const disk = storedBoard(t, doc)
  const w = await iconWorld(t, { ...options, disk })
  return Object.assign(w, { disk, async restarted(more = {}) { w.stopRow(); await w.settle(2); return iconWorld(t, { ...options, ...more, disk }) } })
}
/** `out` is the refusal `code` on `field`, never echoing a drawing, and the board is as `before` (w.still()). */
export function refusedStill(w, before, out, code, field, label) {
  assert.deepEqual([out?.ok, out?.code, out?.field], [false, code, field], label + ': ' + json(out))
  assert.equal(json(out).includes('<svg'), false, label + ': no SVG text in the answer')
  assert.deepEqual(w.still(), before, label + ': nothing changed, written, published or told')
}
