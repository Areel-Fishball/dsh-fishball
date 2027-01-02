/**
 * The drawn guide: fishball-ui's client.js with its real chunks in the scripted DSH page (../support/ui-page.mjs), only the fish's
 * motion replaced (./still-fish.js). `guidePage(t, {saved})`: `saved` is core's settings as stored, undefined while they are not read.
 * `catalog` is what DSH's model catalog answers, or a function of each read (which may throw); `virtual` runs the page on node:test's mocked
 * timers, where `pass(ms)` lets time go by.
 * `hash` is the fragment of the address the page is loaded with; `hash()` and `state()` are the address's fragment and the guide's state on `<html>` now.
 * The window's events reach the page's listeners: `tells(event)` sends one from outside, and what a listener throws is in `failures`.
 * The page draws a frame only when told to: `frames(ms, everyMs)` lets time go by with frames (a virtual page), `pass(ms)` without. `asked` counts the frames asked for.
 * `appeared` holds the places where the fish was put at once.
 * `base` is the page's address; `elements` gives the drawn nodes elements the page can look for (./elements.mjs); `prepare(world)` runs before any script. `friends()` counts the friends the fish was given, `gave` holds where each chip came from,
 * `moves` each toStep, arrive and rest as [name, arguments]. `focused()` is the element that was focused last.
 * `manager: false` is a DSH without its plugin manager; `managed` holds what the page asked of the one there is.
 * `open(props)` renders the step with the props DSH gives it and passes over the first page, of Fishball's own external agents (guide/connect.mjs); `first: true` stays on it, `close()` takes it away; `completed` counts its `complete`; `opened` holds the window events the page sent.
 */
import path from 'node:path'
import { snapshotStore } from 'fishball-test-helpers/react-shim'
import { until } from 'fishball-test-helpers/wait'
import { PAGE_STREAM } from '../support/page-stream.mjs'
import { uiPage } from '../support/ui-page.mjs'
import { elementMirror } from './elements.mjs'
import { BOX, DOCK, EMPTY_INPUT, FRAME, GROUPS, HOOK, INPUT_EDITS, MODEL, PAGES, SETTING, STATE, STEP, TIME, WINDOW, catalogOf } from './constants.mjs'

const POLL_MS = 20
/** Core's route for the test message to the chosen models. */
export const MODEL_TEST = 'api/fishball/model/test'
export const MAIN = 'fbtest-main-session'
const listed = (world, value) => { world.serve(SETTING.form, value) }

