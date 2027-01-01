/**
 * The presets over a temp DSH home, driven in process: a fake setup port, a fake board and a fake DSH preset registry,
 * and sessions of each role, whose tools and prompt text are what the real setup registered. The task guard is core's own (task-tools.js).
 */
import assert from 'node:assert/strict'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { importBound } from 'fishball-test-helpers/bind'
import { TempDirsHelper } from 'fishball-test-helpers/temp-dirs'
import { QUESTION_CARD } from '../../src/asks/constants.js'
import { PRESET_TOOL as TOOL, PRESETS } from '../../src/presets/constants.js'

const SOURCE = path.join(import.meta.dirname, '..', '..', 'src')
const bound = (...file) => importBound(path.join(SOURCE, ...file))
const [{ createPresets }, { createTaskTools }, questions] = await Promise.all([bound('presets', 'index.js'), bound('task-tools.js'), bound('asks', 'questions.js')])
const temp = new TempDirsHelper()

export const ROOT = 'p_default'
/** Everything > far > near > own, and `side` beside `own`. Like the board, the top one names no parent. */
export const TREE = Object.freeze([
  { id: ROOT, parentId: null, name: 'Default', archived: false },
  { id: 'p_far', parentId: null, name: 'Far', archived: false },
  { id: 'p_near', parentId: 'p_far', name: 'Near', archived: false },
  { id: 'p_own', parentId: 'p_near', name: 'Own', archived: false },
  { id: 'p_side', parentId: 'p_near', name: 'Side', archived: false },
])

export const RULE = 'From now on write short button labels.'
const event = (data) => ({ type: 'user/message', surfaceOp: 'append', data: { role: 'user', ...data } })
export const wrote = (id, text, source = { kind: 'user' }) => event({ id, source, content: [{ type: 'text', text }] })

/** A wake message that carries one answer on a card of `sessionId`, as the card's writer and the queue leave it in the log. */
export function answered(id, sessionId, { selected = [], custom }, { key } = {}) {
  const answer = { id: 'q1', selected, ...(custom === undefined ? {} : { custom }) }
  const summary = `Answered: Which? → ${custom ?? selected.join(', ')}`
  const binding = { sessionId, deckId: 'deck', submissionId: 'send', cardId: 'card', questionId: 'q1', answer }
  const ref = { ...binding, contentHash: questions.digest([summary, binding]) }
  const proof = JSON.stringify([sessionId, binding.deckId, binding.submissionId, binding.cardId, binding.questionId])
  const item = { seq: 1, origin: 'card-answer', class: 'context', source: QUESTION_CARD.deck.source, key: key ?? proof, ref, blocks: [0, 2] }
  return event({ id, source: { kind: 'fishball-wake', version: 1, items: [item] }, content: [{ type: 'text', text: 'heading' }, { type: 'text', text: summary }] })
}

/** What a new preset needs beside a name; each test gives only the fields it is about, `undefined` for one left out. */
export const fields = (given = {}) => Object.fromEntries(Object.entries({ title: 'Title', when: 'When it applies.', for: 'work', body: 'Body.', ...given }).filter(([, value]) => value !== undefined))
export const general = (given = {}) => fields({ title: undefined, when: undefined, quote: RULE, ...given })

