/**
 * The `fishball_preset_*` tools (DESIGN §51.3): list and read for every role, save and remove for main and each Project session. Each
 * answers `{ok: true, …}` or `{ok: false, code, …}` and never throws, except what the bound-task guard throws before a task's tool runs.
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { renderJson } from '../tool-output.js'
import { AUDIENCE, GENERAL, LIMIT, PRESET_RESULT, PRESET_TOOL as TOOL, READER, TOOL_TEXT as TEXT } from './constants.js'
import { kindsOf } from './select.js'
import { assertName, PresetError, STORE_ERROR } from './store.js'

const LOG = 'preset operation failed (%s): %s'
export const audienceOf = ({ reader }) => Object.keys(AUDIENCE).find((audience) => AUDIENCE[audience] === reader)
const OUTPUT = Object.freeze({ schema: { type: 'json' }, render: renderJson })
const string = (description, required = false) => ({ type: 'string', description, ...(required ? { required } : {}) })
/** What a start uses of a preset for work. */
const CHOICES = Object.freeze(['agent', 'model', 'effort'])
/** What a general preset has in place of a title and an occasion, which only its file shows. */
const GENERAL_FIELDS = Object.freeze({ title: 'General', when: 'Always.' })

const refused = (code, extra) => ({ ok: false, code, ...extra })
class Refusal extends Error {
  constructor(code, extra) { super(code); this.answer = refused(code, extra) }
}
const invalid = (field, message) => new Refusal(PRESET_RESULT.invalidArguments, { field, ...(message === undefined ? {} : { message }) })

/** One line of at most `max` characters. */
function line(value, field, max) {
  const text = value.trim()
  if (text === '' || !text.isWellFormed() || /[\n\r]/.test(text)) throw invalid(field)
  if (text.length > max) throw invalid(field, TEXT.tooLong(max, text.length))
  return text
}
function wholeBody(value, name) {
  const text = value.trim()
  if (text === '' || !text.isWellFormed()) throw invalid('body')
  const max = name === GENERAL ? LIMIT.generalChars : LIMIT.kindChars
  if (text.length > max) throw invalid('body', TEXT.tooLong(max, text.length))
  return text
}
/** `body` with its one passage `old` replaced by `next`. */
function withPassage(body, { old, new: next }) {
  const found = old === '' ? 0 : body.split(old).length - 1
  if (found !== 1) throw new Refusal(PRESET_RESULT.passage, { found })
  return body.replace(old, () => next)
}
const shown = ({ preset, project }, body = false) => ({
  name: preset.name, for: audienceOf(preset), project: project.name, ...(preset.name === GENERAL ? {} : { title: preset.title, when: preset.when }),
  ...Object.fromEntries(CHOICES.filter((key) => preset[key] !== undefined).map((key) => [key, preset[key]])),
  ...(body ? { body: preset.body } : { bodyChars: preset.body.length }), updatedAt: preset.updatedAt,
})

/**
 * @param scope - one session's: `allowed(exec, args)`, whether the caller is the session these were made for; `taskArgument`, what a task's
 *   guard adds to every call; `entries()`, the `{preset, project}` it may read, nearest first, or undefined while they cannot be told;
 *   `unreadable()`, the files of those Projects that hold no readable preset; and, for a writer, `projectId`, `said(quote)`, the check of
 *   what a wish rests on, and `inUse(at)`, whether sessions need the preset at `at` to be opened
 * @returns the definitions
 */
