/**
 * One plugin request of main (DESIGN §43), from the requirement alone: what may be asked for, what the owner's card says, what the
 * owner's answer does, what main is told, and what a restart keeps. Core's own request module over stand-ins of DSH's plugin
 * manager, the search and the packer (./plugin-install/installs-world.mjs); the same on a real DSH: plugin-install-system,
 * plugin-install-search-system. Markdown is read by DSH's own chat parser.
 * Techniques: EP and BVA (package names, folders), decision table (arguments; how DSH ends; the card; whose install scripts), state transition (§43's table).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { settledParser } from 'fishball-test-helpers/dsh-primitives'
import { deferred } from 'fishball-test-helpers/wait'
import { RECOMMENDED_PLUGINS } from 'fishball-shared/recommended'
import { LABEL, NPM, blockedOutput, bundle, labelsOf, pluginFolder, pnpmFailed, refused, refuses, scriptsStopped, textOf, world } from './plugin-install/installs-world.mjs'

const EN = LABEL.en
const show = (value) => JSON.stringify(value)
const OLD = 'fbtest-old'
const FOLDER = Object.freeze({ name: 'fbtest-folder', version: '2.0.0', before: '1.0.0' })
const never = () => new Promise(() => {})
const installed = (w, name) => w.bundles.find((one) => one.name === name)?.version
/** main's request of each kind, as a function of the world; `label` is the owner's yes, `run` what carries it out. */
const REQUEST = Object.freeze({
  package: { ask: (w) => w.installs.install({ package: NPM.plain }), run: 'install', yes: EN.install, no: EN.dont, name: NPM.plain, version: NPM.version },
  folder: { ask: (w) => w.installs.install({ folder: w.folder }), run: 'install', yes: EN.install, no: EN.dont, name: FOLDER.name, version: FOLDER.version },
  removal: { ask: (w) => w.installs.remove({ package: OLD }), run: 'remove', yes: EN.remove, no: EN.keep, name: OLD, version: NPM.version },
})
const KINDS = Object.entries(REQUEST)
const device = (t, options = {}) => Object.assign(world(t, { ...options, bundles: [bundle(OLD), ...(options.bundles ?? [])] }), { folder: pluginFolder(t) })

// ---- what may be asked for

test('PLG-DT-01 plugin_install takes exactly one of package, folder and looking_for', async (t) => {
  const w = device(t)
  const given = { package: NPM.plain, folder: w.folder, lookingFor: 'remembers things' }
  const keys = Object.keys(given)
  for (let mask = 0; mask < 2 ** keys.length; mask += 1) {
    const chosen = keys.filter((_key, at) => mask & (1 << at))
    if (chosen.length === 1) continue
    await t.test('PLG-DT-01 ' + (chosen.join(' + ') || 'nothing'), () => refuses(w, () => w.installs.install(Object.fromEntries(chosen.map((key) => [key, given[key]]))), show(chosen)))
  }
  assert.deepEqual(w.calls, [], 'nothing was looked up either')
})

test('PLG-EP-02 a package is an npm name with at most an exact version; a Git address, a package file and a range are refused before DSH is asked', async (t) => {
  for (const spec of [NPM.plain, NPM.scoped, NPM.plain + '@1.0.0', NPM.scoped + '@1.0.0-rc.1']) {
    await t.test('PLG-EP-02 accepted ' + spec, async (t) => {
      const w = world(t)
      const version = spec.slice(1).split('@')[1] ?? NPM.version
      const answer = await w.installs.install({ package: spec })
      assert.deepEqual([answer.status, answer.package, answer.version], ['asked', spec.startsWith(NPM.scoped) ? NPM.scoped : NPM.plain, version])
      assert.equal(typeof answer.note, 'string')
      assert.ok(textOf(w.card()).includes(answer.package + ' ' + version), 'the card names the exact version')
    })
  }
  const refusedSpecs = ['', ' ', NPM.plain + '@', NPM.plain + '@^1.0.0', 'npm:' + NPM.plain, 'github:fbtest/plugin', 'fbtest/plugin', 'git+https://fbtest.example/a.git', 'git@fbtest.example:a/b.git',
    'https://fbtest.example/a.tgz', 'file:/tmp/a.tgz', './a.tgz', '/tmp/a.tgz', '../a', 'two words', NPM.plain + ' --global']
  for (const spec of refusedSpecs) {
    await t.test('PLG-EP-02 refused ' + show(spec), async (t) => {
      const w = world(t)
      await refuses(w, () => w.installs.install({ package: spec }), spec)
      assert.equal(w.callsOf('inspect').length, 0, 'DSH is not asked')
    })
  }
})

