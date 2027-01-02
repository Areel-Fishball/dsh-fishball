/**
 * Choosing an icon (amenities/taskboard/docs/project-icon.md "Saved icons"): the built-in ones, the drawn ones the owner
 * keeps, each with a cross that takes it off the choices, and a plus that leads to Everything for a new one. One picker for
 * core's settings card (client.settings.js) and the Project form of fishball-page.
 *
 * Both are classic browser modules, which can import no package module, so the region below is copied into them verbatim by
 * `node scripts/client-stamps.mjs` (REGION_COPIES): edit it here only, then run the script. This module exports the same
 * names for tests. The region reads the look, drawn-icon and main-appearance regions only inside its functions.
 */
import { drawnIconOf } from './drawn-icon.js'
import { FB } from './look.js'
import { MAIN_APPEARANCE, appearanceGlyphSvg } from './main-appearance.js'

// #region saved-icons
/**
 * - `topic` / `field` / `route`: fishball-taskboard's topic on the page stream, its frame's list `[{id, name?, drawnIcon}]`
 *   (taskboard index.js FRAME_FIELDS.icons) and the owner's writes (its ROUTE.iconRemove, ROUTE.iconWear), restated;
 * - `draw`: the event that asks fishball-ui (client.guide.js GUIDE.draw) to open Everything and write the icon skill's
 *   command there; its `detail` is what follows the command;
 * - `removeKeys`: the keys that take the focused icon off the choices (a Mac's delete key says Backspace).
 */
const SAVED_ICONS = Object.freeze({
  topic: 'fishball-taskboard', field: 'icons',
  route: Object.freeze({ remove: 'api/fishball-taskboard/icon/remove', wear: 'api/fishball-taskboard/icon/wear' }),
  draw: 'fishball:draw-icon',
  removeKeys: Object.freeze(['Delete', 'Backspace']), closeKey: 'Escape',
  plus: Object.freeze({ d: 'M12 5v14M5 12h14', px: 16 }), cross: Object.freeze({ d: 'M6 6l12 12M18 6L6 18', px: 8 }), stroke: 2.4,
})
/** The saved icons of a board frame as `[{id, name, icon}]` (`icon`: drawnIconOf's value); one Fishball will not draw is left out. */
const savedIconsOf = (frame) => (Array.isArray(frame?.[SAVED_ICONS.field]) ? frame[SAVED_ICONS.field] : []).flatMap((item) => {
  const icon = typeof item?.id === 'string' ? drawnIconOf(item) : null
  return icon === null ? [] : [Object.freeze({ id: item.id, name: typeof item.name === 'string' ? item.name : '', icon })]
})
/** Whether two drawnIconOf values are the same drawing, whatever their colour and revision. */
const sameGlyph = (a, b) => Boolean(a && b) && JSON.stringify([a.viewBox, a.shapes]) === JSON.stringify([b.viewBox, b.shapes])
const askForDrawing = (words) => window.dispatchEvent(new CustomEvent(SAVED_ICONS.draw, { detail: words }))
/** The picker's own style rules, one to a string as `insertRule` takes them, beside each caller's for a choice (`css.choice`): the cross, the plus and the question before a removal. */
const iconPickerRules = (K) => [
  `.${K.cell}{position:relative;display:grid;min-width:0}`,
  `.${K.remove}{position:absolute;z-index:1;top:-6px;inset-inline-end:calc(-1 * var(--fb-space-6));display:grid;place-items:center;width:16px;height:16px;padding:0;border:0;border-radius:50%;background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-soft);color:var(--dsw-alias-label-secondary);cursor:pointer;transition:var(--fb-fade)}`,
  `.${K.remove}::before{content:"";position:absolute;inset:calc(-1 * var(--fb-space-4))}`,
  // Without a pointer that hovers it always shows.
  `@media (hover:hover){.${K.cell}:not(:hover):not(:focus-within)>.${K.remove}{opacity:0}.${K.remove}:hover{color:var(--dsw-alias-label-primary)}}`,
  `.${K.draw}{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--fb-space-6);box-sizing:border-box;padding:0;border:1px dashed var(--dsw-alias-border-l4);background:none;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xxs-12);cursor:pointer}`,
  `@media (hover:hover){.${K.draw}:hover:enabled{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}`,
  `:is(.${K.draw},.${K.remove}):focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}`,
  `.${K.ask}{display:grid;gap:var(--fb-space-6);margin-top:var(--fb-space-8);padding:var(--fb-space-10) var(--fb-space-12);border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-lg,var(--dsw-radius-md));color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xxs-12)}`,
  `.${K.ask}>p{margin:0}`,
  `.${K.ask}>p:first-child{color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-strong-13);overflow-wrap:anywhere}`,
]
/**
 * The React picker (`h` is React.createElement; `css` the caller's class names; `Button` its button). Its props:
 * - `items`: `[{id, label, glyph, saved, input}]`, `saved` ones with the cross, `input` the radio's extra attributes;
 * - `chosen`, `name` (the radio group's), `px` (a glyph's side), `disabled`; `mark`: what each choice ends with;
 * - `captions`: whether names show under the icons; without them `tip(label, child)` shows them;
 * - `text`: `{draw, removeOf(name), ask(name), note, keep, remove, failed}`;
 * - `onPick(id)`, `onRemove(id)` (answers whether it was removed) and `onDraw()`.
 */
