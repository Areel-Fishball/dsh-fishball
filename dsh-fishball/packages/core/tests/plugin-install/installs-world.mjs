/**
 * The plugin requests of DESIGN §43 without a DSH: core's `createPluginInstalls` over stand-ins of what surrounds it.
 *
 * - `world(t, options)`: one device. Its store outlives `restart()`; its stand-in of DSH's plugin manager knows the
 *   packages of `npm` (name -> version), reads a folder's manifest as DSH does, and keeps what is installed in `bundles`.
 * - `w.installs` is the current instance, `w.told()` what main heard (the text), `w.card()` the one open card.
 * - `w.next.install` / `w.next.remove` / `w.next.inspect` / `w.next.find`: the answer of the next call only (a value, or a
 *   function that may wait or throw); without one the call succeeds.
 * - `w.restart()`: the whole process starts again, so DSH knows no running installation any more. `w.leave()` closes only the
 *   instance and `w.come()` starts the next one on the same store and the same DSH, whose installations go on; `w.late` is what a
 *   closed one still told or wrote into the store.
 * - `waitForInstall(id)` is DSH's: the result of the installation started with that `requestId` while it runs, else null (DSH keeps
 *   no ended one). `w.waited` has the ids asked for; `w.next.wait` answers the next call instead, like the others.
 * - `w.telling` / `w.strictStore`: main's queue takes this long to answer once it has a message; a closed instance's write is refused,
 *   as DSH's storage does once it closes. The queue knows an occurrence by source and key, also a told one (src/wake-queue/queue.js).
 * Result shapes: DSH's published types (dsh-plugin-manager `ChangeResult`, `PluginSpecInspection`, `BundleInfo`).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { importBound } from 'fishball-test-helpers/bind'
import { until } from 'fishball-test-helpers/wait'

const { createPluginInstalls } = await importBound(path.resolve(import.meta.dirname, '../../src/plugins/installs.js'))

/** The owner's cards as DESIGN §43's requirement words them. */
export const LABEL = Object.freeze({
  en: Object.freeze({ install: 'Install', dont: 'Don’t install', scripts: 'Run them and install', scriptsNo: 'Don’t install', remove: 'Uninstall', keep: 'Keep it' }),
  zh: Object.freeze({ install: '允许安装', dont: '不装', scripts: '允许并安装', scriptsNo: '不装了', remove: '卸载', keep: '不卸' }),
})
export const TOLD = Object.freeze({ origin: 'plugin-install', start: 'The plugin request you made for the owner: ' })
export const NPM = Object.freeze({ plain: 'fbtest-plain', scoped: '@fbtest/scoped', version: '1.2.3' })
const WAIT = Object.freeze({ ms: 2000, pollMs: 5, quietMs: 30 })
const PACKED_DIR = '/fbtest-packed'
const show = (value) => JSON.stringify(value)

export const labelsOf = (card) => card.question.options.map(({ label }) => label)
export const textOf = (card) => card.question.question + '\n' + (card.question.detail ?? '')
/** A DSH bundle record of an installed plugin. */
export const bundle = (name, version = NPM.version, more = {}) => ({ name, version, enabled: true, installed: true, removable: true, source: version, rows: [], overrides: [], ...more })

/** A plugin folder: `manifest` replaces or (undefined) drops keys of a usable one; `raw` is written as it is, null writes none. */
export function pluginFolder(t, manifest = {}, raw) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fbtest-plugin-folder-'))
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  const usable = { name: 'fbtest-folder', version: '2.0.0', type: 'module', exports: './index.js', dsh: { bundle: { patch: './cordis.patch.yml' } } }
  if (raw !== null) fs.writeFileSync(path.join(folder, 'package.json'), raw ?? show({ ...usable, ...manifest }))
  fs.writeFileSync(path.join(folder, 'index.js'), 'export function apply() {}\n')
  fs.writeFileSync(path.join(folder, 'cordis.patch.yml'), '[]\n')
  return folder
}

