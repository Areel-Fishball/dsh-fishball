/** Core's real main composition over DSH's own Skill registry, and what the shipped-library cases observe of it. */
import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import { importBound } from 'fishball-test-helpers/bind'
import { importDsh } from 'fishball-test-helpers/dsh'
import { packageByName, WORKSPACE_ROOT } from 'fishball-test-helpers/packages'
import { TempDirsHelper } from 'fishball-test-helpers/temp-dirs'
import { executeTool, ManagerHostWorld, openHost, openSdk } from '../manager/ptc-host.mjs'
import { installLoader, loadCaller } from '../manager/traced-receiver.mjs'

export const CORE = packageByName('fishball-core')
const HOST = Object.freeze({
  agent: 'dsh-agent', loader: 'dsh-tool-skill', caller: 'fbtest-standard-skills', main: './main',
  preStep: 'agent/pre-step', enter: 'enter', catalog: 'skill-catalog', invocation: 'skill-invocation', skill: 'skill', llm: 'dsh-llm',
  scratch: path.join(WORKSPACE_ROOT, '.runtime', 'skill-fixtures'),
  copy: Object.freeze(['src', 'contracts', 'package.json']),
})
const temp = new TempDirsHelper()

/** A copy of the package for cases that change or trace its files; under the workspace, so that its peers resolve as usual. */
export async function packageCopy(t) {
  await mkdir(HOST.scratch, { recursive: true })
  const dir = await mkdtemp(path.join(HOST.scratch, CORE.name))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const part of HOST.copy) await cp(path.join(CORE.abs, part), path.join(dir, part), { recursive: true })
  return dir
}

/** The native model catalog: a pre-step message, not a section of the system prompt. */
export async function catalogs(agent) {
  const messages = []
  const decision = await agent.dispatch.waterfall(HOST.preStep, { agent, messages, signal: new AbortController().signal }, async () => ({ kind: HOST.enter, messages }))
  return decision.messages.filter(({ source }) => source.kind === HOST.catalog)
}
export const invokeSkill = async (agent, name) => (await executeTool(agent, HOST.skill, { name }, ManagerHostWorld.callBudgetMs)).result
export const names = (items) => items.map(({ name }) => name).sort()

/** Every file below `dir` with its bytes; `{}` for an absent one. */
export async function tree(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch((error) => { if (error.code === 'ENOENT') return []; throw error })
  const files = entries.filter((entry) => !entry.isDirectory()).map((entry) => path.join(entry.parentPath, entry.name)).sort()
  return Object.fromEntries(await Promise.all(files.map(async (file) => [path.relative(dir, file), await readFile(file, 'base64')])))
}

/** What a native provider of DSH's makes of `root`, read by Node itself: `read(provider, its list)`. */
async function natively(root, read) {
  const { FileSystemSkillProvider } = await importDsh('dsh-skill-filesystem')
  const nothing = () => {}
  const lifetime = new AbortController()
  const provider = new FileSystemSkillProvider({ inject: () => nothing, get: nothing, logger: { warn: nothing, info: nothing, debug: nothing } },
    { signal: lifetime.signal, invalidate: nothing }, { includeDefaultRoots: false, customSkillDirs: [root], watch: false })
  try {
    const listed = await provider.list({})
    return await read(provider, Array.isArray(listed) ? { candidates: listed, complete: true } : listed)
  } finally {
    lifetime.abort()
    await provider.dispose()
  }
}

/** The skill found as `name` in `root`. */
export const nativeSkill = (root, name) => natively(root, (provider, { candidates }) => {
  const candidate = candidates.find((each) => each.name === name)
  return candidate && provider.get(candidate, {})
})
/** Every skill found in `root`, and whether that is all of it. */
export const nativeLibrary = (root) => natively(root, (_provider, { candidates, complete }) => ({ names: names(candidates), complete }))

