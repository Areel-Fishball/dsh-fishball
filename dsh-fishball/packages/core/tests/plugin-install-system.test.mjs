/**
 * Installing plugins from the chat on a real DSH that runs Fishball and nothing else (DESIGN §43), from the requirement alone: main's
 * two tools, the owner's card and click, DSH's own installer with the pnpm on PATH, and what main is told. Each case goes on from the
 * one before it, as one device would. The request module's own tables: plugin-install; the search: plugin-install-search-system.
 * Techniques: use cases, state transition (install, replace, remove, crash and reload of core alone in the middle), decision table (refusals, how a package fails),
 * error guessing (scripts declined for one plugin, another one failing).
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { deferred, untilOrFail } from 'fishball-test-helpers/wait'
import { LABEL } from './plugin-install/installs-world.mjs'
import { PLUGIN, contentOf, device, optionsOn, wordsOn } from './plugin-install/system-world.mjs'

const EN = LABEL.en
const MINE = 'fbtest-mine', PUBLISHED = '@fbtest/published', BROKEN = 'fbtest-broken', OTHER_DSH = 'fbtest-other-dsh', LIBRARY = 'fbtest-library'
const TIME = Object.freeze({ timeout: 240_000 })
/** The pnpm all cases run with. Older ones than 11 skip install scripts without a word, so there is no card about them. */
const PNPM = execFileSync('pnpm', ['--version'], { cwd: os.tmpdir(), encoding: 'utf8' }).trim().split('\n').at(-1)
const NO_SCRIPTS_CARD = Number.parseInt(PNPM, 10) < 11 && 'needs pnpm 11 or newer, PATH has ' + PNPM
let d, mine
let outcomes = 0
const outcome = () => d.hears(++outcomes)

before(async () => {
  d = await device()
  // Its own scripts and pnpmfile would leave a file behind if packing ran them.
  const leave = (name) => `node -e "require('fs').writeFileSync('${name}','x')"`
  mine = d.folder(MINE, { manifest: { scripts: { prepack: leave('ran-prepack'), prepare: leave('ran-prepare'), postpack: leave('ran-postpack') } } })
  fs.writeFileSync(path.join(mine, '.pnpmfile.cjs'), "require('fs').writeFileSync(__dirname + '/ran-pnpmfile', 'x'); module.exports = {}\n")
  await d.publish(PUBLISHED)
  await d.publish(BROKEN, { manifest: { exports: './dist/none.js' } })
  await d.publish(OTHER_DSH, { manifest: { engines: { dsh: '^9.0.0' } } })
  await d.publish(LIBRARY, { manifest: { dsh: undefined } })
  await d.boot()
}, TIME)
after(() => d?.end())

test('PLG-SYS-UC-01 the owner’s folder: main asks, words alone install nothing, the click installs it with its dependency, and main hears it once', TIME, async () => {
  const source = contentOf(mine)
  const { value } = await d.ask('plugin_install', { folder: mine })
  assert.deepEqual([value.status, value.package, value.version], ['asked', MINE, '1.0.0'])
  const card = await d.card()
  assert.deepEqual(optionsOn(card), [EN.install, EN.dont])
  assert.equal(card.questions[0].choiceRequired, true)
  for (const part of [MINE + ' 1.0.0', mine]) assert.ok(wordsOn(card).includes(part), wordsOn(card))

  await d.answer(card, undefined, 'yes please, install it')
  const again = await d.card()
  assert.equal(again.cardId, card.cardId, 'the card is still open')
  assert.equal(await d.running(), undefined)
  assert.deepEqual(await d.told(), [])

  assert.equal((await d.answer(again, EN.install)).status, 200)
  assert.match(await outcome(), /fbtest-mine 1\.0\.0 is installed and runs/)
  assert.deepEqual(await d.running(), { plugin: MINE, version: '1.0.0', revision: 'first', word: PLUGIN.word }, 'it runs in this very process')
  assert.deepEqual(await d.cards(), [])
  assert.equal(d.packed().length, 1, 'the packed copy stays')
  assert.deepEqual(contentOf(mine), source, 'the folder is as it was: its scripts did not run and nothing was installed in it')
})

