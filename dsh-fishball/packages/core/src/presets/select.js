/** Which presets a session gets, and how they stand in its prompt or in a work session's message (DESIGN §51.1, §51.2, §51.4). */
import { PROJECT_SESSION } from '../../contracts/constants.js'
import { GENERAL, SECTION_TEXT } from './constants.js'

const ROOT = PROJECT_SESSION.defaultProjectId

/** The Project `id` and each one above it, nearest first, Everything last; `[]` for an unknown one. The board names no parent for a top Project. */
export function chainOf(projects, id) {
  const byId = new Map(projects.map((project) => [project.id, project]))
  const chain = []
  for (let at = byId.get(id); at !== undefined && !chain.includes(at); at = at.id === ROOT ? undefined : byId.get(at.parentId ?? ROOT)) chain.push(at)
  return chain
}

const isGeneral = ({ preset }) => preset.name === GENERAL
/** Of `entries` (`{preset, project}`, nearest first) the general presets, Everything's first. */
export const generalsOf = (entries) => entries.filter(isGeneral).toReversed()
/** Of `entries` the kinds of work, one of a name: the nearest Project's. */
export const kindsOf = (entries) => entries.filter((entry, at) => !isGeneral(entry)
  && at === entries.findIndex(({ preset }) => preset.reader === entry.preset.reader && preset.name === entry.preset.name))

const SPACE = '\n\n'
/** The general presets among `entries` under `head`, or `''` for none. */
export function generalText(entries, head) {
  const levels = generalsOf(entries)
  return levels.length === 0 ? '' : [head, ...levels.map(({ preset, project }) => `${SECTION_TEXT.level(project.name)}\n${preset.body}`)].join(SPACE)
}
/** `audienceOf(preset)` names whom an entry is for, where a list holds both. */
export function listText(entries, audienceOf = () => undefined) {
  const kinds = kindsOf(entries)
  return kinds.length === 0 ? SECTION_TEXT.none : [SECTION_TEXT.list, ...kinds.map(({ preset, project }) => SECTION_TEXT.entry(preset, project.name, audienceOf(preset)))].join('\n')
}
/** One chosen kind of work as it stands in a session. */
export const kindText = ({ title, body }) => `${SECTION_TEXT.kind(title)}${SPACE}${body}`
/** What a work session gets of `entries` and the chosen `kind`, without a head; `''` for nothing. */
export const workText = (entries, kind) => [
  ...generalsOf(entries).map(({ preset, project }) => `${SECTION_TEXT.level(project.name)}\n${preset.body}`), ...(kind === undefined ? [] : [kindText(kind)]),
].join(SPACE)
/** `text` as it follows the words of a message. */
export const appended = (text, head) => (text === '' ? '' : `${SPACE}${head}${SPACE}${text}`)