export function presetTools({ library, logger, scope }) {
  const tool = (name, description, parameters, body) => {
    const defined = defineTool({ name, description, parameters, output: OUTPUT, async execute(args, exec) {
      if (!scope.allowed(exec, args)) return refused(PRESET_RESULT.notOwnScope)
      // Said, not ignored: a Project or a path given here would otherwise look as if it had been taken.
      const unknown = Object.keys(args).find((key) => !Object.hasOwn(parameters, key) && key !== scope.taskArgument)
      if (unknown !== undefined) return refused(PRESET_RESULT.invalidArguments, { field: unknown })
      try { return { ok: true, ...await body(args, exec.signal) } } catch (error) {
        if (error instanceof Refusal) return error.answer
        if (error instanceof PresetError && error.code !== STORE_ERROR.writeFailed) return refused(error.code, error.field === undefined ? undefined : { field: error.field })
        logger.warn(LOG, name, error?.cause ?? error)
        return refused(error instanceof PresetError ? error.code : PRESET_RESULT.failed)
      }
    } })
    // defineTool throws only for arguments of a wrong type, before `execute` above runs.
    return { ...defined, execute: (args, exec) => defined.execute(args, exec).catch((error) => refused(PRESET_RESULT.invalidArguments, Array.isArray(error?.violations) ? { violations: error.violations } : undefined)) }
  }
  const entries = () => {
    const found = scope.entries()
    if (found === undefined) throw new Refusal(PRESET_RESULT.failed, { message: TEXT.boardNotLoaded })
    return found
  }
  const audience = { ...string(TEXT.for, true), enum: Object.keys(AUDIENCE) }
  const reading = [
    tool(TOOL.list, TEXT.list, {}, async () => {
      await library.load()
      const unreadable = scope.unreadable()
      return { complete: library.complete(), ...(unreadable.length === 0 ? {} : { unreadable }), presets: entries().map((entry) => shown(entry)) }
    }),
    tool(TOOL.read, TEXT.read, { name: string(TEXT.name, true), for: audience }, ({ name, for: reader }) => {
      const found = entries().filter(({ preset }) => preset.name === assertName(name) && preset.reader === AUDIENCE[reader])
      if (found.length === 0) throw new Refusal(STORE_ERROR.notFound)
      return { presets: (name === GENERAL ? found : kindsOf(found)).map((entry) => shown(entry, true)) }
    }),
  ]
  if (scope.projectId === undefined) return reading

  const said = (quote) => {
    const message = quote === undefined ? undefined : scope.said(quote)
    if (message === undefined) throw new Refusal(PRESET_RESULT.noEvidence, { field: 'quote', message: TEXT.noQuote })
    return message
  }
  const placeOf = ({ name, for: reader }) => ({ projectId: scope.projectId, reader: AUDIENCE[reader], name: assertName(name) })
  /** What `args` gives beside the text, checked; an emptied choice is undefined. */
  function fieldsOf(args, { name, reader }) {
    if (name === GENERAL) {
      const foreign = ['title', 'when', ...CHOICES].find((key) => args[key] !== undefined)
      if (foreign !== undefined) throw invalid(foreign)
      return { ...GENERAL_FIELDS, quote: said(args.quote) }
    }
    if (args.quote !== undefined) throw invalid('quote')
    const chosen = CHOICES.filter((key) => args[key] !== undefined)
    if (chosen.length > 0 && reader !== READER.work) throw invalid(chosen[0])
    return {
      ...(args.title === undefined ? {} : { title: line(args.title, 'title', LIMIT.titleChars) }),
      ...(args.when === undefined ? {} : { when: line(args.when, 'when', LIMIT.whenChars) }),
      ...Object.fromEntries(chosen.map((key) => [key, args[key].trim() === '' ? undefined : line(args[key], key, LIMIT.choiceChars)])),
    }
  }

  return [
    ...reading,
    tool(TOOL.save, TEXT.save, {
      name: string(TEXT.name, true), for: audience, title: string(TEXT.title), when: string(TEXT.when), body: string(TEXT.body),
      replace: { type: 'object', description: TEXT.replace, properties: { old: { type: 'string', required: true }, new: { type: 'string', required: true } }, additionalProperties: false },
      agent: string(TEXT.agent), model: string(TEXT.model), effort: string(TEXT.effort), quote: string(TEXT.quote),
    }, async (args, signal) => {
      const at = placeOf(args)
      if (args.body !== undefined && args.replace !== undefined) throw invalid('replace')
      const given = args.body === undefined ? undefined : wholeBody(args.body, at.name)
      const fields = fieldsOf(args, at)
      let created = false
      await library.save(at, (stored, edited) => {
        const old = stored?.removed === true ? undefined : stored
        created = old === undefined
        if (created) {
          const missing = [...(at.name === GENERAL ? [] : ['title', 'when']), 'body'].find((key) => args[key] === undefined)
          if (missing !== undefined) throw args.replace === undefined ? invalid(missing) : new Refusal(STORE_ERROR.notFound)
        } else if (edited && given !== undefined) throw new Refusal(PRESET_RESULT.edited, { field: 'body', message: TEXT.edited })
        return { ...old, ...fields, ...(given === undefined ? {} : { body: given }), ...(args.replace === undefined ? {} : { body: wholeBody(withPassage(old.body, args.replace), at.name) }) }
      }, signal)
      return { name: at.name, for: args.for, created }
    }),
    tool(TOOL.remove, TEXT.remove, { name: string(TEXT.name, true), for: audience, quote: string(TEXT.quote) }, async (args, signal) => {
      const at = placeOf(args)
      if (at.name === GENERAL) said(args.quote)
      else if (args.quote !== undefined) throw invalid('quote')
      if (library.get(at)?.removed === true) throw new Refusal(STORE_ERROR.notFound)
      await library.remove(at, { kept: scope.inUse(at), signal })
      return { name: at.name, for: args.for }
    }),
  ]
}