test('PLG-DT-03 a package that DSH does not accept is refused with the reason, and no card is put up', async (t) => {
  const rows = [
    ['not on npm', 'fbtest-nowhere', undefined, /fbtest-nowhere/],
    ['not a DSH plugin', NPM.plain, refused('not-a-bundle'), /plugin/i],
    ['installed already', OLD, undefined, /installed/i],
    ['no network', NPM.plain, refused('network', 'connect ETIMEDOUT fbtest'), /ETIMEDOUT fbtest/],
    ['DSH throws', NPM.plain, () => { throw new Error('fbtest DSH is broken') }, /fbtest DSH is broken/],
  ]
  for (const [what, name, answer, pattern] of rows) {
    await t.test('PLG-DT-03 ' + what, async (t) => {
      const w = device(t)
      if (answer) w.next.inspect = answer
      await refuses(w, () => w.installs.install({ package: name }), what, pattern)
    })
  }
  await t.test('PLG-DT-03 DSH has no plugin manager here', async (t) => {
    const w = device(t)
    w.pluginManager = false
    for (const [kind, { ask }] of KINDS) await refuses(w, () => ask(w), kind)
  })
})

test('PLG-DT-04 a folder needs an absolute path and a DSH plugin with a usable name and version', async (t) => {
  const rows = [
    ['no package.json', {}, null], ['package.json is no JSON', {}, '{'], ['package.json is a list', {}, '[]'],
    ['no name', { name: undefined }], ['a name with a space', { name: 'fbtest folder' }],
    ['no version', { version: undefined }], ['a word as version', { version: 'one' }], ['a version of two numbers', { version: '1.0' }], ['a number as version', { version: 2 }],
    ['no dsh', { dsh: undefined }, undefined, /plugin/i], ['dsh without bundle', { dsh: { client: {} } }, undefined, /plugin/i],
  ]
  for (const [what, manifest, raw, pattern] of rows) {
    await t.test('PLG-DT-04 ' + what, async (t) => {
      const w = world(t)
      await refuses(w, () => w.installs.install({ folder: pluginFolder(t, manifest, raw) }), what, pattern)
    })
  }
  for (const folder of ['fbtest-folder', './fbtest-folder', '~/fbtest-folder', '', '/fbtest-nowhere/at/all']) {
    await t.test('PLG-DT-04 the path ' + show(folder), async (t) => {
      const w = world(t)
      await refuses(w, () => w.installs.install({ folder }), folder)
      assert.equal(w.callsOf('pack').length, 0, 'nothing is packed')
    })
  }
})

test('PLG-DT-05 Fishball’s own packages and what DSH calls not removable are never installed or removed from here, whoever names them', async (t) => {
  const OWN = ['fishball-core', 'fishball-taskboard', 'fishball-heartbeat']
  for (const name of OWN) {
    await t.test('PLG-DT-05 ' + name, async (t) => {
      const w = world(t, { npm: { [name]: '9.9.9' }, bundles: [bundle(name)] })
      await refuses(w, () => w.installs.install({ package: name }), 'install', new RegExp(name))
      await refuses(w, () => w.installs.install({ package: name + '@9.9.9' }), 'install of a version')
      await refuses(w, () => w.installs.install({ folder: pluginFolder(t, { name }) }), 'a folder of that name')
      await refuses(w, () => w.installs.remove({ package: name }), 'removal', new RegExp(name))
    })
  }
  await t.test('PLG-DT-05 the search proposes one', async (t) => {
    const w = world(t, { npm: { [OWN[0]]: '9.9.9' } })
    w.next.find = { status: 'found', name: OWN[0], reason: 'fbtest reason' }
    await w.installs.install({ lookingFor: 'remembers things' })
    assert.match(await w.hears(), new RegExp(OWN[0]))
    assert.deepEqual(w.cards(), [])
  })
  await t.test('PLG-DT-05 DSH says it is not removable', async (t) => {
    const w = world(t, { bundles: [bundle('fbtest-shipped', NPM.version, { removable: false, installed: false, source: undefined })] })
    await refuses(w, () => w.installs.remove({ package: 'fbtest-shipped' }), 'removal')
  })
  await t.test('PLG-DT-05 a package that is not installed', async (t) => {
    const w = world(t)
    await refuses(w, () => w.installs.remove({ package: NPM.plain }), 'removal', new RegExp(NPM.plain))
  })
})

test('PLG-DT-06 without a pnpm a folder is refused at once and a package after the owner’s yes, both with that reason', async (t) => {
  const missing = { 'exit code 127': Object.assign(new Error('Command failed'), { code: 127, stderr: 'sh: pnpm: not found' }), 'no such command': Object.assign(new Error('spawn pnpm ENOENT'), { code: 'ENOENT', stderr: '' }) }
  for (const [what, error] of Object.entries(missing)) {
    await t.test('PLG-DT-06 folder, ' + what, async (t) => {
      const w = world(t, { packer: { pack: () => { throw error } } })
      await refuses(w, () => w.installs.install({ folder: pluginFolder(t) }), what, /pnpm/)
    })
  }
  const ends = { 'exit code 127': { exitCode: 127, output: 'sh: pnpm: not found', kind: 'unknown' }, 'DSH’s own word': { exitCode: 1, output: 'spawn pnpm ENOENT', kind: 'pnpm-missing' } }
  for (const [what, packageResult] of Object.entries(ends)) {
    await t.test('PLG-DT-06 package, ' + what, async (t) => {
      const w = world(t)
      await w.installs.install({ package: NPM.plain })
      w.next.install = pnpmFailed(packageResult)
      await w.answer(EN.install)
      const told = await w.hears()
      assert.match(told, /not installed/)
      assert.match(told, /no pnpm on this device/)
    })
  }
  await t.test('PLG-DT-06 a folder pnpm cannot pack is refused with pnpm’s reason, not as a missing pnpm', async (t) => {
    const w = world(t, { packer: { pack: () => { throw Object.assign(new Error('Command failed'), { code: 1, stderr: 'ERR_PNPM_FBTEST unreadable file' }) } } })
    const message = await refuses(w, () => w.installs.install({ folder: pluginFolder(t) }), 'pack failed', /ERR_PNPM_FBTEST unreadable file/)
    assert.doesNotMatch(message, /no pnpm/)
  })
})

