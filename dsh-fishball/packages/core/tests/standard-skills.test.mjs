/** Shipped skill acceptance, through the actual Fishball manager and DSH's public surfaces. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, symlink, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { caseTest } from 'fishball-test-helpers/cases'
import { WORKSPACE_ROOT } from 'fishball-test-helpers/packages'
import { TempDirsHelper } from 'fishball-test-helpers/temp-dirs'
import { SHIPPED } from './standard-skills/shipped.mjs'
import { besides, catalogs, combined, CORE, invokeSkill, isWrite, messageOf, names, nativeLibrary, nativeSkill, packageCopy, traced, tree, within } from './standard-skills/world.mjs'

// Contract literals (standard-skills/shipped.mjs) are independent of the production name declaration: renaming both
// the persona and the registration together must not silently change the expected name.
const { names: SHIPPED_NAMES, dispatch: name } = SHIPPED
const relativeFileOf = (skill) => path.posix.join(SHIPPED.root, skill, SHIPPED.file)
const relativeFile = relativeFileOf(name)
const rootOf = (dir) => path.join(dir, SHIPPED.root)
const SAMPLE = Object.freeze({ name: 'preferred-development-cycle', description: 'An ordinary skill of this DSH.' })
const FIXTURE = Object.freeze({ leakMarker: 'FOREIGN-CONTENT-MARKER-7f3a' })
const collisionOf = (skill) => `---\nname: ${skill}\ndescription: leak\n---\n\n${FIXTURE.leakMarker}\n`
const PROMPT = Object.freeze({
  program: 'run_code', persona: 'deployment:persona-prefix', section: 'fishball:presets-guide', list: 'fishball:preset-list',
  preset: /preset/i,
  /** DESIGN "Delivery by name": main's persona says that the text beside a `/fishball-...` message is its own procedure. */
  named: /\/fishball-/, block: /<skill_content>/, own: /\byour own procedure\b/i,
})
const TOOL_NAMES = Object.freeze(['list', 'read', 'remove', 'save'].map((op) => 'fishball_preset_' + op))
const PACK = Object.freeze({ command: 'npm', args: Object.freeze(['pack', '--dry-run', '--json', '--ignore-scripts', '-w', CORE.name]) })
const npmCache = new TempDirsHelper()
const check = (id, title, run) => caseTest('STD-' + id, '', title, run)
/** One case per shipped skill. */
const checkEach = (id, title, run) => { for (const skill of SHIPPED_NAMES) caseTest('STD-' + id, skill, title, (t) => run(t, skill)) }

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

/** The host's catalog for main is the shipped skills alone: a preset never is in it. */
async function expectCatalog(manager) {
  const { skills, complete } = await manager.snapshot()
  assert.equal(complete, true)
  assert.deepEqual(names(skills), [...SHIPPED_NAMES].sort())
  for (const skill of SHIPPED_NAMES) {
    const summary = skills.find((item) => item.name === skill)
    assert.equal(summary.provider, SHIPPED.provider)
    assert.ok(summary.description.trim())
    assert.equal(summary.description, (await shipped(skill)).description)
  }
  for (const entry of skills) assert.equal(entry.content, undefined)
  assert.deepEqual(await catalogs(manager.agent), [])
}

/** The owner's own file of the shipped skill's name, put there by hand; its place. */
async function place(presets, skill = name) {
  const file = path.join(presets, 'p_default', 'work', skill, 'PRESET.md')
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, collisionOf(skill))
  return file
}

check('EP-catalog', 'the shipped skills load for the host without a model catalog, and leaves the home without a library', async (t) => {
  const { presets, mount } = await combined(t)
  const manager = await mount()
  await expectCatalog(manager)
  for (const skill of SHIPPED_NAMES) {
    await expectWinner(manager, skill)
    assert.equal((await invokeSkill(manager.agent, skill)).isError, true, skill)
  }
  assert.deepEqual(await tree(presets), {})
})

checkEach('EP-readonly', 'no tool of main\'s lists, reads, changes or removes the shipped document', async (t, skill) => {
  const packageDir = await packageCopy(t)
  const root = rootOf(packageDir)
  const before = await tree(root)
  const { mount, presets } = await combined(t, { packageDir })
  const { calls, value: manager } = await traced(async () => {
    const manager = await mount()
    const { tools } = await manager.prompt()
    assert.deepEqual(names(tools.filter((tool) => PROMPT.preset.test(tool.name))), TOOL_NAMES)
    const listed = await manager.call('list')
    assert.deepEqual([listed.ok, listed.presets], [true, []])
    for (const [op, args] of [['read', {}], ['save', { body: 'x' }], ['remove', {}]]) assert.equal((await manager.call(op, { name: skill, for: 'work', ...args })).ok, false, op)
    return manager
  })
  assert.deepEqual(calls.filter((call) => isWrite(call) && within(root, call.path)), [])
  assert.deepEqual(await tree(root), before)
  assert.deepEqual(await tree(presets), {})
  await expectWinner(manager, skill)
  const { calls: reading } = await traced(() => manager.load(skill))
  assert.ok(reading.some(({ path: file, ok }) => ok && file === path.join(packageDir, relativeFileOf(skill))), 'harness: the trace sees a reading')
})

