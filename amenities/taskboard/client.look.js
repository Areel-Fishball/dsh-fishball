/** The look and the choice that every page of Fishball shares, as the Task board's own copy (scripts/client-stamps.mjs). A part of client.js. */
window.__ModuleLoader__.load({
  id: 'fishball-taskboard',
  chunk: 'client.look.js',
  factory() {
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
    // #region choice
    const CHOICE = Object.freeze({
      box: 'fb-choice-box', button: 'fb-choice', list: 'fb-choice-list-',
      /** What a key was pressed in while a choice was open: DSH's Menu hears its keys on the document, so nobody between may stop them. */
      open: '[role=menu],.fb-choice[aria-expanded=true]',
      openKeys: Object.freeze(['ArrowDown', 'ArrowUp']),
      space: ' ',
      /** Letters typed within this time are one word, as in a system's select. */
      typedMs: 800,
    })
    /** One rule to a string, as `insertRule` takes them. */
    const CHOICE_RULES = Object.freeze([
      `.${CHOICE.box},.${CHOICE.box}>span{display:block;min-width:0}`,
      `.${CHOICE.button}{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-space-12);text-align:start;cursor:pointer}`,
      `.${CHOICE.button}>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`,
      `.${CHOICE.button}>svg{flex:none}`,
      `.${CHOICE.button}:disabled{cursor:default}`,
      `@media(hover:hover){.${CHOICE.button}:enabled:hover{background:var(--dsw-alias-interactive-bg-hover)}}`,
    ])
    /**
     * `items` are the Menu's: `{id, label, disabled, hidden}` to choose (a hidden one is not offered, and still names itself as the value) and `{type: 'label', id, text}` as headings. `value` is the
     * chosen id and `shown` its words, by default its item's; `onSelect(id)` is called for another one only. Its name is `label`, or that of
     * a `<label>` for its `id`; other props are the button's.
     */
    function createChoice({ React, Menu, Chevron }) {
      const h = React.createElement
      return function Choice({ label, value, items, shown = items.find(({ id }) => id === value)?.label, disabled, onSelect, ...props }) {
        const [pressed, setPressed] = React.useState(false)
        const open = pressed && !disabled
        const id = React.useId()
        const list = CHOICE.list + id.replace(/\W/g, '')
        const typed = React.useRef({ text: '', at: 0 })
        const offered = items.filter(({ hidden }) => !hidden)
        const close = () => setPressed(false)
        const rows = () => [...document.querySelectorAll(`.${list} [role=menuitem]:not(:disabled)`)]
        // One that was disabled while it was open stays closed when it can be used again.
        React.useEffect(() => { if (disabled) setPressed(false) }, [disabled])
        // The Menu begins at its first row; a long list begins at the chosen one.
        React.useEffect(() => {
          if (open) rows()[offered.filter(({ type, disabled: off }) => type === undefined && !off).findIndex((item) => item.id === value)]?.focus()
        }, [open])
        const onKeyDown = (event) => {
          if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent?.isComposing) return
          if (!open) {
            if (!disabled && CHOICE.openKeys.includes(event.key)) { event.preventDefault(); setPressed(true) }
            return
          }
          const before = event.timeStamp - typed.current.at < CHOICE.typedMs ? typed.current.text : ''
          if (event.key.length !== 1 || (event.key === CHOICE.space && before === '')) return
          event.preventDefault()
          const text = before + event.key.toLowerCase()
          typed.current = { text, at: event.timeStamp }
          const all = rows()
          // A first letter goes on to the next row that has it; further letters may keep the row.
          const from = all.indexOf(document.activeElement) + (before === '' ? 1 : 0)
          ;[...all.slice(from), ...all.slice(0, from)].find((row) => row.textContent.trim().toLowerCase().startsWith(text))?.focus()
        }
        return h('span', { className: CHOICE.box, onKeyDown }, h(Menu, {
          open, onClose: close, items: offered, selectedId: value, portal: true, autoFocus: true, align: 'end', minWidthFromAnchor: true, listClassName: list,
          onSelect: (next) => { close(); if (next !== value) onSelect(next) },
          anchor: h('button', { type: 'button', className: FB.field + ' ' + CHOICE.button, value, disabled, 'aria-label': label, 'aria-describedby': id, 'aria-haspopup': 'menu', 'aria-expanded': open, onClick: () => setPressed(!open), ...props },
            h('span', { id }, shown), h(Chevron)),
        }))
      }
    }
    // #endregion choice
    const part = ({ React, ui }) => Object.freeze({
      FB,
      Choice: createChoice({ React, Menu: ui.Menu, Chevron: ui.IconChevronDownOutlineRegular }), lookCss: [...LOOK_RULES, ...CHOICE_RULES].join(''),
    })
    return { part }
  },
})