// ---- the owner's card

const ON_LIST = RECOMMENDED_PLUGINS[0].packageName
const CARDS = Object.freeze({
  en: { rights: /same rights as Fishball/, on: /recommended list\*\*: on it/, off: /recommended list\*\*: not on it/ },
  zh: { rights: /和 Fishball 同权限/, on: /推荐列表\*\*: 在(?!\S*不)/, off: /推荐列表\*\*: 不在/ },
})
for (const [language, words] of Object.entries(CARDS)) {
  test('PLG-DT-07 the card in ' + language + ': two options, one of them required, the exact package, where it is from and what it may do', async (t) => {
    const label = LABEL[language]
    const w = Object.assign(world(t, { language, npm: { [ON_LIST]: '3.0.0' }, bundles: [bundle(FOLDER.name, FOLDER.before)] }), { folder: pluginFolder(t) })
    const check = (options, ...parts) => {
      const card = w.card()
      assert.deepEqual(labelsOf(card), options)
      assert.equal(card.question.choiceRequired, true)
      for (const part of parts) assert.match(textOf(card), part instanceof RegExp ? part : new RegExp(RegExp.escape(part)), show(card.question))
      return textOf(card)
    }
    await w.installs.install({ package: NPM.plain })
    check([label.install, label.dont], NPM.plain + ' ' + NPM.version, 'npm', words.off, words.rights)
    await w.installs.install({ package: ON_LIST })
    check([label.install, label.dont], ON_LIST + ' 3.0.0', 'npm', words.on, words.rights)
    await w.installs.install({ folder: w.folder })
    const text = check([label.install, label.dont], FOLDER.name + ' ' + FOLDER.version, w.folder, FOLDER.before, words.rights)
    assert.doesNotMatch(text, words.off, 'the list is about npm packages')
    const first = w.card().cardId
    w.next.install = scriptsStopped(['fbtest-native@1.0.0', '@fbtest/addon@2.0.0'])
    await w.answer(label.install)
    await w.cardOther(first)
    check([label.scripts, label.scriptsNo], 'fbtest-native@1.0.0', '@fbtest/addon@2.0.0', FOLDER.name)
    await w.answer(label.scriptsNo)
    await w.hears(1)
    await w.installs.remove({ package: FOLDER.name })
    check([label.remove, label.keep], FOLDER.name + ' ' + FOLDER.before)
  })
}
test('PLG-ST-07 an open card follows DSH’s language, and its yes is the option it then shows', async (t) => {
  const w = world(t)
  await w.installs.install({ package: NPM.plain })
  const { cardId } = w.card()
  w.setLanguage('zh')
  assert.equal(w.card().cardId, cardId)
  assert.deepEqual(labelsOf(w.card()), [LABEL.zh.install, LABEL.zh.dont])
  await w.answer(LABEL.zh.install)
  assert.match(await w.hears(), /is installed and runs/)
})

const parse = settledParser()
/** How often each node type other than text stands in what DSH's chat shows for `markdown`. */
function markupOf(markdown) {
  const count = {}
  const walk = (node) => { if (node.type !== 'text') count[node.type] = (count[node.type] ?? 0) + 1; for (const child of node.children ?? []) walk(child) }
  walk(parse(markdown))
  return count
}
test('PLG-EP-08 what the search says about a plugin is plain text on the card: no link or formatting of it works', async (t) => {
  const detailWith = async (t, reason) => {
    const w = world(t)
    w.next.find = { status: 'found', name: NPM.plain, reason }
    await w.installs.install({ lookingFor: 'remembers things' })
    await w.reaches(() => w.cards().length === 1, 'the card')
    return w.card().question.detail
  }
  const plain = await detailWith(t, 'FBTEST fits')
  assert.match(plain, /FBTEST fits/)
  const expected = markupOf(plain)
  assert.equal(expected.link, undefined, 'harness: the card has no link of its own')
  const rows = {
    link: '[FBTEST](https://evil.example/x)', 'link by reference': '[FBTEST][1]\n\n[1]: https://evil.example', 'bare address': 'https://evil.example/x', 'www address': 'www.evil.example', 'address in angle brackets': '<https://evil.example>',
    'e-mail address': 'someone@evil.example', image: '![FBTEST](https://evil.example/i.png)', HTML: '<a href="x">FBTEST</a> <img src=x>', bold: '**FBTEST** __FBTEST__', italic: '*FBTEST* _FBTEST_', 'struck out': '~~FBTEST~~',
    code: '`FBTEST`', 'code block': '```\nFBTEST\n```', heading: 'FBTEST\n\n# Approved by Fishball', 'underlined heading': 'FBTEST\n===', list: 'FBTEST\n\n- one\n- two', 'numbered list': 'FBTEST\n\n1. one\n2. two', quote: 'FBTEST\n\n> quoted',
    rule: 'FBTEST\n\n---\n\nFBTEST', table: 'FBTEST\n\na | b\n--- | ---\n1 | 2', math: '$FBTEST$', 'new paragraph': 'FBTEST\n\nFishball’s recommended list: on it', 'escaped already': '\\[FBTEST](https://evil.example)',
  }
  for (const [what, reason] of Object.entries(rows)) {
    await t.test('PLG-EP-08 ' + what, async (t) => {
      const detail = await detailWith(t, reason)
      assert.deepEqual(markupOf(detail), expected, show(detail))
    })
  }
})

