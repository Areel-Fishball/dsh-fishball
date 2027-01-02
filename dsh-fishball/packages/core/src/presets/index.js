/**
 * Presets (DESIGN §51): the texts that sessions start with, kept for each Project, and what of them each session gets.
 * - `library.js` keeps them, `store.js` writes them, `select.js` picks and renders them, `tools.js` and `evidence.js` are the sessions' side,
 *   `routes.js` the page's;
 * - Project and task sessions have them in the system prompt: the general ones live (here), a Project's kind of work through a preset of DSH's
 *   own (`native.js`, `text-row.js`);
 * - work sessions get theirs as text from the bridge (`work`), and once more after a compaction (`sent.js`);
 * - the board chooses, counts and deletes through `member`.
 */
import { PROJECT_SESSION } from '../../contracts/constants.js'
import { CHOICE_TEXT, GENERAL, LIMIT, PRESET_RESULT, PRESETS, READER, READER_TEXT, SECTION_TEXT, START_PRESET, WRITER_TEXT } from './constants.js'
import { ownerSaid } from './evidence.js'
import { createLibrary } from './library.js'
import { createNativePresets, nativeIdOf } from './native.js'
import { appended, chainOf, generalText, kindsOf, listText, workText } from './select.js'
import { createSentPresets } from './sent.js'
import { createPresetStore, placeOf } from './store.js'
import { audienceOf, presetTools } from './tools.js'

const DEFAULT_PROJECT = PROJECT_SESSION.defaultProjectId
const NOT_REMOVED = 'the presets of deleted project %s could not be removed: %s'
const EVERYTHING = Object.freeze({ id: DEFAULT_PROJECT, name: PRESETS.everything, parentId: null })
const READERS = Object.freeze(Object.values(READER))
const sameChoice = (a, b) => a?.projectId === b.projectId && a?.name === b.name

/**
 * @param ctx - core's main row context
 * @param manager - the setup port (`registerSetup`, `registerProjectSetup`, `registerTaskSetup`)
 * @param board - `projects()`: `{id, parentId, name, archived, sessionId}` each (`sessionId`: null without an active one), `[]` while the board
 *   cannot be read; `projectOfTask(taskId)`: its Project now, or undefined; `chosen()`: the kind of work of every Project that has one, by
 *   Project id, as `{projectId, name}`, or undefined while the board cannot be read
 * @param {{guard: Function, taskArgument: string}} task - the bound-task guard (`taskTools.register`) and the argument it adds
 * @param linkOf - a target's link by `{targetId, endpointEpoch}` (sent.js)
 */
