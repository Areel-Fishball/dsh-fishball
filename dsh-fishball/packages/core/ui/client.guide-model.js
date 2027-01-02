/**
 * What the guide's steps do, without any drawing: the default model and connecting coding agents. Every
 * step uses what the settings pages use (DSH's model catalog and forms, core's target routes).
 * A part of client.guide.js.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-model.js',
  factory() {
    /**
     * `changed`: after these DSH's own model pickers read the catalog again (dsh-client-ui-model-selection service.ts). An edited model list of a
     * provider that is there already comes only as a changed setting; `llm/adapters-updated` comes for a provider that is added, renamed or removed.
     */
    const MODEL = Object.freeze({
      form: 'agent-default-model', agents: 'fishball-agents', settleMs: 600, retryMs: 3000, separator: '\n', own: 'fishball-core', tasks: 'taskModel',
      changed: Object.freeze(['llm/adapters-updated', 'llm/models-updated', 'settings/document-updated', 'credentials/record-updated', 'credentials/reference-updated']),
    })
    /** The test message to the chosen models (core's src/model/test.js MODEL_TEST). */
    const TEST = Object.freeze({ route: 'api/fishball/model/test', state: Object.freeze({ testing: 'testing', ok: 'ok', failed: 'failed' }), unasked: 'failed', pollMs: 1000 })
    /** What happens to a model that was chosen: it waits at the fish's mouth while the test message runs, at least `holdMs`, and then is eaten, or is out again. */
    const MEAL = Object.freeze({ state: Object.freeze({ none: '', hold: 'hold', eaten: 'eaten', out: 'out' }), holdMs: 900, eatenMs: 1950, outMs: 1900 })
    /** What the DSH page shows: the local DSH (`install` to `ready`), or one that is there already (`form` to `linked`). */
    const DSH_VIEW = Object.freeze({
      loading: 'loading', unread: 'unread', install: 'install', working: 'working', stopping: 'stopping', stopped: 'stopped', failed: 'failed', waiting: 'waiting', ready: 'ready',
      form: 'form', joining: 'joining', refused: 'refused', linked: 'linked', apart: 'apart',
    })
    /** Core's target routes and token references, as client.settings.js SHARED has them (a chunk can import no package module). */
    const TARGETS = Object.freeze({
      route: Object.freeze({ list: 'api/fishball/targets', add: 'api/fishball/targets/add', remove: 'api/fishball/targets/remove', retry: 'api/fishball/targets/retry' }),
      state: Object.freeze({ connected: 'connected', connecting: 'connecting', failed: 'failed', notSet: 'not-set' }), parent: 'parent',
      token: Object.freeze({ prefix: 'FISHBALL_TARGET_TOKEN_', separator: '__' }),
      refused: 'token-refused', incompatible: 'TARGET_INCOMPATIBLE', unproven: 'TARGET_UNPROVEN', endpoint: '/api/agent/mcp', scheme: 'http://',
      refusals: Object.freeze(['target-duplicate', 'target-invalid', 'target-insecure']),
    })
    /** The desktop app's local DSH: a plugin of that app has these routes (fishball-desktop docs/LOCAL-DSH.md). Without them there is none to offer. */
    const LOCAL = Object.freeze({ route: 'api/fishball-local-dsh', models: 'api/fishball-local-dsh/models', absent: 'absent', running: 'running', steps: Object.freeze(['prepare', 'start', 'pair', 'connect']), busy: Object.freeze(['working', 'stopping']), pollMs: 400 })
    /** A connection's state is asked for this often while the step is open. A failure seen at once is the one from before the token. */
    const JOIN = Object.freeze({ pollMs: 500, staleMs: 1500, giveUpMs: 20_000 })
    const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const read = async (path) => {
      try {
        const response = await fetch(new URL(path, document.baseURI), { credentials: 'same-origin', cache: 'no-store' })
        return response.ok ? await response.json() : null
      } catch { return null }
    }
    const remote = async (call) => { try { const answer = await call(); return answer?.ok === true ? answer.value ?? true : undefined } catch { return undefined } }

    // Copied from src/external-agents.js by scripts/client-stamps.mjs: edit it there.
    // #region external-agents
    /**
     * - `route`: core's owner-only routes (`SEAM_TARGETS.route`), page-relative; `state` / `problem`: the connector's words (K1 `AGENTS_STATE`, `AGENTS_PROBLEM`);
     * - `own`: the routes for Fishball's own DSH and the words that differ there;
     * - `pollMs`: how often a running installation is asked for;
     * - `words`: the line's texts. An agent's name is the remote DSH's own text and is drawn as text.
     */
    const EXTERNAL_AGENTS = Object.freeze({
      route: Object.freeze({ list: 'api/fishball/targets/agents', install: 'api/fishball/targets/agents/install' }),
      targetIdField: 'targetId',
      state: Object.freeze({ notInstalled: 'not-installed', installing: 'installing', off: 'off', ready: 'ready', untested: 'untested', unsupported: 'unsupported' }),
      /** How connecting one agent of `choices` stands (core's src/own-agents/constants.js CONNECT.state); without a state it is not added. */
      choice: Object.freeze({ missing: 'missing', connecting: 'connecting', connected: 'connected', signedOut: 'signed-out', silent: 'silent', unsupported: 'unsupported' }),
      problem: Object.freeze({ noPnpm: 'no-pnpm', network: 'network', restart: 'restart-required', failed: 'failed' }),
      /** A connector from before external agents lists no such tool. */
      oldConnector: 'unsupported-operation',
      tone: Object.freeze({ ok: 'ok', busy: 'busy', bad: 'bad', idle: 'idle' }),
      pollMs: 1500,
      words: Object.freeze({
        zh: Object.freeze({
          name: '外部智能体', loading: '加载中……', unread: '读取失败', oldConnector: '前往该 DSH 更新连接器',
          notInstalled: '未安装', noVersion: '不支持该 DSH 的版本', installing: '安装中……', off: '前往该 DSH 的「插件」启用 DSH-NTR', none: '前往该 DSH 的「设置 > NTR」添加智能体', unsupported: '不支持',
          untested: (names) => `${names} (beta)`, joiner: '、',
          problem: Object.freeze({ 'no-pnpm': '未找到 pnpm', network: '网络连接失败', 'restart-required': '重启该 DSH 后生效', failed: '安装失败' }),
          install: '安装 DSH-NTR', update: '更新 DSH-NTR',
        }),
        en: Object.freeze({
          name: 'External Agents', loading: 'Loading…', unread: 'Loading Failed', oldConnector: 'Update the connector on this DSH',
          notInstalled: 'Not Installed', noVersion: 'Not Supported on This DSH Version', installing: 'Installing…', off: 'Turn on DSH-NTR in this DSH\'s Plugins', none: 'Add agents in this DSH\'s Settings > NTR', unsupported: 'Not Supported',
          untested: (names) => `${names} (beta)`, joiner: ', ',
          problem: Object.freeze({ 'no-pnpm': 'pnpm Not Found', network: 'Network Error', 'restart-required': 'Restart this DSH to finish', failed: 'Installation Failed' }),
          install: 'Install DSH-NTR', update: 'Update DSH-NTR',
        }),
      }),
      own: Object.freeze({
        route: Object.freeze({ list: 'api/fishball/own-agents', install: 'api/fishball/own-agents/install', connect: 'api/fishball/own-agents/connect' }),
        words: Object.freeze({
          zh: Object.freeze({ noVersion: '不支持当前 DSH 版本', off: '前往「插件」启用 DSH-NTR', none: '前往「设置 > NTR」添加智能体', restart: '重启 DSH 后生效' }),
          en: Object.freeze({ noVersion: 'Not Supported on This DSH Version', off: 'Turn on DSH-NTR in Plugins', none: 'Add agents in Settings > NTR', restart: 'Restart DSH to finish' }),
        }),
      }),
    })
    /** The line's words in `lang`; `own`: for Fishball's own DSH. */
    function externalAgentsWords(lang, own) {
      const t = EXTERNAL_AGENTS.words[lang]
      if (!own) return t
      const { restart, ...words } = EXTERNAL_AGENTS.own.words[lang]
      return Object.freeze({ ...t, ...words, problem: Object.freeze({ ...t.problem, [EXTERNAL_AGENTS.problem.restart]: restart }) })
    }
    /**
     * What the line says of an `agents_list` answer: `{text, tone, press?}`. `answer` is undefined while there is none yet and null when it could not be read;
     * `press` is the button's label, there only when the connector offers a version that was tested with its DSH.
     */
    function externalAgentsLine(t, answer) {
      const { state: S, problem: P, tone: T } = EXTERNAL_AGENTS
      const line = (text, tone = T.idle) => Object.freeze({ text, tone })
      if (answer === undefined) return line(t.loading, T.busy)
      if (answer?.ok !== true) return answer?.code === EXTERNAL_AGENTS.oldConnector ? line(t.oldConnector) : line(t.unread, T.bad)
      const { state, problem, offered, version, agents } = answer
      const press = offered === undefined ? undefined : version === undefined ? t.install : t.update
      const names = () => (Array.isArray(agents) ? agents : []).map(({ name }) => name).join(t.joiner)
      const said = state === S.installing ? line(t.installing, T.busy)
        : Object.hasOwn(t.problem, problem ?? '') ? line(t.problem[problem], problem === P.restart ? T.idle : T.bad)
          : state === S.notInstalled ? line(press === undefined ? t.noVersion : t.notInstalled)
            : state === S.off ? line(t.off)
              : state === S.ready || state === S.untested ? (names() === '' ? line(t.none) : line(state === S.ready ? names() : t.untested(names()), T.ok))
                : line(t.unsupported, T.bad)
      return press === undefined ? said : Object.freeze({ ...said, press })
    }
    /** Whether an answer is of something that goes on, and has to be asked for again. */
    const isBusy = (answer) => answer?.state === EXTERNAL_AGENTS.state.installing || answer?.choices?.some(({ state }) => state === EXTERNAL_AGENTS.choice.connecting) === true
    /**
     * The line's data for one connected DSH: `[answer, install, connect]`, read on mount, when the page gets the focus (the owner comes back from that DSH) and again
     * while an installation runs or an agent of Fishball's own DSH is being connected (`connect(agent)`, only with that DSH's `route`; `own`, `{name, command}`, in place of an agent's id is one the owner sets up). `post(path, body)` answers the route's JSON, or undefined; `route`: the two paths. Nothing settles after unmount.
     */
    function useExternalAgents(React, post, targetId, route = EXTERNAL_AGENTS.route) {
      const [answer, setAnswer] = React.useState(undefined)
      const turn = React.useRef(0)
      const ask = React.useCallback(async (path, more) => {
        const mine = ++turn.current
        const next = await post(path, { [EXTERNAL_AGENTS.targetIdField]: targetId, ...more })
        if (mine !== turn.current) return
        // The DSH takes the plugin in while it runs, so a read may fail in the middle of an installation: it is asked again. So is it when connecting an agent fails to answer.
        setAnswer((now) => (next?.ok !== true && path !== route.install && isBusy(now) ? { ...now } : next ?? null))
      }, [targetId])
      const read = React.useCallback(() => ask(route.list), [ask])
      React.useEffect(() => {
        void read()
        window.addEventListener('focus', read)
        return () => { ++turn.current; window.removeEventListener('focus', read) }
      }, [read])
      React.useEffect(() => {
        if (!isBusy(answer)) return undefined
        const id = setTimeout(read, EXTERNAL_AGENTS.pollMs)
        return () => clearTimeout(id)
      }, [answer, read])
      const install = React.useCallback(() => {
        setAnswer((now) => ({ ...now, state: EXTERNAL_AGENTS.state.installing, offered: undefined, problem: undefined }))
        return ask(route.install)
      }, [ask])
      const connect = React.useCallback((agent, own) => {
        const { connecting: state } = EXTERNAL_AGENTS.choice
        setAnswer((now) => ({ ...now, choices: own === undefined ? now.choices.map((one) => (one.agent === agent ? { ...one, state } : one)) : [...now.choices.filter((one) => one.own !== true || one.state === EXTERNAL_AGENTS.choice.connected).map((one) => ({ ...one, own: undefined })), { agent: '', name: own.name, state, own: true }] }))
        return ask(route.connect, own === undefined ? { agent } : { own })
      }, [ask])
      return [answer, install, connect]
    }
    // #endregion external-agents

    /** A value with listeners, for `useSyncExternalStore`. */
    function cell(value) {
      const listeners = new Set()
      return Object.freeze({
        get: () => value,
        set(next) { value = Object.freeze({ ...value, ...next }); for (const listener of [...listeners]) listener() },
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
      })
    }

    function part({ press, MAIN }) {
      /**
       * The models there are, the default one, and the one of the task sessions (core's `taskModel`, as Settings > General saves it):
       * `{ready, models, provided, chosen, effort, efforts, tasks, failed}`. `provided`: some are a provider's own, not an external agent's. `tasks` is undefined while core's settings are not read, else `{key, name, effort,
       * efforts, problem}`: without a key task sessions follow the default model; `problem` says why the saved choice cannot be used as it is.
       */
      function createModels(ctx) {
        const form = ctx.configForms.get(MODEL.form)
        const own = ctx.configForms.get(MODEL.own)
        const store = cell({ ready: false, models: [], provided: false, chosen: undefined, effort: '', efforts: [], tasks: undefined, failed: false })
        const entry = (group, model) => Object.freeze({ key: group.id + MODEL.separator + model.id, provider: group.id, id: model.id, group: group.name, title: model.name, name: `${model.name} · ${group.name}`, efforts: model.reasoning?.efforts ?? [] })
        const tasksOf = (settings, models) => {
          if (settings === undefined) return undefined
          const { provider, model, reasoningEffort: effort = '' } = settings[MODEL.tasks] ?? {}
          if (!provider || !model) return Object.freeze({ key: '', effort: '', efforts: [] })
          const key = provider + MODEL.separator + model
          const known = models.find((one) => one.key === key)
          const efforts = known?.efforts ?? []
          return Object.freeze({ key, name: known?.name ?? `${model} · ${provider}`, effort, efforts, problem: !known ? 'gone' : effort && !efforts.some(({ id }) => id === effort) ? 'effort' : undefined })
        }
        let catalog
        let asked = 0
        /** The latest read that has answered: an older one that comes in after it holds an older list. */
        let shown = 0
        const show = () => {
          const saved = form.getSnapshot().value
          if (catalog === undefined || saved === undefined) return
          const models = catalog.groups.flatMap((group) => group.models.map((model) => entry(group, model)))
          // A provider that cannot be asked just now lists no models. The one that is chosen there stays chosen.
          const silent = saved.model ? (catalog.failures ?? []).find(({ id }) => id === saved.provider) : undefined
          if (silent !== undefined) models.push(entry(silent, { id: saved.model, name: saved.model }))
          const chosen = models.find(({ provider, id }) => provider === saved.provider && id === saved.model)
          store.set({ ready: true, models, provided: models.some(({ provider }) => provider !== MODEL.agents), chosen, effort: saved.reasoningEffort ?? '', efforts: chosen?.efforts ?? [], tasks: tasksOf(own.getSnapshot().value, models) })
        }
        const load = async () => {
          const mine = ++asked
          const answer = await remote(() => ctx.remote.models.catalog())
          if (answer !== undefined && mine > shown) { catalog = answer; shown = mine }
          show()
        }
        const save = async (values, target = form, base = []) => {
          const operations = Object.entries(values).map(([key, value]) => (value === undefined ? { kind: 'unset', op: 'unset', path: [...base, key] } : { kind: 'set', op: 'set', path: [...base, key], value }))
          let saved = false
          try { saved = Boolean(await target.mutate(operations)) } catch { /* shown as not saved */ }
          store.set({ failed: !saved })
        }
        return Object.freeze({
          ...store,
          start() {
            let again
            const reload = () => { void load(); clearTimeout(again); again = setTimeout(load, MODEL.settleMs) }
            void load()
            const leave = [form.subscribe(() => show()), own.subscribe(() => show()), ...MODEL.changed.map((event) => ctx.remote.$on(event, reload)), () => clearTimeout(again)]
            return () => { for (const off of leave) off?.() }
          },
          /** While the guide is open: a list that could not be read at the start is asked for until it is there. */
          watch() {
            if (catalog !== undefined) return undefined
            const ask = () => { if (catalog === undefined) void load(); else clearInterval(id) }
            const id = setInterval(ask, MODEL.retryMs)
            ask()
            return () => clearInterval(id)
          },
          choose(key) { const model = store.get().models.find((one) => one.key === key); return model ? save({ provider: model.provider, model: model.id, reasoningEffort: undefined }) : undefined },
          think: (effort) => void save({ reasoningEffort: effort || undefined }),
          /** For task sessions; no key follows the default model again. An effort the new model has too stays. */
          chooseForTasks(key) {
            const { models, tasks } = store.get()
            const model = models.find((one) => one.key === key)
            return model || key === '' ? save({ provider: model?.provider, model: model?.id, reasoningEffort: model?.efforts.find(({ id }) => id === tasks?.effort)?.id }, own, [MODEL.tasks]) : undefined
          },
          thinkForTasks: (effort) => void save({ reasoningEffort: effort || undefined }, own, [MODEL.tasks]),
        })
      }

      /**
       * Whether the chosen models answer: `{results}`, a model's key → `{state, problem}`. Core asks each of them once and keeps the answer, so this
       * only says which ones are chosen and reads how they stand; nothing here starts a second test. A model without a result is about to be asked.
       */
      function createTests(ctx, models) {
        const store = cell({ results: {} })
        /** The default model and the one of the task sessions, where that is another one that there is. */
        const wanted = () => {
          const { chosen, effort, tasks } = models.get()
          const own = tasks?.key && tasks.problem !== 'gone' && tasks.key !== chosen?.key ? [[tasks.key, tasks.effort]] : []
          return [...(chosen ? [[chosen.key, effort]] : []), ...own].map(([key, reasoningEffort]) => {
            const [provider, model] = key.split(MODEL.separator)
            return { provider, model, ...(reasoningEffort ? { reasoningEffort } : {}) }
          })
        }
        const keyOf = ({ provider, model }) => provider + MODEL.separator + model
        let turn = 0
        let timer
        async function look(again = false) {
          const mine = ++turn
          clearTimeout(timer)
          const asked = wanted()
          if (asked.length === 0) return
          const answer = (await press(TEST.route, { models: asked, again }))?.body
          if (mine !== turn) return
          const { results } = store.get()
          const read = answer?.ok === true ? answer.models.map(({ state, problem, ...one }) => [keyOf(one), { state, problem }])
            // A test that runs goes on without this read, so it is read again.
            : asked.map((one) => [keyOf(one), results[keyOf(one)]?.state === TEST.state.testing ? results[keyOf(one)] : { state: TEST.state.failed, problem: TEST.unasked }])
          store.set({ results: Object.freeze(Object.fromEntries(read)) })
          if (read.some(([, { state }]) => state === TEST.state.testing)) timer = setTimeout(look, TEST.pollMs)
        }
        const resultOf = ({ results }, key) => results[key] ?? { state: TEST.state.testing }
        return Object.freeze({
          ...store, resultOf, look,
          /** Whether every chosen model has answered. */
          passed: (now) => wanted().every((one) => resultOf(now, keyOf(one)).state === TEST.state.ok),
          /** The owner wants a failed one asked again. */
          again() {
            store.set({ results: Object.freeze(Object.fromEntries(Object.entries(store.get().results).filter(([, { state }]) => state === TEST.state.ok))) })
            return look(true)
          },
          /** While the model step is open. What failed before is asked again: the owner may have come back from putting it right. */
          watch() {
            let shown = JSON.stringify(wanted().map(keyOf))
            let settled
            void look(true)
            const follow = () => { const now = JSON.stringify(wanted().map(keyOf)); if (now !== shown) { shown = now; void look() } }
            // Another key or address makes core forget its answer.
            const changed = () => { clearTimeout(settled); settled = setTimeout(look, MODEL.settleMs) }
            const leave = [models.subscribe(follow), ...MODEL.changed.map((event) => ctx.remote.$on(event, changed))]
            return () => { turn += 1; clearTimeout(timer); clearTimeout(settled); for (const off of leave) off?.() }
          },
        })
      }

      /** The model at the fish's mouth, `{key, state}`. `hold(key)` begins with one, `answer(ok)` is how its test went, `stop()` lets go of it. */
      function createMeal() {
        const store = cell({ key: '', state: MEAL.state.none })
        let since = 0
        let timer
        const after = (ms, then) => { clearTimeout(timer); timer = setTimeout(then, ms) }
        const stop = () => { clearTimeout(timer); timer = undefined; store.set({ key: '', state: MEAL.state.none }) }
        return Object.freeze({
          ...store, stop,
          hold(key) { clearTimeout(timer); timer = undefined; since = Date.now(); store.set({ key, state: MEAL.state.hold }) },
          answer(ok) {
            if (store.get().state !== MEAL.state.hold || timer !== undefined) return
            after(Math.max(0, since + MEAL.holdMs - Date.now()), () => { store.set({ state: ok ? MEAL.state.eaten : MEAL.state.out }); after(ok ? MEAL.eatenMs : MEAL.outMs, stop) })
          },
        })
      }

      const isParent = (target) => target.kind === TARGETS.parent
      /** It did not prove that it is the owner's DSH; most often its connector is too old for that. */
      const isConnected = (target) => target?.state === TARGETS.state.connected
      /** The DSH that is not reached: the one this Fishball lives in, or one that was connected before. */
      const lostOne = (targets) => targets?.find(isParent) ?? targets?.find(({ state }) => state === TARGETS.state.failed || state === TARGETS.state.connecting)
      const isUnproven = (target) => target.state === TARGETS.state.failed && target.link?.code === TARGETS.unproven
      const tokenRef = ({ targetId, endpointEpoch }) => (TARGETS.token.prefix + targetId + TARGETS.token.separator + endpointEpoch).replaceAll('-', '_')
      /** The connector's address from a DSH's web address: its page's address, an optional sign-in part left out. */
      function endpointOf(text) {
        const written = text.trim()
        let url
        try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(written) ? written : TARGETS.scheme + written) } catch { return written }
        const path = url.pathname.replace(/\/+$/, '')
        return url.origin + (path.endsWith(TARGETS.endpoint) ? path : path + TARGETS.endpoint)
      }

      /** The connected DSHs and the page that connects one: `{targets, url, token, state}`; `state` is '' | 'waiting' | a reason. */
      function createAgents(ctx) {
        const store = cell({ targets: undefined, url: TARGETS.scheme + '127.0.0.1:5173', token: '', state: '' })
        let attempt = 0
        /** The attempt that runs, until it has taken its own target away: DSH refuses the same address twice. */
        let running = Promise.resolve()
        const list = async () => {
          const answer = await read(TARGETS.route.list)
          const targets = Array.isArray(answer?.targets) ? answer.targets : null
          if (JSON.stringify(targets) !== JSON.stringify(store.get().targets)) store.set({ targets })
          return targets ?? []
        }
        const remove = (targetId) => press(TARGETS.route.remove, { targetId, confirmed: true })
        /** Connects with what is typed; true once that DSH answers. What did not connect is taken away again. */
        async function join() {
          const { url, token } = store.get()
          const mine = ++attempt
          if (url.trim() === '' || token.trim() === '') { store.set({ state: 'empty' }); return false }
          store.set({ state: 'waiting' })
          const before = running
          const mineRuns = before.then(() => (mine === attempt ? connect(mine, url, token) : false))
          running = mineRuns.catch(() => {})
          return mineRuns
        }
        async function connect(mine, url, token) {
          const added = await press(TARGETS.route.add, { url: endpointOf(url) })
          if (added.body?.ok !== true) {
            if (mine === attempt) store.set({ state: TARGETS.refusals.includes(added.body?.code) ? added.body.code : 'failed' })
            return false
          }
          const { targetId } = added.body
          const stopped = () => mine !== attempt
          const find = async () => (await list()).find((target) => target.targetId === targetId)
          let reason = 'failed'
          const target = await find()
          if (target !== undefined && !stopped() && await remote(() => ctx.remote.credentials.set(tokenRef(target), token.trim())) !== undefined && !stopped()) {
            reason = 'unreachable'
            await press(TARGETS.route.retry, { targetId })
            const began = Date.now()
            while (!stopped() && Date.now() - began < JOIN.giveUpMs) {
              const now = await find()
              if (now === undefined || stopped()) break
              if (now.state === TARGETS.state.connected) { store.set({ state: '', token: '' }); return true }
              if (now.state === TARGETS.state.failed && Date.now() - began > JOIN.staleMs) {
                reason = now.link?.state === TARGETS.refused ? 'refused' : now.link?.code === TARGETS.incompatible ? 'incompatible' : isUnproven(now) ? 'unproven' : reason
                break
              }
              await later(JOIN.pollMs)
            }
          }
          await remove(targetId)
          await list()
          if (!stopped()) store.set({ state: reason })
          return false
        }
        return Object.freeze({
          ...store, join, list,
          type: (values) => store.set({ ...values, state: '' }),
          /** Stops waiting; the attempt takes its own target away. */
          stop() { attempt += 1; store.set({ state: '' }) },
          retry: (targetId) => press(TARGETS.route.retry, { targetId }).then(list),
          watch() { void list(); const id = setInterval(list, JOIN.pollMs * 2); return () => clearInterval(id) },
        })
      }

      /**
       * The local DSH: `{known, status, models, chosen, failed}`. `status` is what its route answers; undefined while it is not `known`, and where there is none. `models` are
       * those that can be its default model, external agents too, and `chosen` is that one's key.
       */
      function createLocal() {
        const store = cell({ known: false, status: undefined, models: [], chosen: '', failed: false })
        const keyOf = ({ provider, model }) => provider + MODEL.separator + model
        const show = ({ options, chosen }) => store.set({ models: options.map((one) => Object.freeze({ ...one, key: keyOf(one) })), chosen: chosen === undefined ? '' : keyOf(chosen) })
        /** For which state of the local DSH its models were read: another model, or plugins that are there now, may change them. */
        let seen
        const load = async () => {
          const answer = await read(LOCAL.route)
          if (!store.get().known) store.set({ known: true })
          // An answer that fails once does not take it away.
          if (typeof answer?.state !== 'string') return
          if (JSON.stringify(answer) !== JSON.stringify(store.get().status)) store.set({ status: Object.freeze(answer) })
          const now = answer.state === LOCAL.running ? JSON.stringify([answer.model, answer.copying]) : undefined
          if (now === undefined || now === seen) return
          const { chosen } = store.get()
          const models = await read(LOCAL.models)
          // What was chosen meanwhile is newer.
          if (models?.ok === true && store.get().chosen === chosen) { seen = now; show(models) }
        }
        /** The next read of the open step. A press asks for one at once. */
        let ask
        return Object.freeze({
          ...store,
          /** `open` answers with the address that logs in to its page, for a window of its own. */
          act: (name) => press(`${LOCAL.route}/${name}`, {}).then((answer) => {
            if (name === 'open' && typeof answer?.body?.url === 'string') window.open(answer.body.url, '_blank', 'noopener')
            return ask?.()
          }),
          async choose(key) {
            const { provider, model } = store.get().models.find((one) => one.key === key)
            const { body } = await press(LOCAL.models, { provider, model }) ?? {}
            store.set({ failed: body?.ok !== true })
            if (body?.ok === true) show(body)
            return ask?.()
          },
          watch() {
            let open = true
            let id
            let turn = 0
            const mine = async () => {
              clearTimeout(id)
              const now = ++turn
              await load()
              if (open && now === turn) id = setTimeout(mine, LOCAL.busy.includes(store.get().status?.state) ? LOCAL.pollMs : JOIN.pollMs * 2)
            }
            /** The owner comes back from its page, where they may have added a provider or an agent. */
            const back = () => { seen = undefined; void mine() }
            ask = mine
            void mine()
            window.addEventListener('focus', back)
            return () => { open = false; clearTimeout(id); window.removeEventListener('focus', back); if (ask === mine) ask = undefined }
          },
        })
      }

      /**
       * What the DSH page shows, one of DSH_VIEW. `local`: createLocal's; `targets` and `state`: createAgents'; `form`: the owner asked for the form.
       * A DSH that works wins over one that does not, and the one the owner is busy with over both.
       */
      function dshView({ local: { known, status }, targets, state, form }) {
        const all = targets ?? []
        const mine = status && all.find(({ targetId }) => targetId === status.targetId)
        if (state === 'waiting') return DSH_VIEW.joining
        if (form) return state === '' ? DSH_VIEW.form : DSH_VIEW.refused
        if (status?.state === LOCAL.running) return isConnected(mine) ? DSH_VIEW.ready : DSH_VIEW.waiting
        if (LOCAL.busy.includes(status?.state)) return status.state
        if (all.some((target) => target !== mine && isConnected(target))) return DSH_VIEW.linked
        if (status !== undefined) return status.state === LOCAL.absent ? DSH_VIEW.install : status.state
        const lost = lostOne(all)
        if (lost && state === '') return lost.state === TARGETS.state.connecting ? DSH_VIEW.joining : DSH_VIEW.apart
        return !known || targets === undefined ? DSH_VIEW.loading : targets === null ? DSH_VIEW.unread : DSH_VIEW.form
      }
      /** How many of its steps the installation of the local DSH is through; it begins with none, and a step that is not known counts as the first. */
      const stepsDone = ({ step }) => Math.max(0, LOCAL.steps.indexOf(step))

      /** What a route of external agents answers to a press. */
      const post = (path, body) => press(path, body).then((answer) => answer?.body)
      /**
       * The external agents of Fishball's own DSH: `choices`, those that can be connected, is undefined while DSH-NTR doesn't run. `line` is what is to
       * be said of DSH-NTR itself, undefined once it runs and needs no press; `none` tells where to add an agent. `shown`: those that stand on the page, the
       * main ones and, in the order in which they came, others that are connected; `others`: the rest, those on this computer first; `mine`: the one that
       * the owner set up last, as long as it is not connected.
       */
      const useOwnAgents = (React, lang) => {
        const [answer, install, connect] = useExternalAgents(React, post, undefined, EXTERNAL_AGENTS.own.route)
        const line = externalAgentsLine(externalAgentsWords(lang, true), answer)
        const { choices, problem } = answer ?? {}
        const { connected, missing } = EXTERNAL_AGENTS.choice
        const came = React.useRef([])
        came.current = [...new Set([...came.current, ...(choices ?? []).filter(({ state }) => state === connected).map(({ agent }) => agent)])].filter((id) => !MAIN.includes(id))
        const find = (id) => choices?.find(({ agent }) => agent === id)
        const shown = [...MAIN.map(find), ...came.current.map(find).filter((one) => one?.state === connected)].filter(Boolean)
        const others = (choices ?? []).filter((one) => !shown.includes(one) && !one.own).sort((a, b) => (a.state === missing) - (b.state === missing))
        const mine = choices?.find(({ own, state }) => own && state !== connected)
        return { shown, others, mine, state: answer?.state ?? answer?.code ?? '', problem, line: choices === undefined || line.press !== undefined ? line : undefined, none: externalAgentsWords(lang, true).none, install, choices, connect }
      }
      return Object.freeze({
        cell, createModels, createTests, createMeal, createAgents, createLocal, dshView, stepsDone, useOwnAgents, agentsName: (lang) => EXTERNAL_AGENTS.words[lang].name,
        MEAL: MEAL.state, TEST_STATE: TEST.state, DSH_VIEW, OWN_STATE: EXTERNAL_AGENTS.state, CHOICE: EXTERNAL_AGENTS.choice, TONE: EXTERNAL_AGENTS.tone, isParent, lostOne, isUnproven,
      })
    }
    return { part }
  },
})
