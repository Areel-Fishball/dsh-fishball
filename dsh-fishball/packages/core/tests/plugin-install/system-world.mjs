/**
 * The plugin requests of DESIGN §43 on a real DSH, parent side: `device(t, options)` is one home with fishball-core and nothing else,
 * the packages of this file on a loopback registry, and whichever pnpm the caller gives (default: the one on PATH, as in the other
 * suites). Everything goes in and out where the owner's page and main's model do: the asks frame, the answer route, main's tools,
 * main's session log.
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { newHome, removeHome } from 'fishball-test-helpers/dsh-world'
import { JsonSseProbe } from 'fishball-test-helpers/sse-wire'
import { until, untilOrFail } from 'fishball-test-helpers/wait'
import { bootCore } from '../support/core-world.mjs'
import { TOLD } from './installs-world.mjs'

const run = promisify(execFile)
const PLACE = Object.freeze({ label: 'fbtest-plugin-install', extension: path.join(import.meta.dirname, 'world-ext.mjs'), events: '/api/fishball/asks/events', answer: '/api/fishball/asks/answer', search: '/-/v1/search', source: 'fishball-core:plugins' })
const WAIT = Object.freeze({ frameMs: 20_000, outcomeMs: 45_000, pollMs: 100 })
/** The plugins answer this route with what the loaded code is; `word` comes from their npm dependency. */
export const PLUGIN = Object.freeze({ route: '/fbtest-plugin', dependency: 'fbtest-dependency', word: 'FBTEST own dependency' })
const show = (value) => JSON.stringify(value)
const write = (file, content) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof content === 'string' ? content : show(content)) }

/** A plugin as its owner keeps it: source only, its dependency not installed. `revision` is what its route answers. */
export function writePlugin(folder, { name, version = '1.0.0', revision = 'first', manifest = {} }) {
  const row = name.replace(/\W+/g, '-').replace(/^-/, '')
  write(path.join(folder, 'package.json'), { name, version, type: 'module', exports: './index.js', dependencies: { [PLUGIN.dependency]: '1.0.0' }, dsh: { bundle: { patch: './cordis.patch.yml' } }, keywords: ['dsh-plugin'], ...manifest })
  write(path.join(folder, 'cordis.patch.yml'), [{ insert: [{ id: row, name, config: {} }] }])
  write(path.join(folder, 'index.js'), `import { word } from '${PLUGIN.dependency}'
export const name = '${row}'
export const inject = ['webServer']
export function apply(ctx) {
  const answer = JSON.stringify({ plugin: '${name}', version: '${version}', revision: '${revision}', word })
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', auth: 'anonymous', path: '${PLUGIN.route}', handler: (_request, response) => { response.writeHead(200, { 'content-type': 'application/json' }); response.end(answer) } }))
}
`)
  return folder
}

/** Everything below a folder and its content, to show that nothing in it changed. */
export const contentOf = (folder) => fs.readdirSync(folder, { recursive: true }).sort().map((file) => { const at = path.join(folder, file); return [file, fs.statSync(at).isDirectory() ? null : fs.readFileSync(at, 'utf8')] })

/** A loopback npm registry of packages written by this file: `publish(folder)`, `held` (a promise every tarball waits for), `asked`. */
async function startRegistry(scratch) {
  const versions = new Map()
  const files = new Map()
  const registry = { asked: [], held: undefined }
  registry.publish = async (folder) => {
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'))
    const { stdout } = await run('npm', ['pack', folder, '--offline', '--silent', '--ignore-scripts', '--pack-destination', scratch])
    const file = fs.readFileSync(path.join(scratch, stdout.trim().split('\n').at(-1)))
    const route = '/-/' + encodeURIComponent(manifest.name) + '-' + manifest.version + '.tgz'
    files.set(route, file)
    versions.set(manifest.name, [...(versions.get(manifest.name) ?? []), { manifest, route, integrity: 'sha512-' + createHash('sha512').update(file).digest('base64') }])
  }
  const packument = (name, origin) => {
    const all = versions.get(name)
    return all && { name, 'dist-tags': { latest: all.at(-1).manifest.version }, readme: 'FBTEST readme of ' + name, versions: Object.fromEntries(all.map(({ manifest, route, integrity }) => [manifest.version, { ...manifest, dist: { tarball: origin + route, integrity } }])) }
  }
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://' + request.headers.host)
    registry.asked.push(url.pathname)
    if (files.has(url.pathname)) { await registry.held; response.writeHead(200, { 'content-type': 'application/octet-stream' }); response.end(files.get(url.pathname)); return }
    const body = url.pathname === PLACE.search
      ? { objects: [...versions.values()].map((all) => all.at(-1).manifest).filter(({ keywords }) => keywords?.includes('dsh-plugin')).map(({ name, version }) => ({ package: { name, version, description: 'FBTEST remembers things', keywords: ['dsh-plugin'] } })) }
      : packument(decodeURIComponent(url.pathname.slice(1)), url.origin)
    response.writeHead(body ? 200 : 404, { 'content-type': 'application/json' })
    response.end(show(body ?? { error: 'not found' }))
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  registry.url = 'http://127.0.0.1:' + server.address().port + '/'
  registry.close = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections() })
  return registry
}