test('PLG-SYS-ST-02 later changes in the folder need a new request, which replaces the plugin under the same version number', TIME, async () => {
  d.folder(MINE, { revision: 'second' })
  assert.equal((await d.running()).revision, 'first', 'the owner agreed to a copy')
  await d.ask('plugin_install', { folder: mine })
  const card = await d.card()
  assert.match(wordsOn(card), /Replaces\D*1\.0\.0/)
  d.folder(MINE, { revision: 'third' })
  await d.answer(card, EN.install, 'FBTEST only the second one')
  const told = await outcome()
  assert.match(told, /is installed/)
  assert.match(told, /FBTEST only the second one/, 'the owner’s words beside the yes')
  assert.equal((await d.running()).revision, 'second', 'what was there when main asked')
  assert.equal(d.packed().length, 1, 'only the installed copy is left')
})

test('PLG-SYS-ST-03 a restart keeps the plugin and an open card; the removal on it stops the plugin and frees its copy', TIME, async () => {
  assert.equal((await d.ask('plugin_remove', { package: MINE })).value.status, 'asked')
  const { cardId } = await d.card()
  await d.h.stop()
  await d.boot()
  assert.equal((await d.running()).revision, 'second', 'installed over a restart')
  const card = await d.card()
  assert.equal(card.cardId, cardId)
  assert.deepEqual(optionsOn(card), [EN.remove, EN.keep])
  await d.answer(card, EN.remove)
  assert.match(await outcome(), /fbtest-mine 1\.0\.0 is uninstalled/)
  assert.equal(await d.running(), undefined)
  assert.deepEqual(d.packed(), [])
})

test('PLG-SYS-DT-04 what cannot be installed or removed is refused to main at once, with no card', TIME, async () => {
  const rows = [
    ['plugin_install', {}, /exactly one/i], ['plugin_install', { package: PUBLISHED, folder: mine }, /exactly one/i],
    ['plugin_install', { package: 'fbtest-nowhere' }, /fbtest-nowhere/], ['plugin_install', { package: LIBRARY }, /not a DSH plugin/], ['plugin_install', { package: 'github:fbtest/plugin' }, /npm/],
    ['plugin_install', { package: 'fishball-core' }, /part of Fishball/], ['plugin_install', { folder: 'fbtest-mine' }, /absolute/], ['plugin_install', { folder: d.scratch }, /package\.json/],
    ['plugin_remove', { package: 'fishball-core' }, /part of Fishball/], ['plugin_remove', { package: 'fishball-taskboard' }, /part of Fishball/], ['plugin_remove', { package: PUBLISHED }, /not an installed/],
  ]
  for (const [tool, args, pattern] of rows) {
    const { refused } = await d.ask(tool, args)
    assert.match(refused ?? 'not refused', pattern, tool + ' ' + JSON.stringify(args))
  }
  assert.deepEqual(await d.cards(), [])
})

test('PLG-SYS-ST-05 an npm package: the click installs the version on the card, also with high-risk approval off and a newer one published since', TIME, async () => {
  assert.deepEqual(await d.h.call('mutate', { ns: 'fishball-core', ops: [{ op: 'set', path: ['approvals', 'highRiskNeedsUser'], value: false }] }), { ok: true })
  await d.ask('plugin_install', { package: PUBLISHED })
  const card = await d.card()
  assert.ok(wordsOn(card).includes(PUBLISHED + ' 1.0.0'), wordsOn(card))
  assert.match(wordsOn(card), /not on it/)
  assert.equal(await d.running(), undefined, 'nothing before the click')
  await d.publish(PUBLISHED, { version: '1.1.0' })
  await d.answer(card, EN.install)
  assert.match(await outcome(), /@fbtest\/published 1\.0\.0 is installed and runs/)
  assert.equal((await d.running()).version, '1.0.0')
  assert.match((await d.ask('plugin_install', { package: PUBLISHED })).refused ?? 'not refused', /installed already|already installed/)
  await d.ask('plugin_remove', { package: PUBLISHED })
  await d.answer(await d.card(), EN.remove)
  assert.match(await outcome(), /is uninstalled/)
})

