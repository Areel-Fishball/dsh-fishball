/**
 * The drawn guide: fishball-ui's client.js with its real chunks in the scripted DSH page (../support/ui-page.mjs), only the fish's
 * motion replaced (./still-fish.js). `guidePage(t, {saved})`: `saved` is core's settings as stored, undefined while they are not read.
 * `catalog` is what DSH's model catalog answers, or a function of each read (which may throw); `virtual` runs the page on node:test's mocked
 * timers, where `pass(ms)` lets time go by.
 * `open(props)` renders the step with the props DSH gives it, `close()` takes it away; `completed` counts its `complete`; `opened` holds the window events the page sent.
 */
import path from 'node:path'
import { until } from 'fishball-test-helpers/wait'
import { PAGE_STREAM } from '../support/page-stream.mjs'
import { uiPage } from '../support/ui-page.mjs'
import { DOCK, GROUPS, HOOK, MODEL, SETTING, STEP, TIME, catalogOf } from './constants.mjs'

const POLL_MS = 20
export const MAIN = 'fbtest-main-session'
const listed = (world, value) => { world.serve(SETTING.form, value) }

export async function guidePage(t, { saved, model = {}, catalog = { ok: true, value: catalogOf(GROUPS) }, lang = 'en', virtual = false } = {}) {
  if (virtual) t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] })
  const models = { catalog: async () => (typeof catalog === 'function' ? catalog() : catalog) }
  const sent = []
  const ui = await uiPage(t, {
    lang, hostRefs: true, chunkFiles: { 'client.guide-motion.js': path.join(import.meta.dirname, 'still-fish.js') },
    services: { 'remote.models': models, 'remote.pluginManager': {} },
    prepareWorld(world) {
      const { remote } = world.services
      world.services.remote = new Proxy(remote, { get: (target, name) => (name === 'models' ? models : target[name]) })
      // The page's elements have no layout, so there is nothing to scroll.
      Object.getPrototypeOf(world.html).scrollIntoView ??= () => {}
      world.serve(MODEL.form, model)
      if (saved !== undefined) listed(world, saved)
      world.onSandbox = (page) => {
        page.CustomEvent = CustomEvent
        page.dispatchEvent = (event) => { sent.push(event.type); return true }
      }
    },
  })
  const one = (hook, value) => ui.byHook(hook, value)[0]
  const guide = Object.assign(ui, {
    completed: 0, sent, one,
    entries: () => ui.world.entries(STEP.slot).filter(({ options }) => options.id === STEP.id),
    async open(props = {}) {
      await ui.mount(STEP.slot, STEP.slot, { explicit: false, complete: () => { guide.completed += 1 }, renderFactorySlot: () => null, ...props }, () => guide.entries()[0])
      await guide.reaches(() => !guide.drawn() || one(HOOK.phase, 'open') !== undefined)
    },
    close: () => ui.unmount(STEP.slot),
    drawn: () => one(HOOK.phase) !== undefined,
    saves: (value) => listed(ui.world, value),
    /** The composer of session `id`, in whose dock the guide has its own entry; `typed` and `submitted` are what it was given. */
    async composer(id) {
      const composer = { typed: [], submitted: 0 }
      const inputActions = { setDraft: (text) => composer.typed.push(text), submit: () => { composer.submitted += 1 } }
      await ui.mount(DOCK + id, DOCK, { sessionId: id, inputActions }, (entries) => entries.find(({ options }) => options.id.includes(STEP.id)))
      return composer
    },
    main: () => ui.deliver(PAGE_STREAM.topic.asks, { managerSessionId: MAIN }),
    async pressHook(hook) { await ui.press(one(hook)); await ui.settle() },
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
