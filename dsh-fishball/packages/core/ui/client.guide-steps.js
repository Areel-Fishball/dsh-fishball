/** The guide's pages, drawn: the model, connecting agents (installing the desktop app's local DSH, connecting an existing one), plugins, and the first message. A part of client.guide.js. */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-steps.js',
  factory(require) {
    const { Menu, Tooltip, IconChevronDownOutlineRegular, IconInfoOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives')
    const STEP = Object.freeze({ model: 0, agents: 1, plugins: 2, say: 3, count: 4 })
    /** Our own neutral pictures: names are written as text, and no vendor's logo is used. */
    const DSH = Object.freeze({ picture: 'M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7zM4.8 7.9L12 12l7.2-4.1M12 12v8.2', color: '#009579' })
    /** A coding agent of another maker: a prompt in a window, one colour each. */
    const AGENT = Object.freeze({ picture: 'M4 5.5h16v13H4zM7.5 9.5l3 2.5-3 2.5M12.5 15h4', colors: Object.freeze({ codex: '#3974ED', claude: '#D78017' }), color: '#8756CB' })
    const PIECES = Object.freeze(['#DE5946', '#D78017', '#009579', '#8756CB', '#579538', '#3974ED'])
    const JOIN_COMMAND = 'dsh plugin --profile web add dsh-agent-connector'
    const COPIED_MS = 1600
    /** The one part of DSH the first step draws as it is: its Models page. */
    const MODELS = Object.freeze({ slot: 'settings.section.view', props: Object.freeze({ id: 'models', close() {} }) })
    const TIP = Object.freeze({ side: 'bottom', maxWidth: 280 })

    function part({ React, h, WORDS, GUIDE_CSS: C, PIECE_PATH, PLUGIN_STATE: P, TARGET_STATE, isParent, isUnproven, createLocal, middle }) {
      const cx = (...names) => names.filter(Boolean).join(' ')
      const Button = ({ tone, className, ...props }) => h('button', { type: 'button', className: cx(C.button, tone, className), ...props })
      const Head = ({ title, lead }) => {
        const heading = React.useRef(null)
        React.useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])
        return h(React.Fragment, null, h('h2', { ref: heading, tabIndex: -1 }, title), h('p', { className: C.lead }, lead))
      }
      const Icon = ({ color, path, piece }) => h('span', { className: C.icon, style: piece ? undefined : { background: color }, 'data-piece': piece ? '' : undefined, 'aria-hidden': 'true' },
        h('svg', { viewBox: '0 0 24 24', ...(piece ? { fill: color } : { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' }) }, h('path', { d: path })))
      const Row = ({ icon, name, note, bad, end, acts, ...props }) => h('div', { className: C.row, ...props }, icon,
        h('div', null, h('span', { className: C.name }, name), note ? h('span', { className: cx(C.small, bad && C.bad), role: bad ? 'alert' : undefined }, note) : null), end ?? h('span'), acts ? h('div', { className: C.acts }, acts) : null)
      const useCell = (cell) => React.useSyncExternalStore(cell.subscribe, cell.get)
      /** An (i) that explains what it stands beside: on hover, on focus and on a tap. */
      const Info = ({ label, text }) => h(Tooltip, { label: text, openOnClick: true, portal: true, ...TIP }, h('button', { type: 'button', className: C.info, 'aria-label': label }, h(IconInfoOutlineRegular)))
      /** A choice as DSH's Models page above it draws its own: a filled button that opens DSH's menu. `shown` is what is chosen; `items` are the menu's. */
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

      function ModelPage({ guide, lang, renderFactorySlot, missing }) {
        const t = WORDS[lang].model
        const { models, chosen, effort, efforts, failed, ready } = useCell(guide.models)
        return h(React.Fragment, null, h(Head, t),
          h('div', { className: C.models }, renderFactorySlot(MODELS.slot, MODELS.props)),
          h('section', { className: C.pair, 'aria-label': t.chosen },
            h('div', { className: C.pairName }, h('span', null, t.chosen), h(Info, { label: t.chosen, text: t.about })),
            h(Select, { label: t.chosen, disabled: models.length === 0, value: chosen?.key ?? '', shown: chosen?.name ?? (!ready || models.length > 0 ? t.none : t.empty), items: byProvider(models), onSelect: guide.models.choose, 'data-fishball-guide-model': '' }),
            h(Select, { label: t.effort, disabled: efforts.length === 0, value: effort, shown: efforts.find(({ id }) => id === effort)?.name ?? t.standard, onSelect: guide.models.think,
              items: [{ type: 'label', id: 'effort', text: t.effort }, { id: '', label: t.standard }, ...efforts.map(({ id, name }) => ({ id, label: name }))] })),
          failed || (missing && !chosen) ? h('p', { className: C.bad, role: 'alert' }, failed ? t.failed : t.missing) : null)
      }

      /** The desktop app's local DSH, which one press installs. What is written is what it does just now. */
      function LocalRow({ t, status, connected, act }) {
        const { state, step, problem, model, targetId, isUp } = status
        const button = (name, label, tone) => h(Button, { key: name, tone, 'data-fishball-guide-local-act': name, onClick: () => void act(name) }, label)
        const running = state === 'running'
        const trouble = (state === 'failed' || state === 'stopped' && problem === 'save') && problem ? t.problem[problem] : running ? t.model[model] : undefined
        const end = { absent: ['install', t.install], stopped: ['start', t.start], failed: ['start', t.retry], working: ['stop', t.cancel, C.quiet] }[state]
        return h(Row, {
          'data-fishball-guide-local': state, 'data-fishball-guide-target': targetId, 'data-fishball-guide-state': state, icon: h(Icon, { path: DSH.picture, color: DSH.color }), name: t.name,
          note: trouble ?? (state === 'working' ? t.step[step] ?? t.state.working : running && !connected ? t.lost : t.state[state]), bad: trouble !== undefined,
          end: end ? button(...end) : null, acts: state === 'failed' && problem === 'port' ? button('move', t.move) : running && trouble || isUp && problem === 'token' ? button('open', t.open) : null,
        })
      }

      /** A coding agent that is installed on this computer. One press lets Fishball use it as it is; what it lacks is said, never set up here. */
      function EngineRow({ t, agent: { engine, name, enabled, ready, reason, version }, failed, use }) {
        const note = failed ? t.unsaved : !ready ? t.reason[reason] : enabled ? t.on : t.found
        return h(Row, {
          'data-fishball-guide-engine': engine, 'data-fishball-guide-state': enabled && ready ? 'on' : ready ? 'ready' : reason, icon: h(Icon, { path: AGENT.picture, color: AGENT.colors[engine] ?? AGENT.color }),
          name: version ? `${name} ${version}` : name, note, bad: failed, end: ready && !enabled ? h(Button, { 'aria-label': `${t.use} ${name}`, onClick: () => void use(engine) }, t.use) : null,
        })
      }

      function AgentsPage({ guide, lang, openJoin }) {
        const t = WORDS[lang].agents
        const { targets } = useCell(guide.agents)
        const local = (guide.local ??= createLocal())
        const { status } = useCell(local)
        const { found, failed } = useCell(guide.engines)
        const body = React.useRef(null)
        React.useEffect(() => guide.agents.watch(), [guide])
        React.useEffect(() => local.watch(), [local])
        React.useEffect(() => { void guide.engines.load() }, [guide])
        // Every DSH that is connected becomes a friend once: one that is there already, and one that connects while the step is open.
        React.useEffect(() => {
          for (const target of targets ?? []) {
            if (target.state !== TARGET_STATE.connected || guide.met.has(target.targetId)) continue
            const row = [...body.current.querySelectorAll('[data-fishball-guide-target]')].find((node) => node.dataset.fishballGuideTarget === target.targetId)
            if (row === undefined) continue
            guide.met.add(target.targetId)
            guide.fish.befriend(DSH.picture, DSH.color, middle(row.firstElementChild))
          }
          for (const { engine, enabled, ready } of found ?? []) {
            if (!enabled || !ready || guide.met.has(engine)) continue
            guide.met.add(engine)
            guide.fish.befriend(AGENT.picture, AGENT.colors[engine] ?? AGENT.color, middle(body.current.querySelector(`[data-fishball-guide-engine="${engine}"]`).firstElementChild))
          }
        }, [targets, status, found])
        const all = targets ?? []
        const mine = status && all.find(({ targetId }) => targetId === status.targetId)
        const shown = all.filter((target) => target !== mine)
        const some = all.some(({ state }) => state === TARGET_STATE.connected)
        // Inside the owner's DSH the instance connects that DSH by itself, so nothing is asked for here; more DSHs are added in the settings.
        const embedded = all.some(isParent)
        const again = (target) => target.state === TARGET_STATE.failed || isParent(target) && target.state === TARGET_STATE.notSet
        return h('div', { ref: body }, h(Head, t),
          targets === undefined ? h('p', { className: C.small }, t.loading) : targets === null ? h('p', { className: C.bad, role: 'alert' }, t.unread) : null,
          status ? h(LocalRow, { t: t.local, status, connected: mine?.state === TARGET_STATE.connected, act: local.act }) : null,
          found === undefined ? h('p', { className: C.small, role: 'status' }, t.engine.looking) : found === null ? h('p', { className: C.bad, role: 'alert' }, t.engine.unread) : null,
          (found ?? []).map((agent) => h(EngineRow, { key: agent.engine, t: t.engine, agent, failed: failed === agent.engine, use: guide.engines.use })),
          shown.map((target) => h(Row, {
            key: target.targetId, 'data-fishball-guide-target': target.targetId, 'data-fishball-guide-state': target.state, icon: h(Icon, { path: DSH.picture, color: DSH.color }),
            name: target.name ?? (isParent(target) ? t.here : 'DSH'), note: isUnproven(target) ? WORDS[lang].join.unproven : t.state[target.state] ?? target.state, bad: target.state === TARGET_STATE.failed,
            end: again(target) ? h(Button, { onClick: () => void guide.agents.retry(target.targetId) }, t.retry) : null,
          })),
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

      function PluginsPage({ guide, lang }) {
        const t = WORDS[lang].plugins
        const { items, unread } = useCell(guide.plugins)
        const [text, setText] = React.useState('')
        const color = (index) => PIECES[index % PIECES.length]
        const add = (event) => { event.preventDefault(); guide.plugins.add(text); setText('') }
        const noteOf = ({ name, state, why, builds }) => (state === P.bad ? t.failed(t.why[why]) : state === P.build ? t.build(builds.join(', ')) : state === P.restart ? t.restart : t.about[name])
        return h(React.Fragment, null, h(Head, t),
          unread ? h('p', { className: C.bad, role: 'alert' }, t.unread) : null,
          (items ?? []).map((item, index) => h(Row, {
            key: item.name, 'data-fishball-guide-plugin': item.name, 'data-fishball-guide-state': item.state ?? '', icon: h(Icon, { path: PIECE_PATH, color: color(index), piece: true }), name: item.name, note: noteOf(item), bad: item.state === P.bad,
            end: [P.done, P.restart].includes(item.state) ? h('span', { className: C.fine }, t.done)
              : item.state === P.build ? null
                : h(Button, { disabled: item.state === P.doing, 'aria-label': `${t.install} ${item.name}`, onClick: () => void guide.plugins.install(item.name) }, item.state === P.doing ? t.doing : item.state === P.bad ? t.retry : t.install),
            acts: item.state === P.build ? h(React.Fragment, null, h(Button, { onClick: () => guide.plugins.allow(item.name) }, t.allow), h(Button, { tone: C.quiet, onClick: () => guide.plugins.refuse(item.name) }, t.refuse)) : null,
          })),
          h('form', { className: C.add, onSubmit: add },
            h('input', { value: text, placeholder: t.placeholder, 'aria-label': t.placeholder, autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, 'data-fishball-guide-spec': '', onChange: (event) => setText(event.target.value) }),
            h(Button, { type: 'submit' }, t.install)))
      }

      function SayPage({ guide, lang, text, setText, send, trouble, leave }) {
        const t = WORDS[lang].say
        const box = React.useRef(null)
        const { chosen, ready } = useCell(guide.models)
        const key = (event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send() } }
        return h(React.Fragment, null, h(Head, t),
          h('textarea', { ref: box, className: C.say, value: text, placeholder: t.placeholder, 'aria-label': t.title, 'data-fishball-guide-say': '', onChange: (event) => setText(event.target.value), onKeyDown: key }),
          h('div', { className: C.tips }, t.tips.map((tip) => h(Button, { key: tip, onClick: () => { setText(tip); box.current?.focus() } }, tip))),
          ready && !chosen ? h('p', { className: C.bad, role: 'alert' }, t.noModel) : trouble ? h('p', { className: C.bad, role: 'alert' }, t[trouble]) : null,
          trouble === 'unsent' ? h('div', { className: C.tips }, h(Button, { 'data-fishball-guide-unsent': '', onClick: () => leave() }, t.show)) : null)
      }
      return Object.freeze({ STEP, GuideButton: Button, useCell, ModelPage, AgentsPage, JoinPage, PluginsPage, SayPage, pieceColor: (index) => PIECES[index % PIECES.length] })
    }
    return { part }
  },
})
