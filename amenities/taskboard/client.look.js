/** The look and the choice that every page of Fishball shares, as the Task board's own copy (scripts/client-stamps.mjs). A part of client.js. */
window.__ModuleLoader__.load({
  id: 'fishball-taskboard',
  chunk: 'client.look.js',
  factory() {
    // #region look
    /** One rule to a string, as `insertRule` takes them: the steps of a margin, a padding or a gap, each named by its pixels, and the corner of what is round at any size. */
    const LOOK_RULES = Object.freeze([
      ':root{--fb-space-2:2px;--fb-space-4:4px;--fb-space-6:6px;--fb-space-8:8px;--fb-space-10:10px;--fb-space-12:12px;--fb-space-16:16px;--fb-space-20:20px;--fb-space-24:24px;--fb-space-32:32px;--fb-space-44:44px;--fb-radius-round:999px}',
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
      `.${CHOICE.button}{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:var(--fb-space-12);width:100%;height:36px;padding:0 var(--fb-space-12);border:0;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font:var(--dsw-font-s-14);text-align:start;cursor:pointer}`,
      `.${CHOICE.button}>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`,
      `.${CHOICE.button}>svg{flex:none}`,
      `.${CHOICE.button}:disabled{color:var(--dsw-alias-label-tertiary);cursor:default}`,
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
          anchor: h('button', { type: 'button', className: CHOICE.button, value, disabled, 'aria-label': label, 'aria-describedby': id, 'aria-haspopup': 'menu', 'aria-expanded': open, onClick: () => setPressed(!open), ...props },
            h('span', { id }, shown), h(Chevron)),
        }))
      }
    }
    // #endregion choice
    const part = ({ React, ui }) => Object.freeze({
      Choice: createChoice({ React, Menu: ui.Menu, Chevron: ui.IconChevronDownOutlineRegular }), lookCss: [...LOOK_RULES, ...CHOICE_RULES].join(''),
    })
    return { part }
  },
})