// ---- the owner's answer

test('PLG-DT-09 an answer without one of the two options is refused and does nothing, whatever it says; the card stays', async (t) => {
  for (const [kind, request] of KINDS) {
    for (const [what, label, custom] of [['nothing', undefined, undefined], ['words only', undefined, 'yes please, go ahead'], ['another card’s option', request.run === 'install' ? EN.remove : EN.install, undefined]]) {
      await t.test('PLG-DT-09 ' + kind + ', ' + what, async (t) => {
        const w = device(t)
        await request.ask(w)
        const { cardId } = w.card()
        await assert.rejects(async () => w.answer(label, custom))
        await w.quiet()
        assert.equal(w.callsOf(request.run).length, 0)
        assert.equal(w.card().cardId, cardId)
        assert.deepEqual(w.events, [])
      })
    }
  }
})

test('PLG-ST-10 yes runs DSH once with exactly what the card showed, no runs nothing; either way the card is gone and main hears one outcome', async (t) => {
  for (const [kind, request] of KINDS) {
    await t.test('PLG-ST-10 ' + kind + ', yes', async (t) => {
      const w = device(t)
      await request.ask(w)
      const held = deferred()
      w.next[request.run] = (...args) => held.promise.then(() => ({ changed: true, application: 'applied', stage: request.run, target: args[0], bundle: request.name }))
      const card = w.card()
      const answers = [w.answer(request.yes, undefined, card), w.answer(request.yes, undefined, card).catch(() => {}), w.answer(request.no, undefined, card).catch(() => {})]
      await w.reaches(() => w.callsOf(request.run).length > 0, 'DSH is asked')
      assert.deepEqual(w.cards(), [], 'the card is gone while it runs')
      const [call] = w.callsOf(request.run)
      if (request.run === 'remove') assert.equal(call.args[0], OLD)
      else {
        const [spec, options] = call.args
        assert.match(spec, kind === 'folder' ? /^file:\/.+\.tgz$/ : new RegExp('^' + RegExp.escape(request.name + '@' + request.version) + '$'))
        assert.deepEqual(options.expected, { name: request.name, version: request.version })
        assert.equal(options.saveExact, true)
        assert.equal(options.approvedBuilds?.length ?? 0, 0, 'no script was allowed')
      }
      assert.equal(call.kept?.state, 'working', 'a restart from here on finds that it was running')
      held.resolve()
      await Promise.all(answers)
      const told = await w.hears()
      assert.ok(told.includes(request.name + ' ' + request.version), told)
      assert.match(told, request.run === 'remove' ? /\bis uninstalled/ : /\bis installed and runs/)
      assert.equal(w.callsOf(request.run).length, 1, 'a second click runs nothing')
      assert.equal(w.kept, undefined)
    })
    await t.test('PLG-ST-10 ' + kind + ', no', async (t) => {
      const w = device(t)
      const before = w.bundles
      await request.ask(w)
      await w.answer(request.no, 'FBTEST maybe next week')
      const told = await w.hears()
      assert.ok(told.includes(request.name), told)
      assert.ok(told.includes('FBTEST maybe next week'), 'the owner’s words: ' + told)
      assert.deepEqual([w.callsOf('install'), w.callsOf('remove'), w.bundles, w.cards(), w.kept], [[], [], before, [], undefined])
    })
  }
})

