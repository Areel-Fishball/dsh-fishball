/**
 * The drawn icons the owner keeps (docs/project-icon.md "Saved icons"): one list on the board, offered in every Project's
 * form and in Fishball's settings. Fishball and each Project wear their own copy, so a redrawn or removed one changes nobody's.
 * Pure: the caller passes the ids.
 *
 * `doc.icons`: `[{id, name?, drawnIcon}]`, oldest first. A board from before the list has none and reads as main's own drawing,
 * the "Session drawing" its settings offered until then; the first change writes the list out.
 */
import { ID } from './constants/persistence.js'
import { PROJECT, SAVED_ICONS } from './constants/projects.js'
import { CODE } from './constants/transitions.js'
import { VISIBLE, withoutUnseen } from './constants/unseen.js'
import { isRecord, nonblank, refusal } from './input.js'
import { validDrawnIcon } from './project-icon.js'

const MAIN_DRAWING = ID.icon + 'main'

/** Two canonical drawings are one when they are written the same. */
export const sameDrawing = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

export function savedIconsOf(doc) {
  if (doc.icons !== undefined) return doc.icons
  const drawnIcon = doc.projects.find(({ id }) => id === PROJECT.defaultId)?.drawnIcon
  return drawnIcon == null ? [] : [{ id: MAIN_DRAWING, drawnIcon }]
}

/** `doc` with its list written out, before main's own drawing, which an older board reads it from, is taken off. */
export const withIconsKept = (doc) => (doc.icons === undefined ? { ...doc, icons: savedIconsOf(doc) } : doc)

/** Structural only, like the store's other checks: a later, smaller bound never makes a board unreadable. */
export const validSavedIcons = (value) => Array.isArray(value) && new Set(value.map((icon) => icon?.id)).size === value.length
  && value.every((icon) => isRecord(icon) && nonblank(icon.id) && (icon.name === undefined || nonblank(icon.name)) && validDrawnIcon(icon.drawnIcon))

/** A model's name for an icon as the choices show it, or undefined for none: shortened, not refused, since it is only a caption. */
export function iconName(value) {
  if (typeof value !== 'string') return undefined
  const name = [...withoutUnseen(value).trim()].slice(0, SAVED_ICONS.nameChars).join('').trim()
  return VISIBLE.test(name) ? name : undefined
}

/**
 * `doc` with `drawnIcon` saved, and its record. `redraw` names the one it replaces under the same id and, without a new `name`,
 * the same name; one the owner has removed meanwhile is saved like a new one. A new drawing that is saved already is not saved twice.
 */
export function withSavedIcon(doc, { drawnIcon, name, redraw }, newId) {
  const icons = savedIconsOf(doc)
  const redrawn = redraw === undefined ? -1 : icons.findIndex(({ id }) => id === redraw)
  const at = redrawn === -1 ? icons.findIndex((icon) => sameDrawing(icon.drawnIcon, drawnIcon)) : redrawn
  if (at === -1 && icons.length >= SAVED_ICONS.max) throw refusal(CODE.iconsFull, undefined, undefined, { hint: SAVED_ICONS.fullHint })
  const before = icons[at]
  const named = name ?? before?.name
  const saved = { id: before?.id ?? newId(ID.icon), ...(named === undefined ? {} : { name: named }), drawnIcon }
  return { doc: { ...doc, icons: before === undefined ? [...icons, saved] : icons.with(at, saved) }, saved, before }
}

export function withoutSavedIcon(doc, id) {
  const icons = savedIconsOf(doc)
  const left = icons.filter((icon) => icon.id !== id)
  return left.length === icons.length ? doc : { ...doc, icons: left }
}
