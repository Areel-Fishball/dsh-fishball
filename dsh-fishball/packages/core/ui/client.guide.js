/**
 * fishball-ui's first-run guide (docs/design/first-run-guide.md), one for the desktop app and an instance's page: the
 * external agents, the models, the DSH that does the work and the first message, with Fishball's fish swimming through all of them. It is a step of DSH's own
 * onboarding (`settings.onboarding`), so DSH decides when it may show: while the main session is blank, or when
 * asked for from core's settings page. Once finished or skipped it stays away (core's `guideDone`).
 *
 * The desktop app draws its own page over this one while the page loads (`COVER`). The guide then waits under it
 * with nothing but the background, and takes the fish over at the very place where the app drew it.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide.js',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const { closeTopModal } = require('@deepseek-ai/dsh-client-ui-primitives')
    const h = React.createElement
    const GUIDE = Object.freeze({
      name: 'fishball-ui: guide',
      inject: Object.freeze(['slots', 'locale', 'configForms', 'remote', 'remote.models', 'remote.credentials']),
      parts: Object.freeze(['./client.guide-words.js', './client.guide-agents.js', './client.guide-scene.js', './client.guide-style.js', './client.guide-motion.js', './client.guide-model.js', './client.guide-steps.js']),
      loading: 'fishball-ui: guide parts', unavailable: 'fishball-ui: guide part unavailable',
      /** After DSH's notice (-100), before its provider steps (0). fishball-page (PAGE.guide) opens the step by this id when it hears `open`. */
      slot: 'settings.onboarding', id: 'fishball-guide', order: -50, open: 'fishball:guide',
      dock: Object.freeze({ slot: 'conversation.input.dock', id: 'fishball-guide-input', order: 0 }),
      settings: Object.freeze({ form: 'fishball-core', done: 'guideDone' }),
      /** Asks for a drawn icon (ui/src/saved-icons.js SAVED_ICONS.draw), and the skill's command its `detail` follows (core src/skills/constants.js ICON_SKILL_NAME). */
      draw: 'fishball:draw-icon', drawCommand: '/fishball-icon ', editor: '[data-composer-input]',
      /** The main session's picture in the sidebar, where the fish goes to live, and the row itself (fishball-page NAV.fishball). */
      home: '[data-fishball-nav="fishball"]', homePicture: 'svg',
      /** The state for the desktop app and tests, on `<html>`. */
      mark: 'data-fishball-guide',
      openMs: 900, takenMs: 250, sessionMs: 3000, checkMs: 100,
      /** How long the fish smiles when something joined it, tasted well or is ready, and how long after that it begins. */
      smile: Object.freeze({ joined: Object.freeze([900, 500]), eaten: Object.freeze([1500, 330]), ready: Object.freeze([1500, 900]), arrived: Object.freeze([1500, 700]) }),
    })
    /**
     * The desktop app's cover: a member of the address's fragment says that it is there, an event says that it goes and where its fish was.
     * An app that says nothing: Chromium draws no frames of a covered page, so after `goneMs` of them the cover is taken as gone. That is
     * longer than the app may take to answer with its fish's place (3 s), and a pause longer than `gapMs` was no drawing.
     */
    const COVER = Object.freeze({ member: 'cover=1', separator: '&', event: 'fishball:uncover', goneMs: 5000, gapMs: 100 })
    const PHASE = Object.freeze({ cover: 'cover', open: 'open', left: 'left' })

    /** Whether the desktop app's page lies over this one. Read once and taken out of the address, so a reload has no cover. */
    const covered = (() => {
      const members = window.location.hash.slice(1).split(COVER.separator)
      if (!members.includes(COVER.member)) return false
      const url = new URL(window.location.href)
      url.hash = members.filter((member) => member !== COVER.member).join(COVER.separator)
      window.history.replaceState(window.history.state, '', url)
      return true
    })()
    /** Follows the cover from the start, whether or not a guide is open: `on()`, and `wait(then)` calls `then(place)` once it goes; `place` may be missing. */
    const cover = (() => {
      let on = covered
      let waiting
      const gone = (place) => {
        if (!on) return
        on = false
        window.removeEventListener(COVER.event, told)
        waiting?.(place)
      }
      const told = ({ detail }) => gone(detail ?? undefined)
      if (on) {
        window.addEventListener(COVER.event, told)
        let drawn = 0
        let last
        const frame = (now) => {
          if (!on) return
          if (last !== undefined && now - last < COVER.gapMs) drawn += now - last
          last = now
          if (drawn > COVER.goneMs) gone()
          else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      }
      return Object.freeze({ on: () => on, wait(then) { waiting = then; return () => { waiting = undefined } } })
    })()

    const loadKit = async (base) => (await Promise.all(GUIDE.parts.map((chunk) => require.async(chunk)))).reduce((kit, module) => Object.freeze({ ...kit, ...module.part(kit) }), base)
    const isRead = (snapshot) => snapshot.value !== undefined

    function applyGuide(kit, ctx) {
      const { PAGE, GUIDE_CSS: C, WORDS, MEAL, TEST_STATE, DSH_VIEW, GuideButton: Button, useCell } = kit
      const form = ctx.configForms.get(GUIDE.settings.form)
      const finish = () => { void Promise.resolve(form.mutate([{ kind: 'set', op: 'set', path: [GUIDE.settings.done], value: true }])).catch((error) => ctx.logger?.warn?.(GUIDE.name, error)) }
      const asks = kit.topicStream({ topic: kit.topic.asks, valid: (frame) => frame !== null && typeof frame === 'object' })
      /** The composer of each session on the page, `{actions, holds}`: the first message goes through DSH's own input, unless that holds something unsent. */
      const inputs = new Map()

      /** The session whose unsent words kept the icon command out of its composer. */
      const leftAlone = kit.cell({ sessionId: null })

      const models = kit.createModels(ctx)

      /** What `askForIcon` wrote last: while nobody touched it, it is nothing of the owner's. */
      let written
      const unsent = ({ draft, attachmentIds }) => (draft.trim() !== '' && draft !== written) || attachmentIds.length > 0
      /** In every composer's dock: keeps the composer's actions and whether it holds something, and in the main session says that no model is chosen yet, for who skipped the guide. */
      const Input = ({ sessionId, inputActions, useInput }) => {
        const holds = useInput(unsent)
        const { sessionId: kept } = useCell(leftAlone)
        // The owner sent or emptied it: the hint has done its part.
        React.useEffect(() => { if (kept === sessionId && !holds) leftAlone.set({ sessionId: null }) }, [kept, holds])
        React.useLayoutEffect(() => { const input = { actions: inputActions, holds }; inputs.set(sessionId, input); return () => { if (inputs.get(sessionId) === input) inputs.delete(sessionId) } }, [sessionId, inputActions, holds])
        const main = React.useSyncExternalStore(asks.subscribe, () => asks.get().frame?.managerSessionId)
        const { ready, chosen } = useCell(models)
        const t = WORDS[kit.useLang(ctx)].prompt
        if (kept === sessionId && holds) return h('div', { className: C.prompt, role: 'status', 'data-fishball-draw-unsent': '' }, h('span', null, t.drawUnsent))
        if (sessionId !== main || !ready || chosen) return null
        return h('div', { className: C.prompt, role: 'status', 'data-fishball-guide-prompt': '' }, h('span', null, t.text), h(Button, { onClick: () => window.dispatchEvent(new CustomEvent(GUIDE.open)) }, t.open))
      }
      const mainInput = () => inputs.get(asks.get().frame?.managerSessionId)
      const homeRow = () => document.querySelector(GUIDE.home)
      /** The main session's input; opens that session first when another page is open. */
      async function openMain() {
        if (mainInput() === undefined) homeRow()?.click()
        for (const end = Date.now() + GUIDE.sessionMs; mainInput() === undefined && Date.now() < end;) await new Promise((resolve) => setTimeout(resolve, GUIDE.checkMs))
        return mainInput()
      }

      /** The caret after what the composer holds. DSH's own way there is not on its public face, and a bare focus lands before the text. */
      function focusEnd() {
        const editor = document.querySelector(GUIDE.editor)
        if (editor === null) return
        editor.focus({ preventScroll: true })
        const end = document.createRange()
        end.selectNodeContents(editor)
        end.collapse(false)
        const selection = window.getSelection()
        selection.removeAllRanges()
        selection.addRange(end)
      }
      /**
       * The owner wants a new icon, from a Project's form or Fishball's settings: back to Everything, with the icon skill's command and
       * `words` in its composer for them to go on and send (the owner, 2026-12-31: written, never sent). What the composer still holds stays.
       */
      async function askForIcon(words) {
        closeTopModal(document)
        homeRow()?.click()
        // The page shown until now may still be in place at first.
        await new Promise((resolve) => setTimeout(resolve, GUIDE.checkMs))
        const input = await openMain()
        if (input === undefined) return
        if (input.holds) return leftAlone.set({ sessionId: asks.get().frame?.managerSessionId ?? null })
        written = GUIDE.drawCommand + words
        input.actions.setDraft(written)
        focusEnd()
      }
      const onDraw = ({ detail }) => { void askForIcon(typeof detail === 'string' ? detail.trimStart() : '') }
      ctx.effect(() => { window.addEventListener(GUIDE.draw, onDraw); return () => window.removeEventListener(GUIDE.draw, onDraw) }, GUIDE.name + ': draw an icon')

      function Guide({ explicit, complete, renderFactorySlot }) {
        const saved = React.useSyncExternalStore((listener) => form.subscribe(listener), () => form.getSnapshot())
        const [shown, setShown] = React.useState(explicit)
        const known = isRead(saved)
        const done = saved.value?.[GUIDE.settings.done] === true
        React.useEffect(() => {
          if (shown || !known) return
          if (!done) return setShown(true)
          document.documentElement.setAttribute(GUIDE.mark, 'done')
          complete()
        }, [known, done, shown])
        return shown ? createPortal(h(Pages, { complete, renderFactorySlot }), document.body) : null
      }

      const createGuide = () => ({ stage: kit.createStage(), models, tests: kit.createTests(ctx, models), meal: kit.createMeal(), agents: kit.createAgents(ctx), local: kit.createLocal() })
      /** The value that `value` had at the last drawing, undefined at the first. */
      const useBefore = (value) => {
        const before = React.useRef(undefined)
        React.useEffect(() => { before.current = value })
        return before.current
      }

      /** The default model and that of the task sessions: what a choice does, and how the fish takes it. */
      function useModels({ stage, tests, meal }, open) {
        const now = useCell(models)
        const results = useCell(tests)
        const eaten = useCell(meal)
        const { chosen, tasks } = now
        const wanted = [chosen?.key, tasks?.problem === 'gone' ? undefined : tasks?.key].filter(Boolean)
        const stateOf = (key) => tests.resultOf(results, key).state
        const gone = eaten.state === MEAL.hold && !now.models.some(({ key }) => key === eaten.key)
        React.useEffect(() => { if (gone) meal.stop() }, [gone])
        const testing = wanted.find((key) => stateOf(key) === TEST_STATE.testing)
        React.useEffect(() => (open ? tests.watch() : undefined), [open])
        // What is being tested waits at the mouth, one after the other, also when it was chosen before the guide opened.
        React.useEffect(() => { if (open && eaten.state === MEAL.none && testing !== undefined) meal.hold(testing) }, [open, eaten.state, testing])
        const at = eaten.state === MEAL.hold && wanted.includes(eaten.key) ? stateOf(eaten.key) : undefined
        React.useEffect(() => { if (at === TEST_STATE.ok || at === TEST_STATE.failed) meal.answer(at === TEST_STATE.ok) }, [at, eaten.key])
        React.useEffect(() => { if (!open) meal.stop() }, [open])
        React.useEffect(() => {
          if (eaten.state === MEAL.eaten) { stage.gulp(); stage.smile(...GUIDE.smile.eaten) }
          if (eaten.state === MEAL.out) stage.spit(eaten.key)
        }, [eaten.state])
        // What could not be saved is not tested either.
        const saved = (answer) => void Promise.resolve(answer).then(() => { if (models.get().failed) meal.stop() })
        // The same one again is nothing new to save, and is tested anew.
        const taste = (key, same, save) => { meal.hold(key); if (same) void tests.again(); else saved(save(key)) }
        const first = (key) => taste(key, key === chosen?.key, models.choose)
        const second = (key) => { if (key !== '' && key !== chosen?.key) return taste(key, key === tasks?.key, models.chooseForTasks); meal.stop(); saved(models.chooseForTasks(key)) }
        const harder = (think) => (effort) => { stage.gulp('fish', 5); think(effort) }
        return { models: now, results, tests, meal: eaten, eat: meal, feed: { first, second }, think: { first: harder(models.think), second: harder(models.thinkForTasks) } }
      }

      function Pages({ complete, renderFactorySlot }) {
        const lang = kit.useLang(ctx)
        const t = WORDS[lang]
        const guideRef = React.useRef(null)
        const guide = (guideRef.current ??= createGuide())
        const { stage, agents, local } = guide
        const [phase, setPhase] = React.useState(PHASE.cover)
        const [step, setStep] = React.useState(PAGE.agents)
        /** The page for an agent of another kind (client.guide-steps.js, otherPage), the one that adds a provider, and the one that connects a DSH that is there already. */
        const [other, setOther] = React.useState(undefined)
        const [form, setForm] = React.useState(false)
        const [linking, setLinking] = React.useState(false)
        const [text, setText] = React.useState('')
        const [trouble, setTrouble] = React.useState('')
        const sending = React.useRef(false)
        const field = React.useRef(null)
        const root = React.useRef(null)
        const now = React.useRef({})
        now.current.phase = phase
        const own = kit.useOwnAgents(React, lang)
        const model = useModels(guide, step === PAGE.model && !form)
        const joining = useCell(agents)
        const localNow = useCell(local)
        const { targets } = joining

        React.useEffect(() => asks.subscribe(() => {}), [])
        React.useEffect(() => models.watch(), [])
        React.useEffect(() => (step === PAGE.dsh ? agents.watch() : undefined), [step])
        React.useEffect(() => (step === PAGE.dsh ? local.watch() : undefined), [step])
        // The fish: taken over from the desktop app's page at the place it was drawn, or from the middle of this one.
        React.useEffect(() => {
          const page = document.documentElement
          const open = () => { setPhase(PHASE.open); page.setAttribute(GUIDE.mark, PHASE.open); stage.go() }
          const begin = (place) => {
            stage.appear(place)
            stage.smile(GUIDE.openMs)
            // The app's page has already smiled for a while.
            stage.wait(place === undefined ? GUIDE.openMs : GUIDE.takenMs, open)
          }
          page.setAttribute(GUIDE.mark, PHASE.cover)
          const leaveCover = cover.on() ? cover.wait(begin) : begin()
          return () => {
            leaveCover?.()
            page.removeAttribute(GUIDE.mark)
            agents.stop()
            guide.meal.stop()
            if (!now.current.leaves) stage.close()
          }
        }, [guide])
        // DSH ends the step as soon as the main session has its first message. They still swim home then, in what was drawn last.
        React.useLayoutEffect(() => {
          const drawn = root.current
          return () => {
            if (!now.current.leaves) return
            now.current.leaves = () => { drawn.remove(); stage.close(); complete() }
            drawn.setAttribute('data-fishball-guide-phase', PHASE.left)
            queueMicrotask(() => document.body.append(drawn))
          }
        }, [])
        const go = (next) => {
          setOther(undefined)
          setForm(false)
          setLinking(false)
          setTrouble('')
          setStep(next)
        }
        /** Closes the guide: all swim to the main session's picture, and a note there says that the fish lives there. */
        const leave = () => {
          if (now.current.phase === PHASE.left) return
          now.current.phase = PHASE.left
          now.current.leaves = complete
          setPhase(PHASE.left)
          finish()
          stage.leave(() => homeRow()?.querySelector(GUIDE.homePicture), (picture) => {
            const ends = now.current.leaves
            now.current.leaves = undefined
            ends()
            if (picture !== undefined) kit.sayHome(picture, lang)
          })
        }
        const send = async () => {
          const words = text.trim()
          if (words === '' || !model.models.chosen || sending.current || now.current.phase === PHASE.left) return
          sending.current = true
          const input = await openMain()
          sending.current = false
          if (input === undefined) return setTrouble('notReady')
          // What the owner left there stays as it is: writing would replace it, and sending would take its files along.
          if (input.holds) return setTrouble('unsent')
          // Written and sent in the same step: what arrives there while the guide fades out is not part of it.
          input.actions.setDraft(words)
          input.actions.submit()
          leave()
        }
        const view = kit.dshView({ local: localNow, targets, state: joining.state, form: linking })
        const works = view === DSH_VIEW.ready || view === DSH_VIEW.linked
        const page = kit.pages[step]({
          t, lang, go, own, other, setOther, toApi: () => { go(PAGE.model); setForm(true) },
          ...model, form, setForm, renderFactorySlot,
          agents, joining, local, localNow, linking, setLinking, grow: () => stage.gulp('kid', 8),
          text, setText, send: () => void send(), trouble, leave, field, kid: works,
        })

        // It is glad of each agent that joins, of a DSH that is ready, and of the end.
        const friends = kit.joinedOf(own).length
        const before = useBefore(friends) ?? 0
        React.useEffect(() => { if (friends > before && phase === PHASE.open) stage.smile(...GUIDE.smile.joined) }, [friends, phase])
        // The one that was pressed for on the page of the others stands with them now.
        const came = other?.tried && own.choices?.some(({ agent, own: mine, state }) => state === kit.CHOICE.connected && (other.pick === kit.OTHER ? mine : agent === other.pick))
        React.useEffect(() => { if (came) setOther(undefined) }, [came])
        React.useEffect(() => { if (works && step === PAGE.dsh) { stage.gulp('kid', 8); stage.smile(...GUIDE.smile.ready) } }, [works, step])
        React.useEffect(() => { if (step === PAGE.say && model.models.chosen) stage.smile(...GUIDE.smile.arrived) }, [step])

        const feed = (key) => (page.name === 'tasks' ? model.feed.second : model.feed.first)(key)
        return h('section', { ref: root, className: C.root, role: 'dialog', 'aria-modal': 'true', 'aria-label': t.guide, inert: phase !== PHASE.open, 'data-fishball-guide-phase': phase, 'data-fishball-guide-step': step, 'data-fishball-guide-name': page.name },
          h('div', { className: C.drag }),
          h('div', { className: C.page },
            h(kit.Scene, { stage, lang, step, own, toOther: () => setOther({ name: '', command: '', tried: false }), page: { chosen: [], ...page }, models: step === PAGE.model ? model.models.models : [], meal: model.meal, feed, choosing: page.choosing === true, fed: page.fed },
              h('div', { className: C.top },
                h('span', { className: C.dots, role: 'img', 'aria-label': t.stepOf(step + 1, t.steps.length, t.steps[step]) }, t.steps.map((name, index) => h('i', { key: name, className: C.dot, 'data-on': index <= step ? '' : undefined }))),
                step === PAGE.say ? null : h(Button, { tone: C.text, 'data-fishball-guide-skip': '', onClick: () => go(PAGE.say) }, t.skipAll))),
            h(kit.Foot, { ...page, open: phase === PHASE.open }, page.set)))
      }

      ctx.effect(() => models.start(), GUIDE.name + ': models')
      ctx.effect(() => kit.mountStyle(C.id, kit.guideCss), GUIDE.name + ': styles')
      ctx.effect(() => ctx.slots.inject(GUIDE.dock.slot, () => ctx.slots.register({ name: GUIDE.dock.slot, id: GUIDE.dock.id, order: GUIDE.dock.order, inject: (sessionId) => ({ sessionId }) }, Input)), GUIDE.name + ': input')
      ctx.effect(() => ctx.slots.inject(GUIDE.slot, () => ctx.slots.register({ name: GUIDE.slot, id: GUIDE.id, order: GUIDE.order }, Guide)), GUIDE.name + ': step')
    }

    /** The part as a client plugin over fishball-ui's kit (client.js `kit`). */
    function guidePart(fishballKit) {
      const base = Object.freeze({ ...fishballKit, React, h })
      function apply(ctx) {
        ctx.effect(() => {
          let live = true
          loadKit(base).then((kit) => { if (live) ctx.plugin({ name: GUIDE.name, inject: GUIDE.inject, apply: (inner) => applyGuide(kit, inner) }) })
            .catch((error) => { ctx.logger?.warn?.(GUIDE.unavailable, error) })
          return () => { live = false }
        }, GUIDE.loading)
      }
      return Object.freeze({ name: GUIDE.name, inject: GUIDE.inject, apply })
    }
    return { guidePart }
  },
})
