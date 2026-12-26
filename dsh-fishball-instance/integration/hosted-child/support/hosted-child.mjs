/**
 * The hosted-child integration package's own tools: the vocabulary its cases check (every product
 * value cites the requirement it comes from), the files a hosted child publishes under the
 * throwaway home, and the instance's routes.
 *
 * Nothing here imports a product module: the cases observe the instance only through its routes,
 * the files it writes under the home, and the installed SDK's own public readers.
 */
import { spawnSync } from 'node:child_process'
import { after, describe } from 'node:test'
import { caseName, caseTest } from '@dsh-instance/test-helpers/cases'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { bootHost, newHome, removeHome } from '@dsh-instance/test-helpers/host-dsh'
import { LIMIT, abortable, caseSignal, stage, testFetch, untilValue, withinDeadline } from './deadline.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import { HOSTED, hostedEnv, hostedLinks, instanceStatus } from '@dsh-instance/test-helpers/hosted'
import { missingSibling, siblingPackage } from '@dsh-instance/test-helpers/siblings'

export const show = (v) => JSON.stringify(v)

/** The instance's routes (packages/dsh-instance README "Settings card"). */
export const ROUTE = Object.freeze({
  status: HOSTED.status,
  restart: '/api/dsh-instance/restart',
  reconnect: '/api/dsh-instance/reconnect',
  open: '/api/dsh-instance/open',
  /** The connector's settings page state (dsh-connector, its settings page): its entries and pair states. */
  connectorState: '/api/dsh-connector/settings/state',
  // The connector's owner UI: hand over an ordinary session, then observe its managing principal.
  handOver: '/api/dsh-connector/ui/handover',
  management: '/api/dsh-connector/ui/state',
})

/** README "Ready": the child's states; "Settings card": what the status route answers. */
export const STATE = Object.freeze({ disabled: 'disabled', waiting: 'waiting', starting: 'starting', ready: 'ready', stopping: 'stopping', stopped: 'stopped', failed: 'failed' })
export const STATUS_KEYS = Object.freeze(['state', 'code', 'detail', 'notice', 'withoutPlugins', 'linked', 'launch'])

/** README "The child" / "Placement" / "The hosted token". */
export const CHILD = Object.freeze({
  runtime: Object.freeze(['fishball', 'runtime']),
  profile: HOSTED.childProfile,
  dshHome: Object.freeze(['fishball', 'runtime', 'dsh-home']),
  launches: HOSTED.launches,
  launchFile: 'launch.patch.yml',
  pidFile: 'pid.json',
  manifest: 'package.json',
  lockfile: 'pnpm-lock.yaml',
  patch: 'cordis.patch.yml',
  credentials: '.credentials.yaml',
  /** dsh-atomic-write's in-flight copy of a store: `<file>.<random hex>.tmp`, renamed onto the file. */
  atomicTempSuffix: '.tmp',
  nodeModules: 'node_modules',
  copyDirs: Object.freeze(['vendor', 'node_modules']),
  /** fishball-placement.json in the child profile, mode 0600, {format: 1, placed: [names]}. */
  record: Object.freeze({ file: 'fishball-placement.json', format: 1, key: 'placed', mode: 0o600 }),
  /** <DSH_HOME>/fishball/hosted.json: the entry keys the instance created, outside the runtime tree. */
  hosted: Object.freeze(['fishball', 'hosted.json']),
  /** README "Model sync": the once-only marker in the runtime folder. */
  initialSync: 'initial-model-sync.json',
  /** constants.js INITIAL_SYNC.format */
  initialSyncFormat: 1,
  /** README "The hosted token": core's saved copy of the imported value in the child's own credential store. */
  savedRecord: 'fishball-core/hosted-agent',
})

/**
 * The placed bundles and their file-only dependencies (README "Placement"): fishball-core alone, which
 * depends on and bundles the amenity packages since the owner's decision of 2026-12-05. The withdrawn
 * umbrella stays protected (CHILD_OWN_BUNDLES) until a start removes it from an older child.
 */
const CORE_BUNDLE = 'fishball-core'
export const SET = Object.freeze({
  core: CORE_BUNDLE,
  withdrawn: 'fishball-amenities',
  placed: Object.freeze([CORE_BUNDLE]),
  amenityPackages: Object.freeze(['fishball-heartbeat', 'fishball-taskboard']),
  library: 'fishball-shared',
  retired: 'fishball-ui',
  /** The child's base bundles (constants.js RUNTIME.profile.bundles). */
  base: Object.freeze(['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app']),
  instance: 'dsh-instance',
})