/** One home and its registry; `boot(options)` starts DSH on it (again). Close with `end()`. */
export async function device() {
  const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fbtest-plugin-install-')))
  const home = newHome(PLACE.label)
  const registry = await startRegistry(scratch)
  const userConfig = path.join(scratch, 'npmrc')
  write(userConfig, 'registry=' + registry.url + '\n')
  write(path.join(scratch, 'dependency', 'package.json'), { name: PLUGIN.dependency, version: '1.0.0', type: 'module', exports: './index.js' })
  write(path.join(scratch, 'dependency', 'index.js'), 'export const word = ' + show(PLUGIN.word) + '\n')
  await registry.publish(path.join(scratch, 'dependency'))
  const d = {
    home, scratch, registry, h: undefined,
    /** A plugin's folder, and the same plugin published. */
    folder: (name, more) => writePlugin(path.join(scratch, 'sources', name + '-' + (more?.version ?? '1.0.0')), { name, ...more }),
    publish: async (name, more) => registry.publish(d.folder(name, more)),
    async boot({ env, packageManager } = {}) {
      d.h = await bootCore(home, { extension: PLACE.extension, env: { npm_config_userconfig: userConfig, ...env }, packageManager })
      await d.h.call('ensure')
      return d.h
    },
    async end() { await d.h?.stop(); await registry.close(); removeHome(home, PLACE.label); fs.rmSync(scratch, { recursive: true, force: true }) },

    /** main's model calls the tool; answers `{value}` or `{refused: sentence}`. */
    async ask(tool, args) {
      const { offered, result } = await d.h.call('managerCall', { tool, args })
      assert.ok(offered.includes(tool), 'main has ' + tool)
      assert.ok(result, 'the tool answered')
      return result.isError ? { refused: result.text } : { value: JSON.parse(result.text) }
    },
    async frame() {
      const probe = await JsonSseProbe.world(d.h, PLACE.events)
      try { assert.ok(await probe.wait((messages) => messages.length > 0, WAIT.frameMs), 'an asks frame'); return probe.messages[0] } finally { await probe.close() }
    },
    async cards() { return (await d.frame()).cards.filter(({ source }) => source === PLACE.source) },
    /** The plugin card the owner sees, once there is one other than `than`. */
    card: (than) => untilOrFail(async () => (await d.cards()).find(({ cardId }) => cardId !== than), WAIT.outcomeMs, 'a plugin card', WAIT.pollMs),
    /** The owner's answer through the page's route. */
    async answer(card, label, custom) {
      const frame = await d.frame()
      const deckId = frame.decks?.find(({ sessionId }) => sessionId === card.sessionId)?.deckId ?? frame.deckId
      const answer = { id: card.questions[0].id, selected: label === undefined ? [] : [label], ...(custom === undefined ? {} : { custom }) }
      return d.h.request(PLACE.answer, { method: 'POST', body: { sessionId: card.sessionId, deckId, submissionId: randomUUID(), cards: [{ cardId: card.cardId, version: card.version, answers: [answer] }] } })
    },
    /** Every plugin outcome in main's log, without its fixed beginning. */
    async told() {
      const messages = (await d.h.call('managerTurnJournal')).filter(({ source }) => source?.items?.some(({ origin }) => origin === TOLD.origin))
      return messages.map(({ text }) => { assert.ok(text.includes(TOLD.start), show(text)); return text.slice(text.indexOf(TOLD.start) + TOLD.start.length) })
    },
    /** Waits for exactly `count` outcomes; answers the newest. */
    async hears(count) {
      const told = await until(async () => { const all = await d.told(); return all.length >= count && all }, WAIT.outcomeMs, WAIT.pollMs)
      assert.equal(told?.length, count, 'outcomes: ' + show(told || await d.told()))
      return told.at(-1)
    },
    /** What the installed plugin's own route answers, or undefined when no plugin runs. */
    async running() { const answer = await d.h.request(PLUGIN.route); return answer.status === 200 && answer.json?.plugin ? answer.json : undefined },
    packed() { const folder = path.join(home, 'fishball', 'plugins'); return fs.existsSync(folder) ? fs.readdirSync(folder).filter((name) => name.endsWith('.tgz')) : [] },
  }
  return d
}
/** The words on a card of the asks frame. */
export const wordsOn = ({ questions: [question] }) => question.question + '\n' + (question.detail ?? '')
export const optionsOn = ({ questions: [question] }) => question.options.map(({ label }) => label)
