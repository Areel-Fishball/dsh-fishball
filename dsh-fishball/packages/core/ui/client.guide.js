/**
 * fishball-ui's first-run guide (docs/design/first-run-guide.md), one for the desktop app and an instance's page: the
 * model, coding agents, plugins and the first message, with Fishball's fish beside them. It is a step of DSH's own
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
    const h = React.createElement
    const GUIDE = Object.freeze({
      name: 'fishball-ui: guide',
      inject: Object.freeze(['slots', 'locale', 'configForms', 'remote', 'remote.models', 'remote.pluginManager', 'remote.credentials']),
      parts: Object.freeze(['./client.guide-words.js', './client.guide-style.js', './client.guide-motion.js', './client.guide-model.js', './client.guide-steps.js']),
      loading: 'fishball-ui: guide parts', unavailable: 'fishball-ui: guide part unavailable',
      /** After DSH's notice (-100), before its provider steps (0). fishball-page (PAGE.guide) opens the step by this id when it hears `open`. */
      slot: 'settings.onboarding', id: 'fishball-guide', order: -50, open: 'fishball:guide',
      dock: Object.freeze({ slot: 'conversation.input.dock', id: 'fishball-guide-input', order: 0 }),
      settings: Object.freeze({ form: 'fishball-core', done: 'guideDone' }),
      /** The main session's picture in the sidebar, where the fish goes to live, and the row itself (fishball-page NAV.fishball). */
      home: '[data-fishball-nav="fishball"]', homePicture: 'svg',
      /** The state for the desktop app and tests, on `<html>`. */
      mark: 'data-fishball-guide',
      openMs: 900, takenMs: 250, chipStayMs: 620, fadeMs: 300, sessionMs: 3000, checkMs: 100,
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
      const { STEP, GUIDE_CSS: C, WORDS, GIFTS, GuideButton: Button } = kit
      const form = ctx.configForms.get(GUIDE.settings.form)
      const finish = () => { void Promise.resolve(form.mutate([{ kind: 'set', op: 'set', path: [GUIDE.settings.done], value: true }])).catch((error) => ctx.logger?.warn?.(GUIDE.name, error)) }
      const asks = kit.topicStream({ topic: kit.topic.asks, valid: (frame) => frame !== null && typeof frame === 'object' })
      /** The composer of each session on the page, `{actions, holds}`: the first message goes through DSH's own input, unless that holds something unsent. */
      const inputs = new Map()

      const models = kit.createModels(ctx)

      const unsent = ({ draft, attachmentIds }) => draft.trim() !== '' || attachmentIds.length > 0
      /** In every composer's dock: keeps the composer's actions and whether it holds something, and in the main session says that no model is chosen yet, for who skipped the guide. */
      const Input = ({ sessionId, inputActions, useInput }) => {
        const holds = useInput(unsent)
        React.useLayoutEffect(() => { const input = { actions: inputActions, holds }; inputs.set(sessionId, input); return () => { if (inputs.get(sessionId) === input) inputs.delete(sessionId) } }, [sessionId, inputActions, holds])
        const main = React.useSyncExternalStore(asks.subscribe, () => asks.get().frame?.managerSessionId)
        const { ready, chosen } = kit.useCell(models)
        const t = WORDS[kit.useLang(ctx)].prompt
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

      function createGuide() {
        const fish = kit.createFish()
        const guide = { fish, met: new Set(), models, agents: kit.createAgents(ctx), engines: kit.createEngines(ctx) }
        guide.plugins = kit.createPlugins(ctx, { onInstalled: (name) => guide.onInstalled?.(name) })
        return guide
      }

      function Pages({ complete, renderFactorySlot }) {
        const lang = kit.useLang(ctx)
        const t = WORDS[lang]
        const guideRef = React.useRef(null)
        const guide = (guideRef.current ??= createGuide())
        const { fish } = guide
        const [phase, setPhase] = React.useState(PHASE.cover)
        const [{ step, join, back }, setPage] = React.useState({ step: STEP.model, join: false, back: false })
        const [missing, setMissing] = React.useState(false)
        const [text, setText] = React.useState('')
        const [trouble, setTrouble] = React.useState('')
        const sending = React.useRef(false)
        const dots = React.useRef(null)
        const stay = React.useRef(undefined)
        const now = React.useRef({})
        now.current = { step, join, phase }
        const { chosen } = kit.useCell(guide.models)
        const { state: joining } = kit.useCell(guide.agents)
        const { items, unread } = kit.useCell(guide.plugins)
        const skipPlugins = !unread && items?.length === 0
        const labels = t.steps.filter((_, index) => !skipPlugins || index !== STEP.plugins)
        const position = skipPlugins && step === STEP.say ? step - 1 : step

        React.useEffect(() => asks.subscribe(() => {}), [])
        React.useEffect(() => guide.models.watch(), [guide])
        React.useEffect(() => { void guide.plugins.load() }, [guide])
        // The fish: taken over from the desktop app's page at the place it was drawn, or from the middle of this one.
        React.useEffect(() => {
          const root = document.documentElement
          const open = () => { setPhase(PHASE.open); root.setAttribute(GUIDE.mark, PHASE.open); fish.toStep(now.current.step) }
          const start = (at, ms) => { fish.face('smile', GUIDE.openMs * 2); fish.appear(at); fish.wait(ms, open) }
          const begin = (place) => {
            // The app's page has already smiled for a while.
            if (place !== undefined) return start(place, GUIDE.takenMs)
            start({ x: window.innerWidth / 2, y: window.innerHeight / 2, size: kit.FISH_PX }, GUIDE.openMs)
            fish.pop()
          }
          root.setAttribute(GUIDE.mark, PHASE.cover)
          const leaveCover = cover.on() ? cover.wait(begin) : begin()
          const moved = () => { if (now.current.phase === PHASE.open && stay.current === undefined) fish.toStep(now.current.step) }
          window.addEventListener('resize', moved)
          return () => {
            leaveCover?.()
            window.removeEventListener('resize', moved)
            root.removeAttribute(GUIDE.mark)
            guide.agents.stop()
            // After a finish the fish is on its way home and goes by itself.
            if (now.current.phase !== PHASE.left) fish.close()
          }
        }, [guide])
        guide.onInstalled = (name) => {
          if (now.current.phase !== PHASE.open) return
          const index = guide.plugins.get().items.findIndex((item) => item.name === name)
          const row = [...document.querySelectorAll('[data-fishball-guide-plugin]')].find((node) => node.dataset.fishballGuidePlugin === name)
          fish.give(GIFTS.piece, kit.middle(row?.firstElementChild ?? dots.current.children[STEP.plugins]), kit.pieceColor(index))
        }

        const go = (next, { waits = false } = {}) => {
          if (next === STEP.plugins && skipPlugins) next = step === STEP.say ? STEP.agents : STEP.say
          fish.drop(stay.current)
          stay.current = undefined
          setMissing(false)
          setTrouble(false)
          setPage({ step: next, join: false, back: next < step })
          if (!waits) fish.toStep(next)
        }
        const next = (event) => {
          if (step !== STEP.model) return go(step + 1)
          if (!chosen) return setMissing(true)
          // The page goes on at once; only the fish stays for its present.
          go(STEP.agents, { waits: true })
          stay.current = null
          fish.give(GIFTS.chip, kit.pressedAt(event), undefined, () => {
            if (stay.current !== null || now.current.phase !== PHASE.open) return
            stay.current = fish.wait(fish.calm() ? 0 : GUIDE.chipStayMs, () => { stay.current = undefined; fish.toStep(now.current.step) })
          })
        }
        const openJoin = () => { guide.agents.type({}); setPage({ step, join: true, back: false }) }
        const closeJoin = () => { guide.agents.stop(); setPage({ step, join: false, back: true }) }
        const connect = async () => { if (await guide.agents.join() && now.current.join) setPage((page) => ({ ...page, join: false, back: true })) }
        /** Closes the guide: the fish swims to the main session's picture and says that it lives there. */
        const leave = () => {
          if (now.current.phase === PHASE.left) return
          now.current.phase = PHASE.left
          setPhase(PHASE.left)
          fish.drop(stay.current)
          fish.goHome(() => homeRow()?.querySelector(GUIDE.homePicture), lang)
          setTimeout(() => { finish(); complete() }, GUIDE.fadeMs)
        }
        const send = async () => {
          const words = text.trim()
          if (words === '' || !chosen || sending.current || now.current.phase === PHASE.left) return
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

        const Page = join ? kit.JoinPage : [kit.ModelPage, kit.AgentsPage, kit.PluginsPage, kit.SayPage][step]
        const foot = join
          ? [h(Button, { key: 'back', onClick: closeJoin }, t.join.back), h('span', { key: 'gap', className: C.gap }), h(Button, { key: 'later', tone: C.quiet, onClick: () => { guide.agents.stop(); go(STEP.plugins) } }, t.later),
            joining === 'waiting' ? h(Button, { key: 'stop', onClick: () => guide.agents.stop() }, t.join.stop) : h(Button, { key: 'connect', tone: C.main, 'data-fishball-guide-next': '', onClick: () => void connect() }, t.join.go)]
          : [step > STEP.model ? h(Button, { key: 'back', onClick: () => go(step - 1) }, t.back) : null, h('span', { key: 'gap', className: C.gap }),
            step === STEP.model ? h(Button, { key: 'later', tone: C.quiet, onClick: () => go(STEP.agents) }, t.later) : null,
            step < STEP.say ? h(Button, { key: 'next', tone: C.main, 'data-fishball-guide-next': '', disabled: step === STEP.agents && items === undefined, onClick: next }, t.next)
              : chosen ? h(Button, { key: 'send', tone: C.main, 'data-fishball-guide-next': '', onClick: () => void send() }, t.say.send)
                : h(Button, { key: 'choose', tone: C.main, onClick: () => go(STEP.model) }, t.say.choose)]
        return h('section', { className: C.root, role: 'dialog', 'aria-modal': 'true', 'aria-label': t.guide, inert: phase !== PHASE.open, 'data-fishball-guide-phase': phase, 'data-fishball-guide-step': join ? 'join' : step },
          h('div', { className: C.drag }),
          h('div', { className: C.card },
            h('div', { className: C.top },
              h('span', { ref: dots, role: 'img', 'aria-label': t.stepOf(position + 1, labels.length, t.steps[step]), style: { display: 'flex', gap: '6px' } }, labels.map((name, index) => h('i', { key: name, className: C.dot, 'data-on': index <= position ? '' : undefined }))),
              h(Button, { tone: C.quiet, 'data-fishball-guide-skip': '', onClick: () => leave() }, t.skipAll)),
            h('div', { className: C.body, key: join ? 'join' : step },
              h('div', { className: C.page, 'data-back': back ? '' : undefined }, h(Page, { guide, lang, renderFactorySlot, missing, openJoin, text, setText, send: () => void send(), trouble, leave }))),
            h('div', { className: C.foot }, foot)))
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