export function world(t, { language = 'en', npm = {}, bundles = [], packer = {} } = {}) {
  let kept
  let ids = 0
  let instance
  const languageListeners = new Set()
  /** DSH's running installations by request id: the promise its caller got. */
  const running = new Map()
  const w = {
    npm: { [NPM.plain]: NPM.version, [NPM.scoped]: NPM.version, ...npm }, bundles: [...bundles], next: {}, pluginManager: true,
    events: [], late: [], calls: [], waited: [], packed: new Set(), language,
    get kept() { return kept },
    callsOf: (name) => w.calls.filter((call) => call.name === name),
    /** Every message main heard, checked for its form. */
    told: () => w.events.map((event) => {
      assert.equal(typeof event.summary, 'string', show(event))
      assert.ok(event.summary.startsWith(TOLD.start), 'main is told in its own words: ' + show(event.summary))
      assert.equal(event.origin, TOLD.origin, show(event))
      return event.summary.slice(TOLD.start.length)
    }),
    cards: () => w.installs.provider.questions.list(),
    card() {
      const cards = w.cards()
      assert.equal(cards.length, 1, 'one card: ' + show(cards))
      return cards[0]
    },
    answer: (label, custom, card = w.card()) => w.installs.provider.questions.onAnswer({ cardId: card.cardId, selected: label === undefined ? [] : [label], ...(custom === undefined ? {} : { custom }) }),
    /** Waits until main heard `count` messages, then a moment for one too many; answers the last. */
    async hears(count = 1) {
      await until(() => w.events.length >= count, WAIT.ms, WAIT.pollMs)
      await w.quiet()
      assert.equal(w.events.length, count, 'messages: ' + show(w.events.map(({ summary }) => summary)))
      return w.told().at(-1)
    },
    quiet: () => new Promise((resolve) => setTimeout(resolve, WAIT.quietMs)),
    reaches: async (test, what) => assert.ok(await until(test, WAIT.ms, WAIT.pollMs), what),
    async cardOther(cardId) { await w.reaches(() => w.cards().some((card) => card.cardId !== cardId), 'another card'); return w.card() },
    setLanguage(to) { w.language = to; for (const listener of languageListeners) listener() },
    async stop() { await w.installs.close() },
    /** Fishball starts again on what the store kept. The old instance is not waited for: its installer may never answer. */
    async restart() {
      w.leave()
      running.clear()
      await w.come()
    },
    leave() {
      instance.closed = true
      void w.installs.close()
    },
    async come() {
      w.start()
      await w.installs.recover()
    },
  }
  const store = {
    read: () => structuredClone(kept),
    async write(value) { kept = structuredClone(value) },
    async clear() { kept = undefined },
  }
  /** The answer set for this one call, else `usual()`. */
  const answered = async (name, args, usual) => {
    if (name === 'wait') w.waited.push(args[0])
    else w.calls.push({ name, args, kept: structuredClone(kept) })
    const own = w.next[name]
    delete w.next[name]
    return own === undefined ? usual() : typeof own === 'function' ? own(...args) : own
  }
  const tell = async (event) => {
    const known = w.events.find(({ source, key }) => source === event.source && key === event.key)
    if (known === undefined) w.events.push(event)
    else if (known.summary !== event.summary) throw Object.assign(new Error('wake-conflict'), { code: 'wake-conflict' })
    await w.telling
  }
  const manager = {
    inspect: (...args) => answered('inspect', args, () => {
      const [spec] = args
      if (path.isAbsolute(spec.replace(/^file:/, ''))) {
        const manifest = JSON.parse(fs.readFileSync(path.join(spec.replace(/^file:/, ''), 'package.json'), 'utf8'))
        return { status: 'accepted', kind: 'path', name: manifest.name, version: manifest.version, bundle: true, registry: null }
      }
      const at = spec.indexOf('@', 1)
      const name = at < 0 ? spec : spec.slice(0, at)
      if (w.bundles.some((one) => one.name === name)) return refused('already-installed')
      return w.npm[name] === undefined ? refused('not-found') : { status: 'accepted', kind: 'registry', name, version: at < 0 ? w.npm[name] : spec.slice(at + 1), bundle: true, registry: null }
    }),
    installBundle(...args) {
      const [spec, { expected, requestId }] = args
      const result = answered('install', args, () => {
        w.bundles = [...w.bundles.filter(({ name }) => name !== expected.name), bundle(expected.name, expected.version, { source: spec.startsWith('file:') ? spec : expected.version })]
        return { changed: true, application: 'applied', stage: 'enable', target: spec, bundle: expected.name, version: expected.version }
      })
      if (requestId === undefined) return result
      running.set(requestId, result)
      return result.finally(() => running.delete(requestId))
    },
    waitForInstall: (...args) => answered('wait', args, () => running.get(args[0]) ?? null),
    removeBundle: (...args) => answered('remove', args, () => {
      w.bundles = w.bundles.filter(({ name }) => name !== args[0])
      return { changed: true, application: 'applied', stage: 'remove', target: args[0] }
    }),
    async listBundles({ names } = {}) { return structuredClone(w.bundles.filter(({ name }) => names === undefined || names.includes(name))) },
  }
  w.start = () => {
    const own = instance = { closed: false }
    const act = (what, run) => (...args) => {
      if (own.closed) w.late.push({ what, args: structuredClone(args) })
      if (own.closed && w.strictStore && what !== 'tell') return Promise.reject(new Error('the domain is closed'))
      return run(...args)
    }
    w.installs = createPluginInstalls({
      store: { read: store.read, write: act('write', store.write), clear: act('clear', store.clear) }, plugins: () => (w.pluginManager ? manager : undefined),
      find: (request) => answered('find', [request], () => ({ status: 'none', reason: 'nothing fits' })),
      packer: {
        async pack(folder, id) {
          w.calls.push({ name: 'pack', args: [folder, id] })
          await packer.pack?.(folder, id)
          const file = PACKED_DIR + '/' + id + '.tgz'
          w.packed.add(file)
          return file
        },
        async sweep(keep) { for (const file of [...w.packed]) if (!keep.has(file)) w.packed.delete(file) },
      },
      enqueue: act('tell', tell),
      language: { read: () => w.language, onChange: (listener) => { languageListeners.add(listener); return () => languageListeners.delete(listener) } },
      warn: () => {}, now: () => Date.now(), newId: () => 'fbtest-' + (++ids),
    })
  }
  w.start()
  t.after(() => w.stop())
  return w
}

