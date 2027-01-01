/** Shipped skill acceptance, through the actual Fishball manager and DSH's public surfaces. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { stat, symlink, unlink } from 'node:fs/promises'
import path from 'node:path'
import { caseTest } from 'fishball-test-helpers/cases'
import { WORKSPACE_ROOT } from 'fishball-test-helpers/packages'
import { besides, catalogs, combined, CORE, invokeSkill, messageOf, packageCopy } from './skills/combined.mjs'
import { CASE, CONTRACT, FIXTURE, LAYOUT, SAMPLE } from './skills/constants.mjs'
import { placeSkill, placeSymlinkedSkill, skillDocument } from './skills/fixtures.mjs'
import { inodeOf, traced } from './skills/fs-trace.mjs'
import { assertCommitted, childBase, names, readsThrough, skModules, TOOL_NAMES, tree, within } from './skills/harness.mjs'
import { nativeLibrary, nativeSkill } from './skills/native-oracle.mjs'
import { SHIPPED } from './skills/shipped.mjs'

// Contract literals (skills/shipped.mjs) are independent of the production name declaration: renaming both
// the persona and the registration together must not silently change the expected name.
const { names: SHIPPED_NAMES, dispatch: name } = SHIPPED
const relativeFileOf = (skill) => path.posix.join(SHIPPED.root, skill, LAYOUT.file)
const relativeFile = relativeFileOf(name)
const rootOf = (dir) => path.join(dir, SHIPPED.root)
const PRIVATE = Object.freeze({ ...SAMPLE, name: name + '-x' })
const collisionOf = (skill) => Object.freeze({ name: skill, description: FIXTURE.leak, body: FIXTURE.leakMarker })
const COLLISION = collisionOf(name)
const PROMPT = Object.freeze({
  program: 'run_code', persona: 'deployment:persona-prefix',
  skill: /skill/i,
  /** DESIGN "Delivery by name": main's persona says that the text beside a `/fishball-...` message is its own procedure. */
  named: /\/fishball-/, block: /<skill_content>/, own: /\byour own procedure\b/i,
})
const PACK = Object.freeze({ command: 'npm', args: Object.freeze(['pack', '--dry-run', '--json', '--ignore-scripts', '-w', CORE.name]) })
const check = (id, title, run) => caseTest('STD-' + id, '', title, run)
/** One case per shipped skill. */
const checkEach = (id, title, run) => { for (const skill of SHIPPED_NAMES) caseTest('STD-' + id, skill, title, (t) => run(t, skill)) }
const put = (dirs, skill) => placeSkill(dirs.root, skill.name, skillDocument(skill))

async function shipped(skill = name) {
  const definition = await nativeSkill(rootOf(CORE.abs), skill)
  assert.ok(definition?.content?.trim(), 'no native, non-empty ' + relativeFileOf(skill))
  return definition
}

async function expectWinner(manager, skill = name) {
  const loaded = await manager.load(skill)
  assert.equal(loaded.provider, SHIPPED.provider)
  assert.equal(loaded.name, skill)
  assert.equal(loaded.content, (await shipped(skill)).content)
}

/** The host's skills in main's scope: every shipped one, and exactly the private ones named. */
async function expectCatalog(manager, own = []) {
  const { skills, complete } = await manager.snapshot()
  assert.equal(complete, true)
  assert.deepEqual(names(skills), [...SHIPPED_NAMES, ...own].sort())
  for (const skill of SHIPPED_NAMES) {
    const summary = skills.find((item) => item.name === skill)
    assert.equal(summary.provider, SHIPPED.provider)
    assert.ok(summary.description.trim())
    assert.equal(summary.description, (await shipped(skill)).description)
  }
  for (const entry of skills) assert.equal(entry.content, undefined)
  assert.deepEqual(await catalogs(manager.agent), [])
}

