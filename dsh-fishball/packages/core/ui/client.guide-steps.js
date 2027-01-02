/**
 * The guide's four pages, drawn: the external agents, the models, the DSH that does the work and the first message. Each says its title, one line,
 * what can be pressed and what can be chosen; what swims over them is the scene, which is one for all pages. A part of client.guide.js.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-steps.js',
  factory() {
    const JOIN_COMMAND = 'dsh plugin --profile web add dsh-agent-connector'
    const COPIED_MS = 1600
    /** A device that is touched, whose keyboard comes up with the focus. */
    const TOUCH = '(pointer: coarse)'
    /** The one part of DSH that the guide draws as it is: its Models page. */
    const MODELS = Object.freeze({ slot: 'settings.section.view', props: Object.freeze({ id: 'models', close() {} }) })
    /** The title and the line under it, which a field is described by. */
    const ID = Object.freeze({ title: 'fb-guide-title', lead: 'fb-guide-says' })
    const SAID = Object.freeze({ plain: 'plain', ok: 'ok', bad: 'bad' })

    function part({ React, h, Choice, WORDS, GUIDE_CSS: C, FB, SCENE, PAGE, SCHOOL, KID, MEAL, TEST_STATE, DSH_VIEW, OWN_STATE, CHOICE, TONE, isParent, lostOne, isUnproven, dshView, stepsDone, agentsName, markOf, KNOWN, OTHER }) {
      const cx = (...names) => names.filter(Boolean).join(' ')
      const Button = ({ tone = C.button, ...props }) => h('button', { type: 'button', className: tone, ...props })
      const useCell = (cell) => React.useSyncExternalStore(cell.subscribe, cell.get)
      /** The models under the names of their providers. */
      const byProvider = (models) => models.flatMap(({ key, provider, group, name }, index) => [...(provider === models[index - 1]?.provider ? [] : [{ type: 'label', id: 'provider:' + provider, text: group }]), { id: key, label: name }])

      /**
       * What stands under the scene: `title`, one line `lead` of the kind `said`, the buttons and, as children, the fields. `main`, `side` and `back`
       * are `{label, press, off, hook, tone}`; each may be missing. `name`, or `topic` where several share one, changes with the page, whose title
       * then has the focus once the guide is `open`, so that it is read out; `quiet`: a field has it.
       */
      function Foot({ name, topic = name, open, title, lead, said = SAID.plain, main, side, back, quiet, children }) {
        const heading = React.useRef(null)
        React.useEffect(() => { if (open && !quiet) heading.current?.focus({ preventScroll: true }) }, [topic, open])
        const button = (one, tone, hook) => (one ? h(Button, { key: hook, tone: one.tone ?? tone, disabled: one.off || undefined, onClick: one.press, [one.hook ?? hook]: '' }, one.label) : null)
        return h('section', { className: C.foot },
          h('div', null, h('h2', { ref: heading, id: ID.title, tabIndex: -1 }, title),
            h('p', { id: ID.lead, className: cx(C.lead, C[said]), role: said === SAID.bad ? 'alert' : 'status', 'data-fishball-guide-says': said }, lead)),
          h('div', { className: C.acts }, button(back, C.text, 'data-fishball-guide-back'), button(side, C.text, 'data-fishball-guide-side'), button(main, C.main, 'data-fishball-guide-next')),
          children ? h('div', { className: C.set }, children) : null)
      }

      // ---- the scene
      const WRONG = Object.freeze([CHOICE.signedOut, CHOICE.silent, CHOICE.unsupported])
      const joinedOf = ({ choices }) => (choices ?? []).filter(({ state }) => state === CHOICE.connected).map(({ agent }) => agent)
      const schoolOf = ({ state, choices }) => (choices?.length > 0 ? SCHOOL.choose : state === OWN_STATE.installing ? SCHOOL.busy : SCHOOL.around)
      const Mark = ({ agent }) => h('i', { className: C.mark, style: { '--fb-guide-mark': `url("${markOf(agent)}")` }, 'aria-hidden': 'true' })
      /** An agent: pressed, it joins. One that failed is pressed again; one that cannot be used only says so. */
      function Agent({ stage, t, agent, choice, press, open }) {
        const { name, state } = choice ?? {}
        const named = open && choice !== undefined
        const can = named && (state === undefined || state === CHOICE.signedOut || state === CHOICE.silent)
        return h('button', {
          type: 'button', ref: stage.node('tile', agent), className: cx(C.body, C.tile), disabled: !can, 'aria-hidden': named ? undefined : 'true', onClick: () => void press(agent),
          'aria-label': !can ? undefined : state === undefined ? `${t.press} ${name}` : `${t.retry} ${name}, ${t.state[state]}`, 'data-named': named ? '' : undefined, 'data-busy': state === CHOICE.connecting ? '' : undefined, 'data-off': state === CHOICE.unsupported ? '' : undefined, 'data-missing': state === CHOICE.missing ? '' : undefined,
          ...(named ? { 'data-fishball-guide-agent': agent, 'data-fishball-guide-agent-state': state ?? '' } : {}),
        }, h(Mark, { agent }), named ? h('span', { className: cx(FB.name, C.name) }, name,
          state === undefined ? null : h('span', { className: state === CHOICE.connected ? FB.unseen : cx(C.small, WRONG.includes(state) && C.bad) }, state === CHOICE.connected ? t.connected : t.state[state])) : null)
      }
      /** Stands last among the agents: pressed, it opens the page for one of any other kind. */
      const Other = ({ stage, t, open, press }) => h('button', { type: 'button', ref: stage.node('tile', OTHER), className: cx(C.body, C.tile), disabled: !open, 'aria-hidden': open ? undefined : 'true', onClick: press, 'aria-label': open ? t.title : undefined, 'data-named': open ? '' : undefined, 'data-fishball-guide-other': '' },
        h(Mark, { agent: OTHER }), open ? h('span', { className: cx(FB.name, C.name) }, t.tile) : null)
      /** What became of each agent, read out when it changes. */
      const Heard = ({ t, choices }) => h('p', { className: FB.unseen, role: 'status' }, choices.filter(({ state }) => state !== undefined && state !== CHOICE.missing).map(({ name, state }) => `${name} ${state === CHOICE.connected ? t.connected : t.state[state]}`).join(', '))
      const Model = ({ stage, model, open, feed }) => h('button', { type: 'button', ref: stage.node('pellet', model.key), className: cx(C.body, C.pellet), disabled: !open, 'aria-hidden': open ? undefined : 'true', 'data-fishball-guide-pellet': model.key, onClick: () => feed(model.key) },
        h('i', { className: C.bit }), h('span', { className: FB.name }, model.title, h('span', { className: C.small }, model.group)))

      /** All that swims: the agents, those that the small fish has of its own, and a few of the models. What was there once stays, so that it can swim away. */
      function Scene({ stage, lang, step, page, own, toOther, models, meal, feed, choosing, fed, children }) {
        const t = WORDS[lang]
        const choices = own.shown
        const school = schoolOf(own)
        const met = React.useRef(new Map())
        const pellets = SCENE.shownModels(models, page.chosen)
        for (const model of pellets) met.current.set(model.key, model)
        const at = { page: step, school, known: KNOWN, found: own.choices?.length > 0 ? [...choices.map(({ agent }) => agent), OTHER] : [], joined: joinedOf(own), pellets: pellets.map(({ key }) => key), hold: undefined, eaten: undefined, ...page.scene }
        React.useLayoutEffect(() => { stage.show(at) })
        const ids = [...new Set([...KNOWN, ...at.found])].filter((id) => id !== OTHER)
        const choose = step === PAGE.agents && school === SCHOOL.choose && !page.scene?.other
        return h('section', { ref: stage.scene, className: C.scene, 'aria-label': t.scene },
          h('div', { ref: stage.sea, className: C.sea },
            ids.map((agent) => h(Agent, { key: agent, stage, t: t.agents, agent, choice: choices.find((one) => one.agent === agent), press: own.connect, open: choose })),
            h(Other, { stage, t: t.agents.other, open: choose, press: toOther }),
            at.joined.map((agent) => h('div', { key: 'copy:' + agent, ref: stage.node('copy', agent), className: cx(C.body, C.tile), 'aria-hidden': 'true' }, h(Mark, { agent }))),
            [...met.current.values()].map((model) => h(Model, { key: 'model:' + model.key, stage, model, feed, open: choosing && meal.state === MEAL.none && at.pellets.includes(model.key) })),
            h('span', { ref: stage.node('label', 'fed'), className: C.fed, 'data-on': fed === undefined ? undefined : '', 'aria-hidden': 'true' }, fed)),
          step === PAGE.agents ? h(Heard, { t: t.agents, choices }) : null, children)
      }

      // ---- the pages: each answers with what its foot says and its part of the scene
      function agentsPage({ t, own, other, setOther, go, toApi }) {
        const { state, problem, line, none, install, choices, shown } = own
        const w = t.agents
        const api = { label: w.api, press: toApi, tone: cx(C.main, C.pink) }
        const next = { label: t.next, press: () => go(PAGE.model) }
        const put = line?.press === undefined ? undefined : { label: line.press, press: () => void install(), hook: 'data-fishball-guide-own-agents-install' }
        const foot = { name: 'agents' }
        if (choices === undefined) {
          if (state === OWN_STATE.installing) return { ...foot, name: 'installing', ...w.installing, side: api, main: { label: w.busy, off: true } }
          // Before the first answer, and as long as nothing went wrong, what the plugin is for.
          const quiet = state === '' && line.tone === TONE.busy || state === OWN_STATE.notInstalled && put !== undefined && problem === undefined
          const said = quiet ? {} : { lead: line.text, said: line.tone === TONE.bad ? SAID.bad : SAID.plain }
          return { ...foot, ...w.intro, ...said, side: put === undefined && !quiet ? undefined : api, main: put ?? (quiet ? { label: w.install, off: true } : api) }
        }
        const joined = joinedOf(own)
        if (choices.length === 0) return { ...foot, name: 'none', title: w.none, lead: none, side: put, main: api }
        if (other) return otherPage({ t, own, other, setOther })
        const words = joined.length > 0 && shown.every((one) => one.state === CHOICE.connected || one.state === CHOICE.missing) ? w.all : w.choose
        if (put !== undefined) return { ...foot, name: 'choose', ...words, ...(line.tone === TONE.bad ? { lead: line.text, said: SAID.bad } : {}), side: put, main: joined.length > 0 ? next : api }
        return { ...foot, name: 'choose', ...words, side: joined.length > 0 ? undefined : api, main: { ...next, off: joined.length === 0 } }
      }

      /** An agent of any other kind: one that DSH-NTR knows, or one that the owner names with the command that starts it. `other`: `{pick, name, command, tried}`, with `tried` once it was pressed for as it stands. */
      function otherPage({ t: { back, agents: w }, own, other, setOther }) {
        const { others, mine, connect } = own
        const pick = other.pick ?? others.find(({ state }) => state !== CHOICE.missing)?.agent ?? OTHER
        const sets = pick === OTHER
        const state = (sets ? mine : others.find(({ agent }) => agent === pick))?.state
        const [waits, failed] = [state === CHOICE.connecting, other.tried && WRONG.includes(state)]
        const change = (more) => setOther({ ...other, pick, tried: false, ...more })
        const press = () => { change({ tried: true }); void (sets ? connect(undefined, { name: other.name.trim(), command: other.command.trim() }) : connect(pick)) }
        const field = (name, more) => h('label', { key: name, className: C.field }, h('span', null, w.other[name]),
          h('input', { className: FB.field, value: other[name], disabled: waits, autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, 'data-fishball-guide-field': name, onChange: (event) => change({ [name]: event.target.value }), ...more }))
        const items = [...others.map(({ agent, name, state: one }) => ({ id: agent, label: one === CHOICE.missing ? `${name} · ${w.state.missing}` : name })), { id: OTHER, label: w.other.own }]
        return {
          name: 'other', title: w.other.title, ...(waits ? { lead: w.state.connecting } : failed || state === CHOICE.missing ? { lead: failed ? w.state[state] : w.other.missing, said: SAID.bad } : { lead: w.other.lead }),
          back: { label: back, press: () => setOther(undefined) },
          main: { label: w.other.go, off: waits || state === CHOICE.missing || sets && (other.name.trim() === '' || other.command.trim() === ''), press },
          scene: { other: true, sign: waits ? { who: 'fish', what: 'ring' } : failed ? { who: 'fish', what: 'cross' } : undefined },
          set: [h('label', { key: 'who', className: C.field }, h('span', null, w.other.who), h(Choice, { label: w.other.who, value: pick, items, disabled: waits, onSelect: (id) => change({ pick: id }), 'data-fishball-guide-other-agent': '' })),
            ...(sets ? [field('name'), field('command', { placeholder: 'my-agent --acp' })] : [])],
        }
      }

      /** The effort as squares, one for each step that the model has: the more are filled, the harder it thinks. None is filled for the model's own; the filled one pressed again goes back to it. */
      function Effort({ t, label, efforts, value, think }) {
        const at = efforts.findIndex(({ id }) => id === value)
        if (efforts.length === 0) return null
        return h('div', { className: C.field, role: 'group', 'aria-label': `${label}, ${t.effort}` }, h('span', null, t.effort),
          h('div', { className: C.level }, efforts.map(({ id, name }, n) => h('button', { key: id, type: 'button', 'aria-label': name, 'aria-pressed': n === at, 'data-in': n <= at ? '' : undefined, 'data-fishball-guide-effort': id, onClick: () => think(n === at ? '' : id) }, h('i', { className: C.bit }))),
            h('span', null, at < 0 ? t.standard : efforts[at].name)))
      }
      const ModelField = ({ t, label, items, off, model: { key, name, effort, efforts }, choose, think, hook }) => h('div', { className: C.pair },
        h('label', { className: C.field }, h('span', null, label), h(Choice, { label, disabled: off, value: key, shown: name, items, onSelect: choose, [hook]: '' })),
        h(Effort, { t, label, efforts, value: effort, think }))

      function modelPage({ t, lang, models: now, results, tests, meal, eat, feed, form, setForm, go, think, renderFactorySlot }) {
        const w = t.model
        const { models, provided, chosen, effort, efforts, tasks, failed, ready } = now
        const providers = provided ? w.manage : w.add
        if (form) {
          return { name: 'form', title: providers, lead: w.form.lead, main: { label: w.form.done, press: () => setForm(false) }, scene: { form: true }, chosen: [],
            set: h('div', { className: C.models }, renderFactorySlot(MODELS.slot, MODELS.props)) }
        }
        const ownTasks = tasks?.key && tasks.key !== chosen?.key ? tasks : undefined
        const resultOf = (one) => (one === undefined ? undefined : tests.resultOf(results, one.key))
        const [first, second] = [resultOf(chosen), ownTasks?.problem === 'gone' ? undefined : resultOf(ownTasks)]
        const eating = meal.state !== MEAL.none
        const done = first?.state === TEST_STATE.ok && !(eating && meal.key === chosen.key)
        const wrong = [first, second].find((one) => one?.state === TEST_STATE.failed)
        const testing = meal.state === MEAL.hold || [first, second].some((one) => one?.state === TEST_STATE.testing)
        const words = done ? w.tasks : w
        const said = failed ? { lead: w.failed, said: SAID.bad }
          : testing ? { lead: w.test.testing }
            : meal.state === MEAL.eaten ? { lead: w.test.ok, said: SAID.ok }
              : wrong ? { lead: w.test.problem[wrong.problem] ?? w.test.problem.failed, said: SAID.bad }
                : tasks?.problem ? { lead: tasks.problem === 'gone' ? w.test.problem.model : w.unfit, said: SAID.bad }
                  : done && second?.state === TEST_STATE.ok ? { lead: w.test.ok, said: SAID.ok }
                    : { lead: ready && models.length === 0 ? w.empty : words.lead }
        const again = () => { eat.hold((first?.state === TEST_STATE.failed ? chosen : ownTasks).key); void tests.again() }
        const items = byProvider(models)
        return {
          name: done ? 'tasks' : 'model', topic: 'model', title: words.title, ...said, side: { label: providers, press: () => setForm(true) }, back: { label: t.back, press: () => go(PAGE.agents) },
          main: wrong && !testing && !failed ? { label: w.test.again, press: again, hook: 'data-fishball-guide-test-again' } : { label: t.next, off: !done || testing, press: () => go(PAGE.dsh) },
          chosen: [chosen?.key, ownTasks?.key], choosing: true,
          scene: { hold: meal.state === MEAL.hold ? meal.key : undefined, eaten: meal.state === MEAL.eaten ? meal.key : undefined, sign: meal.state === MEAL.hold ? { who: 'fish', what: 'ring' } : meal.state === MEAL.out ? { who: 'fish', what: 'cross' } : undefined },
          fed: meal.state === MEAL.eaten ? models.find(({ key }) => key === meal.key)?.title : done ? models.find(({ key }) => key === (second?.state === TEST_STATE.ok ? ownTasks.key : chosen.key))?.title : undefined,
          set: [
            h(ModelField, { key: 'default', t: w, label: w.label, off: models.length === 0, items, choose: feed.first, think: think.first, hook: 'data-fishball-guide-model', model: { key: chosen?.key ?? '', name: chosen?.name ?? w.none, effort, efforts } }),
            done ? h(ModelField, { key: 'tasks', t: w, label: w.tasks.label, off: tasks === undefined, choose: feed.second, think: think.second, hook: 'data-fishball-guide-task-model', model: { key: '', effort: '', efforts: [], ...tasks, name: tasks?.name ?? w.tasks.follow },
              items: [{ id: '', label: w.tasks.follow }, ...(tasks?.problem === 'gone' ? [{ id: tasks.key, label: tasks.name, disabled: true }] : []), ...items] }) : null,
          ],
        }
      }

      function Command({ t }) {
        const [copied, setCopied] = React.useState(false)
        const code = React.useRef(null)
        const copy = async () => {
          try { await navigator.clipboard.writeText(JOIN_COMMAND) } catch {
            // A page that is not on https or this computer has no clipboard: the text is selected, for the owner to copy.
            window.getSelection().selectAllChildren(code.current)
            return
          }
          setCopied(true)
          setTimeout(() => setCopied(false), COPIED_MS)
        }
        return h('div', { className: C.code }, h('code', { ref: code }, JOIN_COMMAND), h(Button, { tone: C.text, onClick: () => void copy() }, copied ? t.copied : t.copy))
      }
      function Existing({ t, agents, waiting }) {
        const { url, token } = useCell(agents)
        const field = (name, value, props) => h('label', { className: C.field }, h('span', null, t[name]),
          h('input', { className: FB.field, value, disabled: waiting, autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, 'data-fishball-guide-field': name, onChange: (event) => agents.type({ [name]: event.target.value }), ...props }))
        return h('ol', { className: C.how }, h('li', null, h('div', null, t.one, h(Command, { t }))), h('li', null, h('div', null, t.two)),
          h('li', null, h('div', null, t.three, h('div', { className: C.set }, field('token', token, { type: 'password', placeholder: 'dsht_…' }), field('url', url, { inputMode: 'url' })))))
      }

      function dshPage({ t, lang, agents, joining, local, localNow, linking, setLinking, go, grow }) {
        const w = t.dsh
        const { targets, state } = joining
        const { status, models, chosen, failed } = localNow
        const view = dshView({ local: localNow, targets, state, form: linking })
        const next = { label: t.next, press: () => go(PAGE.say) }
        const later = { label: t.later, press: () => go(PAGE.say) }
        const act = (name, label) => ({ label, press: () => void local.act(name), hook: 'data-fishball-guide-local-act-' + name })
        const other = { label: w.other, press: () => { agents.type({}); setLinking(true) }, hook: 'data-fishball-guide-join' }
        const back = { label: t.back, press: () => go(PAGE.model) }
        const lost = lostOne(targets)
        const building = { title: w.title, back, view }
        const joiningOne = { title: w.join.title, view }
        // Only where there is a local DSH is there something to go back to.
        const leave = status ? { label: w.join.cancel, press: () => { agents.stop(); setLinking(false) } } : later
        const form = h(Existing, { t: w.join, agents, waiting: view === DSH_VIEW.joining })
        const connect = { label: w.join.go, press: () => void agents.join().then((ok) => { if (ok) setLinking(false) }) }
        const begin = { [DSH_VIEW.install]: act('install', w.install), [DSH_VIEW.stopped]: act('start', w.start), [DSH_VIEW.failed]: act('start', w.retry) }
        const whole = { kid: KID.here, pieces: FULL }
        switch (view) {
          case DSH_VIEW.loading: return { ...building, name: view, lead: w.loading, main: { ...next, off: true }, scene: { kid: KID.here, pieces: 0 } }
          case DSH_VIEW.unread: return { ...building, name: view, lead: w.unread, said: SAID.bad, main: next, scene: { kid: KID.here, pieces: 0 } }
          case DSH_VIEW.install: return { ...building, name: view, lead: w.lead, side: other, main: begin[view], scene: { kid: KID.here, pieces: 0 } }
          case DSH_VIEW.working: return { ...building, name: view, lead: w.step[status.step] ?? w.working, side: act('stop', w.cancel), main: { ...next, off: true }, scene: { kid: KID.here, pieces: stepsDone(status), watches: true } }
          case DSH_VIEW.stopping: return { ...building, name: view, lead: w.stopping, main: { ...next, off: true }, scene: { kid: KID.here, pieces: stepsDone(status) } }
          case DSH_VIEW.stopped: case DSH_VIEW.failed: {
            const problem = view === DSH_VIEW.failed || status.problem === 'save' ? w.problem[status.problem] : undefined
            const side = problem && status.problem === 'port' ? act('move', w.move) : status.isUp && status.problem === 'token' ? act('open', w.open) : other
            return { ...building, name: view, lead: problem ?? w[view], said: problem || view === DSH_VIEW.failed ? SAID.bad : SAID.plain, side, main: begin[view], scene: { kid: KID.here, pieces: stepsDone(status), ...(view === DSH_VIEW.failed ? { sign: { who: 'kid', what: 'cross' } } : {}) } }
          }
          case DSH_VIEW.waiting: return { ...building, name: view, lead: w.waiting, main: next, scene: { kid: KID.here, pieces: FULL - 1, watches: true, sign: { who: 'kid', what: 'ring' } } }
          case DSH_VIEW.ready: {
            const { copying, missing, model } = status
            // With models to choose from, the choice stands right below.
            const need = copying ? undefined : model === 'none' && models.length > 0 ? missing && w.needs.plugins : w.needs[model] ?? (missing && w.needs.plugins)
            const said = failed ? { lead: w.unsaved, said: SAID.bad } : copying ? { lead: w.copying } : need ? { lead: need, said: SAID.bad } : { lead: w.ok, said: SAID.ok }
            const items = byProvider(models.map((one) => ({ ...one, group: one.group ?? agentsName(lang) })))
            return { ...building, name: view, ...said, side: need ? act('open', w.open) : undefined, main: next, scene: { ...whole, copied: !copying, watches: Boolean(copying) },
              set: models.length === 0 || copying ? undefined : h('label', { className: C.field }, h('span', null, w.model), h(Choice, { label: w.model, value: chosen, shown: models.find(({ key }) => key === chosen)?.name ?? w.none, items, onSelect: (key) => { grow(); void local.choose(key) }, 'data-fishball-guide-local-model': '' })) }
          }
          case DSH_VIEW.joining: {
            const scene = { ...whole, sign: { who: 'kid', what: 'ring' }, watches: true }
            // One that is connected again by itself has no form.
            if (state === '') return { ...joiningOne, back, name: 'form', lead: w.join.waiting, main: next, quiet: true, scene }
            return { ...joiningOne, name: 'form', lead: w.join.waiting, side: leave, main: { ...connect, off: true }, set: form, quiet: true, scene }
          }
          case DSH_VIEW.apart: return { ...joiningOne, back, name: view, lead: isUnproven(lost) ? w.join.unproven : w.join.apart, said: SAID.bad, side: isParent(lost) ? later : other, main: { label: w.retry, press: () => void agents.retry(lost.targetId) }, scene: { kid: KID.edge, pieces: FULL, sign: { who: 'kid', what: 'cross' } } }
          case DSH_VIEW.linked: return { ...joiningOne, back, name: view, lead: w.ok, said: SAID.ok, side: status ? begin[status.state === 'absent' ? DSH_VIEW.install : status.state] : undefined, main: next, scene: whole }
          default: {
            const refused = state !== ''
            return { ...joiningOne, back: status ? undefined : back, name: 'form', lead: refused ? w.join[state] : w.join.lead, said: refused ? SAID.bad : SAID.plain, side: leave, main: connect, set: form, quiet: refused, scene: { kid: KID.edge, pieces: FULL, ...(refused ? { sign: { who: 'kid', what: 'cross' } } : {}) } }
          }
        }
      }
      /** The small fish with all its pieces and its eye. */
      const FULL = SCENE.FISH.pieces.length + 1

      /** The message field, with the focus, so that a screen reader says the greeting with it. */
      function Say({ t, field, focus, text, setText, send, tips }) {
        const key = (event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send() } }
        React.useEffect(() => { if (focus) field.current?.focus({ preventScroll: true }) }, [])
        return h('div', null, h('textarea', { ref: field, className: cx(FB.field, C.say), value: text, placeholder: t.placeholder, 'aria-label': t.field, 'aria-describedby': `${ID.title} ${ID.lead}`, 'data-fishball-guide-say': '', onChange: (event) => setText(event.target.value), onKeyDown: key }),
          tips ? h('div', { className: C.tips }, t.tips.map((tip) => h(Button, { key: tip, onClick: () => { setText(tip); field.current?.focus() } }, tip))) : null)
      }
      function sayPage({ t, models: { ready, chosen }, text, setText, send, trouble, leave, go, field, kid }) {
        const w = t.say
        const back = { label: t.back, press: () => go(PAGE.dsh) }
        const enter = { label: w.enter, press: leave, hook: 'data-fishball-guide-skip' }
        const scene = { kid: kid ? KID.here : KID.away, pieces: kid ? FULL : 0 }
        if (ready && !chosen) return { name: 'unready', title: w.unready, lead: w.noModel, back, side: enter, main: { label: w.choose, press: () => go(PAGE.model) }, scene }
        // A focus would raise the keyboard of a phone over the page: there the greeting has it.
        const touched = window.matchMedia(TOUCH).matches
        return { name: 'say', title: w.title, lead: trouble ? w[trouble] : w.lead, said: trouble ? SAID.bad : SAID.plain, back, scene, quiet: !touched,
          side: trouble === 'unsent' ? { label: w.show, press: leave, hook: 'data-fishball-guide-unsent' } : enter, main: { label: w.send, off: !chosen || text.trim() === '', press: send },
          set: h(Say, { t: w, field, focus: !touched, text, setText, send, tips: trouble !== 'unsent' }) }
      }
      const pages = Object.freeze({ [PAGE.agents]: agentsPage, [PAGE.model]: modelPage, [PAGE.dsh]: dshPage, [PAGE.say]: sayPage })
      return Object.freeze({ GuideButton: Button, useCell, Foot, Scene, pages, joinedOf })
    }
    return { part }
  },
})