test('PLG-SYS-DT-06 a package that needs another DSH is not installed, one that does not start is, and main is told which', TIME, async () => {
  await d.ask('plugin_install', { package: OTHER_DSH })
  await d.answer(await d.card(), EN.install)
  const other = await outcome()
  assert.match(other, /not installed/)
  assert.match(other, /another DSH version/)
  assert.equal(await d.h.call('piListed', { name: OTHER_DSH }), null)

  await d.ask('plugin_install', { package: BROKEN })
  await d.answer(await d.card(), EN.install)
  const broken = await outcome()
  assert.match(broken, /installed but did not start/)
  assert.match(broken, /none\.js/, 'the installer’s own reason')
  await d.ask('plugin_remove', { package: BROKEN })
  await d.answer(await d.card(), EN.remove)
  assert.match(await outcome(), /is uninstalled/)
  assert.equal(await d.h.call('piListed', { name: BROKEN }), null)
})

test('PLG-SYS-ST-07 killed in the middle of an installation: main hears once what DSH’s list says, nothing is run again, and it can be asked again', TIME, async () => {
  const held = deferred()
  d.registry.held = held.promise
  await d.publish(PUBLISHED, { version: '1.2.0' })
  await d.ask('plugin_install', { package: PUBLISHED })
  await d.answer(await d.card(), EN.install, 'FBTEST before the kill')
  assert.match((await d.ask('plugin_install', { folder: mine })).refused ?? 'not refused', /wait/, 'busy meanwhile')
  await d.h.kill()
  held.resolve()
  d.registry.held = undefined
  await d.boot()
  assert.match(await outcome(), /restarted.*did not finish.*FBTEST before the kill/s, 'with the owner’s words beside the yes')
  assert.equal(await d.h.call('piListed', { name: PUBLISHED }), null, 'as DSH’s list says')
  assert.deepEqual(await d.cards(), [])
  assert.equal(await d.running(), undefined, 'nothing was installed again')
  await d.ask('plugin_install', { package: PUBLISHED })
  await d.answer(await d.card(), EN.install)
  assert.match(await outcome(), /1\.2\.0 is installed and runs/)
  assert.equal((await d.running()).version, '1.2.0')
})

test('PLG-SYS-ST-09 core alone goes off and on while DSH installs: main hears one outcome, the true one, and the plugin runs', TIME, async (t) => {
  /** `whileHeld`: core is back before the installation ends. DSH switches a plugin off under the lock its installation holds, so there core goes only afterwards. */
  const ways = [
    ['1.3.0', 'switched off and on', false, async () => { await d.h.call('disableCoreAt'); return d.h.call('enableCore') }],
    ['1.4.0', 'reloaded', true, () => d.h.call('piReloadCore')],
  ]
  for (const [version, way, whileHeld, reload] of ways) await t.test('PLG-SYS-ST-09 ' + way, async (t) => {
    await d.ask('plugin_remove', { package: PUBLISHED })
    await d.answer(await d.card(), EN.remove)
    assert.match(await outcome(), /is uninstalled/)
    await d.publish(PUBLISHED, { version })
    const held = deferred()
    d.registry.held = held.promise
    let back
    try {
      await d.ask('plugin_install', { package: PUBLISHED })
      await d.answer(await d.card(), EN.install, 'FBTEST beside the yes')
      await untilOrFail(() => d.registry.asked.some((asked) => asked.endsWith(version + '.tgz')), 20_000, 'pnpm asks for the tarball', 50)
      back = reload()
      const first = await Promise.race([back.then(() => 'core is back'), new Promise((resolve) => setTimeout(resolve, whileHeld ? 30_000 : 3000, 'core waits for the installation'))])
      t.diagnostic(way + ': ' + first)
      if (whileHeld) {
        assert.equal(first, 'core is back')
        assert.match((await d.ask('plugin_install', { package: BROKEN })).refused ?? 'not refused', /wait/, 'busy: the installation still runs')
        assert.equal((await d.told()).length, outcomes, 'nothing is told yet')
        assert.deepEqual(await d.cards(), [])
      }
    } finally {
      held.resolve()
      d.registry.held = undefined
    }
    assert.equal(await back, true, 'core runs again')
    const told = await outcome()
    assert.ok(told.includes(PUBLISHED + ' ' + version + ' is installed and runs'), told)
    assert.match(told, /FBTEST beside the yes/)
    assert.deepEqual(await d.running(), { plugin: PUBLISHED, version, revision: 'first', word: PLUGIN.word })
    assert.deepEqual(await d.cards(), [])
    assert.equal((await d.told()).length, outcomes, 'still one')
  })
})