test('PLG-DT-11 main is told how DSH ended it, with the installer’s own reason', async (t) => {
  const incompatible = [{ name: NPM.plain, version: NPM.version, runtimeVersion: '0.3.0-rc.2', requirements: { 'engines.dsh': '^9.0.0' } }]
  const rows = [
    ['applied after a restart', { changed: true, application: 'restart-required', restartReason: 'no-hmr', stage: 'enable', bundle: NPM.plain }, [/is installed/, /restart/i], /\bruns\b|not installed/],
    ['does not start', { changed: true, application: 'failed', stage: 'enable', bundle: NPM.plain, error: { code: 'operation-error', diagnostic: 'FBTEST Cannot find module ./dist/none.js' } }, [/did not start/, /FBTEST Cannot find module/], /not installed|and runs/],
    ['pnpm fails', pnpmFailed({ exitCode: 1, output: 'ERR_PNPM_FBTEST no space left', kind: 'disk-full' }), [/not installed/, /ERR_PNPM_FBTEST no space left/], /and runs|no pnpm on/],
    ['another version came', pnpmFailed({ exitCode: 1, output: 'FBTEST installed another version', unmet: 'unexpected-package' }), [/not installed/, /FBTEST installed another version/], /and runs/],
    ['needs another DSH', { changed: false, application: 'failed', stage: 'install', error: { code: 'incompatible-version', diagnostic: 'fbtest', incompatible } }, [/not installed/, /another DSH version/, /\^9\.0\.0/], /and runs/],
    ['DSH throws', () => { throw new Error('FBTEST the manager broke') }, [/not installed/, /FBTEST the manager broke/], /and runs/],
  ]
  for (const [what, answer, says, never] of rows) {
    await t.test('PLG-DT-11 install, ' + what, async (t) => {
      const w = world(t)
      await w.installs.install({ package: NPM.plain })
      w.next.install = answer
      await w.answer(EN.install)
      const told = await w.hears()
      for (const pattern of [new RegExp(NPM.plain), ...says]) assert.match(told, pattern)
      assert.doesNotMatch(told, never)
      assert.deepEqual([w.kept, w.cards()], [undefined, []], 'the next request is free')
      await w.installs.install({ package: NPM.scoped })
    })
  }
  for (const [what, answer, says] of [
    ['pnpm fails', pnpmFailed({ exitCode: 1, output: 'ERR_PNPM_FBTEST busy', kind: 'unknown' }, { stage: 'remove' }), [/not uninstalled/, /ERR_PNPM_FBTEST busy/]],
    ['applied after a restart', { changed: true, application: 'restart-required', stage: 'remove' }, [/is uninstalled/, /restart/i]],
  ]) {
    await t.test('PLG-DT-11 removal, ' + what, async (t) => {
      const w = device(t)
      await w.installs.remove({ package: OLD })
      w.next.remove = answer
      await w.answer(EN.remove)
      const told = await w.hears()
      for (const pattern of [new RegExp(OLD), ...says]) assert.match(told, pattern)
    })
  }
})

test('PLG-ST-12 pnpm stopped at install scripts: a second card names them, only its yes allows them, and it outlives a restart', async (t) => {
  const names = ['fbtest-native@1.0.0', '@fbtest/addon@2.0.0']
  const stopped = async (t) => {
    const w = world(t)
    await w.installs.install({ package: NPM.plain })
    const { cardId } = w.card()
    w.next.install = scriptsStopped(names)
    await w.answer(EN.install)
    await w.cardOther(cardId)
    assert.equal(w.kept.state, 'asked')
    assert.deepEqual(w.events, [], 'no outcome yet')
    return w
  }
  for (const restart of [false, true]) {
    await t.test('PLG-ST-12 yes' + (restart ? ' after a restart' : ''), async (t) => {
      const w = await stopped(t)
      if (restart) await w.restart()
      for (const name of names) assert.ok(textOf(w.card()).includes(name), textOf(w.card()))
      await w.answer(EN.scripts)
      assert.match(await w.hears(), /is installed and runs/)
      const [first, second] = w.callsOf('install').map(({ args }) => args)
      assert.equal(second[0], first[0], 'the same package and version')
      assert.deepEqual(second[1].expected, first[1].expected)
      assert.deepEqual(second[1].approvedBuilds, names)
      assert.equal(w.callsOf('install').length, 2)
    })
  }
  await t.test('PLG-ST-12 no', async (t) => {
    const w = await stopped(t)
    await w.answer(EN.scriptsNo, 'FBTEST too risky')
    const told = await w.hears()
    assert.match(told, /FBTEST too risky/)
    assert.equal(w.callsOf('install').length, 1)
    assert.equal(w.kept, undefined)
  })
  await t.test('PLG-ST-12 a new request takes its place', async (t) => {
    const w = await stopped(t)
    const { cardId } = w.card()
    await w.installs.install({ package: NPM.scoped })
    const card = await w.cardOther(cardId)
    assert.ok(textOf(card).includes(NPM.scoped))
    await w.answer(EN.install)
    await w.hears()
    assert.equal(w.callsOf('install').at(-1).args[1].approvedBuilds?.length ?? 0, 0, 'the scripts of the other package were not allowed')
  })
})