// A file already on disk must survive discovery and manager teardown verbatim.
for (const when of ['before-mount', 'after-mount']) {
  checkEach('DT-' + when, 'the owner\'s file of the same name survives; the shipped summary and body win in the host\'s catalog', async (t, skill) => {
    const { mount, presets } = await combined(t)
    if (when === 'before-mount') await place(presets, skill)
    const manager = await mount()
    if (when === 'after-mount') {
      await expectCatalog(manager) // prime discovery before the out-of-band edit
      await place(presets, skill)
    }
    const seeded = await tree(presets)
    assert.equal(Object.keys(seeded).length, 1)
    assert.equal((await manager.call('list')).ok, true)
    await expectCatalog(manager)
    await expectWinner(manager, skill)
    await manager.dispose()
    assert.deepEqual(await tree(presets), seeded)
  })
}

check('EP-standard-link', 'the shipped reader cannot follow a link into the owner\'s library', async (t) => {
  const packageDir = await packageCopy(t)
  const { ctx, mount, presets } = await combined(t, { packageDir })
  const link = path.join(packageDir, relativeFile)
  await shipped()
  const target = await place(presets)
  await unlink(link)
  await symlink(target, link)
  const { agent } = await mount()
  // Opening the link and then discarding what it gave would still be a leak.
  const { calls, value: loaded } = await traced(() => ctx.skills.get(name, { scope: agent }))
  assert.equal(loaded, undefined)
  assert.deepEqual(calls.filter(({ path: file, ok }) => ok && [link, target].includes(file)), [])
})

check('PKG', 'npm dry-run lists every shipped native document', () => npmCache.within('standard-skills-npm-', (base) => {
  const output = execFileSync(PACK.command, PACK.args, {
    cwd: WORKSPACE_ROOT, env: { ...process.env, npm_config_cache: base },
  })
  const [pack] = JSON.parse(output)
  assert.equal(pack.name, CORE.name)
  const packed = pack.files.map((file) => file.path).filter((file) => file.endsWith('/' + SHIPPED.file)).sort()
  assert.deepEqual(packed, SHIPPED_NAMES.map(relativeFileOf).sort())
}))

check('EP-names', 'the shipped root holds one folder for each shipped name, and nothing else is a skill there', async () => {
  assert.deepEqual(await nativeLibrary(rootOf(CORE.abs)), { names: [...SHIPPED_NAMES].sort(), complete: true })
  const folders = Object.keys(await tree(rootOf(CORE.abs))).filter((file) => path.basename(file) === SHIPPED.file).map((file) => path.dirname(file))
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
  assert.deepEqual(names(sections.filter((s) => PROMPT.preset.test(s.name))).sort(), [PROMPT.list, PROMPT.section])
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
  const { ctx, home, mount } = await combined(t)
  ctx.skills.register({ name: SAMPLE.name, description: SAMPLE.description, source: CORE.name, content: FIXTURE.leakMarker })
  const worker = await ctx.agents.create({ sessionId: crypto.randomUUID(), meta: { cwd: home } })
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
  const { ctx, home, mount } = await combined(t)
  const worker = await ctx.agents.create({ sessionId: crypto.randomUUID(), meta: { cwd: home } })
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

/** Main beside an ordinary DSH session, in a DSH that also holds a skill for every session (WIDE). */
async function sendingWorld(t) {
  const { ctx, home, mount } = await combined(t)
  ctx.skills.register({ name: WIDE.name, description: WIDE.description, source: CORE.name, content: WIDE.body })
  const worker = await ctx.agents.create({ sessionId: crypto.randomUUID(), meta: { cwd: home } })
  t.after(() => worker.dispose())
  const manager = await mount()
  // Known in main's scope, so what is not delivered is held back rather than unknown.
  for (const skill of [...SHIPPED_NAMES, WIDE.name]) assert.ok(await manager.load(skill), 'harness: main\'s scope lacks ' + skill)
  return { main: manager.agent, worker: worker.agent }
}

check('NAME-DT-01', 'a message of the owner\'s in main: the text of each shipped skill it names comes beside it, whole and once; that of one of DSH\'s does not, nor a catalog; the message stays as it was', async (t) => {
  const { main, worker } = await sendingWorld(t)
  const rows = [
    ['a name and words', `/${ICON} ${WORDS}`, [ICON]],
    ['the other name and words', `/${DISPATCH} ${WORDS}`, [DISPATCH]],
    ['the name alone', `/${ICON}`, [ICON]],
    ['the name, then a new line', `/${ICON}\n${WORDS}\n\nfbtest more`, [ICON]],
    ['the words that ask for a Project\'s icon', `/${ICON} For a new Project: ${WORDS}`, [ICON]],
    ['both names', `/${ICON} /${DISPATCH} ${WORDS}`, [ICON, DISPATCH]],
    ['one name twice', `/${ICON} ${WORDS} /${ICON}`, [ICON]],
    ['one of DSH\'s', `/${WIDE.name} ${WORDS}`, []],
    ['a shipped one with it', `/${WIDE.name} /${ICON} ${WORDS}`, [ICON]],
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
