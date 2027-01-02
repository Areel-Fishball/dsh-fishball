/**
 * The look that every page of Fishball shares (.agents/skills/ui-development/SKILL.md, "Look"): the variables that DSH has none for, and
 * here only. Colours, letters and corners are DSH's own variables (`--dsw-…`).
 *
 * The pages are classic browser modules, which can import no package module, so the region below is copied into each of them by
 * `node scripts/client-stamps.mjs` (REGION_COPIES): edit it here only, then run the script. This module exports the same names for tests.
 */

// #region look
/** The classes that more than one page uses, each on an element beside the page's own class, which then holds only what differs. */
const FB = Object.freeze({
  /**
   * What is typed in: a filled box, as the choice's button; `aria-invalid` marks it. Its edge shows only where the system draws its own colours. On a ground
   * that swallows the fill, as the sidebar's, set `--fb-field-fill` around it.
   */
  field: 'fb-field',
  /** A name that takes the free width and ends in an ellipsis, in its own text direction; `meta`: the small word or time after it. */
  name: 'fb-name', meta: 'fb-meta',
  /** A sentence about what went wrong under a form, and the form's buttons. */
  error: 'fb-error', acts: 'fb-acts',
  /** Out of sight and there for assistive technology: words, and a native radio under the choice that is drawn for it. */
  unseen: 'fb-unseen', radio: 'fb-radio',
  /** A square button with an icon only, of the height of DSH's small one. */
  icon: 'fb-icon-button',
  /** What lies over its whole parent and takes no pointer. */
  over: 'fb-over',
  /** Things in one line, which wraps where it is narrow. */
  row: 'fb-row',
  /** Two lines of a text at most, and the seat of a small glyph. */
  two: 'fb-two-lines', glyph: 'fb-glyph',
})
/**
 * One rule to a string, as `insertRule` takes them. Several packages put these rules into one document, so `:where` lets each page's own class
 * win wherever its sheet stands. The variables: the steps of a margin, a padding or a gap, each named by its pixels; what is round at any size; how something fades in or out; Fishball's word logo, its pink, the same a little darker under white letters, and the letters of a page's one large title.
 */
const LOOK_RULES = Object.freeze([
  ':root{--fb-space-2:2px;--fb-space-4:4px;--fb-space-6:6px;--fb-space-8:8px;--fb-space-10:10px;--fb-space-12:12px;--fb-space-16:16px;--fb-space-20:20px;--fb-space-24:24px;--fb-space-32:32px;--fb-space-44:44px;--fb-radius-round:999px;--fb-fade:opacity var(--ds-transition-duration) var(--ds-ease-in-out);--fb-wordmark:900 18px/1 "Archivo","Helvetica Neue",Helvetica,Arial,sans-serif;--fb-wordmark-tracking:-.5px;--fb-accent:#ec0a6e;--fb-accent-fill:#e00a69}',
  // DSH sets the owner's own letters on the body.
  'body{--fb-font-title:600 28px/36px var(--dsw-font-family)}',
  '@media (prefers-reduced-motion:reduce){:root{--fb-fade:none}}',
  `:where(.${FB.field}){box-sizing:border-box;width:100%;min-width:0;min-height:36px;padding:var(--fb-space-6) var(--fb-space-12);border:1px solid transparent;border-radius:var(--dsw-radius-md);background:var(--fb-field-fill,var(--dsw-alias-bg-module-platform));color:var(--dsw-alias-label-primary);font:var(--dsw-font-s-14)}`,
  `.${FB.field}:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}`,
  `.${FB.field}::placeholder{color:var(--dsw-alias-label-tertiary)}`,
  `.${FB.field}:disabled{color:var(--dsw-alias-label-tertiary)}`,
  `.${FB.field}[aria-invalid=true]{box-shadow:inset 0 0 0 1px var(--dsw-alias-state-error-primary)}`,
  // A phone's browser zooms into a field with smaller letters.
  `@media (pointer:coarse){:is(input,textarea).${FB.field}{font:var(--dsw-font-base-16)}}`,
  `:where(.${FB.name}){flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:plaintext}`,
  `:where(.${FB.meta}){flex:none;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}`,
  `:where(.${FB.error}){margin:0;color:var(--dsw-alias-state-error-primary);font:var(--dsw-font-xxs-12)}`,
  `:where(.${FB.acts}){display:flex;justify-content:flex-end;gap:var(--fb-space-6)}`,
  `:where(.${FB.row}){display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-space-8)}`,
  `:where(.${FB.unseen}){position:absolute;width:1px;height:1px;margin:0;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}`,
  `:where(.${FB.radio}){position:absolute;width:1px;height:1px;margin:0;opacity:0}`,
  `:where(.${FB.over}){position:absolute;inset:0;pointer-events:none}`,
  `:where(.${FB.two}){display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}`,
  `:where(.${FB.glyph}){flex:none;display:inline-flex;color:var(--dsw-alias-label-tertiary)}`,
  `.${FB.icon}{width:28px;padding:0;color:var(--dsw-alias-label-secondary)}`,
])
// #endregion look

export { FB, LOOK_RULES }