test('PLG-SYS-EG-08 scripts declined for one plugin stay out of another one’s failure, and asking for the first again brings its scripts card back', { ...TIME, skip: NO_SCRIPTS_CARD }, async () => {
  const SCRIPTED = 'fbtest-scripted', BUILDS = 'fbtest-builds', FAILING = 'fbtest-failing', MISSING = 'fbtest-missing'
  const ran = path.join(d.scratch, 'ran-postinstall')
  const builds = path.join(d.scratch, 'builds')
  fs.mkdirSync(builds)
  fs.writeFileSync(path.join(builds, 'package.json'), JSON.stringify({ name: BUILDS, version: '1.0.0', scripts: { postinstall: `node -e "require('fs').writeFileSync('${ran}','x')"` } }))
  await d.registry.publish(builds)
  await d.publish(SCRIPTED, { manifest: { dependencies: { [PLUGIN.dependency]: '1.0.0', [BUILDS]: '1.0.0' } } })
  await d.publish(FAILING, { manifest: { dependencies: { [PLUGIN.dependency]: '1.0.0', [MISSING]: '1.0.0' } } })
  await d.ask('plugin_remove', { package: PUBLISHED })
  await d.answer(await d.card(), EN.remove)
  assert.match(await outcome(), /is uninstalled/)
  /** main asks for the plugin, the owner agrees, pnpm stops at the scripts. */
  const scriptsCard = async () => {
    await d.ask('plugin_install', { package: SCRIPTED })
    const first = await d.card()
    await d.answer(first, EN.install)
    const card = await d.card(first.cardId)
    assert.deepEqual(optionsOn(card), [EN.scripts, EN.scriptsNo])
    assert.ok(wordsOn(card).includes(BUILDS + '@1.0.0'), wordsOn(card))
    return card
  }

  await d.answer(await scriptsCard(), EN.scriptsNo, 'FBTEST never run that')
  assert.match(await outcome(), /FBTEST never run that/)

  await d.ask('plugin_install', { package: FAILING })
  await d.answer(await d.card(), EN.install)
  const failed = await outcome()
  assert.match(failed, /fbtest-failing 1\.0\.0 was not installed/)
  assert.match(failed, /fbtest-missing/, 'the installer’s own reason')
  assert.doesNotMatch(failed, /fbtest-builds/)
  assert.deepEqual(await d.cards(), [], 'no card about the other plugin’s scripts')
  assert.equal(fs.existsSync(ran), false, 'the declined script never ran')

  const card = await scriptsCard()
  assert.equal(fs.existsSync(ran), false, 'not before the owner’s yes')
  await d.answer(card, EN.scripts)
  assert.match(await outcome(), /fbtest-scripted 1\.0\.0 is installed and runs/)
  assert.equal(fs.existsSync(ran), true, 'its script ran')
  assert.equal((await d.running()).plugin, SCRIPTED)
})