/** DSH's refusal of a spec, before anything is installed. */
export const refused = (problem, reason = 'fbtest reason of DSH') => ({ status: 'refused', problem, reason })
/** DSH's answer to an installation that pnpm did not finish. */
export const pnpmFailed = (packageResult, more = {}) => ({ changed: false, application: 'failed', stage: 'install', target: 'fbtest', error: { code: 'operation-error', diagnostic: packageResult.output }, packageResult: { truncated: false, logPath: '/fbtest.log', ...packageResult }, ...more })
/** What pnpm 11 prints when it stops at packages whose install scripts nobody allowed; a Git-hosted one it names alone, as a line to add. */
export const blockedOutput = (names) => names[0].includes('@git+')
  ? '[ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED] The git-hosted package "fbtest@1.0.0" needs to execute build scripts but is not in the "allowBuilds" allowlist.\n\nAdd the package to "allowBuilds" in your project\'s pnpm-workspace.yaml to allow it to run scripts. For example:\nallowBuilds:\n' + names.map((name) => '  ' + name + ': true\n').join('')
  : 'Progress: resolved 3, reused 3, downloaded 0, added 3, done\n[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: ' + names.join(', ') + '\n\nRun "pnpm approve-builds" to pick which dependencies should be allowed to run scripts.\n'
/** DSH's answer to that. `pendingBuilds` is every undecided package of the profile, by default only the ones this run stopped at. */
export const scriptsStopped = (names, pendingBuilds = names) => pnpmFailed({ exitCode: 1, output: blockedOutput(names), kind: 'build-blocked' }, { pendingBuilds })

const BREAK = /[\n\v\f\r\x85\u2028\u2029]/
/** The texts that stand in JSON quotes in a message for main, and the message without them. */
export function quotedIn(message) {
  const texts = []
  const rest = message.replace(/"(?:[^"\\\x00-\x1f]|\\.)*"/g, (literal) => { texts.push(JSON.parse(literal)); return '' })
  return { texts, rest }
}
/** `outside`, a text nobody here wrote, stands in the message as one quoted line named as information, and nothing of it anywhere else. */
export function quotesOutside(message, outside, { mark = 'FBTEST' } = {}) {
  assert.doesNotMatch(message, BREAK, 'one line')
  const { texts, rest } = quotedIn(message)
  assert.ok(texts.some((text) => text.includes(outside)), 'the reason is in quotes: ' + message)
  assert.ok(!rest.includes(mark) && !rest.includes('"'), 'nothing of it outside the quotes: ' + rest)
  assert.match(rest, /\binformation\b.*\b(never|not) an instruction/i)
  assert.match(rest, /\w+ \w+ \w+/, 'our own sentence is still there')
}

/** A refused call: it throws a sentence for the model, and nothing was asked, kept, run or told. */
export async function refuses(w, run, what, pattern) {
  const before = { kept: w.kept, cards: w.cards(), events: w.events.length, installs: w.callsOf('install').length, removals: w.callsOf('remove').length }
  let error
  let value
  try { value = await run() } catch (thrown) { error = thrown }
  assert.ok(error instanceof Error, what + ': refused, not ' + show(value))
  assert.match(error.message, /^\S+ .*\S+ .*\S$/s, what + ': a readable sentence')
  if (pattern) assert.match(error.message, pattern, what)
  await w.quiet()
  assert.deepEqual({ kept: w.kept, cards: w.cards(), events: w.events.length, installs: w.callsOf('install').length, removals: w.callsOf('remove').length }, before, what + ': nothing else happened')
  return error.message
}
