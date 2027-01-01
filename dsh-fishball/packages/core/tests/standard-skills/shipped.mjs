/**
 * The standard skills as DESIGN "Standard skills" states them (data only): restated here, never read from src/, so that a
 * rename in the code alone does not change what the cases expect.
 */
const dispatch = 'fishball-task-dispatch'
/** Drawn icons (2026-12-31): the first that is meant to be sent by name. */
const icon = 'fishball-icon'
export const SHIPPED = Object.freeze({
  dispatch, icon, names: Object.freeze([dispatch, icon]),
  provider: 'fishball-standard', root: 'src/skills', file: 'SKILL.md',
  /** The table's row "Names". */
  grammar: /^fishball-[a-z0-9]+(?:-[a-z0-9]+)*$/,
  description: 'Fishball standard (read-only).',
})
