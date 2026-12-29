/** The guide's look on DSH's tokens, in light and dark. A part of client.guide.js; `GUIDE_CSS` are the class names, `guideCss` the sheet. */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-style.js',
  factory() {
    const C = Object.freeze({
      id: 'fishball-guide-style', root: 'fb-guide', drag: 'fb-guide-drag', card: 'fb-guide-card', top: 'fb-guide-top', dot: 'fb-guide-dot', body: 'fb-guide-body', page: 'fb-guide-page', lead: 'fb-guide-lead', foot: 'fb-guide-foot', gap: 'fb-guide-gap',
      button: 'fb-guide-b', main: 'fb-guide-b-main', quiet: 'fb-guide-b-quiet', field: 'fb-guide-field', pair: 'fb-guide-pair', pairName: 'fb-guide-pair-name', pick: 'fb-guide-pick', info: 'fb-guide-info', models: 'fb-guide-models', row: 'fb-guide-row', words: 'fb-guide-words', name: 'fb-guide-name', small: 'fb-guide-small', acts: 'fb-guide-acts',
      icon: 'fb-guide-icon', bad: 'fb-guide-bad', fine: 'fb-guide-fine', add: 'fb-guide-add', how: 'fb-guide-how', code: 'fb-guide-code', state: 'fb-guide-state', say: 'fb-guide-say', tips: 'fb-guide-tips',
      fx: 'fb-guide-fx', fish: 'fb-guide-fish', tail: 'fb-guide-tail', gift: 'fb-guide-gift', chip: 'fb-guide-chip', note: 'fb-guide-note', prompt: 'fb-guide-prompt',
      noteGapPx: 12, noteMs: 9000, noteNarrowMs: 2400,
    })
    /** Over DSH's page, under its dialogs (the provider's dialog opens over the guide); the fish and its note over the guide. */
    const Z = Object.freeze({ guide: 60, fx: 61 })
    const LINE = 'var(--dsw-alias-border-l3)'
    const SOFT = 'var(--dsw-alias-label-secondary)'
    const INK = 'var(--dsw-alias-label-primary)'
    const BASE = 'var(--dsw-alias-bg-base)'
    const EYE = '#EC0A6E'
    const EASE = 'cubic-bezier(.3,0,.1,1)'
    const NARROW = '@media(max-width:719px)'
    const guideCss = [
      `.${C.root}{position:fixed;inset:0;z-index:${Z.guide};background:${BASE};color:${INK};font:14px/1.5 var(--dsw-font-family,inherit);opacity:1;transition:opacity 300ms}`,
      `.${C.root}[data-fishball-guide-phase=cover] .${C.card}{opacity:0;pointer-events:none}.${C.root}[data-fishball-guide-phase=left]{opacity:0;pointer-events:none}`,
      // Its own parts only: DSH's Models page inside it keeps its own look.
      `:where(.${C.root},.${C.root} *){box-sizing:border-box;min-width:0}`,
      `.${C.root} :where(.${C.button},.${C.field} input,.${C.add} input,.${C.say}){font:inherit;color:inherit}.${C.root} .${C.button}{cursor:pointer}`,
      // The focus ring is DSH's own everywhere, so its Models page and the guide's controls show one kind; a field's border shows it, as in DSH's.
      `.${C.card} h2:focus{outline:none}.${C.root} :is(.${C.field},.${C.add}) input:focus,.${C.root} .${C.say}:focus{border-color:var(--dsw-alias-state-business-primary);outline:none}`,
      // The top of the page moves the desktop app's window, as the page under the guide does.
      `.${C.drag}{position:absolute;inset:0 0 auto;height:env(titlebar-area-height,0px);-webkit-app-region:drag}`,
      `.${C.card}{position:absolute;left:50%;top:50%;width:460px;height:min(620px,100% - 48px);margin-left:-230px;transform:translateY(-50%);display:grid;grid-template-rows:auto minmax(0,1fr) auto;opacity:1;transition:opacity 300ms;-webkit-app-region:no-drag}`,
      `.${C.top}{display:flex;align-items:center;gap:6px;height:32px}.${C.top}>button{margin-left:auto;margin-right:-14px}`,
      `.${C.dot}{width:22px;height:4px;border-radius:2px;background:var(--dsw-alias-border-l2);transition:background-color 200ms}.${C.dot}[data-on]{background:${EYE}}`,
      `.${C.body}{overflow:auto;margin:0 -10px;padding:16px 10px 12px;overscroll-behavior:contain}`,
      `.${C.page}{animation:fb-guide-in 320ms ${EASE}}.${C.page}[data-back]{animation-name:fb-guide-back}`,
      '@keyframes fb-guide-in{from{opacity:0;transform:translateX(18px)}}@keyframes fb-guide-back{from{opacity:0;transform:translateX(-18px)}}',
      `.${C.page} h2{margin:0;font-size:20px;line-height:28px;font-weight:600}.${C.lead}{margin:4px 0 16px;color:${SOFT};text-wrap:pretty}`,
      `.${C.foot}{display:flex;gap:8px;padding-top:12px;border-top:.5px solid ${LINE}}.${C.gap}{flex:1}`,
      `.${C.root} .${C.button}{height:32px;padding:0 14px;border:.5px solid ${LINE};border-radius:10px;background:${BASE};font-size:13px;white-space:nowrap}`,
      `.${C.root} .${C.main}{border-color:transparent;background:${INK};color:var(--dsw-alias-label-primary-inverted)}.${C.root} .${C.quiet}{border-color:transparent;background:none;color:${SOFT}}`,
      `.${C.root} .${C.button}:hover:not(:disabled,.${C.main}){background:var(--dsw-alias-interactive-bg-hover)}.${C.root} .${C.button}:disabled{opacity:.55;cursor:default}`,
      `.${C.field}{display:grid;gap:5px}.${C.field}>span{font-size:13px;color:${SOFT}}`,
      `.${C.root} :where(.${C.field} input,.${C.add} input,.${C.say}){height:38px;width:100%;border:.5px solid var(--dsw-alias-border-l4,${LINE});border-radius:10px;background:${BASE};padding:0 11px}`,
      // The default model, as DSH draws the card of its auxiliary model right above.
      `.${C.pair}{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,min(38%,8rem));gap:4px 8px;margin-top:10px;padding:12px 14px;border:.5px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-xl);background:var(--dsw-alias-settings-card-fill)}`,
      `.${C.pairName}{grid-column:1/-1;display:flex;align-items:center;gap:4px;font-size:14px;line-height:22px}`,
      `.${C.pick}{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;height:36px;padding:0 14px;border:0;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-module-platform);color:${INK};font:inherit;font-size:14px;line-height:22px;cursor:pointer}`,
      `.${C.pick}>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.${C.pick}>svg{flex:none}.${C.pick}:disabled{color:var(--dsw-alias-label-tertiary);cursor:default}@media(hover:hover){.${C.pick}:enabled:hover{background:var(--dsw-alias-interactive-bg-hover)}}`,
      `.${C.info}{display:grid;place-items:center;width:16px;height:16px;padding:0;border:0;border-radius:50%;background:none;color:var(--dsw-alias-label-tertiary);cursor:help}.${C.info}:hover{color:${INK}}`,
      // DSH's own Models page draws its heading for a settings page; the guide has its own.
      `.${C.models} [class*=sectionHeader],.${C.models} [class*=_intro]{display:none}.${C.models} [class*=_section]{gap:10px;margin:0;max-width:none}`,
      // Its save row stays with its form: held at the bottom, as on the tall settings page, it would cover the form in a small window.
      `.${C.models} [class*=editorFooterSticky]{position:static}.${C.models} [class*=editorFooterSticky]::after{content:none}`,
      `.${C.row}{display:grid;grid-template-columns:32px minmax(0,1fr) auto;gap:4px 12px;align-items:center;padding:11px 0;border-bottom:.5px solid ${LINE}}.${C.row}:last-of-type{border-bottom:0}`,
      `.${C.name}{display:block;font-weight:600;overflow-wrap:anywhere}.${C.small}{display:block;font-size:13px;color:${SOFT};text-wrap:pretty;overflow-wrap:anywhere}`,
      // An agent that is not on this computer: there to be known, quieter than those that can be used.
      `.${C.row}[data-fishball-guide-state=not-installed] .${C.icon}{opacity:.45}.${C.row}[data-fishball-guide-state=not-installed] .${C.name}{color:${SOFT};font-weight:400}`,
      `.${C.acts}{grid-column:2/-1;display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}`,
      `.${C.icon}{width:32px;height:32px;border-radius:9px;display:grid;place-items:center;color:#fff}.${C.icon}>svg{width:20px;height:20px}.${C.icon}[data-piece]>svg{width:28px;height:28px}`,
      `.${C.root} .${C.bad}{color:var(--dsw-alias-state-error-primary)}.${C.fine}{color:var(--dsw-alias-state-success-primary);font-size:13px}p.${C.bad}{margin:12px 0 0}`,
      `.${C.add}{display:flex;gap:8px;margin-top:14px}.${C.root} .${C.add} .${C.button}{height:38px}`,
      `.${C.how}{list-style:none;margin:0;padding:0;counter-reset:fb-guide;display:grid;gap:16px}.${C.how}>li{counter-increment:fb-guide;position:relative;padding-left:32px}.${C.how} .${C.field}{margin-top:8px}`,
      `.${C.how}>li::before{content:counter(fb-guide);position:absolute;left:0;top:0;width:22px;height:22px;border-radius:50%;background:var(--dsw-alias-border-l2);font-size:12px;font-weight:600;line-height:22px;text-align:center}`,
      `.${C.code}{display:flex;align-items:center;gap:8px;margin-top:8px;border:.5px solid ${LINE};border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:5px 5px 5px 11px}.${C.code} code{flex:1;font:12.5px/1.45 ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}`,
      `.${C.state}{min-height:22px;margin:12px 0 0}`,
      `.${C.root} .${C.say}{height:104px;padding:10px 12px;resize:none;display:block}.${C.tips}{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.${C.root} .${C.tips} .${C.button}{height:auto;min-height:32px;padding:5px 13px;white-space:normal;text-align:left}`,
      // ---- the fish and all that flies: moved only by transform and opacity
      `.${C.fx}{position:fixed;inset:0;z-index:${Z.fx};overflow:hidden;pointer-events:none;color:${INK}}.${C.fx}>*{position:absolute;left:0;top:0;will-change:transform,opacity}`,
      `.${C.fish}{width:88px;height:88px;margin:-44px 0 0 -44px}.${C.fish}>svg{width:100%;height:100%;overflow:visible;display:block}.${C.fish} rect{transform-origin:15.6px 8.4px}`,
      `.${C.tail}{width:10px;height:22px;margin:-11px 0 0;transform-origin:0 50%;opacity:0;background:linear-gradient(transparent,color-mix(in srgb,${EYE} 45%,transparent) 30%,${EYE} 44%,light-dark(#ff5b9d,#ffc2dc) 50%,${EYE} 56%,color-mix(in srgb,${EYE} 45%,transparent) 70%,transparent)}`,
      `.${C.gift}{width:32px;height:32px;margin:-16px 0 0 -16px;opacity:0}.${C.gift}>svg{width:100%;height:100%;display:block}.${C.gift}.${C.icon}>svg{width:20px;height:20px}`,
      `.${C.chip}{width:44px;height:44px;margin:-22px 0 0 -22px;padding:4px;border-radius:12px;background:${BASE};box-shadow:0 0 0 1px ${LINE}}`,
      `.${C.note}{padding:9px 14px;border:0;border-radius:12px;background:${INK};color:var(--dsw-alias-label-primary-inverted);font:600 14px/1.5 var(--dsw-font-family,inherit);white-space:nowrap;cursor:pointer;pointer-events:auto;opacity:0;transition:opacity 240ms}`,
      `.${C.note}::before{content:"";position:absolute;left:-4px;top:50%;width:10px;height:10px;margin-top:-5px;border-radius:2px;background:inherit;transform:rotate(45deg)}`,
      // ---- the line over the main session's composer while no model is chosen
      `.${C.prompt}{display:flex;align-items:center;gap:12px;margin:0 auto 8px;padding:10px 12px 10px 16px;border:.5px solid ${LINE};border-radius:14px;color:${INK};font:14px/1.5 var(--dsw-font-family,inherit)}.${C.prompt}>span{flex:1}`,
      `.${C.prompt}>.${C.button}{height:32px;padding:0 14px;border:.5px solid ${LINE};border-radius:10px;background:${BASE};color:inherit;font:inherit;font-size:13px;white-space:nowrap;cursor:pointer}.${C.prompt}>.${C.button}:hover{background:var(--dsw-alias-interactive-bg-hover)}`,
      `${NARROW}{.${C.card}{left:0;top:108px;width:100%;height:calc(100% - 108px);margin:0;transform:none;padding:0 16px max(14px,env(safe-area-inset-bottom))}.${C.root} .${C.foot} .${C.button},.${C.root} .${C.row} .${C.button},.${C.root} .${C.top} .${C.button}{height:44px}}`,
      `@media(min-width:720px) and (max-height:560px){.${C.card}{height:calc(100% - 24px)}.${C.body}{padding-top:8px}}`,
      // A phone's browser zooms into a field with smaller letters.
      `@media(pointer:coarse){.${C.root} :is(.${C.field} input,.${C.add} input,.${C.say}){font-size:16px}}`,
      `@media(prefers-reduced-motion:reduce){.${C.root},.${C.card},.${C.dot},.${C.note}{transition:none}.${C.page}{animation:none}}`,
    ].join('\n')
    return { part: () => Object.freeze({ GUIDE_CSS: C, guideCss }) }
  },
})
