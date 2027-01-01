/**
 * The presets, browser half (`SEAM_PRESETS`; core's src/presets/, DESIGN §50.5): one DSH main panel (`PRESETS.panel`) with the
 * list of what applies to a Project, its own first and each level above it folded, and a page for each preset with its whole text.
 *
 * - The task board's Project page and Fishball's settings open it through the client service `PRESETS.client`; each shows its own count.
 * - Nothing is written here. `Edit in Chat` opens the conversation of the Project that holds the preset and says in its composer which one is
 *   meant, for the owner to go on; only a preset of the Project it was opened for can be deleted here, after one question.
 * - Its head, body and column measure what the work session reader's do (client.work-session.js), in a sheet of its own.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.presets.js',
  factory(require) {
    const React = require('react')
    const {
      Button, MarkdownText, Tooltip, closeTopModal, IconChevronDownOutlineRegular, IconChevronLeftOutlineRegular, IconChevronRightOutlineRegular, IconSearchOutlineRegular, IconTrashOutlineRegular,
    } = require('@deepseek-ai/dsh-client-ui-primitives')
    const h = React.createElement

    /** `route`, `projectId`, `client`, `changed` and `general` restate fishball-shared's `SEAM_PRESETS`, `page` and `home` fishball-page's service and its Everything row: a chunk imports no module. */
    const PRESETS = Object.freeze({
      name: 'fishball-ui: presets', slot: 'main', panel: 'fishball-presets', client: 'fishballPresets', route: 'api/fishball/presets', projectId: 'projectId', changed: 'fishball:presets',
      page: 'fishballPageView', everything: 'p_default', home: '[data-fishball-nav="fishball"]',
      dock: Object.freeze({ slot: 'conversation.input.dock', id: 'fishball-presets-input', order: 0 }), editor: '[data-composer-input]',
      reader: Object.freeze({ project: 'project', work: 'work' }), general: 'general',
      status: Object.freeze({ loading: 'loading', ready: 'ready', failed: 'failed' }),
      hook: Object.freeze({ root: 'data-fishball-presets', rule: 'data-fishball-preset', level: 'data-fishball-presets-level', filter: 'data-fishball-presets-filter', action: 'data-fishball-presets-action' }),
      action: Object.freeze({ back: 'back', edit: 'edit', remove: 'remove', confirm: 'confirm', cancel: 'cancel', retry: 'retry' }),
      icon: 16, smallIcon: 14,
      /** How long the conversation that is opened may take to have its composer, and how often that is looked for. */
      openMs: 3000, checkMs: 100,
    })
    const FILTERS = Object.freeze([null, PRESETS.reader.project, PRESETS.reader.work])
    const C = Object.freeze({
      id: 'fishball-presets-style', root: 'fb-presets', head: 'fb-presets-head', names: 'fb-presets-names', title: 'fb-presets-title', facts: 'fb-presets-facts', body: 'fb-presets-body', column: 'fb-presets-column',
      tools: 'fb-presets-tools', search: 'fb-presets-search', filters: 'fb-presets-filters', level: 'fb-presets-level', name: 'fb-presets-name', count: 'fb-presets-count',
      list: 'fb-presets-list', row: 'fb-presets-row', words: 'fb-presets-words', line: 'fb-presets-line', quiet: 'fb-presets-quiet', failed: 'fb-presets-failed',
    })
    const focus = 'outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px'
    const css = [
      `.${C.root}{--fb-presets-space-xs:2px;--fb-presets-space-s:4px;--fb-presets-space-m:8px;--fb-presets-space-l:12px;--fb-presets-space-xl:20px;--fb-presets-space-end:72px;display:flex;flex-direction:column;height:100%;min-height:0;min-width:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);animation:fb-presets-in .22s cubic-bezier(.2,.8,.2,1)}`,
      '@keyframes fb-presets-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
      `.${C.head}{display:flex;align-items:center;gap:var(--fb-presets-space-m);flex:none;min-height:56px;box-sizing:border-box;padding:var(--fb-presets-space-m) var(--fb-presets-space-xl) var(--fb-presets-space-m) var(--fb-presets-space-l);border-bottom:.5px solid var(--dsw-alias-border-l2)}`,
      `.${C.names},.${C.words}{flex:1;min-width:0;display:grid;gap:var(--fb-presets-space-xs)}`,
      `.${C.title}{margin:0;font:var(--dsw-font-s-strong-14);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:plaintext}`,
      `.${C.facts}{min-width:0;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`,
      `.${C.body}{flex:1;min-height:0;overflow-y:auto}`,
      `.${C.column}{box-sizing:border-box;width:100%;max-width:848px;margin:0 auto;padding:var(--fb-presets-space-xl) var(--fb-presets-space-xl) var(--fb-presets-space-end);display:flex;flex-direction:column;gap:var(--fb-presets-space-m)}`,
      `.${C.tools}{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fb-presets-space-m)}`,
      `.${C.search}{flex:1 1 240px;min-width:0;display:flex;align-items:center;gap:var(--fb-presets-space-m);box-sizing:border-box;height:32px;padding:0 var(--fb-presets-space-l);border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}`,
      `.${C.search} input{flex:1;min-width:0;border:0;outline:0;background:none;color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13)}`,
      `.${C.search}:focus-within{${focus}}`,
      `.${C.filters}{display:flex;gap:var(--fb-presets-space-s)}`,
      `.${C.level}{display:flex;align-items:center;gap:var(--fb-presets-space-s);min-width:0;margin:0;padding:var(--fb-presets-space-l) 0 var(--fb-presets-space-s);border:0;background:none;color:inherit;text-align:start}`,
      `button.${C.level},.${C.row}{cursor:pointer}`,
      `.${C.level} svg{flex:none;transition:transform var(--ds-transition-duration,.2s)}`,
      `.${C.name}{font:var(--dsw-font-s-strong-14);overflow-wrap:anywhere}`,
      `.${C.count},.${C.quiet}{font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-tertiary);white-space:nowrap}`,
      `.${C.list}{display:grid;margin:0;padding:0;list-style:none}`,
      `.${C.list}>li+li{border-top:.5px solid var(--dsw-alias-border-l2)}`,
      `.${C.row}{display:flex;align-items:center;gap:var(--fb-presets-space-l);width:100%;box-sizing:border-box;padding:var(--fb-presets-space-m);border:0;border-radius:var(--dsw-radius-sm);background:none;color:inherit;text-align:start}`,
      `@media (hover:hover){.${C.row}:hover{background:var(--dsw-alias-interactive-bg-hover)}}`,
      `:is(.${C.row},button.${C.level}):focus-visible{${focus}}`,
      `.${C.line}{font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}`,
      `.${C.failed}{display:flex;align-items:center;gap:var(--fb-presets-space-l);font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-secondary)}`,
      `@media (max-width:480px){.${C.column}{padding-inline:var(--fb-presets-space-l)}}`,
      `@media (prefers-reduced-motion:reduce){.${C.root}{animation:none}.${C.level} svg{transition:none}}`,
    ].join('')

    const TEXT = Object.freeze({
      en: Object.freeze({
        presets: 'Presets', back: 'Back', search: 'Search Titles and Text', count: (n) => `${n}`, from: (name) => `From ${name}`,
        filter: Object.freeze({ null: 'All', project: 'Project Sessions', work: 'Work Sessions' }),
        reader: Object.freeze({ project: 'Project sessions', work: 'Work sessions' }),
        facts: Object.freeze({ project: 'For project sessions', work: 'For work sessions' }),
        general: 'General', always: 'Always applies',
        changed: (date) => `changed ${date}`, joined: (parts) => parts.join(', '),
        none: 'No Presets', noHit: 'Not Found', loading: 'Loading…', failed: 'Loading Failed', retry: 'Retry', unreadable: (files) => `Unreadable: ${files}`,
        edit: 'Edit in Chat', remove: 'Delete', ask: (title) => `Delete “${title}”?`, cancel: 'Cancel', notRemoved: 'Deleting Failed', notOpened: 'Opening Failed',
        draft: (title, { name }, reader) => `Change the preset “${title}” (${name}, ${reader}): `,
      }),
      zh: Object.freeze({
        presets: '预设', back: '返回', search: '搜索标题和正文', count: (n) => `${n} 个`, from: (name) => `来自 ${name}`,
        filter: Object.freeze({ null: '全部', project: '项目会话', work: '工作会话' }),
        reader: Object.freeze({ project: '项目会话', work: '工作会话' }),
        facts: Object.freeze({ project: '给项目会话', work: '给工作会话' }),
        general: '通用', always: '始终生效',
        changed: (date) => `${date}改过`, joined: (parts) => parts.join('，'),
        none: '暂无预设', noHit: '没有找到', loading: '加载中……', failed: '加载失败', retry: '重试', unreadable: (files) => `无法读取：${files}`,
        edit: '去会话里修改', remove: '删除', ask: (title) => `删除「${title}」？`, cancel: '取消', notRemoved: '删除失败', notOpened: '打开失败',
        draft: (title, { name }, reader) => `修改预设「${title}」（${name}，${reader}）：`,
      }),
    })
    /** A general preset has no title or occasion of its own. */
    const isGeneral = ({ name }) => name === PRESETS.general
    const titleOf = (preset, t) => (isGeneral(preset) ? t.general : preset.title)
    const whenOf = (preset, t) => (isGeneral(preset) ? t.always : preset.when)

    /** What the panel shows: `{projectId, status, projects, presets, unreadable}` of the last reading, and the preset whose page is open. */
    function presetsStore() {
      const CLOSED = Object.freeze({ projectId: null, status: PRESETS.status.loading, projects: Object.freeze([]), presets: Object.freeze([]), unreadable: Object.freeze([]), shown: null })
      let state = CLOSED
      const listeners = new Set()
      const publish = (next) => { state = Object.freeze({ ...state, ...next }); for (const listener of [...listeners]) listener() }
      async function load() {
        const { projectId } = state
        publish({ status: state.projects.length > 0 ? state.status : PRESETS.status.loading })
        const url = new URL(PRESETS.route, document.baseURI)
        url.searchParams.set(PRESETS.projectId, projectId)
        let body
        try { body = await (await fetch(url, { credentials: 'same-origin', cache: 'no-store' })).json() } catch { body = undefined }
        // Closed, or opened for another Project, while this was on its way.
        if (state.projectId !== projectId) return
        publish(body?.ok === true ? { status: PRESETS.status.ready, projects: body.projects, presets: body.presets, unreadable: body.unreadable } : { status: PRESETS.status.failed })
      }
      return Object.freeze({
        get: () => state,
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
        open(projectId) { state = CLOSED; publish({ projectId }); void load() },
        close() { if (state !== CLOSED) { state = CLOSED; publish({}) } },
        show: (shown) => publish({ shown }),
        load,
      })
    }
    const keyOf = ({ projectId, reader, name }) => `${projectId}/${reader}/${name}`
    /** Whether `preset` is for the sessions `reader` names (null: any) and says `words`. */
    const shows = (preset, reader, words, t) => (reader === null || preset.reader === reader)
      && (words === '' || [titleOf(preset, t), whenOf(preset, t), preset.body, preset.name].some((text) => text.toLowerCase().includes(words)))

    function Row({ preset, t, onOpen }) {
      return h('li', null, h('button', { type: 'button', className: C.row, onClick: onOpen, [PRESETS.hook.rule]: keyOf(preset) },
        h('span', { className: C.words }, h('span', { className: C.name }, titleOf(preset, t)), h('span', { className: C.line }, whenOf(preset, t))),
        h('span', { className: C.quiet }, t.reader[preset.reader]),
        h(IconChevronRightOutlineRegular, { size: PRESETS.smallIcon, 'aria-hidden': true })))
    }

    /** One level: this Project's own stands open, one above it is folded until it is pressed, or while the list is searched. */
    function Level({ project, presets, own, searched, t, open: openPreset }) {
      const [pressed, setPressed] = React.useState(false)
      const open = own || pressed || searched
      const id = React.useId()
      const count = h('span', { className: C.count }, t.count(presets.length))
      const Chevron = open ? IconChevronDownOutlineRegular : IconChevronRightOutlineRegular
      return h('section', { [PRESETS.hook.level]: project.id },
        own ? h('h3', { className: C.level }, h('span', { className: C.name }, project.name), count)
          : h('button', { type: 'button', className: C.level, 'aria-expanded': open, 'aria-controls': id, disabled: searched, onClick: () => setPressed(!pressed) },
            h(Chevron, { size: PRESETS.smallIcon, 'aria-hidden': true }), h('span', { className: C.name }, t.from(project.name)), count),
        open ? h('ul', { id, className: C.list }, presets.map((preset) => h(Row, { key: keyOf(preset), preset, t, onOpen: () => openPreset(keyOf(preset)) }))) : null)
    }

    /** The search and the filter stay while a preset's page is open and when it is left: `asked` is the panel's. */
    function List({ state, asked, setAsked, store, t }) {
      const { words, reader } = asked
      const needle = words.trim().toLowerCase()
      const found = state.presets.filter((preset) => shows(preset, reader, needle, t))
      const levels = state.projects.map((project, index) => ({ project, own: index === 0, presets: found.filter(({ projectId }) => projectId === project.id) })).filter(({ presets }) => presets.length > 0)
      return h(React.Fragment, null,
        h('div', { className: C.tools },
          h('label', { className: C.search }, h(IconSearchOutlineRegular, { size: PRESETS.icon, 'aria-hidden': true }),
            h('input', { type: 'search', value: words, placeholder: t.search, 'aria-label': t.search, onChange: (event) => setAsked({ ...asked, words: event.target.value }) })),
          h('div', { className: C.filters, role: 'group' }, FILTERS.map((value) => h(Button, {
            key: String(value), type: 'button', size: 'sm', variant: value === reader ? 'outline' : 'ghost', 'aria-pressed': value === reader, [PRESETS.hook.filter]: String(value), onClick: () => setAsked({ ...asked, reader: value }),
          }, t.filter[value])))),
        state.unreadable.length === 0 ? null : h('p', { className: C.line, role: 'alert' }, t.unreadable(t.joined(state.unreadable))),
        levels.length === 0 ? h('p', { className: C.line, role: 'status' }, state.presets.length === 0 ? t.none : t.noHit)
          : levels.map(({ project, own, presets }) => h(Level, { key: project.id, project, presets, own, searched: needle !== '', t, open: store.show })))
    }

    function presetsPart(kit) {
      function apply(ctx) {
        const store = presetsStore()
        /** The composer of each conversation on the page, `{actions, holds}`, as the guide keeps it for its own. */
        const inputs = new Map()
        /** The panel that was open when this one was opened: Back goes there. */
        let before = null

        /** In every composer's dock; draws nothing. */
        function Input({ sessionId, inputActions, useInput }) {
          const holds = useInput(({ draft, attachmentIds }) => draft.trim() !== '' || attachmentIds.length > 0)
          React.useLayoutEffect(() => {
            const input = { actions: inputActions, holds }
            inputs.set(sessionId, input)
            return () => { if (inputs.get(sessionId) === input) inputs.delete(sessionId) }
          }, [sessionId, inputActions, holds])
          return null
        }

        /** Opens `project`'s conversation with `draft` in its composer, unless that holds something of the owner's; answers whether it opened. */
        async function edit(project, draft) {
          if (project.id === PRESETS.everything) document.querySelector(PRESETS.home)?.click()
          else if (await Promise.resolve(ctx.get(PRESETS.page)?.openProjectSession({ projectId: project.id, sessionId: project.sessionId, name: project.name })).catch(() => false) !== true) return false
          const until = Date.now() + PRESETS.openMs
          while (!inputs.has(project.sessionId)) {
            if (Date.now() > until) return false
            await new Promise((resolve) => setTimeout(resolve, PRESETS.checkMs))
          }
          const { actions, holds } = inputs.get(project.sessionId)
          if (!holds) actions.setDraft(draft)
          document.querySelector(PRESETS.editor)?.focus({ preventScroll: true })
          return true
        }

        function open({ projectId }) {
          const { activePanelId } = ctx.layout.panelInfo.getSnapshot()
          if (activePanelId !== PRESETS.panel) before = activePanelId ?? null
          // Fishball's settings may stand in DSH's own window over the page.
          closeTopModal(document)
          store.open(projectId)
          ctx.layout.selectPanel(PRESETS.panel)
        }

        /** What a preset's page offers: Edit in Chat, and for one of this level delete with its one question. A Project at rest offers neither. */
        function Actions({ preset, project, own, t }) {
          const [asking, setAsking] = React.useState(false)
          const [busy, setBusy] = React.useState(false)
          const [refused, setRefused] = React.useState(null)
          const button = (action, label, onClick, variant = 'outline') => h(Button, { type: 'button', size: 'sm', variant, disabled: busy, onClick, [PRESETS.hook.action]: action }, label)
          const remove = async () => {
            setBusy(true)
            const { body } = await kit.press(PRESETS.route, { projectId: preset.projectId, reader: preset.reader, remove: preset.name })
            setBusy(false)
            setAsking(false)
            if (body?.ok !== true) return setRefused(t.notRemoved)
            window.dispatchEvent(new CustomEvent(PRESETS.changed))
            store.show(null)
            void store.load()
          }
          const toChat = async () => { if (!await edit(project, t.draft(titleOf(preset, t), preset, t.reader[preset.reader]))) setRefused(t.notOpened) }
          if (project.archived) return null
          if (asking) return h(React.Fragment, null, h('span', { className: C.line, role: 'alert' }, t.ask(titleOf(preset, t))), button(PRESETS.action.cancel, t.cancel, () => setAsking(false)), button(PRESETS.action.confirm, t.remove, () => { void remove() }, 'primary'))
          return h(React.Fragment, null,
            refused === null ? null : h('span', { className: C.line, role: 'alert' }, refused),
            project.sessionId === null ? null : button(PRESETS.action.edit, t.edit, () => { void toChat() }, 'primary'),
            own ? h(Tooltip, { label: t.remove, side: 'bottom', portal: true }, h(Button, { type: 'button', size: 'sm', variant: 'ghost', className: kit.css.iconButton, 'aria-label': t.remove, onClick: () => { setRefused(null); setAsking(true) }, [PRESETS.hook.action]: PRESETS.action.remove }, h(IconTrashOutlineRegular, { size: PRESETS.icon }))) : null)
        }

        function Panel() {
          const lang = kit.useLang(ctx)
          const t = TEXT[lang]
          const state = React.useSyncExternalStore(store.subscribe, store.get)
          const [asked, setAsked] = React.useState({ words: '', reader: null })
          React.useEffect(() => { setAsked({ words: '', reader: null }) }, [state.projectId])
          if (state.projectId === null) return null
          const preset = state.presets.find((item) => keyOf(item) === state.shown)
          const project = state.projects.find(({ id }) => id === preset?.projectId)
          const title = preset === undefined ? t.presets : titleOf(preset, t)
          const changed = preset?.updatedAt == null ? [] : [t.changed(new Intl.DateTimeFormat(lang, { month: 'long', day: 'numeric' }).format(new Date(preset.updatedAt)))]
          const facts = preset === undefined ? state.projects[0]?.name : t.joined([t.facts[preset.reader], ...[preset.agent, preset.model, preset.effort].filter((choice) => choice !== undefined), ...changed])
          return h('section', { className: C.root, 'aria-label': title, [PRESETS.hook.root]: state.projectId },
            h('header', { className: C.head },
              h(Tooltip, { label: t.back, side: 'bottom', portal: true }, h(Button, { type: 'button', size: 'sm', variant: 'ghost', className: kit.css.iconButton, 'aria-label': t.back, [PRESETS.hook.action]: PRESETS.action.back,
                onClick: () => (preset === undefined ? ctx.layout.selectPanel(before) : store.show(null)) }, h(IconChevronLeftOutlineRegular, { size: PRESETS.icon }))),
              h('div', { className: C.names }, h('h2', { className: C.title, title }, title), h('div', { className: C.facts }, facts)),
              preset === undefined ? null : h(Actions, { key: state.shown, preset, project, own: preset.projectId === state.projectId, t })),
            h('div', { className: C.body, tabIndex: 0 }, h('div', { className: C.column },
              state.status === PRESETS.status.failed ? h('div', { className: C.failed, role: 'alert' }, t.failed, h(Button, { type: 'button', size: 'sm', variant: 'outline', onClick: () => { void store.load() }, [PRESETS.hook.action]: PRESETS.action.retry }, t.retry))
                : state.status === PRESETS.status.loading ? h('p', { className: C.line, role: 'status' }, t.loading)
                  : preset === undefined ? h(List, { state, asked, setAsked, store, t }) : h(MarkdownText, { text: preset.body, labels: { code: kit.blockLabels(lang) } }))))
        }

        ctx.effect(() => kit.mountStyle(C.id, css), PRESETS.name + ': styles')
        ctx.effect(() => ctx.slots.inject(PRESETS.slot, () => ctx.slots.register({ name: PRESETS.slot, key: PRESETS.panel }, Panel)), PRESETS.name + ': panel')
        ctx.effect(() => ctx.slots.inject(PRESETS.dock.slot, () => ctx.slots.register({ name: PRESETS.dock.slot, id: PRESETS.dock.id, order: PRESETS.dock.order, inject: (sessionId) => ({ sessionId }) }, Input)), PRESETS.name + ': input')
        ctx.effect(() => ctx.layout.panelInfo.subscribe(() => { if (ctx.layout.panelInfo.getSnapshot().activePanelId !== PRESETS.panel) store.close() }), PRESETS.name + ': leaving')
        ctx.provide(PRESETS.client, Object.freeze({ open }))
      }
      return Object.freeze({ name: PRESETS.name, inject: ['slots', 'layout', 'locale'], apply })
    }
    return { presetsPart }
  },
})
