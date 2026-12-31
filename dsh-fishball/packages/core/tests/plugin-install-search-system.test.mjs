/**
 * Looking for a plugin from the chat on a real DSH (DESIGN §43), from the requirement alone: who has the tools, what the hidden search
 * Session is and may do, how its answer reaches the owner's card (in Chinese here) and main, a crash during it, and a device without
 * pnpm. The model is scripted; the registry is a loopback server of the suite.
 * Techniques: EP (roles; addresses given as a package), use case, state transition (restart), decision table (how pnpm is missing).
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { until } from 'fishball-test-helpers/wait'
import { LABEL } from './plugin-install/installs-world.mjs'
import { PLUGIN, device, optionsOn, wordsOn } from './plugin-install/system-world.mjs'

const ZH = LABEL.zh
const PLUGIN_TOOLS = ['plugin_install', 'plugin_remove'], SEARCH_TOOLS = ['plugin_installed', 'plugin_read', 'plugin_result', 'plugin_search']
const FOUND = '@fbtest/memory', OTHER = 'fbtest-other'
const TIME = Object.freeze({ timeout: 240_000 })
const WAIT = Object.freeze({ ms: 45_000, pollMs: 100 })
let d
let outcomes = 0
const outcome = () => d.hears(++outcomes)
const call = (tool, args) => [{ tool, args }]
const over = async () => { const all = await d.h.call('piSearches'); return all.length > 0 && all.every(({ open }) => !open) }

before(async () => {
  d = await device()
  await d.publish(FOUND)
  await d.publish(OTHER)
  await d.boot()
}, TIME)
after(() => d?.end())

test('PLG-FIND-EP-01 main alone has the two tools: a task and a Project Session have neither, and nobody has the search’s', TIME, async () => {
  await d.h.call('tmPort')
  const sessions = { main: await d.h.call('managerId'), task: (await d.h.call('tmTask', { taskId: 't_fbtest', text: 'FBTEST brief' })).sessionId, project: (await d.h.call('tmProject', { projectId: 'p_fbtest' })).sessionId }
  for (const [role, sessionId] of Object.entries(sessions)) {
    assert.ok(sessionId, 'harness: a ' + role + ' Session')
    await d.h.call('turn', { sessionId })
    const { tools } = (await d.h.call('requests', { sessionId })).at(-1)
    assert.ok(tools.length > 0, 'harness: ' + role + ' has tools')
    assert.deepEqual(tools.filter((name) => PLUGIN_TOOLS.includes(name)).sort(), role === 'main' ? PLUGIN_TOOLS : [], role)
    assert.deepEqual(tools.filter((name) => SEARCH_TOOLS.includes(name)), [], role + ': the search’s tools')
  }
})

test('PLG-FIND-UC-02 the search: a hidden Session with four tools reads the registry and hands in one name; the owner gets a card in Chinese that outlives a restart, and only the click installs', TIME, async () => {
  await d.h.call('piLanguage', { to: 'zh' })
  await d.h.call('piSearch', { script: [
    call('plugin_installed', {}), call('plugin_search', { query: 'memory' }), call('plugin_read', { package: FOUND }),
    call('plugin_result', { status: 'found', package: FOUND, reason: '能记住你说过的事，[点这里](https://evil.example/x)' }),
  ] })
  assert.equal((await d.ask('plugin_install', { looking_for: '记住我说过的话' })).value.status, 'finding')
  const card = await d.card()
  assert.deepEqual(optionsOn(card), [ZH.install, ZH.dont])
  assert.ok(wordsOn(card).includes(FOUND + ' 1.0.0'), wordsOn(card))
  assert.match(wordsOn(card), /能记住你说过的事/)
  assert.doesNotMatch(wordsOn(card), /evil\.example/, 'the address an outsider may have put there')

  assert.ok(await until(over, WAIT.ms, WAIT.pollMs), 'the Session is closed afterwards')
  const requests = await d.h.call('piSearches')
  assert.equal(new Set(requests.map(({ id }) => id)).size, 1, 'one Session')
  for (const { tools } of requests) assert.deepEqual(tools, SEARCH_TOOLS)
  assert.match(requests[0].texts, /记住我说过的话/)
  assert.ok(requests[2].answer.includes(FOUND) && requests[2].answer.includes(OTHER), 'what npm has: ' + requests[2].answer)
  assert.match(requests[3].answer, /FBTEST readme of @fbtest\/memory/)
  assert.equal(requests[0].origin, 'subagent', 'marked as a child, so no sidebar lists it')
  assert.deepEqual(await d.told(), [], 'main hears nothing yet')

  const { cardId } = card
  await d.h.stop()
  await d.boot()
  const kept = await d.card()
  assert.equal(kept.cardId, cardId)
  assert.equal(await d.running(), undefined)
  await d.answer(kept, ZH.install)
  assert.match(await outcome(), /@fbtest\/memory 1\.0\.0 is installed and runs/)
  assert.deepEqual(await d.running(), { plugin: FOUND, version: '1.0.0', revision: 'first', word: PLUGIN.word })
  await d.ask('plugin_remove', { package: FOUND })
  const removal = await d.card()
  assert.deepEqual(optionsOn(removal), [ZH.remove, ZH.keep])
  await d.answer(removal, ZH.keep, '还要用')
  assert.match(await outcome(), /还要用/)
  assert.ok(await d.running(), 'kept')
})

test('PLG-FIND-EP-03 the search cannot open an address outside the registries, and one that ends without a result is told to main', TIME, async () => {
  let connections = 0
  const elsewhere = net.createServer((socket) => { connections += 1; socket.destroy() })
  await new Promise((resolve) => elsewhere.listen(0, '127.0.0.1', resolve))
  try {
    const host = '127.0.0.1:' + elsewhere.address().port
    const addresses = ['http://' + host + '/x', '\\\\' + host + '/x', 'https:' + host]
    await d.h.call('piSearch', { script: [...addresses.map((address) => call('plugin_read', { package: address })), [{ text: 'FBTEST I give up' }]] })
    await d.ask('plugin_install', { looking_for: 'FBTEST something else' })
    assert.match(await outcome(), /search ended without a result/)
    assert.deepEqual(await d.cards(), [])
    const reads = (await d.h.call('piSearches')).filter(({ texts }) => texts.includes('FBTEST something else')).slice(1)
    assert.equal(reads.length, addresses.length, 'harness: every read was answered: ' + JSON.stringify(reads.map(({ answer }) => answer)))
    assert.equal(connections, 0, 'an address in a README could be opened through plugin_read')
  } finally { await new Promise((resolve) => elsewhere.close(resolve)) }
})

test('PLG-FIND-ST-04 killed during a search: main hears once that it was dropped, no Session goes on, and another request is free', TIME, async () => {
  await d.h.call('piSearch', { script: [[{ text: 'FBTEST thinking for a long time', deltas: 30, delayMs: 1000 }, ...call('plugin_result', { status: 'none', reason: 'FBTEST late' })]] })
  await d.ask('plugin_install', { looking_for: 'FBTEST a third thing' })
  assert.match((await d.ask('plugin_remove', { package: FOUND })).refused ?? 'not refused', /search.*running/i)
  await d.h.kill()
  await d.boot()
  assert.match(await outcome(), /restarted.*search|search.*restarted/is)
  assert.deepEqual([await d.cards(), await d.h.call('piSearches')], [[], []], 'the search is not started again')
  assert.equal((await d.ask('plugin_install', { package: OTHER })).value.status, 'asked')
})

test('PLG-FIND-DT-05 a device without pnpm: main is told exactly that, for a folder and for a package, whether nothing is there or the launcher’s own wrapper finds none', TIME, async () => {
  const bin = path.join(d.scratch, 'bin')
  fs.mkdirSync(bin)
  for (const name of ['sh', 'uname', 'env']) fs.symlinkSync(execFileSync('which', [name], { encoding: 'utf8' }).trim(), path.join(bin, name))
  const wrapper = { command: process.execPath, args: ['-e', "console.error('sh: pnpm: not found'); process.exit(127)", '--'], env: {} }
  for (const [what, options] of Object.entries({ 'no pnpm on PATH': { env: { PATH: bin } }, 'the wrapper exits with 127': { packageManager: wrapper } })) {
    await d.h.stop()
    await d.boot(options)
    assert.match((await d.ask('plugin_install', { folder: d.folder('fbtest-mine') })).refused ?? 'not refused', /no pnpm on this device/, what + ', a folder')
    const earlier = (await d.cards())[0]?.cardId
    const { refused } = await d.ask('plugin_install', { package: OTHER })
    if (refused === undefined) {
      await d.answer(await d.card(earlier), ZH.install)
      assert.match(await outcome(), /no pnpm on this device/, what + ', a package')
    } else assert.match(refused, /no pnpm on this device/, what + ', a package')
  }
})
