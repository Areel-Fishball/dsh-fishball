/**
 * What the hidden search reads from npm registries (DESIGN §43), from the requirement alone: only DSH plugins are searched for, the
 * registry DSH installs from comes first and the fallbacks after it, and what outsiders wrote stays short. Core's own registry reader
 * against loopback servers of this file; no other address is opened.
 * Techniques: EP and decision table (how the first registry fails x search/read), BVA (length, size of an answer).
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import path from 'node:path'
import test from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'

const { createPluginRegistry } = await importBound(path.resolve(import.meta.dirname, '../src/plugins/registry.js'))
const SEARCH = '/-/v1/search'
const KEYWORD = 'dsh-plugin'
const MIB = 2 ** 20
/** Far above any description or README a search needs, far below what a registry can answer. */
const LONG = 200_000, SHORT_ENOUGH = 50_000
const NOBODY = 'http://127.0.0.1:1/'
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const json = (response, body, status = 200) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(body)) }
const packument = (name, { bundle = true, readme = 'FBTEST readme', description = 'FBTEST description', version = '1.2.0' } = {}) => ({
  name, 'dist-tags': { latest: version }, readme, time: { [version]: '2026-12-01T00:00:00.000Z' },
  versions: { '1.0.0': { name, version: '1.0.0' }, [version]: { name, version, description, keywords: [KEYWORD], ...(bundle ? { dsh: { bundle: { patch: './cordis.patch.yml' } } } : {}) } },
})
const found = (...packages) => ({ objects: packages.map((one) => ({ package: { version: '1.0.0', description: 'FBTEST description', keywords: [KEYWORD], ...one } })) })

/** A loopback registry: `answer(request, response, url)`; `asked` holds the paths it was asked for. */
async function registry(t, answer) {
  const asked = []
  const server = http.createServer((request, response) => { const url = new URL(request.url, 'http://fbtest'); asked.push(url); answer(request, response, url) })
  await listen(server)
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections() }))
  return { url: 'http://127.0.0.1:' + server.address().port + '/', asked }
}
const good = (mark) => (_request, response, { pathname }) => json(response, pathname === SEARCH ? found({ name: 'fbtest-one', description: mark }) : packument('fbtest-one', { description: mark }))
const reader = (...urls) => createPluginRegistry({ registries: async () => urls })
/** One call of each kind, and the description its answer carries (`good` puts its mark there). */
const CALLS = Object.freeze({ search: async (from) => (await from.search('memory'))[0]?.description, read: async (from) => (await from.read('fbtest-one'))?.description })

test('PLG-REG-EP-01 a search asks for the words among packages with the dsh-plugin keyword and answers name, version and description', async (t) => {
  const one = await registry(t, (_request, response) => json(response, found({ name: 'fbtest-one', version: '1.2.0' }, { name: '@fbtest/two' })))
  const answer = await reader(one.url).search('remember & recall')
  assert.deepEqual(answer.map(({ name, version, description }) => [name, version, description]), [['fbtest-one', '1.2.0', 'FBTEST description'], ['@fbtest/two', '1.0.0', 'FBTEST description']])
  const [url] = one.asked
  assert.equal(url.pathname, SEARCH)
  assert.match(url.searchParams.get('text'), /keywords:dsh-plugin/)
  assert.match(url.searchParams.get('text'), /remember & recall/)
})

test('PLG-REG-EP-02 a read answers one package: its newest version, what it says about itself, and whether it is a DSH plugin', async (t) => {
  for (const [name, bundle] of [['fbtest-one', true], ['@fbtest/two', true], ['fbtest-library', false]]) {
    await t.test('PLG-REG-EP-02 ' + name, async (t) => {
      const one = await registry(t, (_request, response, { pathname }) => (decodeURIComponent(pathname) === '/' + name ? json(response, packument(name, { bundle })) : json(response, { error: 'not found' }, 404)))
      const answer = await reader(one.url).read(name)
      assert.deepEqual([answer.name, answer.version, answer.description, answer.readme, answer.isDshPlugin], [name, '1.2.0', 'FBTEST description', 'FBTEST readme', bundle])
    })
  }
})