export async function world(t, { home: given } = {}) {
  const home = given ?? temp.make('presets-')
  if (given === undefined) t.after(() => temp.remove(home))
  const board = { projects: [...TREE], tasks: { t_1: 'p_own' }, chosen: {} }
  /** The DSH presets declared now, by id, and every declaration in order. */
  const dsh = { now: new Map(), all: [] }
  const registry = { async register(given) {
    assert.equal(dsh.now.has(given.id), false, 'DSH takes an id once')
    dsh.now.set(given.id, given)
    dsh.all.push(given)
    return async () => { dsh.now.delete(given.id) }
  } }
  /** What each work session's record answers, by session id. */
  const records = new Map()
  const reads = []
  const link = { async readResource(uri) { reads.push(uri); return records.get(/session\/([^/]+)\//.exec(uri)[1])?.(Number(/after=(\d+)/.exec(uri)[1])) ?? { ok: false, code: 'not-found' } } }
  const bindings = new Map()
  const setups = {}
  const register = (role) => (pluginId, fn) => { assert.equal(pluginId, PRESETS.pluginId); setups[role] = fn; return () => {} }
  const warnings = []
  const presets = createPresets(
    { logger: () => ({ warn: (...args) => warnings.push(args) }), get: (name) => (name === 'agentPresets' ? registry : { home }), effect: (start) => start() },
    { registerSetup: register('main'), registerProjectSetup: register('project'), registerTaskSetup: register('task') },
    {
      board: { projects: () => board.projects, projectOfTask: (taskId) => board.tasks[taskId], chosen: () => board.chosen },
      task: { guard: createTaskTools({ port: () => ({ taskIdForSession: (id) => bindings.get(id) ?? null }) }).register, taskArgument: 'taskId' },
      linkOf: () => link,
    },
  )

  /** A live session of `role` (`identity`: its `{projectId}` or `{taskId}`) that the owner has told RULE. */
  async function session(role, identity = {}) {
    const id = `s_${role}_${identity.projectId ?? identity.taskId ?? 'main'}`
    const events = [wrote('m_rule', RULE)]
    const live = { id, session: { id, snapshotEvents: () => events } }
    const tools = new Map()
    const disposals = []
    const sections = []
    const agentCtx = {
      effect: (start) => disposals.push(start()),
      tools: { register(tool) { tools.set(tool.name, tool); return () => {} } },
      get: () => ({ getSectionOrder: () => 1, section: (given) => sections.push(given) }),
    }
    if (role === 'task') bindings.set(id, identity.taskId)
    await setups[role](agentCtx, live, identity)
    const textOf = (name) => { const { text } = sections.find((section) => section.name === name); return typeof text === 'function' ? text() : text }
    const call = (op, args = {}, agent = live) => tools.get(TOOL[op]).execute(role === 'task' ? { taskId: identity.taskId, ...args } : args, { agent })
    return {
      id, live, events, tools, sections, call,
      ops: () => [...tools.keys()].sort(),
      /** A section as the next request's prompt would have it. */
      general: () => textOf(PRESETS.general.name), list: () => textOf(PRESETS.list.name),
      /** Saves a preset, and fails the test when that is refused. */
      async save(name, given) { const result = await call('save', { name, ...(name === 'general' ? general(given) : fields(given)) }); assert.equal(result.ok, true, JSON.stringify(result)); return result },
      async found(name, audience = 'work') { const { presets: found = [] } = await call('read', { name, for: audience }); return found },
      dispose: () => disposals.forEach((dispose) => dispose?.()),
    }
  }
  const root = path.join(home, 'fishball', 'presets')
  return {
    home, root, board, presets, dsh, records, reads, warnings, session,
    main: () => session('main'), project: (projectId) => session('project', { projectId }), task: (taskId = 't_1') => session('task', { taskId }),
    fileOf: (projectId, reader, name) => path.join(root, projectId, reader, name, 'PRESET.md'),
    read: (...at) => readFile(path.join(root, ...at, 'PRESET.md'), 'utf8'),
    /** Puts a file there by hand, as the owner could. */
    async place(projectId, reader, name, document) {
      const directory = path.join(root, projectId, reader, name)
      await mkdir(directory, { recursive: true })
      await writeFile(path.join(directory, 'PRESET.md'), document)
    },
    /** Every Skill file there is, by its place under the root. */
    async files() {
      const entries = await readdir(root, { recursive: true }).catch(() => [])
      return entries.filter((entry) => entry.endsWith('PRESET.md')).map((entry) => path.dirname(entry).split(path.sep).join('/')).sort()
    },
  }
}

/** A PRESET.md written by hand. */
export const document = ({ name, title = 'Title', description = 'When it applies.', body = 'Body.' }) => `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\nmetadata:\n  title: ${JSON.stringify(title)}\n---\n\n${body}\n`

/** Checks a refusal's code and, where given, the field it names. */
export function refused(result, code, field) {
  assert.deepEqual({ ok: result.ok, code: result.code, field: result.field }, { ok: false, code, field }, JSON.stringify(result))
}