/** README "The child": the launch overlay's rows. DSH's own `hmr` row has no entry in it. */
export const OVERLAY = Object.freeze({
  hmr: 'hmr',
  runtimeRows: Object.freeze(['fishball-native-child', 'dsh-instance-child']),
  childRow: 'dsh-instance-child',
  targetField: 'targetUrl',
  /** README "The hosted token": the connector's endpoint on this DSH. */
  mcpPath: '/api/agent/mcp',
})

/** README "Placement": an enabled bundle the child cannot load fails the start, naming it. */
export const INCOMPATIBLE = Object.freeze({ code: 'PROFILE_INCOMPATIBLE', impossibleEngine: '>=99.0.0', message: /Enabled bundles cannot load: (\S+) \(/ })

/** README "Settings card": the pages POST open names, and what a restart answers while the instance is off. */
export const VIEW = Object.freeze({ chat: 'chat', plugins: 'plugins' })
export const CODE = Object.freeze({ instanceDisabled: 'instance-disabled' })
export const HTTP = Object.freeze({ ok: 200, seeOther: 303, forbidden: 403 })
/**
 * The bundles Fishball's own Plugins page lists read-only (README "Plugins for Fishball"; constants.js
 * CHILD_OWN_BUNDLES, retired fishball-ui included), and the member packages placed with them.
 */
export const PROTECTED = Object.freeze([...SET.base, ...SET.placed, SET.withdrawn, ...SET.amenityPackages, SET.library, SET.retired, SET.instance])
export const FIXTURE = Object.freeze({
  foreignOrigin: 'https://evil.example',
  /** A main-profile API-key provider for model sync (README "Model sync": https, API key, no custom headers). */
  providerKeyEnv: 'FBTEST_PROVIDER_KEY',
  providerKey: 'sk-fbtest-provider-0123456789abcdef',
  provider: Object.freeze({ id: 'fbtest-prov', ns: 'llm-pi-ai', profile: Object.freeze({ displayName: 'FB Test', api: 'openai-completions', baseURL: 'https://fbtest.invalid/v1', apiKeyEnv: 'FBTEST_PROVIDER_KEY', models: Object.freeze([Object.freeze({ id: 'fbtest-model' })]) }) }),
})

/** Why a case cannot run here, or false: the two sibling checkouts the hosted setup links. */
export const missing = () => missingSibling('connector') || missingSibling('fishball')

// ------------------------------------------------------------------------- files under the home
export const readJson = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null)
export const readText = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null)

/** The child-side files of one main home. */
export function childFiles(home) {
  const profile = path.join(home, ...CHILD.profile)
  const manifestFile = path.join(profile, CHILD.manifest)
  const f = {
    profile, manifestFile,
    runtime: path.join(home, ...CHILD.runtime),
    dshHome: path.join(home, ...CHILD.dshHome),
    manifest: () => readJson(manifestFile),
    bundles: () => f.manifest()?.dsh?.profile?.bundles ?? [],
    deps: () => f.manifest()?.dependencies ?? {},
    record: () => readJson(path.join(profile, CHILD.record.file)),
    recordFile: path.join(profile, CHILD.record.file),
    hosted: () => readJson(path.join(home, ...CHILD.hosted)),
    copy: (name, dir) => path.join(profile, dir, name),
    launchDirs: () => { const d = path.join(home, ...CHILD.launches); return fs.existsSync(d) ? fs.readdirSync(d).sort() : [] },
    overlays: () => f.launchDirs().map((id) => path.join(home, ...CHILD.launches, id, CHILD.launchFile)).filter((x) => fs.existsSync(x)).map((x) => JSON.parse(fs.readFileSync(x, 'utf8'))),
    pids: () => f.launchDirs().map((id) => readJson(path.join(home, ...CHILD.launches, id, CHILD.pidFile))?.pid).filter((p) => Number.isInteger(p)),
    /** Write the child's bundle list while it is down, as DSH's plugin manager would (an owner switch). */
    setBundles(bundles) { const m = f.manifest(); m.dsh.profile.bundles = [...bundles]; fs.writeFileSync(manifestFile, JSON.stringify(m, null, 2)) },
    /**
     * Remove a placed package while the child is down: its dependency and both copies, and (unless
     * `keepSelected`) its bundle entry, as a native remove does.
     */
    removePlaced(name, { keepSelected = false } = {}) {
      const m = f.manifest()
      delete m.dependencies?.[name]
      if (!keepSelected) m.dsh.profile.bundles = m.dsh.profile.bundles.filter((b) => b !== name)
      fs.writeFileSync(manifestFile, JSON.stringify(m, null, 2))
      for (const dir of CHILD.copyDirs) {
        const target = f.copy(name, dir)
        if (path.dirname(path.dirname(target)) !== profile || path.basename(target) !== name) throw new Error('unexpected placed copy ' + target)
        fs.rmSync(target, { recursive: true, force: true })
      }
    },
  }
  return f
}