test('PLG-REG-DT-03 the first registry that answers is used; the next one is asked only when one gives no answer', async (t) => {
  const failures = {
    'answers': [good('FBTEST first'), 'FBTEST first'],
    'is not reachable': [null, 'FBTEST second'],
    'answers 500': [(_request, response) => json(response, {}, 500), 'FBTEST second'],
    'cuts the answer off': [(request) => request.socket.destroy(), 'FBTEST second'],
    'answers a page that is no JSON': [(_request, response) => response.end('<html>sign in</html>'), 'FBTEST second'],
  }
  for (const [what, [first, expected]] of Object.entries(failures)) {
    for (const [call, run] of Object.entries(CALLS)) {
      await t.test('PLG-REG-DT-03 ' + call + ', the first ' + what, async (t) => {
        const one = first ? (await registry(t, first)).url : NOBODY
        const two = await registry(t, good('FBTEST second'))
        assert.equal(await run(reader(one, two.url)), expected)
        assert.equal(two.asked.length, expected === 'FBTEST second' ? 1 : 0)
      })
    }
  }
})

test('PLG-REG-DT-04 when no registry answers the call fails with a reason, a package nobody has is no answer', async (t) => {
  for (const [call, run] of Object.entries(CALLS)) {
    await t.test('PLG-REG-DT-04 ' + call + ', nobody there', () => assert.rejects(() => run(reader(NOBODY, NOBODY)), (error) => error.message.length > 0))
  }
  await t.test('PLG-REG-DT-04 read, 404 everywhere', async (t) => {
    const none = await registry(t, (_request, response) => json(response, { error: 'not found' }, 404))
    assert.equal(await reader(none.url, none.url).read('fbtest-one'), undefined)
  })
})

test('PLG-REG-BVA-05 what outsiders wrote is cut to a short length, whatever its length or form', async (t) => {
  const long = 'FBTEST '.repeat(LONG / 'FBTEST '.length)
  const one = await registry(t, (_request, response, { pathname }) => json(response, pathname === SEARCH ? found({ name: 'fbtest-one', description: long }) : packument('fbtest-one', { description: long, readme: long })))
  for (const [what, answer] of [['search', await reader(one.url).search('memory')], ['read', await reader(one.url).read('fbtest-one')]]) {
    const size = JSON.stringify(answer).length
    assert.ok(size < SHORT_ENOUGH, what + ': ' + size + ' characters')
    assert.match(JSON.stringify(answer), /FBTEST/, what + ': its beginning is there')
  }
  const odd = await registry(t, (_request, response, { pathname }) => json(response, pathname === SEARCH ? { objects: [null, {}, { package: { name: 'fbtest-one', version: '1.0.0', description: { not: 'text' } } }] } : { ...packument('fbtest-one'), readme: { not: 'text' } }))
  const [entry] = (await reader(odd.url).search('memory')).filter(({ name }) => name === 'fbtest-one')
  assert.equal(typeof entry.description, 'string', 'a description that is no text')
  assert.equal(typeof (await reader(odd.url).read('fbtest-one')).readme, 'string', 'a README that is no text')
})

test('PLG-REG-BVA-06 an answer without end is given up, whether or not it says its length', async (t) => {
  for (const [call, run] of Object.entries(CALLS)) {
    await t.test('PLG-REG-BVA-06 ' + call, async (t) => {
      const chunk = Buffer.alloc(MIB, 'x')
      const limit = 512
      let sent = 0
      const one = await registry(t, (_request, response) => {
        response.on('error', () => {})
        const more = () => { while (sent < limit) { sent += 1; if (!response.write(chunk)) { response.once('drain', more); return } } response.end() }
        more()
      })
      await assert.rejects(() => run(reader(one.url)))
      assert.ok(sent < limit, 'it stopped reading, after ' + sent + ' MiB')
    })
  }
})