export async function guidePage(t, { saved, model = {}, catalog = { ok: true, value: catalogOf(GROUPS) }, lang = 'en', hash = '', virtual = false, base, elements = false, manager = true, prepare } = {}) {
  const mirror = elements ? elementMirror() : undefined
  if (virtual) t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] })
  const loadedAt = Date.now()
  const models = { catalog: async () => (typeof catalog === 'function' ? catalog() : catalog) }
  const sent = []
  const failures = []
  const appeared = []
  const gave = []
  const moves = []
  const focuses = []
  const managed = []
  const pluginManager = new Proxy({}, { get(target, name) { if (typeof name === 'string') managed.push(name); return target[name] } })
  const frames = { asked: 0, due: new Map() }
  let friends = 0
  const ui = await uiPage(t, {
    lang, hash, hostRefs: true, ...(base === undefined ? {} : { base }), ...(mirror === undefined ? {} : { shimOptions: { commit: mirror.commit } }), chunkFiles: { 'client.guide-motion.js': path.join(import.meta.dirname, 'still-fish.js') },
    services: { 'remote.models': models, ...(manager ? { 'remote.pluginManager': pluginManager } : {}) },
    prepareWorld(world) {
      mirror?.of(world.dom)
      prepare?.(world)
      // Every model answers the test message, unless a case says otherwise (./test-message.mjs).
      world.route(MODEL_TEST, (call) => ({ status: 200, json: { ok: true, models: call.json().models.map(({ provider, model }) => ({ provider, model, state: 'ok' })) } }), { method: 'POST' })
      const { remote } = world.services
      world.services.remote = new Proxy(remote, { get: (target, name) => (name === 'models' ? models : name === 'pluginManager' && manager ? pluginManager : target[name]) })
      // The page's elements have no layout, so there is nothing to scroll and every one has the same box.
      const element = Object.getPrototypeOf(world.html)
      element.scrollIntoView ??= () => {}
      element.offsetWidth = BOX.width
      element.offsetHeight = BOX.height
      element.focus = function focus() { focuses.push(this) }
      world.serve(MODEL.form, model)
      if (saved !== undefined) listed(world, saved)
      world.onSandbox = (page) => {
        Object.assign(page, { CustomEvent, Event, innerWidth: WINDOW.width, innerHeight: WINDOW.height, performance: { now: () => Date.now() - loadedAt }, fbtestAppeared: (at) => appeared.push(at) })
        page.history = { state: null, replaceState(state, _title, url) { page.history.state = state; if (url !== undefined) page.location.href = new URL(String(url), page.location).href } }
        page.requestAnimationFrame = (draw) => { frames.asked += 1; frames.due.set(frames.asked, draw); return frames.asked }
        page.cancelAnimationFrame = (id) => { frames.due.delete(id) }
        const { addEventListener: listen, removeEventListener: forget } = page
        const once = new WeakSet()
        page.addEventListener = (type, listener, options) => { if (options?.once) once.add(listener); listen(type, listener) }
        page.dispatchEvent = (event) => {
          sent.push(event.type)
          for (const listener of [...(world.page.listeners.get(event.type) ?? [])]) {
            if (once.has(listener)) forget(event.type, listener)
            // As in a browser, what a listener throws does not reach the sender.
            try { listener(event) } catch (error) { failures.push(error) }
          }
          return true
        }
        page.fbtestBefriend = () => { friends += 1 }
        page.fbtestGave = (place) => gave.push(place)
        page.fbtestMoved = (name, args) => moves.push([name, [...args]])
      }
    },
  })
  const one = (hook, value) => ui.byHook(hook, value)[0]
  const drawFrame = () => {
    for (const id of [...frames.due.keys()]) { const draw = frames.due.get(id); frames.due.delete(id); draw?.(ui.world.page.window.performance.now()) }
  }
  const guide = Object.assign(ui, {
    completed: 0, sent, failures, appeared, gave, managed, moves, one,
    focused: () => focuses.at(-1),
    asked: () => frames.asked,
    friends: () => friends,
    hash: () => ui.world.location.hash,
    state: () => ui.world.html.getAttribute(STATE.mark),
    async tells(event) { ui.world.page.window.dispatchEvent(event); await ui.settle() },
    async frames(ms, everyMs = FRAME.everyMs) {
      await ui.settle()
      for (let gone = 0; gone < ms; gone += everyMs) { t.mock.timers.tick(everyMs); drawFrame(); await ui.settle() }
    },
    entries: () => ui.world.entries(STEP.slot).filter(({ options }) => options.id === STEP.id),
    async open({ first = false, ...props } = {}) {
      await ui.mount(STEP.slot, STEP.slot, { explicit: false, complete: () => { guide.completed += 1 }, renderFactorySlot: () => null, ...props }, () => guide.entries()[0])
      await guide.reaches(() => !guide.drawn() || one(HOOK.phase, 'open') !== undefined)
      if (!first && one(HOOK.step, PAGES.connect) !== undefined && one(HOOK.phase, 'open') !== undefined) await guide.pressHook(HOOK.next)
    },
    close: () => ui.unmount(STEP.slot),
    drawn: () => one(HOOK.phase) !== undefined,
    saves: (value) => listed(ui.world, value),
    /**
     * The composer of session `id`, in whose dock the guide has its own entry; it holds `holds` ({draft, attachmentIds}), without it nothing.
     * `typed`, `submitted` and `edits` (the other actions' names) are what it was given; as in DSH, setDraft replaces the text and submit
     * empties it. `state()` is what it holds now, `holds(change)` changes that as the owner would.
     */
    async composer(id, holds = {}) {
      const input = snapshotStore({ ...EMPTY_INPUT, ...holds })
      const change = (next) => input.set({ ...input.getSnapshot(), ...next, draftRev: input.getSnapshot().draftRev + 1 })
      const composer = { typed: [], submitted: 0, edits: [], state: () => input.getSnapshot(), async holds(next) { change(next); await ui.settle() } }
      const inputActions = {
        setDraft: (text) => { composer.typed.push(text); change({ draft: text }) },
        submit: () => { composer.submitted += 1; change({ draft: '', attachmentIds: [] }) },
        ...Object.fromEntries(INPUT_EDITS.map((name) => [name, () => { composer.edits.push(name) }])),
      }
      const useInput = (select) => ui.world.shim.React.useSyncExternalStore(input.subscribe, () => select(input.getSnapshot()))
      await ui.mount(DOCK + id, DOCK, { sessionId: id, inputActions, useInput }, (entries) => entries.find(({ options }) => options.id.includes(STEP.id)))
      return composer
    },
    main: () => ui.deliver(PAGE_STREAM.topic.asks, { managerSessionId: MAIN }),
    async pressHook(hook, value) { await ui.press(one(hook, value)); await ui.settle() },
    async pass(ms) {
      await ui.settle()
      for (let gone = 0; gone < ms; gone += TIME.stepMs) { t.mock.timers.tick(TIME.stepMs); await ui.settle() }
    },
    /** Until `test()` holds, in real time (a virtual page: in its own): the guide fades out before it ends. */
    async reaches(test) {
      if (virtual) {
        await ui.settle()
        for (let gone = 0; !test() && gone < TIME.fadeMs; gone += TIME.stepMs) await guide.pass(TIME.stepMs)
        return test()
      }
      return until(async () => { await ui.settle(); return test() }, TIME.fadeMs, POLL_MS)
    },
    /** What the guide wrote to core's settings, as [op, field, value]. */
    written: () => ui.world.mutations.filter(({ ns }) => ns === SETTING.form).flatMap(({ ops }) => ops.map(({ op, path: at, value }) => [op, at.join('.'), value])),
  })
  return guide
}