check('EP-catalog', 'two host providers and on-demand bodies without a model catalog', async (t) => {
  const { mount } = await combined(t)
  const manager = await mount()
  const args = { name: PRIVATE.name, document: skillDocument(PRIVATE) }
  assertCommitted(await manager.call('create', args), PRIVATE.name)
  await expectCatalog(manager, [PRIVATE.name])
  const privateLoad = await manager.load(PRIVATE.name)
  assert.equal(privateLoad.provider, CONTRACT.provider)
  assert.equal(privateLoad.content, PRIVATE.body)
  for (const skill of SHIPPED_NAMES) await expectWinner(manager, skill)
  for (const target of [...SHIPPED_NAMES, PRIVATE.name]) {
    assert.equal((await invokeSkill(manager.agent, target)).isError, true, target)
  }
  const key = { name: PRIVATE.name }
  assert.deepEqual(await manager.call('read', key), { ok: true, ...PRIVATE })
  const document = skillDocument({ ...PRIVATE, body: CASE.revisedBody })
  assertCommitted(await manager.call('update', { ...key, document }), PRIVATE.name)
  assert.equal((await manager.load(PRIVATE.name)).content, CASE.revisedBody)
  assertCommitted(await manager.call('remove', key), PRIVATE.name)
  assert.equal(await manager.load(PRIVATE.name), undefined)
  await expectCatalog(manager)
})

check('BVA-empty', 'no private library: the shipped skills load without seeding the home', async (t) => {
  const { dirs, mount } = await combined(t)
  const manager = await mount()
  for (const skill of SHIPPED_NAMES) await expectWinner(manager, skill)
  assert.deepEqual(await tree(dirs.root), {})
  await expectCatalog(manager)
})

checkEach('EP-readonly', 'no standard mutation path or private management of the shipped document', async (t, skill) => {
  const packageDir = await packageCopy(t)
  const root = rootOf(packageDir)
  const before = await tree(root)
  const { mount, dirs } = await combined(t, { packageDir })
  const { calls, value: manager } = await traced(async () => {
    const manager = await mount()
    const { tools } = await manager.prompt()
    assert.deepEqual(names(tools.filter((tool) => PROMPT.skill.test(tool.name))), [...TOOL_NAMES].sort())
    for (const op of ['list', 'reload']) {
      const result = await manager.call(op)
      assert.equal(result.ok, true)
      assert.deepEqual(result.skills, [])
    }
    for (const op of ['read', 'update', 'remove']) {
      const result = await manager.call(op, op === 'update' ? { name: skill, document: skillDocument(collisionOf(skill)) } : { name: skill })
      assert.equal(result.ok, false, op)
      assert.equal(result.committed, false, op)
    }
    assert.deepEqual(await tree(dirs.root), {})
    return manager
  })
  assert.deepEqual(calls.filter((c) => c.write && [c.path, c.to].some((p) => p && within(root, p))), [])
  assert.deepEqual(await tree(root), before)
  await expectWinner(manager, skill)
})

// The decision is about DSH's winner, not whether a competing private name is reserved.
// A file already on disk must survive discovery, invalidation and manager teardown verbatim.
for (const when of ['before-mount', 'after-mount']) {
  checkEach('DT-' + when, 'same-name private document survives; shipped summary and body win', async (t, skill) => {
    const { mount, dirs } = await combined(t)
    await put(dirs, PRIVATE)
    if (when === 'before-mount') await put(dirs, collisionOf(skill))
    const before = await tree(dirs.root)
    const manager = await mount()
    assert.deepEqual(await tree(dirs.root), before)
    if (when === 'after-mount') {
      await expectCatalog(manager, [PRIVATE.name]) // prime discovery before the out-of-band edit
      await put(dirs, collisionOf(skill))
    }
    const seeded = await tree(dirs.root)
    assert.equal((await manager.call('reload')).ok, true)
    try {
      await expectCatalog(manager, [PRIVATE.name])
      await expectWinner(manager, skill)
    } finally {
      await manager.dispose()
      assert.deepEqual(await tree(dirs.root), seeded)
    }
  })
}

checkEach('DT-create', 'a private create that names a shipped skill is refused, and also over a file of that name', async (t, skill) => {
  const { mount, dirs } = await combined(t)
  const manager = await mount()
  const refused = async (document) => {
    const before = await tree(dirs.root)
    const result = await manager.call('create', { name: skill, document: skillDocument(document) })
    assert.equal(result.ok, false)
    assert.equal(result.committed, false)
    assert.deepEqual(await tree(dirs.root), before)
  }
  await refused(collisionOf(skill))
  await put(dirs, collisionOf(skill))
  await refused({ ...PRIVATE, name: skill })
  await expectWinner(manager, skill)
})

// A plausible native document in the opposite root, not a traversal-name rejection.
// Trace the inode too: opening the link and then discarding the result is still a leak.
async function noCrossRead(link, target, read) {
  const inode = inodeOf(await stat(target))
  const { calls, value } = await traced(read)
  assert.deepEqual(readsThrough(calls, link, [inode]), [])
  assert.deepEqual(readsThrough(calls, target, []), [])
  return value
}

