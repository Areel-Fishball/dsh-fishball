/**
 * The look that every page of Fishball shares (.agents/skills/ui-development/SKILL.md, "Look"): the variables that DSH has none for, and
 * here only. Colours, letters and corners are DSH's own variables (`--dsw-…`).
 *
 * The pages are classic browser modules, which can import no package module, so the region below is copied into each of them by
 * `node scripts/client-stamps.mjs` (REGION_COPIES): edit it here only, then run the script. This module exports the same names for tests.
 */

// #region look
/** One rule to a string, as `insertRule` takes them: the steps of a margin, a padding or a gap, each named by its pixels, and the corner of what is round at any size. */
const LOOK_RULES = Object.freeze([
  ':root{--fb-space-2:2px;--fb-space-4:4px;--fb-space-6:6px;--fb-space-8:8px;--fb-space-10:10px;--fb-space-12:12px;--fb-space-16:16px;--fb-space-20:20px;--fb-space-24:24px;--fb-space-32:32px;--fb-space-44:44px;--fb-radius-round:999px}',
])
// #endregion look

export { LOOK_RULES }
