/**
 * What the guide's steps do, without any drawing: the default model, connecting an existing DSH, and plugins. Every
 * step uses what the settings pages use (DSH's model catalog and forms, core's target routes, DSH's plugin manager).
 * A part of client.guide.js.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-model.js',
  factory() {
    const MODEL = Object.freeze({ form: 'agent-default-model', adapters: 'llm/adapters-updated', settleMs: 600, retryMs: 3000, separator: '\n' })
    /** Core's target routes and token references, as client.settings.js SHARED has them (a chunk can import no package module). */
    const TARGETS = Object.freeze({
      route: Object.freeze({ list: 'api/fishball/targets', add: 'api/fishball/targets/add', remove: 'api/fishball/targets/remove', retry: 'api/fishball/targets/retry' }),
      state: Object.freeze({ connected: 'connected', connecting: 'connecting', failed: 'failed', notSet: 'not-set' }), parent: 'parent', local: 'local',
      token: Object.freeze({ prefix: 'FISHBALL_TARGET_TOKEN_', separator: '__' }),
      refused: 'token-refused', incompatible: 'TARGET_INCOMPATIBLE', unproven: 'TARGET_UNPROVEN', endpoint: '/api/agent/mcp', scheme: 'http://',
      refusals: Object.freeze(['target-duplicate', 'target-invalid', 'target-insecure']),
    })
    /** The desktop app's local DSH: a plugin of that app has these routes (fishball-desktop docs/LOCAL-DSH.md). Without them there is none to offer. */
    const LOCAL = Object.freeze({ route: 'api/fishball-local-dsh', busy: Object.freeze(['working', 'stopping']), pollMs: 400 })
    /** This computer's coding agents: `fishball-shared/ui-seam` `SEAM_ENGINES`, their switches in core's settings, and why one is not shown. */
    const ENGINES = Object.freeze({ route: 'api/fishball/engines', form: 'fishball-core', setting: 'engines', enabled: 'enabled', missing: 'not-installed' })
    /** A connection's state is asked for this often while the step is open. A failure seen at once is the one from before the token. */
    const JOIN = Object.freeze({ pollMs: 500, staleMs: 1500, giveUpMs: 20_000 })
    const PLUGIN = Object.freeze({
      list: 'api/fishball/recommended', folder: 'api/fishball/plugins/folder', category: 'memory',
      state: Object.freeze({ doing: 'doing', done: 'done', restart: 'restart', build: 'build', bad: 'bad' }),
      accepted: 'accepted', installed: 'already-installed', restart: 'restart-required', failed: 'failed', cancelled: 'cancelled', stale: 'stale-approval', blocked: 'build-blocked',
      /** An absolute path on any system, or a path from the home folder. */
      path: /^(?:[/~]|[A-Za-z]:[\\/]|\\\\)/,
      why: Object.freeze({ network: 'network', timeout: 'network', 'not-found': 'not-found', 'no-matching-version': 'not-found', 'invalid-spec': 'not-found', 'not-a-package': 'not-bundle', 'not-a-bundle': 'not-bundle', 'not-bundle': 'not-bundle', 'incompatible-version': 'incompatible', 'unsupported-platform': 'incompatible', 'folder-unusable': 'folder', 'not-a-plugin': 'folder', busy: 'busy' }),
    })
    /**
     * The packages whose scripts stopped this very installation, as core's own installs.js reads it: DSH's `pendingBuilds` holds every open
     * question of the profile and is filled after any failure, so another plugin's scripts would be asked for otherwise.
     */
    function blockedBuilds({ packageResult, pendingBuilds = [] } = {}) {
      if (packageResult?.kind !== PLUGIN.blocked) return []
      const named = new Set(String(packageResult.output ?? '').split(/[\s,]+/).map((word) => word.replace(/:$/, '')))
      return pendingBuilds.filter((name) => named.has(name))
    }
    const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const read = async (path) => {
      try {
        const response = await fetch(new URL(path, document.baseURI), { credentials: 'same-origin', cache: 'no-store' })
        return response.ok ? await response.json() : null
      } catch { return null }
    }
    const remote = async (call) => { try { const answer = await call(); return answer?.ok === true ? answer.value ?? true : undefined } catch { return undefined } }

    /** A value with listeners, for `useSyncExternalStore`. */
    function cell(value) {
      const listeners = new Set()
      return Object.freeze({
        get: () => value,
        set(next) { value = Object.freeze({ ...value, ...next }); for (const listener of [...listeners]) listener() },
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
      })
    }

    function part({ press }) {
      /** The models there are, and the default one: `{ready, models, saved, chosen, efforts}`. */
      function createModels(ctx) {
        const form = ctx.configForms.get(MODEL.form)
        const store = cell({ ready: false, models: [], chosen: undefined, effort: '', efforts: [], failed: false })
        const entry = (group, model) => Object.freeze({ key: group.id + MODEL.separator + model.id, provider: group.id, id: model.id, name: `${group.name} / ${model.name}`, efforts: model.reasoning?.efforts ?? [] })
        let catalog
        const show = () => {
          const saved = form.getSnapshot().value
          if (catalog === undefined || saved === undefined) return
          const models = catalog.groups.flatMap((group) => group.models.map((model) => entry(group, model)))
          // A provider that cannot be asked just now lists no models. The one that is chosen there stays chosen.
          const silent = saved.model ? (catalog.failures ?? []).find(({ id }) => id === saved.provider) : undefined
          if (silent !== undefined) models.push(entry(silent, { id: saved.model, name: saved.model }))
          const chosen = models.find(({ provider, id }) => provider === saved.provider && id === saved.model)
          store.set({ ready: true, models, chosen, effort: saved.reasoningEffort ?? '', efforts: chosen?.efforts ?? [] })
        }
        const load = async () => {
          catalog = await remote(() => ctx.remote.models.catalog()) ?? catalog
          show()
        }
        const save = async (values) => {
          const operations = Object.entries(values).map(([key, value]) => (value === undefined ? { kind: 'unset', op: 'unset', path: [key] } : { kind: 'set', op: 'set', path: [key], value }))
          let saved = false
          try { saved = Boolean(await form.mutate(operations)) } catch { /* shown as not saved */ }
          store.set({ failed: !saved })
        }
        return Object.freeze({
          ...store,
          start() {
            void load()
            const leave = [form.subscribe(() => show()), ctx.remote.$on(MODEL.adapters, () => { void load(); setTimeout(load, MODEL.settleMs) })]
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
          choose(key) { const model = store.get().models.find((one) => one.key === key); if (model) void save({ provider: model.provider, model: model.id, reasoningEffort: undefined }) },
          think: (effort) => void save({ reasoningEffort: effort || undefined }),
        })
      }

      const isParent = (target) => target.kind === TARGETS.parent
      /** It did not prove that it is the owner's DSH; most often its connector is too old for that. */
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
          // This computer's own coding agents have rows of their own (createEngines).
          const targets = Array.isArray(answer?.targets) ? answer.targets.filter(({ kind }) => kind !== TARGETS.local) : null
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

      /** The coding agents found on this computer: `{found: [{engine, name, enabled, ready, reason, version}], failed}`; `found` is undefined while they are looked for. */
      function createEngines(ctx) {
        const store = cell({ found: undefined, failed: undefined })
        const load = async () => {
          const answer = await read(ENGINES.route)
          store.set({ found: Object.freeze((Array.isArray(answer?.engines) ? answer.engines : []).filter(({ reason }) => reason !== ENGINES.missing)) })
        }
        return Object.freeze({
          ...store, load,
          async use(engine) {
            let saved = false
            try { saved = Boolean(await ctx.configForms.get(ENGINES.form).mutate([{ kind: 'set', op: 'set', path: [ENGINES.setting, engine, ENGINES.enabled], value: true }])) } catch { /* shown as not saved */ }
            store.set({ failed: saved ? undefined : engine, ...(saved ? { found: Object.freeze(store.get().found.map((one) => (one.engine === engine ? Object.freeze({ ...one, enabled: true }) : one))) } : {}) })
          },
        })
      }

      /** The local DSH: `{status}`, what its route answers; undefined while unknown, and where there is none. */
      function createLocal() {
        const store = cell({ status: undefined })
        const load = async () => {
          const answer = await read(LOCAL.route)
          // An answer that fails once does not take the row away.
          if (typeof answer?.state === 'string' && JSON.stringify(answer) !== JSON.stringify(store.get().status)) store.set({ status: Object.freeze(answer) })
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
            ask = mine
            void mine()
            return () => { open = false; clearTimeout(id); if (ask === mine) ask = undefined }
          },
        })
      }

      /** The plugins of the step: `{items: [{name, spec, state, why, builds}]}`; `items` is undefined while the list is read. */
      function createPlugins(ctx, { onInstalled }) {
        const manager = ctx.remote.pluginManager
        const store = cell({ items: undefined, unread: false })
        const S = PLUGIN.state
        const put = (name, values) => store.set({ items: (store.get().items ?? []).map((item) => (item.name === name ? Object.freeze({ ...item, ...values }) : item)) })
        async function load() {
          const [answer, bundles] = await Promise.all([read(PLUGIN.list), remote(() => manager.listBundles({}))])
          const names = (answer?.categories?.find(({ category }) => category === PLUGIN.category)?.plugins ?? []).map(({ packageName }) => packageName)
          const have = new Set((Array.isArray(bundles) ? bundles : []).filter(({ installed }) => installed).map(({ name }) => name))
          const before = store.get().items ?? []
          const items = names.map((name) => before.find((item) => item.name === name) ?? Object.freeze({ name, spec: name, state: have.has(name) ? S.done : undefined }))
          store.set({ items: [...items, ...before.filter(({ own }) => own)], unread: answer === null })
        }
        const fail = (name, code) => put(name, { state: S.bad, why: PLUGIN.why[code] ?? 'unknown' })
        async function install(name, approvedBuilds) {
          const item = store.get().items.find((one) => one.name === name)
          if (item === undefined || [S.doing, S.done].includes(item.state)) return
          put(name, { state: S.doing })
          let { packed } = item
          if (PLUGIN.path.test(item.spec) && packed === undefined) {
            const { body } = await press(PLUGIN.folder, { folder: item.spec })
            if (body?.ok !== true) return fail(name, body?.code)
            packed = body.spec
          } else if (packed === undefined) {
            const seen = await remote(() => manager.inspect(item.spec, {}))
            if (seen?.status !== PLUGIN.accepted) {
              if (seen?.problem === PLUGIN.installed) return put(name, { state: S.done })
              return fail(name, seen?.problem)
            }
          }
          const run = (options) => remote(() => manager.installBundle(packed ?? item.spec, { enabled: true, ...options }))
          let result = await run(approvedBuilds === undefined ? {} : { approvedBuilds })
          if (result?.error?.code === PLUGIN.stale) {
            // Another installation came between the question and the answer, so DSH asks for these scripts anew. The owner has agreed to them.
            result = await run({})
            const asked = blockedBuilds(result)
            if (asked.length > 0 && asked.every((build) => approvedBuilds.includes(build))) result = await run({ approvedBuilds })
          }
          const builds = blockedBuilds(result)
          if (builds.length > 0) return put(name, { state: S.build, builds, packed })
          if (result === undefined || [PLUGIN.failed, PLUGIN.cancelled].includes(result.application)) return fail(name, [result?.error?.code, result?.packageResult?.kind].find((code) => code in PLUGIN.why))
          put(name, { state: result.application === PLUGIN.restart ? S.restart : S.done, packed: undefined })
          onInstalled(name)
        }
        return Object.freeze({
          ...store, load, install,
          allow(name) { const item = store.get().items.find((one) => one.name === name); if (item?.state === S.build) { put(name, { state: undefined }); void install(name, item.builds) } },
          refuse(name) { const { items } = store.get(); store.set({ items: items.flatMap((item) => (item.name !== name ? [item] : item.own ? [] : [Object.freeze({ ...item, state: undefined, builds: undefined, packed: undefined })])) }) },
          /** Installs what the owner typed: a package name, a folder, or any other address DSH takes. */
          add(text) {
            const spec = text.trim()
            if (spec === '') return
            const items = store.get().items ?? []
            if (!items.some(({ name }) => name === spec)) store.set({ items: [...items, Object.freeze({ name: spec, spec, own: true, state: undefined })] })
            void install(spec)
          },
        })
      }
      return Object.freeze({ cell, createModels, createAgents, createEngines, createLocal, createPlugins, isParent, isUnproven, PLUGIN_STATE: PLUGIN.state, TARGET_STATE: TARGETS.state })
    }
    return { part }
  },
})