const insertedRows = (ops) => ops.filter((op) => Array.isArray(op?.insert)).flatMap((op) => op.insert)
export const insertedIds = (ops) => insertedRows(ops).map((row) => row.id)
export const insertedRow = (ops, id) => insertedRows(ops).find((row) => row.id === id)
export const disabledIds = (ops) => ops.filter((op) => op?.disabled === true).map((op) => op.id)

/** Whether a process runs (signal 0; ESRCH when it is gone). */
export function alive(pid) {
  try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
}

/** Whether /bin/ps can be run here (a sandbox may forbid it). */
export const psAvailable = () => spawnSync('/bin/ps', ['-p', String(process.pid), '-o', 'pid='], { encoding: 'utf8' }).status === 0

// ------------------------------------------------------------------------- per-SDK grouping
/**
 * Register one SDK's cases of a file inside a describe block whose `after` closes that SDK's
 * world, so only one hosted setup per file runs at a time. Cases run in order and later ones build on
 * earlier ones' state. `skip` (a sibling checkout is absent) is set on every case.
 */
export function perSdk(sdk, topic, world, register) {
  const skip = missing()
  describe(`[SDK ${sdk}] ${topic}`, () => {
    let lost
    const evidence = () => world.evidence?.() ?? ''
    const close = () => withinDeadline(`[SDK ${sdk}] ${topic}: cleanup`, LIMIT.cleanupMs, () => world.close(), evidence)
    after(close)
    const row = (id, part, title, fn, options = {}) => {
      const label = caseName(sdk, id, part, title)
      caseTest(sdk, id, part, title, async (t) => {
        if (lost) { t.skip('shared world closed after ' + lost); return }
        let signal
        try {
          return await withinDeadline(label, LIMIT.caseMs, () => { signal = caseSignal(); return fn(t) }, evidence)
        } catch (error) {
          if (signal?.aborted) {
            // An interrupted stateful case cannot leave its world to the next case.
            lost = label
            try { await close() } catch (cleanupError) { throw new AggregateError([error, cleanupError], error.message) }
          }
          throw error
        }
      }, skip ? { ...options, skip } : options)
    }
    register(row)
  })
}

// ------------------------------------------------------------------------- a hosted setup with extras
/**
 * One hosted setup per test file and SDK (the standard links of test-helpers/hosted, plus `links`),
 * with `env` for the host process. `start` boots once and answers the settled status; `restart`
 * stops the host (which stops the child), runs `whileDown(home)` and boots again.
 */