/** A home, DSH's host with its Skill registry, and `mount()` for core's row. No host folder of skills is mounted. */
export async function combined(t, { packageDir = CORE.abs } = {}) {
  const home = temp.make('standard-skills-')
  t.after(() => temp.remove(home))
  const sdk = await openSdk(t)
  const { SkillRegistry } = await importDsh('dsh-skill')
  const { assembleContextFor } = await sdk.host(HOST.agent)
  const main = await importBound(path.join(packageDir, CORE.manifest.exports[HOST.main]))
  const { ctx, close } = await openHost(sdk, home)
  t.after(close)
  await installLoader(ctx)
  await ctx.plugin(SkillRegistry).await()
  await ctx.plugin(await sdk.host(HOST.loader), {}).await()
  async function mount() {
    const row = ctx.plugin(main, {})
    await row.await()
    const { instance: { manager } } = await loadCaller(ctx, HOST.caller)
    const agent = ctx.agents.get(await manager.ensureSession())
    assert.ok(agent, 'expected a live manager')
    return {
      agent,
      dispose: () => row.dispose(),
      call: (op, args = {}) => ctx.tools.get(`fishball_preset_${op}`, agent).execute(args, { agent, signal: new AbortController().signal }),
      snapshot: () => ctx.skills.snapshot({ scope: agent }),
      load: (name) => ctx.skills.get(name, { scope: agent }),
      prompt: () => agent.ctx.systemPrompt.assemble(assembleContextFor(agent)),
    }
  }
  /** Where the owner's presets for everything lie (DESIGN §51.1). */
  return { ctx, home, mount, presets: path.join(home, 'fishball', 'presets') }
}

/** A message as DSH takes one in: the owner's own words unless `source` says otherwise. */
export async function messageOf(text, source = { kind: 'user' }) {
  const { createUserMessage } = await importDsh(HOST.llm)
  return createUserMessage({ content: [{ type: 'text', text }], source })
}

/**
 * What a step of `agent` that takes in `messages` hands the model besides them: the skill texts put beside them, by name
 * (`skills`), and every other message (`others`). The step enters, and `messages` come first, as they were.
 */
export async function besides(agent, messages) {
  const given = structuredClone(messages)
  const input = { agent, messages, signal: new AbortController().signal }
  const decision = await agent.dispatch.waterfall(HOST.preStep, input, async () => ({ kind: HOST.enter, messages }))
  assert.equal(decision.kind, HOST.enter)
  assert.deepEqual(decision.messages.slice(0, given.length), given)
  const added = decision.messages.slice(given.length)
  const isSkill = ({ source }) => source.kind === HOST.invocation
  return {
    skills: added.filter(isSkill).map((message) => ({ name: message.source.name, text: message.content.map((block) => block.text).join('\n') })),
    others: added.filter((message) => !isSkill(message)),
  }
}

const OPENING = Object.freeze(['open', 'readFile', 'createReadStream'])
const WRITING = Object.freeze(['writeFile', 'appendFile', 'mkdir', 'rename', 'unlink', 'rm', 'rmdir', 'copyFile', 'cp', 'symlink', 'link', 'chmod', 'truncate', 'utimes', 'createWriteStream'])
/** Runs `work` and gives its value with every path that Node's filesystem calls opened or changed meanwhile: `{op, path, ok}`, `ok` once it succeeded. */
export async function traced(work) {
  const calls = []
  const restore = []
  for (const [holder, suffix] of [[fs.promises, ''], [fs, ''], [fs, 'Sync']]) {
    for (const op of [...OPENING, ...WRITING]) {
      const original = holder[op + suffix]
      if (typeof original !== 'function') continue
      const wrapped = function (...args) {
        const entries = args.slice(0, 2).filter((arg) => typeof arg === 'string' && path.isAbsolute(arg)).map((file) => ({ op, path: file, ok: false }))
        calls.push(...entries)
        const done = (value) => { for (const entry of entries) entry.ok = true; return value }
        const result = original.apply(this, args)
        return typeof result?.then === 'function' ? result.then(done) : done(result)
      }
      holder[op + suffix] = Object.assign(wrapped, original)
      restore.push(() => { holder[op + suffix] = original })
    }
  }
  syncBuiltinESMExports()
  try { return { value: await work(), calls } } finally {
    for (const undo of restore) undo()
    syncBuiltinESMExports()
  }
}
export const within = (dir, file) => file === dir || file.startsWith(dir + path.sep)
export const isWrite = ({ op }) => WRITING.includes(op)
