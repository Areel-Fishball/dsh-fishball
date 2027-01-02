/** The guide's pages, drawn: Fishball's own external agents, the model, the DSH that does the work (installing the desktop app's local one, connecting an existing one, DSH-NTR in it) and the first message. A part of client.guide.js. */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-steps.js',
  factory(require) {
    const { Menu, IconChevronDownOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives')
    const STEP = Object.freeze({ connect: 0, model: 1, agents: 2, say: 3 })
    /** Our own neutral pictures; the agents' marks are client.guide-agents.js's. */
    const DSH = Object.freeze({ picture: 'M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7zM4.8 7.9L12 12l7.2-4.1M12 12v8.2', color: '#009579' })
    const AGENT = Object.freeze({ picture: 'M5 7l5 5-5 5M12.5 17.5H19', color: DSH.color, plugin: 'DSH-NTR' })
    const JOIN_COMMAND = 'dsh plugin --profile web add dsh-agent-connector'
    const COPIED_MS = 1600
    /** A device that is touched, whose keyboard comes up with the focus. */
    const TOUCH = '(pointer: coarse)'
    /** The one part of DSH the first step draws as it is: its Models page. */
    const MODELS = Object.freeze({ slot: 'settings.section.view', props: Object.freeze({ id: 'models', close() {} }) })

    function part({ React, h, WORDS, GUIDE_CSS: C, TARGET_STATE, isParent, isUnproven, createLocal, useAgentsLine, useOwnAgents, agentsName, CHOICE, middle, markOf, SHOWN }) {
      const cx = (...names) => names.filter(Boolean).join(' ')
      const Button = ({ tone, className, ...props }) => h('button', { type: 'button', className: cx(C.button, tone, className), ...props })
      const Head = ({ title, lead }) => {
        const heading = React.useRef(null)
        React.useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])
        return h(React.Fragment, null, h('h2', { ref: heading, tabIndex: -1 }, title), h('p', { className: C.lead }, lead))
      }
      const Icon = ({ color, path, image }) => image ? h('span', { className: cx(C.icon, C.mark), style: { backgroundImage: `url("${image}")` }, 'aria-hidden': 'true' }) : h('span', { className: C.icon, style: { background: color }, 'aria-hidden': 'true' },
        h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: path })))
      const Row = ({ icon, name, note, bad, end, acts, ...props }) => h('div', { className: C.row, ...props }, icon,
        h('div', null, h('span', { className: C.name }, name), note ? h('span', { className: cx(C.small, bad && C.bad), role: bad ? 'alert' : undefined }, note) : null), end ?? h('span'), acts ? h('div', { className: C.acts }, acts) : null)
      const useCell = (cell) => React.useSyncExternalStore(cell.subscribe, cell.get)
      /** A choice as DSH's Models page draws its own: a filled button that opens DSH's menu. `shown` is what is chosen; `items` are the menu's. */
      function Select({ label, value, shown, items, disabled, onSelect, ...props }) {
        const [open, setOpen] = React.useState(false)
        const id = React.useId()
        const close = () => setOpen(false)
        return h(Menu, {
          open: open && !disabled, onClose: close, items, selectedId: value, portal: true, autoFocus: true, align: 'end', minWidthFromAnchor: true,
          onSelect: (next) => { close(); if (next !== value) onSelect(next) },
          anchor: h('button', { type: 'button', className: C.pick, value, disabled, 'aria-label': label, 'aria-describedby': id, 'aria-haspopup': 'menu', 'aria-expanded': open && !disabled, onClick: () => setOpen(!open), ...props },
            h('span', { id }, shown), h(IconChevronDownOutlineRegular)),
        })
      }
      /** The models under the names of their providers. */
      const byProvider = (models) => models.flatMap(({ key, provider, group, name }, index) => [...(provider === models[index - 1]?.provider ? [] : [{ type: 'label', id: 'provider:' + provider, text: group }]), { id: key, label: name }])

      /** One use of a model: what it is for, the model and its effort. `off`: there is nothing to choose from yet; other props are the model button's. */
      const ModelCard = ({ t, label, about, off, items, model: { key, name, effort, efforts, problem }, choose, think, test, ...props }) => h('section', { className: C.pair, 'aria-label': label },
        h('div', { className: C.pairName }, h('span', null, label), h('span', { className: C.small }, about)),
        h(Select, { label, disabled: off, value: key, shown: name, items, onSelect: choose, ...props }),
        h(Select, { label: `${label}, ${t.effort}`, disabled: off || (efforts.length === 0 && problem !== 'effort'), value: effort, shown: efforts.find(({ id }) => id === effort)?.name ?? ((problem && effort) || t.standard), onSelect: think,
          items: [{ type: 'label', id: 'effort', text: t.effort }, { id: '', label: t.standard }, ...efforts.map(({ id, name: text }) => ({ id, label: text }))] }),
        problem ? h('p', { className: C.bad, role: 'alert' }, t.problem[problem]) : null, test)

      /** How the test message to one chosen model went: it runs by itself, and the button is there when it failed. */
      const TestLine = ({ t, result: { state, problem }, again }) => h('div', { className: C.test, 'data-fishball-guide-test': state },
        h('span', { className: cx(C.small, problem && C.bad), role: problem ? 'alert' : 'status' }, problem ? t.problem[problem] ?? t.problem.failed : t[state]),
        problem ? h(Button, { onClick: () => void again(), 'data-fishball-guide-test-again': '' }, t.again) : null)

      /** Every row whose connection stands becomes a friend of the fish once: `found(id)` is the row, `met` holds who it knows. */
      const befriend = (guide, ids, found, { picture, color }, imageOf) => {
        for (const id of ids) {
          const row = guide.met.has(id) ? undefined : found(id)
          if (row === undefined) continue
          guide.met.add(id)
          guide.fish.befriend(imageOf?.(id) ?? picture, color, middle(row.firstElementChild))
        }
      }

      /**
       * Before the model: the agents that Fishball itself can run on, in its own DSH. First the press that puts DSH-NTR there, then one line for
       * each agent that it could start. Which these are is DSH-NTR's answer; no agent is known by its name here.
       */
      function ConnectPage({ guide, lang }) {
        const t = WORDS[lang].connect
        const { state, line, bad, install, choices, connect } = useOwnAgents(React, lang)
        const body = React.useRef(null)
        React.useEffect(() => {
          const shown = choices ?? []
          const some = (...states) => shown.some((choice) => states.includes(choice.state))
          guide.own.set({ connected: some(CHOICE.connected), pending: some(CHOICE.connecting) })
          befriend(guide, shown.filter((choice) => choice.state === CHOICE.connected).map(({ agent }) => agent), (id) => [...body.current.querySelectorAll('[data-fishball-guide-agent]')].find((node) => node.dataset.fishballGuideAgent === id), AGENT, markOf)
        }, [choices])
        const row = ({ agent, name, state: now }) => {
          const wrong = now === CHOICE.signedOut || now === CHOICE.silent || now === CHOICE.unsupported
          const press = now === undefined ? t.press : now === CHOICE.signedOut || now === CHOICE.silent ? t.retry : undefined
          return h(Row, { key: agent, 'data-fishball-guide-agent': agent, 'data-fishball-guide-agent-state': now ?? '', icon: h(Icon, { path: AGENT.picture, color: AGENT.color, image: markOf(agent) }), name, note: t.state[now], bad: wrong,
            end: press === undefined ? null : h(Button, { onClick: () => void connect(agent), 'aria-label': `${press} ${name}`, 'data-fishball-guide-agent-connect': '' }, press) })
        }
        // Until the plugin is there: what it is, and who it brings.
        const unknown = line !== undefined && choices === undefined
        return h('div', { ref: body }, h(Head, unknown ? { ...t, lead: t.intro } : t),
          unknown ? h('div', { className: C.stack, role: 'img', 'aria-label': t.such, 'data-fishball-guide-such': '' }, SHOWN.map((id) => h(Icon, { key: id, image: markOf(id) }))) : null,
          line === undefined ? null : h(Row, { 'data-fishball-guide-own-agents': state, icon: h(Icon, { path: DSH.picture, color: DSH.color }), name: AGENT.plugin, note: line.text, bad: line.tone === bad,
            end: line.press === undefined ? null : h(Button, { onClick: () => void install(), 'data-fishball-guide-own-agents-install': '' }, line.press) }),
          choices?.map(row), choices?.length === 0 ? h('p', { className: C.small, 'data-fishball-guide-own-agents-none': '' }, t.none) : null)
      }

      function ModelPage({ guide, lang, renderFactorySlot, missing }) {
        const t = WORDS[lang].model
        const { models, chosen, effort, efforts, tasks, failed, ready } = useCell(guide.models)
        const { connected } = useCell(guide.own)
        const results = useCell(guide.tests)
        React.useEffect(() => guide.tests.watch(), [guide])
        const testOf = (key) => h(TestLine, { t: t.test, result: guide.tests.resultOf(results, key), again: guide.tests.again })
        return h(React.Fragment, null, h(Head, connected ? { ...t, lead: t.leadConnected } : t),
          h('div', { className: C.models }, renderFactorySlot(MODELS.slot, MODELS.props)),
          h(ModelCard, { t, label: t.chosen, about: t.about, off: models.length === 0, items: byProvider(models), model: { key: chosen?.key ?? '', name: chosen?.name ?? (!ready || models.length > 0 ? t.none : t.empty), effort, efforts }, test: chosen ? testOf(chosen.key) : null,
            choose: guide.models.choose, think: guide.models.think, 'data-fishball-guide-model': '' }),
          h(ModelCard, { t, label: t.tasks, about: t.tasksAbout, off: tasks === undefined || (models.length === 0 && tasks.key === ''), model: { key: '', effort: '', efforts: [], ...tasks, name: tasks === undefined ? t.none : tasks.name ?? t.follow },
            test: tasks?.key && tasks.problem !== 'gone' && tasks.key !== chosen?.key ? testOf(tasks.key) : null,
            items: [{ id: '', label: t.follow }, ...(tasks?.problem === 'gone' ? [{ id: tasks.key, label: tasks.name, disabled: true }] : []), ...byProvider(models)],
            choose: guide.models.chooseForTasks, think: guide.models.thinkForTasks, 'data-fishball-guide-task-model': '' }),
          failed || (missing && !chosen) ? h('p', { className: C.bad, role: 'alert' }, failed ? t.failed : t.missing) : null)
      }

      /** The desktop app's local DSH, which one press installs. What is written is what it does just now. */
      function LocalRow({ t, status, connected, act, canChoose }) {
        const { state, step, problem, model, targetId, isUp, copying, missing } = status
        const button = (name, label, tone) => h(Button, { key: name, tone, 'data-fishball-guide-local-act': name, onClick: () => void act(name) }, label)
        const running = state === 'running'
        const trouble = (state === 'failed' || state === 'stopped' && problem === 'save') && problem ? t.problem[problem] : !running ? undefined
          // With models to choose from, the choice stands right below.
          : (model === 'none' && canChoose ? undefined : t.model[model]) ?? (missing && t.missing)
        const end = { absent: ['install', t.install], stopped: ['start', t.start], failed: ['start', t.retry], working: ['stop', t.cancel, C.quiet] }[state]
        return h(Row, {
          'data-fishball-guide-local': state, 'data-fishball-guide-target': targetId, 'data-fishball-guide-state': state, icon: h(Icon, { path: DSH.picture, color: DSH.color }), name: t.name,
          note: trouble ?? (state === 'working' ? t.step[step] ?? t.state.working : running && !connected ? t.lost : copying ? t.copying : t.state[state]), bad: trouble !== undefined,
          end: end ? button(...end) : null, acts: state === 'failed' && problem === 'port' ? button('move', t.move) : running && trouble || isUp && problem === 'token' ? button('open', t.open) : null,
        })
      }

      /** Under the local DSH: the model that its sessions begin with. An external agent can be it, too. */
      function LocalModel({ lang, agents, models, chosen, failed, choose }) {
        const t = WORDS[lang].model
        const { model: label } = WORDS[lang].agents.local.default
        const shown = models.map((one) => ({ ...one, group: one.group ?? agents }))
        return h(Row, { 'data-fishball-guide-local-model': chosen, icon: h('span'), name: label, note: failed ? t.failed : undefined, bad: failed,
          acts: h(Select, { label, value: chosen, shown: shown.find(({ key }) => key === chosen)?.name ?? t.none, items: byProvider(shown), onSelect: choose }) })
      }

      /** Under a connected DSH: its external agents, and the button that puts DSH-NTR there. The step goes on without it. */
      function AgentsLine({ lang, targetId }) {
        const { name, state, text, tone, bad, press, install } = useAgentsLine(React, lang, targetId)
        return h(Row, { 'data-fishball-guide-agents': state, icon: h('span'), name, note: text, bad: tone === bad, end: press === undefined ? null : h(Button, { onClick: () => void install(), 'data-fishball-guide-agents-install': '' }, press) })
      }
      /** `phase`: with another one the line is read anew. */
      const agentsOf = (lang, target, phase = '') => (target?.state === TARGET_STATE.connected ? h(AgentsLine, { key: target.targetId + ':agents' + phase, lang, targetId: target.targetId }) : null)

      function AgentsPage({ guide, lang, openJoin }) {
        const t = WORDS[lang].agents
        const { targets } = useCell(guide.agents)
        const local = (guide.local ??= createLocal())
        const { status, models, chosen, failed } = useCell(local)
        const body = React.useRef(null)
        React.useEffect(() => guide.agents.watch(), [guide])
        React.useEffect(() => local.watch(), [local])
        // Every DSH that is connected becomes a friend once: one that is there already, and one that connects while the step is open.
        React.useEffect(() => {
          befriend(guide, (targets ?? []).filter(({ state }) => state === TARGET_STATE.connected).map(({ targetId }) => targetId), (id) => [...body.current.querySelectorAll('[data-fishball-guide-target]')].find((node) => node.dataset.fishballGuideTarget === id), DSH)
        }, [targets, status])
        const all = targets ?? []
        const mine = status && all.find(({ targetId }) => targetId === status.targetId)
        const shown = all.filter((target) => target !== mine)
        const some = all.some(({ state }) => state === TARGET_STATE.connected)
        // Inside the owner's DSH the instance connects that DSH by itself, so nothing is asked for here; more DSHs are added in the settings.
        const embedded = all.some(isParent)
        const again = (target) => target.state === TARGET_STATE.failed || isParent(target) && target.state === TARGET_STATE.notSet
        return h('div', { ref: body }, h(Head, t),
          targets === undefined ? h('p', { className: C.small }, t.loading) : targets === null ? h('p', { className: C.bad, role: 'alert' }, t.unread) : null,
          status ? h(LocalRow, { t: t.local, status, connected: mine?.state === TARGET_STATE.connected, act: local.act, canChoose: models.length > 0 }) : null,
          status ? agentsOf(lang, mine, status.copying ? ':copying' : '') : null,
          status?.state === 'running' && models.length > 0 ? h(LocalModel, { lang, agents: agentsName(lang), models, chosen, failed, choose: local.choose }) : null,
          shown.map((target) => h(React.Fragment, { key: target.targetId }, h(Row, {
            'data-fishball-guide-target': target.targetId, 'data-fishball-guide-state': target.state, icon: h(Icon, { path: DSH.picture, color: DSH.color }),
            name: target.name ?? (isParent(target) ? t.here : 'DSH'), note: isUnproven(target) ? WORDS[lang].join.unproven : t.state[target.state] ?? target.state, bad: target.state === TARGET_STATE.failed,
            end: again(target) ? h(Button, { onClick: () => void guide.agents.retry(target.targetId) }, t.retry) : null,
          }), agentsOf(lang, target))),
          !targets || embedded ? null : some ? h('div', { className: C.row }, h('span'), h(Button, { onClick: openJoin, 'data-fishball-guide-join': '', style: { justifySelf: 'start' } }, t.another))
            : h(Row, { icon: h(Icon, { path: DSH.picture, color: DSH.color }), name: 'DSH', note: t.row, acts: h(Button, { onClick: openJoin, 'data-fishball-guide-join': '' }, t.join) }))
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
        return h('div', { className: C.code }, h('code', { ref: code }, JOIN_COMMAND), h(Button, { onClick: () => void copy() }, copied ? t.copied : t.copy))
      }
      function JoinPage({ guide, lang }) {
        const t = WORDS[lang].join
        const { url, token, state } = useCell(guide.agents)
        const waiting = state === 'waiting'
        const line = React.useRef(null)
        React.useEffect(() => { if (state !== '') line.current?.scrollIntoView({ block: 'nearest' }) }, [state])
        const field = (name, value, props) => h('label', { className: C.field }, h('span', null, t[name]),
          h('input', { value, disabled: waiting, autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, 'data-fishball-guide-field': name, onChange: (event) => guide.agents.type({ [name]: event.target.value }), ...props }))
        return h(React.Fragment, null, h(Head, t),
          h('ol', { className: C.how }, h('li', null, t.one, h(Command, { t })), h('li', null, t.two),
            h('li', null, t.three, field('token', token, { type: 'password', placeholder: 'dsht_…' }), field('url', url, { inputMode: 'url' }))),
          h('p', { ref: line, className: cx(C.state, !waiting && C.bad), role: 'status', 'data-fishball-guide-says': state }, state === '' ? '' : t[state]))
      }

      const SendIcon = () => h('svg', { viewBox: '0 0 16 16', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': 'true' }, h('path', { d: 'M8 15V2M2 7.5l6-6 6 6' }))
      /**
       * The arrival, a page of its own look: the setup is behind the owner. `spot` is where the fish rests. The field is made like the main session's
       * composer, which the owner meets next, and has the focus, so that a screen reader says the greeting with it; where a focus would raise the
       * keyboard of a phone over the page, the greeting has it.
       */
      function SayPage({ guide, lang, text, setText, send, trouble, leave, back, choose, spot }) {
        const t = WORDS[lang].say
        const id = React.useId()
        const box = React.useRef(null)
        const heading = React.useRef(null)
        const { chosen, ready } = useCell(guide.models)
        const unready = ready && !chosen
        React.useEffect(() => { (box.current === null || window.matchMedia(TOUCH).matches ? heading : box).current?.focus({ preventScroll: true }) }, [unready])
        const key = (event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send() } }
        return h(React.Fragment, null,
          h(Button, { tone: C.quiet, className: C.back, 'data-fishball-guide-back': '', onClick: back }, h('span', { 'aria-hidden': 'true' }, '‹ '), WORDS[lang].back),
          h('div', { className: C.hello, 'data-fishball-guide-hello': unready ? 'unready' : '' }, h('div', { className: C.mid },
            h('div', { ref: spot, className: C.spot }),
            h('h2', { ref: heading, id: id + 'title', tabIndex: -1 }, unready ? t.unready : t.title), h('p', { id: id + 'lead', className: C.helloLead }, unready ? t.noModel : t.lead),
            unready ? h(Button, { tone: C.main, 'data-fishball-guide-next': '', onClick: choose }, t.choose) : [
              h('div', { key: 'ask', className: C.ask },
                h('textarea', { ref: box, className: C.say, rows: 2, value: text, placeholder: t.placeholder, 'aria-label': t.field, 'aria-describedby': `${id}title ${id}lead`, 'data-fishball-guide-say': '', onChange: (event) => setText(event.target.value), onKeyDown: key }),
                h('button', { type: 'button', className: C.send, 'aria-label': t.send, disabled: !chosen || text.trim() === '', 'data-fishball-guide-next': '', onClick: send }, h(SendIcon))),
              trouble ? h('p', { key: 'trouble', className: C.bad, role: 'alert' }, t[trouble]) : null,
              h('div', { key: 'tips', className: C.tips }, trouble === 'unsent' ? h(Button, { 'data-fishball-guide-unsent': '', onClick: leave }, t.show)
                : t.tips.map((tip) => h(Button, { key: tip, onClick: () => { setText(tip); box.current?.focus() } }, tip)))],
            h(Button, { tone: C.quiet, className: C.enter, 'data-fishball-guide-skip': '', onClick: leave }, t.enter))))
      }
      return Object.freeze({ STEP, GuideButton: Button, useCell, ConnectPage, ModelPage, AgentsPage, JoinPage, SayPage })
    }
    return { part }
  },
})