export function hostedWorld(label, { links = [], env = {}, settled = HOSTED.settled } = {}) {
  let home
  let host
  let sdk
  let worker
  let workerExit
  let stopping
  let hostStop
  let lastStatus
  let lastStatusError
  const status = async () => { lastStatus = await instanceStatus(host); return lastStatus }
  const pollStatus = () => status().catch((error) => {
    caseSignal().throwIfAborted()
    lastStatusError = error.cause?.code ?? error.code ?? error.name
    return undefined
  })
  const settle = (states = settled) => stage('settle child to ' + states.join('/'), () => untilValue(async () => {
    const s = await pollStatus()
    return states.includes(s?.state) && s
  }))
  const boot = async (extra = {}) => {
    caseSignal().throwIfAborted()
    if (worker) throw new Error('previous host worker has not drained')
    const booted = await stage('host boot and login', () => bootHost(home, {
      sdk, links: [...hostedLinks(), ...links], env: { ...hostedEnv(), ...env, ...extra }, signal: caseSignal(),
      onSpawn(child) {
        worker = child
        stopping = undefined
        hostStop = undefined
        workerExit = new Promise((resolve) => {
          child.once('exit', resolve)
          child.once('error', () => { if (!child.pid) resolve() })
        })
      },
    }))
    hostStop = booted.stop
    host = {
      ...booted,
      get output() { return booted.output },
      get exited() { return booted.exited },
      call: (op, args) => stage('host IPC ' + op, () => booted.call(op, args, { signal: caseSignal() })),
      get: (route, options) => stage('GET ' + route, () => booted.get(route, { ...options, signal: caseSignal() })),
      post: (route, body, options) => stage('POST ' + route, () => booted.post(route, body, { ...options, signal: caseSignal() })),
      stop,
    }
    return settle()
  }
  const startHost = async (extra) => {
    try { return await boot(extra) } catch (error) {
      if (!caseSignal().aborted && !host) {
        try { await stop() } catch (cleanupError) { throw new AggregateError([error, cleanupError], error.message) }
      }
      throw error
    }
  }
  const stop = () => stage('host shutdown', () => {
    if (!worker) return
    // Deadline cleanup can join an already-running restart shutdown. It must not use the
    // interrupted case's signal or act on a later worker.
    const owned = worker
    const exited = workerExit
    const graceful = hostStop
    return stopping ??= withinDeadline(`[SDK ${sdk}] ${label}: stop worker`, LIMIT.cleanupMs, async () => {
      const pids = new Set(childFiles(home).pids())
      let forced
      try {
        if (!graceful) throw new Error('host boot did not finish')
        await abortable(AbortSignal.timeout(LIMIT.stopMs), graceful)
      } catch (error) {
        forced = error
        for (const pid of childFiles(home).pids()) pids.add(pid)
        if (owned.pid && owned.exitCode === null && owned.signalCode === null) owned.kill('SIGKILL')
        await abortable(AbortSignal.timeout(LIMIT.forceMs), () => exited)
        // A child spawned before pid.json was written still has the parent's death pipe.
        await delay(LIMIT.parentWatchMs, undefined, { signal: caseSignal() })
      } finally {
        for (const pipe of [owned.stdin, owned.stdout, owned.stderr]) pipe?.destroy()
      }
      await stage('drain hosted child', () => untilValue(() => ![...pids].some(alive)))
      worker = undefined
      if (forced) throw new Error('host shutdown required forced cleanup', { cause: forced })
    })
  })
  const w = {
    get home() { return home },
    get host() { return host },
    get child() { return childFiles(home) },
    settle,
    status,
    evidence() {
      if (!home) return ''
      let lock = 'absent'
      let writerTimeout = false
      try {
        const child = childFiles(home)
        const bytes = fs.statSync(path.join(child.dshHome, CHILD.credentials + '.lock'), { throwIfNoEntry: false })?.size
        if (bytes !== undefined) lock = bytes + ' bytes'
        writerTimeout = (readText(path.join(child.runtime, 'child-stderr.log')) ?? '').includes('timed out waiting for the writer lock')
      } catch { /* The child may remove these files during restart. */ }
      return '; observed ' + show({ state: lastStatus?.state, code: lastStatus?.code, lastStatusError, credentialLock: lock, writerTimeout })
    },
    async start(version) {
      if (host) return status()
      sdk = version
      home ??= newHome(label)
      return startHost()
    },
    /** `env`: extra host environment for this boot only (FISHBALL_REPO pointing at a scratch copy, say). */
    async restart(whileDown = () => {}, { env: extra = {} } = {}) {
      await host.stop()
      caseSignal().throwIfAborted()
      await whileDown(home)
      host = undefined
      return startHost(extra)
    },
    /** Wait until the child is ready on a launch other than `previous` (README: a restart is a new launch). */
    readyAgain(previous, { failOnFailed = false } = {}) {
      return stage('wait for fresh ready launch', () => untilValue(async () => {
        const s = await pollStatus()
        // A settled failed generation cannot become ready with no more restarts requested;
        // report that result instead of polling it.
        if (failOnFailed && s?.state === STATE.failed) {
          throw new Error(`[SDK ${sdk}] wait for fresh ready launch: child failed` + w.evidence())
        }
        const now = childFiles(home).launchDirs()
        return s?.state === STATE.ready && now.length > 0 && show(now) !== show(previous) && { status: s, launches: now }
      }))
    },
    async close() {
      try { await stop() } finally {
        host = undefined
        if (!worker && home) {
          removeHome(home, label)
          home = undefined
        }
      }
    },
  }
  return w
}