check('EP-private-link', 'private reader cannot follow a link to the standard document', async (t) => {
  const { dirs, mount } = await combined(t)
  const target = path.join(CORE.abs, relativeFile)
  await placeSymlinkedSkill(dirs.root, name, target)
  const manager = await mount()
  await expectWinner(manager)
  const link = path.join(dirs.root, name, LAYOUT.file)
  // The registry loads the winning standard definition before the tool filters by provider.
  // Check delivery separately, then trace only the private reader against the same link.
  const result = await manager.call('read', { name })
  assert.equal(result.ok, false)
  assert.equal(result.body, undefined)
  const { store } = await skModules()
  const { fileSystem } = store.createSkillStore({ home: dirs.home })
  await noCrossRead(link, target, async () => {
    const resolved = await fileSystem.resolve(link)
    await assert.rejects(fileSystem.readText(resolved), { code: 'FS_NOT_FOUND' })
  })
})

check('EP-standard-link', 'shipped reader cannot follow a link into the private library', async (t) => {
  const packageDir = await packageCopy(t)
  const { dirs, ctx, mount } = await combined(t, { packageDir })
  const link = path.join(packageDir, relativeFile)
  await shipped()
  // A loose file rather than a second discoverable skill: only the escaping reader can load it.
  const target = await placeSkill(dirs.home, LAYOUT.root, skillDocument(COLLISION))
  await unlink(link)
  await symlink(target, link)
  const loaded = await noCrossRead(link, target, async () => {
    const { agent } = await mount()
    return ctx.skills.get(name, { scope: agent })
  })
  assert.equal(loaded, undefined)
})

check('PKG', 'npm dry-run lists every shipped native document', async (t) => {
  const { base } = await childBase(t)
  const output = execFileSync(PACK.command, PACK.args, {
    cwd: WORKSPACE_ROOT, env: { ...process.env, npm_config_cache: base },
  })
  const [pack] = JSON.parse(output)
  assert.equal(pack.name, CORE.name)
  const packed = pack.files.map((file) => file.path).filter((file) => file.endsWith('/' + LAYOUT.file)).sort()
  assert.deepEqual(packed, SHIPPED_NAMES.map(relativeFileOf).sort())
})

check('EP-names', 'the shipped root holds one folder for each shipped name, and nothing else is a skill there', async () => {
  const { complete, skills, warnings } = await nativeLibrary(rootOf(CORE.abs))
  assert.equal(complete, true)
  assert.deepEqual(warnings, [])
  assert.deepEqual(names(skills), [...SHIPPED_NAMES].sort())
  const folders = Object.keys(await tree(rootOf(CORE.abs))).filter((file) => path.basename(file) === LAYOUT.file).map((file) => path.dirname(file))
  assert.deepEqual(folders.sort(), [...SHIPPED_NAMES].sort())
})

// DESIGN "Standard skills", the table's row "Names": `fishball-*`; description begins `Fishball standard (read-only).`
checkEach('EP-frontmatter', 'the name and the description follow the rule for standard skills', async (t, skill) => {
  const { name: named, description } = await shipped(skill)
  assert.equal(named, skill)
  assert.match(named, SHIPPED.grammar)
  assert.ok(description.startsWith(SHIPPED.description), description)
  assert.ok(description.slice(SHIPPED.description.length).trim(), 'the description says nothing else')
})

check('PROMPT-native', 'no dispatch trigger, additional skill section or embedded workflow', async (t) => {
  const { mount } = await combined(t)
  const manager = await mount()
  const { tools, sections } = await manager.prompt()
  assert.equal(names(tools).includes(PROMPT.program), false, 'wrong executor')
  const text = sections.map((s) => s.text).join('\n')
  assert.ok(sections.find((s) => s.name === PROMPT.persona)?.text.trim())
  assert.deepEqual(names(sections.filter((s) => PROMPT.skill.test(s.name))), [CONTRACT.section.name])
  for (const skill of SHIPPED_NAMES) {
    assert.ok(!text.includes(skill), skill)
    for (const paragraph of (await shipped(skill)).content.trim().split(/\n\s*\n/)) {
      assert.ok(!text.includes(paragraph.trim()), 'workflow paragraph present in system prompt')
    }
  }
})

check('PROMPT-named', 'main\'s persona says that the text beside a message that names a shipped skill is its own procedure', async (t) => {
  const { mount } = await combined(t)
  const { sections } = await (await mount()).prompt()
  const persona = sections.find((s) => s.name === PROMPT.persona).text
  const rules = persona.split('\n').filter((line) => PROMPT.named.test(line) && PROMPT.block.test(line))
  assert.equal(rules.length, 1, JSON.stringify(rules))
  assert.match(rules[0], PROMPT.own)
})