function iconPickerView(h, React, { css: K, Button }) {
  const stroked = ({ d, px }) => h('svg', { width: px, height: px, viewBox: MAIN_APPEARANCE.viewBox.join(' '), fill: 'none', stroke: 'currentColor', strokeWidth: SAVED_ICONS.stroke, strokeLinecap: 'round', 'aria-hidden': 'true', focusable: 'false' }, h('path', { d }))
  /** The question before a removal, the harmless answer focused. */
  function Ask({ item, text, onRemove, close }) {
    const box = React.useRef(null)
    const [state, setState] = React.useState({ busy: false, failed: false })
    React.useEffect(() => { box.current?.querySelector('button')?.focus() }, [])
    const remove = async () => {
      setState({ busy: true, failed: false })
      if (await onRemove(item.id)) close()
      else setState({ busy: false, failed: true })
    }
    return h('div', { ref: box, className: K.ask, role: 'group', 'aria-label': text.ask(item.label), 'data-fishball-icon-ask': item.id,
      // Its Escape closes the question alone, not the form or the settings around it.
      onKeyDown: (event) => { if (event.key === SAVED_ICONS.closeKey) { event.preventDefault(); event.stopPropagation(); close() } } },
    h('p', null, text.ask(item.label)),
    h('p', { role: state.failed ? 'alert' : undefined }, state.failed ? text.failed : text.note),
    h('div', { className: FB.acts },
      h(Button, { type: 'button', size: 'sm', variant: 'ghost', disabled: state.busy, onClick: close }, text.keep),
      h(Button, { type: 'button', size: 'sm', variant: 'primary', disabled: state.busy, onClick: () => void remove(), 'data-fishball-icon-remove-confirm': true }, text.remove)))
  }
  return function IconPicker({ items, chosen, name, px, disabled = false, mark = null, captions = false, tip = (_label, child) => child, text, onPick, onRemove, onDraw }) {
    const [asked, setAsked] = React.useState(null)
    const grid = React.useRef(null)
    // One that is gone meanwhile needs no answer.
    const asking = items.find((item) => item.saved && item.id === asked)
    const close = () => { setAsked(null); (grid.current?.querySelector('input:checked') ?? grid.current?.querySelector('input'))?.focus() }
    const choice = ({ id, label, glyph, saved, input }) => tip(label, h('label', { key: id },
      h('input', { type: 'radio', className: FB.radio + ' ' + K.radio, name, value: id, checked: id === chosen, disabled, onChange: () => onPick(id),
        ...(captions ? {} : { 'aria-label': label }),
        ...(saved ? { 'aria-keyshortcuts': SAVED_ICONS.removeKeys[0], onKeyDown: (event) => { if (SAVED_ICONS.removeKeys.includes(event.key)) { event.preventDefault(); setAsked(id) } } } : {}), ...input }),
      h('span', { className: K.choice }, appearanceGlyphSvg(h, glyph, px), captions ? h('span', { className: saved ? FB.two : undefined }, label) : null, mark)))
    return h(React.Fragment, null,
      h('div', { ref: grid, className: K.icons },
        items.map((item) => (!item.saved ? h(React.Fragment, { key: item.id }, choice(item)) : h('div', { key: item.id, className: K.cell, 'data-fishball-saved-icon': item.id }, choice(item),
          // Not a stop of its own on the way through the keyboard's radio group, whose Delete key does the same.
          h('button', { type: 'button', className: K.remove, tabIndex: -1, disabled, 'aria-label': text.removeOf(item.label), title: text.removeOf(item.label), onClick: () => setAsked(item.id) }, stroked(SAVED_ICONS.cross))))),
        tip(text.draw, h('button', { type: 'button', className: K.draw, disabled, onClick: onDraw, 'data-fishball-icon-draw': true, ...(captions ? {} : { 'aria-label': text.draw }) },
          stroked(SAVED_ICONS.plus), captions ? h('span', null, text.draw) : null))),
      asking === undefined ? null : h(Ask, { key: asking.id, item: asking, text, onRemove, close }))
  }
}
// #endregion saved-icons

export { SAVED_ICONS, savedIconsOf, sameGlyph, askForDrawing, iconPickerRules, iconPickerView }