// ------------------------------------------------------------------------- the child's own page
const BOOT_GRAPH = /globalThis\["__DSH_BOOT__"\]\s*=\s*(\{.*?\});?\s*<\/script>/s
const SDK_SCOPE = '@deepseek-ai/'

/**
 * Open a page of Fishball (README "Settings card": POST open {lang, view} → one admission URL) and follow
 * the admission as a new tab would; `location` is where the child sends that tab.
 */
export async function admitChild(host, view = VIEW.chat) {
  const open = await host.post(ROUTE.open, { lang: 'en', view })
  if (open.json?.ok !== true || typeof open.json.url !== 'string') throw new Error('the host did not admit to the child: ' + show(open))
  const admission = await testFetch(open.json.url, { redirect: 'manual' })
  await admission.arrayBuffer()
  const cookie = (admission.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ')
  return { origin: new URL(open.json.url).origin, status: admission.status, cookie, location: admission.headers.get('location') }
}

/** The non-SDK client entry ids of a DSH page's boot graph (DSH's __DSH_BOOT__). */
export async function graphIds(origin, cookie) {
  const html = await (await testFetch(origin + '/', { headers: { cookie } })).text()
  const match = BOOT_GRAPH.exec(html)
  if (!match) throw new Error('the page carries no __DSH_BOOT__ graph')
  return JSON.parse(match[1]).entries.map((entry) => entry.id).filter((id) => !id.startsWith(SDK_SCOPE))
}

/** The connector's entries as its settings page reads them (key, label, paired, id, name, connected). */
export async function connectorEntries(host) {
  return (await host.get(ROUTE.connectorState)).json?.entries ?? []
}

/**
 * A scratch checkout for FISHBALL_REPO with only core made incompatible (an engines.dsh range
 * no SDK meets). Core's bundled workspace packages (the amenities) are linked as siblings, and
 * fishball-shared is linked in node_modules. Placement reads those links without modifying the real checkout.
 * Answers `{repo, remove}`.
 */
export function incompatibleCoreRepo() {
  const base = fs.realpathSync(os.tmpdir())
  const repo = fs.mkdtempSync(path.join(base, 'dshi-test-incompatible-'))
  const packages = path.join(repo, 'packages')
  const source = (folder) => siblingPackage('fishball', folder)
  const core = path.join(packages, 'core')
  fs.cpSync(source('core'), core, { recursive: true, filter: (src) => path.basename(src) !== CHILD.nodeModules })
  const coreManifest = readJson(path.join(core, CHILD.manifest))
  const bundledWorkspace = (coreManifest.bundleDependencies ?? []).filter((name) =>
    name !== SET.library && coreManifest.dependencies?.[name] === coreManifest.version)
  for (const name of bundledWorkspace) fs.symlinkSync(source(name), path.join(packages, name), 'dir')
  const manifestFile = path.join(core, CHILD.manifest)
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
  manifest.engines = { ...manifest.engines, dsh: INCOMPATIBLE.impossibleEngine }
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2))
  const modules = path.join(repo, CHILD.nodeModules)
  fs.mkdirSync(modules, { recursive: true })
  fs.symlinkSync(source('shared'), path.join(modules, SET.library), 'dir')
  fs.writeFileSync(path.join(repo, CHILD.manifest), JSON.stringify({ name: 'dshi-test-incompatible', private: true }))
  return {
    repo,
    remove() {
      if (path.dirname(repo) !== base || !path.basename(repo).startsWith('dshi-test-incompatible-')) throw new Error('refusing to remove ' + repo)
      fs.rmSync(repo, { recursive: true, force: true })
    },
  }
}

/** The bundle a PROFILE_INCOMPATIBLE status names: K3 ChildStatus `plugin`, else the README's one-line detail. */
export function blockedBy(status) {
  if (typeof status?.plugin === 'string') return status.plugin
  const match = typeof status?.detail === 'string' ? INCOMPATIBLE.message.exec(status.detail) : null
  return match?.[1]
}

/** Run the instance's uninstall command (README "Uninstall") against `home`, from the linked package. */
export function runUninstall(home) {
  const script = path.join(home, 'profiles', 'dshi', 'node_modules', SET.instance, 'uninstall.js')
  const result = spawnSync(process.execPath, [script, '--home', home], { encoding: 'utf8', timeout: LIMIT.commandMs, killSignal: 'SIGKILL', env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: process.env.HOME ?? '' } })
  if (result.error) throw result.error
  return result
}