check('ST-control', 'ordinary skill catalog and native calls survive Fishball mount and disposal', async (t) => {
  const { ctx, dirs, mount } = await combined(t)
  ctx.skills.register({ name: SAMPLE.name, description: SAMPLE.description, source: CORE.name, content: FIXTURE.leakMarker })
  const worker = await ctx.agents.create({ sessionId: crypto.randomUUID(), meta: { cwd: dirs.home } })
  const observe = async () => {
    const messages = await catalogs(worker.agent)
    assert.equal(messages.length, 1)
    const [catalog] = messages
    assert.deepEqual(names(catalog.source.entries), [SAMPLE.name])
    const text = catalog.content.map((block) => block.text).join('\n')
    assert.ok(text.includes(SAMPLE.name))
    assert.ok(!text.includes(FIXTURE.leakMarker))
    const result = await invokeSkill(worker.agent, SAMPLE.name)
    assert.equal(result.isError, false, JSON.stringify(result))
    assert.ok(result.content.some((block) => block.text?.includes(FIXTURE.leakMarker)))
    return { entries: catalog.source.entries, text, result }
  }
  const before = await observe()
  const manager = await mount()
  assert.deepEqual(await catalogs(manager.agent), [])
  assert.equal((await invokeSkill(manager.agent, SAMPLE.name)).isError, true)
  assert.deepEqual(await observe(), before)
  await manager.dispose()
  assert.deepEqual(await observe(), before)
  await worker.dispose()
})

check('ST-scope', 'only the live manager gets the standard provider, including after resume', async (t) => {
  const { ctx, dirs, mount } = await combined(t)
  const worker = await ctx.agents.create({ sessionId: crypto.randomUUID(), meta: { cwd: dirs.home } })
  const visibility = async (scope) => {
    const options = { scope }
    const listed = await ctx.skills.list(options)
    return Promise.all(SHIPPED_NAMES.map(async (skill) => ({
      providers: listed.filter((item) => item.name === skill).map((s) => s.provider), loaded: (await ctx.skills.get(skill, options))?.provider,
    })))
  }
  const absent = SHIPPED_NAMES.map(() => ({ providers: [], loaded: undefined }))
  const present = SHIPPED_NAMES.map(() => ({ providers: [SHIPPED.provider], loaded: SHIPPED.provider }))
  const outside = async () => {
    for (const scope of [undefined, worker.agent]) assert.deepEqual(await visibility(scope), absent)
  }
  await outside()
  let previous
  const observed = []
  for (const phase of ['mount', 'resume']) {
    const manager = await mount()
    if (previous) {
      assert.equal(manager.agent.id, previous.id)
      assert.notEqual(manager.agent, previous)
      assert.deepEqual(await visibility(previous), absent)
    }
    await outside()
    observed.push({ phase, seen: await visibility(manager.agent) })
    await manager.dispose()
    previous = manager.agent
    assert.deepEqual(await visibility(previous), absent)
    await outside()
  }
  await worker.dispose()
  assert.deepEqual(observed, [{ phase: 'mount', seen: present }, { phase: 'resume', seen: present }])
})

// ---- Delivery by name (DESIGN "Standard skills", 2026-12-31): `/<name>` in a message of the owner's

const WIDE = Object.freeze({ name: 'fbtest-wide-skill', description: 'fbtest a skill of the whole DSH', body: 'fbtest-wide-body-51c0' })
const WORDS = 'fbtest a sleeping cat, seen from the front'
const [ICON, DISPATCH] = [SHIPPED.icon, SHIPPED.dispatch]

/** Main beside an ordinary DSH session, in a DSH that also holds a skill for every session (WIDE) and main's private one (PRIVATE). */
async function sendingWorld(t) {
  const { ctx, dirs, mount } = await combined(t)
  ctx.skills.register({ name: WIDE.name, description: WIDE.description, source: CORE.name, content: WIDE.body })
  const worker = await ctx.agents.create({ sessionId: crypto.randomUUID(), meta: { cwd: dirs.home } })
  t.after(() => worker.dispose())
  const manager = await mount()
  assertCommitted(await manager.call('create', { name: PRIVATE.name, document: skillDocument(PRIVATE) }), PRIVATE.name)
  // Known in main's scope, so what is not delivered is held back rather than unknown.
  for (const skill of [...SHIPPED_NAMES, PRIVATE.name, WIDE.name]) assert.ok(await manager.load(skill), 'harness: main\'s scope lacks ' + skill)
  return { main: manager.agent, worker: worker.agent }
}