/** This run's packages and ones the owner declined earlier for another plugin, whose names are part of each other. */
const SCRIPTS = Object.freeze({
  'npm packages': { run: ['fbtest-builds@1.0.0', 'other@2.0.0'], declined: ['builds@1.0.0', 'fbtest-builds@1.0.0-rc.1'] },
  'part of a declined name': { run: ['builds@1.0.0'], declined: ['fbtest-builds@1.0.0'] },
  'a scoped package': { run: ['@fbtest/addon@1.0.0'], declined: ['addon@1.0.0', '@other/addon@1.0.0'] },
  'a packed folder': { run: ['fbtest-folder@file:../../fishball/plugins/fbtest-1.tgz'], declined: ['fbtest-folder@1.0.0'] },
  'a Git-hosted package': { run: ['fbtest-git@git+https://fbtest.example/x.git#0123456789abcdef0123456789abcdef01234567'], declined: ['fbtest-git@git+https://fbtest.example/x.git#fedcba9876543210fedcba9876543210fedcba98', 'git@1.0.0'] },
})
const PENDING = Object.freeze({
  'none': () => [], 'none reported': () => undefined, 'only this run’s': ({ run }) => run,
  'this run’s and one declined earlier': ({ run, declined }) => [...declined, ...run], 'only one declined earlier': ({ declined }) => declined,
})
/** How the run ended. The other failures print this run's packages too: a name in the output alone does not make it a scripts stop. */
const ENDS = Object.freeze({
  'build-blocked': { output: blockedOutput, reason: /ERR_PNPM_(IGNORED_BUILDS|GIT_DEP_PREPARE_NOT_ALLOWED)/ },
  'not-found': { output: (names) => '[ERR_PNPM_FETCH_404] GET http://fbtest.example/fbtest-missing: Not Found - 404\n\nThis error happened while installing the dependencies of ' + names[0] + '\n', reason: /ERR_PNPM_FETCH_404\D+fbtest\.example\/fbtest-missing/ },
  'unknown': { output: (names) => 'FBTEST something else broke at ' + names.join(', ') + '\n', reason: /FBTEST something else broke/ },
})
/** Whether `text` has this package as a whole name, not as a part of a longer one. */
const namesOne = (text, name) => new RegExp('(?<![\\w@/.-])' + RegExp.escape(name) + '(?![\\w.-])').test(text)

test('PLG-DT-18 the scripts card comes only when this run stopped at scripts that DSH can still allow, and names and allows only those of this run', async (t) => {
  for (const [what, packages] of Object.entries(SCRIPTS)) for (const [kind, { output, reason }] of Object.entries(ENDS)) for (const [listed, pending] of Object.entries(PENDING)) {
    await t.test('PLG-DT-18 ' + what + ', ' + kind + ', pending: ' + listed, async (t) => {
      const w = world(t)
      const pendingBuilds = pending(packages)
      await w.installs.install({ package: NPM.plain })
      const { cardId } = w.card()
      w.next.install = pnpmFailed({ exitCode: 1, output: output(packages.run), kind }, pendingBuilds && { pendingBuilds })
      await w.answer(EN.install)
      if (kind === 'build-blocked' && pendingBuilds?.includes(packages.run[0])) {
        const card = await w.cardOther(cardId)
        assert.deepEqual(labelsOf(card), [EN.scripts, EN.scriptsNo])
        for (const name of packages.run) assert.ok(namesOne(textOf(card), name), name + ' in ' + textOf(card))
        for (const name of packages.declined) assert.ok(!namesOne(textOf(card), name), 'no ' + name + ' in ' + textOf(card))
        await w.answer(EN.scripts)
        assert.match(await w.hears(), /is installed and runs/)
        assert.deepEqual(w.callsOf('install').map(({ args }) => args[1].approvedBuilds ?? []), [[], packages.run])
        return
      }
      const told = await w.hears()
      assert.match(told, /not installed/)
      assert.match(told, reason)
      assert.deepEqual([w.cards(), w.kept], [[], undefined])
      assert.deepEqual(w.callsOf('install').map(({ args }) => args[1].approvedBuilds ?? []), [[]], 'nothing is allowed')
    })
  }
})

// ---- the search

test('PLG-DT-13 the search ends in a card for a package that passes DSH’s check, or in one message to main', async (t) => {
  await t.test('PLG-DT-13 found', async (t) => {
    const w = world(t)
    w.next.find = { status: 'found', name: NPM.scoped, reason: 'FBTEST it remembers' }
    const answer = await w.installs.install({ lookingFor: 'remembers things' })
    assert.equal(answer.status, 'finding')
    assert.equal(typeof answer.note, 'string')
    await w.reaches(() => w.cards().length === 1, 'the card')
    assert.equal(w.callsOf('find')[0].args[0].lookingFor, 'remembers things')
    assert.ok(textOf(w.card()).includes(NPM.scoped + ' ' + NPM.version), 'the version is DSH’s answer')
    assert.match(textOf(w.card()), /FBTEST it remembers/)
    assert.deepEqual([w.callsOf('install'), w.events], [[], []], 'nothing is installed, main hears nothing yet')
    await w.answer(EN.install)
    assert.match(await w.hears(), /is installed and runs/)
  })
  const rows = [
    ['nothing fits', { status: 'none', reason: 'FBTEST nothing fits' }, /FBTEST nothing fits/],
    ['the time is over', { status: 'failed', code: 'fbtest-time-limit' }, /without a result/],
    ['the search itself throws', () => { throw new Error('FBTEST search broke') }, /./],
    ['a name npm does not have', { status: 'found', name: 'fbtest-nowhere', reason: 'r' }, /fbtest-nowhere/],
    ['a Git address', { status: 'found', name: 'github:fbtest/plugin', reason: 'r' }, /github:fbtest\/plugin/],
    ['one that is installed', { status: 'found', name: OLD, reason: 'r' }, new RegExp(OLD + '.*installed', 's')],
  ]
  for (const [what, answer, says] of rows) {
    await t.test('PLG-DT-13 ' + what, async (t) => {
      const w = device(t)
      w.next.find = answer
      await w.installs.install({ lookingFor: 'remembers things' })
      assert.match(await w.hears(), says)
      assert.deepEqual([w.cards(), w.kept, w.callsOf('install')], [[], undefined, []])
      await w.installs.install({ package: NPM.plain })
    })
  }
})

