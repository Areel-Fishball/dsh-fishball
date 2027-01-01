/**
 * The kinds of work for Project sessions as DSH's own agent presets, in the DSH that Fishball runs in (DESIGN §51.6): each is Fishball's
 * Project preset with one row more, which adds the text. DSH declares a preset at run time, gives a changed one to new sessions only, and
 * opens no session whose preset is gone; so one that was removed stays declared, marked, while a Project still needs it.
 */
import { createHash } from 'node:crypto'
import { PROJECT_SESSION } from '../../contracts/constants.js'
import { GENERAL, READER } from './constants.js'
import { kindText } from './select.js'

const NATIVE = Object.freeze({
  prefix: 'fishball-preset-', digestChars: 16, service: 'agentPresets', order: 940, removedOrder: 999,
  text: Object.freeze({ id: 'preset-text', name: 'fishball-core/preset-text' }),
  title: (title, project) => (project === undefined ? title : `${title} · ${project}`),
  removed: (title) => `${title} (removed)`,
})
const LOG = 'the preset %s could not be declared in DSH: %s'

/** The rows of `preset-fishball-project` in cordis.patch.yml; a test keeps the two the same. */
export const PROJECT_ROWS = Object.freeze([
  { id: 'tool-registry-native', name: 'fishball-core/project-tool-registry' },
  { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs', config: { read: true, readImage: true, write: false, edit: false } },
  { id: 'compaction', name: 'cordis:group', group: true, isolate: { compaction: true }, config: [
    { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic' },
    { id: 'command-compact', name: '@deepseek-ai/dsh-command-compact' },
  ] },
])

/** The DSH preset id of the kind `name` that Project `projectId` keeps. */
export const nativeIdOf = ({ projectId, name }) => NATIVE.prefix + createHash('sha256').update(JSON.stringify([projectId, name])).digest('hex').slice(0, NATIVE.digestChars)
/** Whether `id` composes a Project session: Fishball's own Project preset, or one with a kind of work. */
export const isProjectPreset = (id) => id === PROJECT_SESSION.preset || (typeof id === 'string' && id.startsWith(NATIVE.prefix))

/**
 * @param projectName - the name that stands beside a preset's title in DSH's list; undefined for Everything's, and while the board cannot be read
 */
export function createNativePresets(ctx, { library, projectName, logger }) {
  /** DSH id → `{definition, print, dispose}`. */
  const declared = new Map()
  let serial = Promise.resolve()
  let closed = false

  const definitionOf = (preset) => ({
    id: nativeIdOf(preset),
    name: preset.removed === true ? NATIVE.removed(preset.title) : NATIVE.title(preset.title, projectName(preset.projectId)),
    description: preset.when, order: preset.removed === true ? NATIVE.removedOrder : NATIVE.order,
    plugins: [...structuredClone(PROJECT_ROWS), { ...NATIVE.text, config: { text: kindText(preset) } }],
  })

  async function bringInLine() {
    const registry = ctx.get(NATIVE.service)
    if (registry === undefined || closed) return
    const wanted = new Map(library.all().filter(({ reader, name }) => reader === READER.project && name !== GENERAL).map((preset) => [nativeIdOf(preset), definitionOf(preset)]))
    // One whose file cannot be read now stays as it is, or is there with no text of its own: a session that has it keeps its first text.
    for (const at of library.unreadable().filter(({ reader, name }) => reader === READER.project && name !== GENERAL)) {
      const id = nativeIdOf(at)
      wanted.set(id, declared.get(id)?.definition ?? { ...definitionOf({ ...at, title: at.name, when: '', removed: true }), plugins: structuredClone(PROJECT_ROWS) })
    }
    for (const [id, { dispose }] of declared) if (!wanted.has(id)) { declared.delete(id); await dispose() }
    for (const [id, definition] of wanted) {
      const print = JSON.stringify(definition)
      const old = declared.get(id)
      if (old?.print === print) continue
      try {
        if (old !== undefined) { declared.delete(id); await old.dispose() }
        declared.set(id, { print, definition, dispose: await registry.register(definition) })
      } catch (error) { logger.warn(LOG, id, error?.message ?? error) }
    }
  }

  return Object.freeze({
    /** Declares what the library holds now, and takes back the rest. Resolves when DSH has it; never rejects. */
    sync() {
      serial = serial.then(bringInLine).catch((error) => logger.warn(LOG, NATIVE.service, error?.message ?? error))
      return serial
    },
    async close() {
      closed = true
      await serial
      for (const { dispose } of declared.values()) await dispose()
      declared.clear()
    },
  })
}