check('NAME-DT-01', 'a message of the owner\'s in main: the text of each shipped skill it names comes beside it, whole and once; that of a private skill or of one of DSH\'s does not, nor a catalog; the message stays as it was', async (t) => {
  const { main, worker } = await sendingWorld(t)
  const rows = [
    ['a name and words', `/${ICON} ${WORDS}`, [ICON]],
    ['the other name and words', `/${DISPATCH} ${WORDS}`, [DISPATCH]],
    ['the name alone', `/${ICON}`, [ICON]],
    ['the name, then a new line', `/${ICON}\n${WORDS}\n\nfbtest more`, [ICON]],
    ['the words that ask for a Project\'s icon', `/${ICON} For a new Project: ${WORDS}`, [ICON]],
    ['both names', `/${ICON} /${DISPATCH} ${WORDS}`, [ICON, DISPATCH]],
    ['one name twice', `/${ICON} ${WORDS} /${ICON}`, [ICON]],
    ['a private skill', `/${PRIVATE.name} ${WORDS}`, []],
    ['one of DSH\'s', `/${WIDE.name} ${WORDS}`, []],
    ['a shipped one with the others', `/${WIDE.name} /${ICON} /${PRIVATE.name} ${WORDS}`, [ICON]],
    ['a letter more than a shipped name', `/${ICON}s ${WORDS}`, []],
    ['a letter less', `/${ICON.slice(0, -1)} ${WORDS}`, []],
    ['no name at all', WORDS, []],
    ['a shipped name without its slash', `${ICON} ${WORDS}`, []],
  ]
  for (const [label, text, expected] of rows) {
    const { skills, others } = await besides(main, [await messageOf(text)])
    assert.deepEqual(names(skills), expected, label)
    assert.deepEqual(others, [], label)
    for (const { name: given, text: content } of skills) assert.equal(content.split((await shipped(given)).content).length, 2, label + ': the whole text of ' + given + ', once')
  }
  // Control: DSH itself delivers the skill of the whole DSH where Fishball holds nothing back.
  assert.deepEqual(names((await besides(worker, [await messageOf(`/${WIDE.name} ${WORDS}`)])).skills), [WIDE.name])
})

check('NAME-DT-02', 'a name anywhere else in a message counts in main as DSH counts it in a session of its own', async (t) => {
  const { main, worker } = await sendingWorld(t)
  const sentences = {
    'in the middle of a sentence': (skill) => `fbtest what does /${skill} do for me`,
    'at the end': (skill) => `fbtest tell me about /${skill}`,
    'with a full stop': (skill) => `fbtest tell me about /${skill}.`,
    'in quotes': (skill) => `fbtest tell me about "/${skill}"`,
    'in code marks': (skill) => `fbtest tell me about \`/${skill}\``,
    'as part of a path': (skill) => `fbtest open src/skills/${skill}/SKILL.md`,
    'after a Chinese word': (skill) => `用/${skill} 画一只猫`,
  }
  const counted = {}
  for (const [label, sentence] of Object.entries(sentences)) {
    const native = names((await besides(worker, [await messageOf(sentence(WIDE.name))])).skills).length
    const here = names((await besides(main, [await messageOf(sentence(ICON))])).skills)
    assert.deepEqual(here, native === 0 ? [] : [ICON], label)
    counted[label] = native === 1
  }
  t.diagnostic('DSH counts it: ' + JSON.stringify(counted))
})

check('NAME-EP-01', 'a name in a message that is not the owner\'s brings no text: an event, a wake, a Project\'s message, a brief', async (t) => {
  const { main } = await sendingWorld(t)
  const text = `/${ICON} ${WORDS}`
  for (const kind of ['fishball-event', 'fishball-wake', 'fishball-project-message', 'fishball-project-brief', 'fishball-task-brief']) {
    assert.deepEqual(await besides(main, [await messageOf(text, { kind })]), { skills: [], others: [] }, kind)
  }
  // With one of the owner's in the same step, only that one's names count.
  const step = [await messageOf(`/${DISPATCH} ${WORDS}`, { kind: 'fishball-event' }), await messageOf(text)]
  assert.deepEqual(names((await besides(main, step)).skills), [ICON])
})
