/** The guide's look on the shared variables (ui/src/look.js, DSH's own), in light and dark. A part of client.guide.js; `GUIDE_CSS` are the class names, `guideCss` the sheet. */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-style.js',
  factory() {
    const C = Object.freeze({
      id: 'fishball-guide-style', root: 'fb-guide', drag: 'fb-guide-drag', page: 'fb-guide-page', scene: 'fb-guide-scene', sea: 'fb-guide-sea', drawing: 'fb-guide-drawing', top: 'fb-guide-top', dots: 'fb-guide-dots', dot: 'fb-guide-dot',
      body: 'fb-guide-body', tile: 'fb-guide-tile', mark: 'fb-guide-mark', name: 'fb-guide-name', small: 'fb-guide-small', pellet: 'fb-guide-pellet', bit: 'fb-guide-bit', fed: 'fb-guide-fed',
      foot: 'fb-guide-foot', lead: 'fb-guide-lead', ok: 'fb-guide-ok', bad: 'fb-guide-bad', acts: 'fb-guide-acts', main: 'fb-guide-main', pink: 'fb-guide-pink', text: 'fb-guide-text', button: 'fb-guide-button',
      set: 'fb-guide-set', pair: 'fb-guide-pair', field: 'fb-guide-field', level: 'fb-guide-level', models: 'fb-guide-models', how: 'fb-guide-how', code: 'fb-guide-code', say: 'fb-guide-say', tips: 'fb-guide-tips',
      note: 'fb-guide-note', prompt: 'fb-guide-prompt',
    })
    /** Over DSH's page, under its dialogs (a dialog of its Models page opens over the guide); the note over what stands there when the guide is gone. */
    const Z = Object.freeze({ guide: 60, note: 61 })
    const INK = 'var(--dsw-alias-label-primary)'
    const SOFT = 'var(--dsw-alias-label-secondary)'
    const BASE = 'var(--dsw-alias-bg-base)'
    const FILL = 'var(--dsw-alias-bg-module-platform)'
    const EDGE = '.5px solid var(--dsw-alias-border-l2)'
    const TOP = 'env(titlebar-area-height,0px)'
    const SHOWS = 'transition:var(--fb-fade)'
    const guideCss = [
      `.${C.root}{position:fixed;inset:0;z-index:${Z.guide};overflow:hidden auto;overscroll-behavior:contain;background:${BASE};color:${INK};font:var(--dsw-font-base-16);transition:background-color .3s}`,
      // Its own parts only: DSH's Models page inside it keeps its own look.
      `:where(.${C.root} [class*=fb-guide]){box-sizing:border-box;min-width:0}`,
      `.${C.root} h2:focus{outline:none}`,
      // The top of the page moves the desktop app's window, as the page under the guide does.
      `.${C.drag}{position:absolute;inset:0 0 auto;height:${TOP};-webkit-app-region:drag}`,
      `.${C.page}{min-height:100%;display:grid;grid-template-rows:1fr auto;justify-items:center}`,
      `.${C.scene}{width:100%;min-height:300px;display:grid;justify-items:center;position:relative}.${C.sea}{position:relative;width:100%;max-width:1080px}`,
      `.${C.drawing}{width:100%;height:100%;overflow:visible}`,
      `.${C.top}{position:absolute;z-index:1;inset:0 0 auto;display:flex;align-items:center;justify-content:space-between;padding:calc(${TOP} + var(--fb-space-16)) var(--fb-space-24) 0;${SHOWS}}`,
      `.${C.dots}{display:flex;gap:var(--fb-space-6)}.${C.dot}{width:22px;height:4px;border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-border-l2);transition:background-color .4s}.${C.dot}[data-on]{background:var(--fb-accent)}`,
      // ---- what swims: moved only by transform and opacity
      `.${C.body}{position:absolute;left:0;top:0;opacity:0;padding:0;border:0;background:none;color:${INK};font:var(--dsw-font-xxs-12);will-change:transform,opacity}.${C.body}:disabled{pointer-events:none}.${C.body}:enabled{cursor:pointer}`,
      `.${C.tile}{width:56px;height:56px;translate:-28px -28px}.${C.mark}{position:absolute;inset:0;scale:1.18;background:var(--fb-accent);mask:var(--fb-guide-mark) center/contain no-repeat;opacity:.92;${SHOWS}}`,
      `.${C.tile}:enabled .${C.mark},.${C.tile}[data-off] .${C.mark}{opacity:.48}.${C.tile}[data-missing] .${C.mark}{opacity:.2}.${C.tile}[data-missing] .${C.name}{color:${SOFT}}.${C.tile}:is(:enabled:hover,:focus-visible,[data-busy]) .${C.mark}{opacity:1}`,
      `.${C.name}{position:absolute;top:62px;left:50%;translate:-50%;width:max-content;max-width:var(--fb-guide-room,132px);transform-origin:50% 0;scale:calc(1/var(--fb-guide-k,1));text-align:center;opacity:0;${SHOWS}}.${C.tile}[data-named] .${C.name}{opacity:1}`,
      `.${C.small}{display:block;color:${SOFT};font:var(--dsw-font-xxs-12);overflow:hidden;text-overflow:ellipsis}.${C.root} .${C.bad}{color:var(--dsw-alias-state-error-primary)}`,
      `.${C.pellet}{display:flex;align-items:center;gap:var(--fb-space-10);width:max-content;height:44px;max-width:min(190px,22vw);translate:-7px -22px;transform-origin:7px 50%;text-align:start;white-space:nowrap;font:var(--dsw-font-s-strong-14)}.${C.bit}{flex:none;width:14px;height:14px;background:var(--fb-accent);transition:scale .2s,rotate .2s}.${C.pellet}:hover .${C.bit}{rotate:45deg;scale:1.25}`,
      `.${C.fed}{position:absolute;left:0;top:0;white-space:nowrap;color:${SOFT};font:var(--dsw-font-xs-13);pointer-events:none;opacity:0;${SHOWS}}.${C.fed}[data-on]{opacity:1}`,
      // ---- what is said and done
      `.${C.foot}{width:100%;max-width:1080px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--fb-space-20) var(--fb-space-32);align-items:end;padding:var(--fb-space-24) var(--fb-space-32) max(var(--fb-space-24),env(safe-area-inset-bottom));${SHOWS}}`,
      // With many agents, or in a low window, the page scrolls under what can be pressed. What has fields of its own can be higher than the window, so it scrolls along.
      `.${C.foot}:not(:has(>.${C.set})){position:sticky;bottom:0;z-index:2;background:${BASE}}`,
      `.${C.foot} h2{margin:0 0 var(--fb-space-8);font:var(--fb-font-title)}.${C.lead}{margin:0;min-height:3em;max-width:33em;color:${SOFT};text-wrap:pretty;overflow-wrap:anywhere}`,
      `.${C.ok}::before{content:"";display:inline-block;width:9px;height:9px;margin-inline-end:var(--fb-space-8);background:var(--fb-accent)}`,
      `.${C.acts}{display:flex;align-items:center;gap:var(--fb-space-20)}`,
      `.${C.root} :is(.${C.main},.${C.text},.${C.button}){border:0;cursor:pointer;color:inherit;font:var(--dsw-font-s-14)}`,
      `.${C.root} .${C.main}{min-width:150px;height:44px;padding:0 var(--fb-space-24);border-radius:var(--dsw-radius-md);background:${INK};color:var(--dsw-alias-label-primary-inverted);font:var(--dsw-font-base-strong-16)}.${C.root} .${C.pink}{background:var(--fb-accent-fill);color:var(--dsw-alias-label-on-color)}.${C.root} .${C.main}:disabled{opacity:.45;cursor:default;${SHOWS}}`,
      `.${C.root} .${C.text}{min-height:44px;padding:0;background:none;color:${SOFT}}.${C.root} .${C.text}:hover{color:${INK}}`,
      `.${C.root} .${C.button}{min-height:36px;padding:var(--fb-space-6) var(--fb-space-12);border-radius:var(--dsw-radius-sm);background:${FILL}}.${C.root} .${C.button}:hover{background:var(--dsw-alias-interactive-bg-hover)}`,
      `.${C.set}{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:var(--fb-space-12) var(--fb-space-20)}.${C.set}>*{flex:1 1 380px}`,
      `.${C.pair}{display:flex;flex-wrap:wrap;align-items:end;gap:var(--fb-space-12) var(--fb-space-16)}.${C.pair}>.${C.field}:first-child{flex:1 1 200px}`,
      `.${C.field}{display:grid;gap:var(--fb-space-6);color:${SOFT};font:var(--dsw-font-xs-13)}`,
      // The effort as squares, the same as the fish's eye: the more are filled, the harder the model thinks.
      `.${C.level}{display:flex;flex-wrap:wrap;align-items:center;height:36px;color:${INK}}.${C.level}>button{width:24px;height:36px;display:grid;place-items:center;padding:0;border:0;background:none;cursor:pointer}.${C.level} .${C.bit}{opacity:.28;${SHOWS}}.${C.level} [data-in] .${C.bit}{opacity:1}.${C.level}>span{margin-inline-start:var(--fb-space-8)}`,
      // DSH's own Models page draws its heading for a settings page; the guide has its own.
      `.${C.models}{flex-basis:100%}.${C.models} [class*=sectionHeader],.${C.models} [class*=_intro]{display:none}.${C.models} [class*=_section]{margin:0;max-width:none}`,
      // The model of DSH's small jobs (titles, translation, timeline reports): Fishball has none of them on, and Settings > Models has it too.
      `.${C.models} [class*=_auxiliary]{display:none}`,
      // Its save row stays with its form: held at the bottom, as on the tall settings page, it would cover the form in a small window.
      `.${C.models} [class*=editorFooterSticky]{position:static}.${C.models} [class*=editorFooterSticky]::after{content:none}`,
      `.${C.how}{flex-basis:100%;margin:0;padding:0;list-style:none;counter-reset:fb-guide;display:grid;gap:var(--fb-space-16);font:var(--dsw-font-s-14)}.${C.how}>li{counter-increment:fb-guide;display:grid;grid-template-columns:24px minmax(0,1fr);gap:var(--fb-space-8)}.${C.how}>li::before{content:counter(fb-guide);color:var(--fb-accent);font:var(--dsw-font-s-strong-14)}.${C.how}>li>div{display:grid;gap:var(--fb-space-8)}`,
      `.${C.code}{display:flex;align-items:center;gap:var(--fb-space-12);padding-inline:var(--fb-space-12);border-radius:var(--dsw-radius-md);background:${FILL}}.${C.code} code{flex:1;font:var(--dsw-font-markdown-code);overflow-wrap:anywhere}`,
      `.${C.say}{display:block;height:76px;resize:none}.${C.tips}{display:flex;flex-wrap:wrap;gap:var(--fb-space-8);margin-top:var(--fb-space-10)}`,
      // ---- the phases: under the app's own page only the fish is there, and at the end all but what swims goes first
      `.${C.root}:is([data-fishball-guide-phase=cover],[data-fishball-guide-phase=left]) :is(.${C.top},.${C.foot},.${C.fed}){opacity:0;pointer-events:none}.${C.root}[data-fishball-guide-phase=left]{background-color:transparent;pointer-events:none}`,
      // ---- the note beside the main session's row, and the line over its composer while no model is chosen
      `.${C.note}{position:fixed;left:0;top:0;z-index:${Z.note};padding:var(--fb-space-8) var(--fb-space-16);border:0;border-radius:var(--dsw-radius-md);background:${INK};color:var(--dsw-alias-label-primary-inverted);font:var(--dsw-font-s-strong-14);white-space:nowrap;cursor:pointer;opacity:0;${SHOWS}}.${C.note}[data-on]{opacity:1}`,
      `.${C.note}::before{content:"";position:absolute;left:-4px;top:50%;width:10px;height:10px;translate:0 -50%;background:inherit;rotate:45deg}`,
      `.${C.prompt}{display:flex;align-items:center;gap:var(--fb-space-12);margin:0 auto var(--fb-space-8);padding:var(--fb-space-10) var(--fb-space-16);border:${EDGE};border-radius:var(--dsw-radius-md);color:${INK};font:var(--dsw-font-s-14)}.${C.prompt}>span{flex:1}`,
      `.${C.prompt}>.${C.button}{min-height:32px;padding:0 var(--fb-space-12);border:0;border-radius:var(--dsw-radius-sm);background:${FILL};color:inherit;font:inherit;white-space:nowrap;cursor:pointer}`,
      // A narrow window scrolls, with the buttons kept at its bottom.
      `@media(max-width:640px){.${C.page}{grid-template-rows:auto 1fr}.${C.pellet}{max-width:37vw}.${C.foot}{grid-template-columns:minmax(0,1fr);padding:var(--fb-space-20) var(--fb-space-20) 0;align-content:start}.${C.foot} h2{font:var(--dsw-font-xl-24)}.${C.lead}{min-height:1.5em}.${C.set}>*{flex-basis:100%}.${C.root} .${C.main}{min-width:112px;padding-inline:var(--fb-space-16)}}`,
      `@media(max-width:640px){.${C.acts}{order:3;position:sticky;bottom:0;z-index:2;flex-direction:row-reverse;justify-content:space-between;gap:var(--fb-space-12);align-self:end;margin-inline:calc(-1*var(--fb-space-20));padding:var(--fb-space-12) var(--fb-space-20) max(var(--fb-space-16),env(safe-area-inset-bottom));background:${BASE};box-shadow:0 -.5px 0 var(--dsw-alias-border-l2)}}`,
      `@media(prefers-reduced-motion:reduce){.${C.root},.${C.root} [class*=fb-guide],.${C.note}{transition:none}}`,
    ].join('\n')
    return { part: () => Object.freeze({ GUIDE_CSS: C, guideCss }) }
  },
})