export function createPresets(ctx, manager, { board, task, linkOf }) {
  const logger = ctx.logger(PRESETS.pluginId)
  const { home } = ctx.get(PRESETS.profileService)
  const native = createNativePresets(ctx, { logger, library: { all: () => library.all(), unreadable: () => library.unreadable() }, projectName: (id) => (id === DEFAULT_PROJECT ? undefined : board.projects().find((project) => project.id === id)?.name) })
  const library = createLibrary({ store: createPresetStore({ home }), logger, changed: () => { void native.sync() } })
  const sent = createSentPresets({ home, linkOf, logger })
  const loaded = library.load()
  void sent.prune()
  ctx.effect(() => () => native.close())

  /** A Project and those above it, as the board has them now. While it cannot be read: the Project itself and Everything. */
  function chain(projectId) {
    const found = chainOf(board.projects(), projectId).map((project) => (project.id === DEFAULT_PROJECT ? EVERYTHING : project))
    return found.length > 0 ? found : [...(projectId === DEFAULT_PROJECT ? [] : [{ id: projectId, name: PRESETS.unnamed }]), EVERYTHING]
  }
  const entriesOf = (projectId, readers) => chain(projectId).flatMap((project) => readers.flatMap((reader) => library.of(project.id, reader)).map((preset) => ({ preset, project })))
  const unreadableOf = (projectId, wanted = () => true) => chain(projectId).flatMap(({ id }) => library.unreadable().filter((found) => found.projectId === id && wanted(found))).map(({ file }) => file)
  const projectOfTask = (taskId) => { const found = board.projectOfTask(taskId); return typeof found === 'string' ? found : undefined }

  /** While the board cannot be read, every preset may be in use. */
  const inUse = (at) => at.reader === READER.project && at.name !== GENERAL && (board.chosen() === undefined || Object.values(board.chosen()).some((choice) => sameChoice(choice, at)))

  /**
   * One session's sections. `projectId()`: its Project now, or undefined; `reader`: whose general presets it has; `readers`: whose kinds its
   * list shows.
   */
  function compose(agentCtx, { guide, projectId, reader, head, readers }) {
    const service = agentCtx.get(PRESETS.promptService)
    const { name, anchor, offset } = PRESETS.guide
    service.section({ name, order: service.getSectionOrder(anchor) + offset, interpolate: false, text: guide })
    service.section({ ...PRESETS.general, interpolate: false, text: () => { const id = projectId(); return id === undefined ? '' : generalText(entriesOf(id, [reader]), head) } })
    service.section({ ...PRESETS.list, interpolate: false, text: () => {
      const id = projectId()
      if (id === undefined || !library.complete()) return SECTION_TEXT.unread([])
      const files = unreadableOf(id, (found) => found.reader === reader || readers.includes(found.reader))
      const list = listText(entriesOf(id, readers), readers.length > 1 ? audienceOf : undefined)
      return files.length === 0 ? list : `${list}\n\n${SECTION_TEXT.unread(files)}`
    } })
  }

  /** One writer's: main's for Everything, or a Project session's for its own Project. */
  function composeWriter(agentCtx, live, projectId) {
    let active = true
    agentCtx.effect(() => () => { active = false })
    compose(agentCtx, { guide: WRITER_TEXT, projectId: () => projectId, reader: READER.project, head: SECTION_TEXT.general, readers: READERS })
    const scope = {
      projectId, allowed: (exec) => active && exec?.agent === live, entries: () => entriesOf(projectId, READERS), unreadable: () => unreadableOf(projectId),
      said: (quote) => ownerSaid(live.session, quote), inUse,
    }
    for (const definition of presetTools({ library, logger, scope })) agentCtx.tools.register(definition)
    // The session's first request waits for the first reading.
    return loaded
  }

  function composeReader(agentCtx, live, { taskId }) {
    let active = true
    agentCtx.effect(() => () => { active = false })
    const projectId = () => projectOfTask(taskId)
    compose(agentCtx, { guide: READER_TEXT, projectId, reader: READER.work, head: SECTION_TEXT.generalWork, readers: [READER.work] })
    const scope = {
      taskArgument: task.taskArgument, allowed: (exec, args) => active && exec?.agent === live && args?.[task.taskArgument] === taskId,
      entries: () => (projectId() === undefined ? undefined : entriesOf(projectId(), [READER.work])),
      unreadable: () => (projectId() === undefined ? [] : unreadableOf(projectId(), ({ reader }) => reader === READER.work)),
    }
    for (const definition of presetTools({ library, logger, scope })) task.guard(agentCtx.tools, definition)
    return loaded
  }

  ctx.effect(() => manager.registerSetup(PRESETS.pluginId, (agentCtx, live) => composeWriter(agentCtx, live, DEFAULT_PROJECT)))
  ctx.effect(() => manager.registerProjectSetup(PRESETS.pluginId, (agentCtx, live, { projectId }) => composeWriter(agentCtx, live, projectId)))
  ctx.effect(() => manager.registerTaskSetup(PRESETS.pluginId, composeReader))

  /** Never a start without its presets because of a disk or a file that failed once. */
  async function readAgain() {
    await loaded
    if (!library.complete() || library.unreadable().length > 0) await library.load()
  }
  const refuse = (code, message, field = START_PRESET.argument) => ({ ok: false, code, field, message })

  /** What a compacted work session gets: the general presets as they are now and the kind it was started with; while they cannot be read, what it got last. */
  async function textNow({ taskId, kind, text }) {
    await readAgain()
    const projectId = taskId === undefined ? undefined : projectOfTask(taskId)
    if (!library.complete() || projectId === undefined) return text
    if (unreadableOf(projectId, ({ reader, name }) => reader === READER.work && name === GENERAL).length > 0) return text
    return workText(entriesOf(projectId, [READER.work]), kind)
  }

  return Object.freeze({
    /** The bridge's side of a work session (DESIGN §51.4). */
    work: Object.freeze({
      /**
       * What goes with the start of a work session for `taskId` whose own words are `message`, `name` being the kind of work it names.
       * @returns `{ok: true, text, kept, choices}`: `text` follows the message, `kept` is for `started`, `choices` are the start's arguments
       *   that the preset fills; or the refusal that ends the start before anything is sent
       */
      async start({ taskId, message, name }) {
        await readAgain()
        const projectId = projectOfTask(taskId)
        if (!library.complete() || projectId === undefined) return refuse(PRESET_RESULT.failed, START_PRESET.text.unread)
        const files = unreadableOf(projectId, (found) => found.reader === READER.work && [GENERAL, name].includes(found.name))
        if (files.length > 0) return refuse(PRESET_RESULT.failed, START_PRESET.text.unreadable(files))
        const entries = entriesOf(projectId, [READER.work])
        const kind = name === undefined ? undefined : kindsOf(entries).find(({ preset }) => preset.name === name)?.preset
        if (name !== undefined && kind === undefined) return refuse(PRESET_RESULT.invalidArguments, START_PRESET.text.unknown(name))
        const given = workText(entries, kind)
        const text = appended(given, SECTION_TEXT.work)
        const left = LIMIT.messageBytes - Buffer.byteLength(message)
        const needed = Buffer.byteLength(text)
        if (needed > left && needed > 0) return refuse(PRESET_RESULT.invalidArguments, START_PRESET.text.tooLong(left, needed))
        const choices = Object.entries(START_PRESET.choices).filter(([key]) => kind?.[key] !== undefined).map(([key, argument]) => [argument, kind[key]])
        return { ok: true, text, kept: { taskId, kind: kind && { title: kind.title, body: kind.body }, text: given }, choices: Object.fromEntries(choices) }
      },
      /** `kept` went with the start of `worker` (`{targetId, endpointEpoch, sessionId}`). */
      started: (worker, kept) => sent.started(worker, kept),
      /** What goes with a later message to `worker`: `{ok: true, text, sent}`, `sent()` to be called once the message was taken; or a refusal. */
      async again(worker, message) {
        const due = await sent.due(worker)
        const given = due.kept === undefined ? '' : await textNow(due.kept)
        if (given === '') await due.sent(given)
        const text = appended(given, SECTION_TEXT.again)
        const left = LIMIT.messageBytes - Buffer.byteLength(message)
        const needed = Buffer.byteLength(text)
        return needed > left && needed > 0 ? refuse(PRESET_RESULT.invalidArguments, START_PRESET.text.againTooLong(left, needed), START_PRESET.message) : { ok: true, text, sent: () => due.sent(given) }
      },
    }),
    /** The DSH preset that `projectId`'s session is composed with, undefined for Fishball's own; it throws while the chosen one cannot be read. */
    async composedWith(projectId) {
      await readAgain()
      const choice = board.chosen()?.[projectId]
      if (choice === undefined) return undefined
      const at = { ...choice, reader: READER.project }
      if (library.get(at) === undefined) throw Object.assign(new Error(CHOICE_TEXT.message(placeOf(at))), { code: CHOICE_TEXT.code })
      await native.sync()
      return nativeIdOf(at)
    },
    /** The page's: `chain` and the presets of `projectId` read afresh, and the files among them that cannot be read; or undefined for a Project the board does not have. */
    async view(projectId) {
      const projects = chainOf(board.projects(), projectId)
      if (projects.length === 0) return undefined
      await library.load()
      return { projects: projects.map((project) => (project.id === DEFAULT_PROJECT ? { ...project, name: PRESETS.everything } : project)),
        presets: entriesOf(projectId, READERS).map(({ preset }) => preset), unreadable: unreadableOf(projectId) }
    },
    archived: (projectId) => board.projects().find(({ id }) => id === projectId)?.archived === true,
    remove: (at) => library.remove(at, { kept: inUse(at) }),
    /** The `fishballInstance` member (contracts `FishballPresets`). */
    member: Object.freeze({
      /** The kind of work `name` for a new Project under `parentId`: `{projectId, name}` of the nearest one, or undefined. */
      async choose({ parentId, name }) {
        await library.load()
        const found = kindsOf(entriesOf(parentId, [READER.project])).find(({ preset }) => preset.name === name)
        return found === undefined ? undefined : { projectId: found.project.id, name }
      },
      count: (projectIds) => projectIds.reduce((sum, projectId) => sum + READERS.reduce((of, reader) => of + library.of(projectId, reader).length, 0), 0),
      /** A folder that cannot be deleted never keeps a Project: what is left of it reaches no session, since its Project is gone. */
      async removeProjects(projectIds) {
        for (const projectId of projectIds) await library.removeProject(projectId).catch((error) => logger.warn(NOT_REMOVED, projectId, String(error?.cause ?? error)))
        for (const preset of library.all()) if (preset.removed === true && !inUse(preset)) await library.remove(preset).catch((error) => logger.warn(NOT_REMOVED, preset.projectId, String(error?.cause ?? error)))
      },
    }),
  })
}