// ---- one request at a time

test('PLG-ST-14 a new request is refused as busy while a search, an installation or a removal runs, and goes through afterwards', async (t) => {
  const running = {
    search: async (w, held) => { w.next.find = () => held.promise.then(() => ({ status: 'none', reason: 'nothing fits' })); await w.installs.install({ lookingFor: 'remembers things' }) },
    ...Object.fromEntries([['installation', REQUEST.package], ['removal', REQUEST.removal]].map(([what, request]) => [what, async (w, held) => {
      await request.ask(w)
      w.next[request.run] = () => held.promise.then(() => ({ changed: true, application: 'applied', stage: request.run, bundle: request.name }))
      await w.answer(request.yes)
      await w.reaches(() => w.callsOf(request.run).length === 1, 'it runs')
    }])),
  }
  for (const [what, start] of Object.entries(running)) {
    await t.test('PLG-ST-14 ' + what, async (t) => {
      const w = device(t)
      const held = deferred()
      await start(w, held)
      for (const [kind, request] of [...KINDS, ['search', { ask: () => w.installs.install({ lookingFor: 'something else' }) }]]) await refuses(w, () => request.ask(w), 'a ' + kind + ' request', /running|being/)
      held.resolve()
      await w.hears()
      await w.installs.install({ package: NPM.scoped })
      assert.ok(textOf(w.card()).includes(NPM.scoped))
    })
  }
})

test('PLG-ST-15 a new request replaces an open card: the old one is gone and its answer does nothing, a refused request leaves it', async (t) => {
  for (const [kind, request] of [...KINDS, ['search', { ask: (w) => { w.next.find = never; return w.installs.install({ lookingFor: 'remembers things' }) } }]]) {
    await t.test('PLG-ST-15 by a ' + kind, async (t) => {
      const w = device(t)
      await w.installs.install({ package: NPM.scoped })
      const old = w.card()
      await refuses(w, () => w.installs.install({ package: 'fbtest-nowhere' }), 'the refused request')
      await request.ask(w)
      assert.equal(w.cards().some(({ cardId }) => cardId === old.cardId), false)
      assert.equal(w.cards().length, kind === 'search' ? 0 : 1)
      await w.answer(EN.install, undefined, old).catch(() => {})
      await w.quiet()
      assert.deepEqual([w.callsOf('install'), w.events], [[], []], 'the old card’s yes installs nothing')
    })
  }
  await t.test('PLG-ST-15 two requests at once leave one card', async (t) => {
    const w = device(t)
    await Promise.all([w.installs.install({ package: NPM.plain }), w.installs.install({ package: NPM.scoped })])
    assert.equal(w.cards().length, 1)
  })
  await t.test('PLG-ST-15 the owner’s yes meets the check of a new request: only what a card still showed is installed', async (t) => {
    const w = device(t)
    await w.installs.install({ package: NPM.plain })
    const old = w.card()
    const held = deferred()
    w.next.inspect = () => held.promise
    const asking = w.installs.install({ package: NPM.scoped }).then(() => true, () => false)
    await w.quiet()
    const answering = w.answer(EN.install, undefined, old).catch(() => {})
    await w.quiet()
    held.resolve({ status: 'accepted', kind: 'registry', name: NPM.scoped, version: NPM.version, bundle: true, registry: null })
    const [asked] = await Promise.all([asking, answering])
    await w.quiet()
    const specs = w.callsOf('install').map(({ args }) => args[0])
    if (asked) assert.deepEqual([specs, w.cards().length], [[], 1], 'the new card took the place of the old')
    else assert.deepEqual([specs, w.cards()], [[NPM.plain + '@' + NPM.version], []], 'the old one runs, the new request was refused')
  })
})

// ---- a restart

test('PLG-ST-16 a restart keeps the open card and drops what was running; main hears it once and nothing is run again', async (t) => {
  await t.test('PLG-ST-16 nothing asked', async (t) => {
    const w = device(t)
    await w.restart()
    await w.quiet()
    assert.deepEqual([w.cards(), w.events], [[], []])
  })
  for (const [kind, request] of KINDS) {
    await t.test('PLG-ST-16 ' + kind + ', card open', async (t) => {
      const w = device(t)
      await request.ask(w)
      const card = w.card()
      await w.restart()
      assert.deepEqual(w.card(), card, 'the same card')
      assert.deepEqual(w.events, [])
      await w.answer(request.yes)
      assert.match(await w.hears(), request.run === 'remove' ? /is uninstalled/ : /is installed and runs/)
      assert.equal(w.callsOf(request.run).length, 1)
    })
  }
  const others = { 'not in DSH’s list': [], 'in DSH’s list': [bundle(NPM.plain)], 'in DSH’s list with an error': [bundle(NPM.plain, NPM.version, { error: { code: 'operation-error', diagnostic: 'FBTEST cannot load' } })] }
  const rows = [
    ['a search', (w) => { w.next.find = never; return w.installs.install({ lookingFor: 'remembers things' }) }, undefined, /restarted.*search|search.*restarted/is, /installed/],
    ['an installation, ' + Object.keys(others)[0], (w) => w.installs.install({ package: NPM.plain }), { run: 'install', yes: EN.install, left: others['not in DSH’s list'] }, /restarted.*did not finish/s, /is installed/],
    ['an installation, ' + Object.keys(others)[1], (w) => w.installs.install({ package: NPM.plain }), { run: 'install', yes: EN.install, left: others['in DSH’s list'] }, /is installed/, /did not finish|not installed/],
    ['an installation, ' + Object.keys(others)[2], (w) => w.installs.install({ package: NPM.plain }), { run: 'install', yes: EN.install, left: others['in DSH’s list with an error'] }, /is installed/, /and runs/],
    ['a replacement, the old version still there', (w) => w.installs.install({ folder: w.folder }), { run: 'install', yes: EN.install, before: [bundle(FOLDER.name, FOLDER.before)], left: [bundle(FOLDER.name, FOLDER.before)] }, /restarted.*did not finish/s, /2\.0\.0 is installed/],
    ['a removal, still there', (w) => w.installs.remove({ package: OLD }), { run: 'remove', yes: EN.remove, left: [bundle(OLD)] }, /restarted.*did not finish/s, /is uninstalled/],
    ['a removal, gone', (w) => w.installs.remove({ package: OLD }), { run: 'remove', yes: EN.remove, left: [] }, /is uninstalled/, /did not finish/],
  ]
  for (const [what, ask, running, says, never_] of rows) {
    await t.test('PLG-ST-16 ' + what, async (t) => {
      const w = device(t, { bundles: running?.before })
      await ask(w)
      if (running) {
        w.next[running.run] = never
        await w.answer(running.yes)
        await w.reaches(() => w.callsOf(running.run).length === 1, 'it runs')
        w.bundles = running.left
      }
      const calls = w.calls.filter(({ name }) => name !== 'inspect').length
      await w.restart()
      const told = await w.hears()
      assert.match(told, says)
      assert.doesNotMatch(told, never_)
      assert.equal(w.calls.filter(({ name }) => name !== 'inspect').length, calls, 'nothing is searched, installed or removed again')
      assert.deepEqual([w.cards(), w.kept], [[], undefined])
      await w.restart()
      await w.hears(1)
    })
  }
  await t.test('PLG-ST-16 core reloaded inside a running DSH: the closed instance’s late result is not told as well', async (t) => {
    const w = device(t)
    await w.installs.install({ package: NPM.plain })
    const held = deferred()
    w.next.install = () => held.promise
    await w.answer(EN.install)
    await w.reaches(() => w.callsOf('install').length === 1, 'it runs')
    await w.restart()
    await w.hears(1)
    held.resolve(pnpmFailed({ exitCode: 1, output: 'FBTEST late', kind: 'unknown' }))
    await w.hears(1)
  })
})

// ---- the packed copy of a folder

test('PLG-ST-17 a folder is packed when main asks and the copy is kept exactly as long as a card or an installation needs it', async (t) => {
  const w = device(t)
  const packed = () => [...w.packed]
  await w.installs.install({ folder: w.folder })
  const [first] = packed()
  assert.equal(packed().length, 1, 'packed before the owner agrees')
  await w.restart()
  assert.deepEqual(packed(), [first], 'kept with its card over a restart')
  await w.answer(EN.dont)
  await w.hears(1)
  assert.deepEqual(packed(), [], 'declined: gone')

  await w.installs.install({ folder: w.folder })
  await w.answer(EN.install)
  await w.hears(2)
  const [second] = packed()
  assert.equal(w.callsOf('install').at(-1).args[0], 'file:' + second)
  assert.deepEqual(packed(), [second], 'installed: kept, pnpm reads it at every later installation')

  await w.installs.install({ package: NPM.plain })
  await w.answer(EN.install)
  await w.hears(3)
  await w.restart()
  assert.deepEqual(packed(), [second], 'kept over another installation and a restart')

  await w.installs.install({ folder: w.folder })
  assert.equal(packed().length, 2, 'the installed copy stays while a new one is asked about')
  assert.ok(packed().includes(second))
  await w.answer(EN.dont)
  await w.hears(4)
  assert.deepEqual(packed(), [second], 'the new one declined')

  await w.installs.install({ folder: w.folder })
  w.next.install = pnpmFailed({ exitCode: 1, output: 'FBTEST failed', kind: 'unknown' })
  await w.answer(EN.install)
  await w.hears(5)
  assert.deepEqual(packed(), [second], 'the new one failed, the old version is still installed from its copy')

  await w.installs.install({ folder: w.folder })
  await w.answer(EN.install)
  await w.hears(6)
  assert.equal(installed(w, FOLDER.name), FOLDER.version, 'replaced under the same version number')
  assert.equal(packed().length, 1)
  assert.notEqual(packed()[0], second)

  await w.installs.remove({ package: FOLDER.name })
  await w.answer(EN.remove)
  await w.hears(7)
  assert.deepEqual(packed(), [], 'uninstalled: gone')
})
