/** The Task board's one style sheet (`css`), built from the resources' class names, hooks and tokens. A part of client.js. */
window.__ModuleLoader__.load({
  id: 'fishball-taskboard',
  chunk: 'client.style.js',
  factory() {
    function part({ BOARD, S, HOOK, statuses }) {
      const mix = (color, share, base = 'transparent') => `color-mix(in srgb,${color} ${share},${base})`
      /** A filled area on the pane: a card, a row, a strip. It has no border, so its fill sets it apart in both themes. */
      const layer = 'var(--dsw-alias-bg-module-platform)'
      /** The pane's own background (DSH paints the sidebar pane with it); a field on a filled area is filled with it too. */
      const page = 'var(--dsw-alias-bg-base)'
      /** A custom property read as a CSS value (with `fallback` while it is unset): each built `var(...)` comes from here. */
      const cssVar = (name, fallback) => (fallback === undefined ? `var(${name})` : `var(${name},${fallback})`)
      const accentVar = cssVar(BOARD.cssVar.accent)
      const accentTextVar = cssVar(BOARD.cssVar.accentText)
      const toneVar = cssVar(BOARD.cssVar.tone)
      // Main's theme colour: the root takes the one fishball-page publishes on <html> (the owner's choice in core's
      // settings, docs/project-icon.md "Main theme colour"); Fishball magenta stands in where no page publishes one, and
      // DSH's neutral label grey while the page still waits for the owner's saved look, so no default colour flashes.
      const themeVar = cssVar(BOARD.cssVar.theme, BOARD.accent.fishball)
      /**
       * The hover rule (docs/project-icon.md): a hovered button draws no new element, border, outline, ring, shadow or
       * image layer; Main's theme colour at 30% is mixed into its own background colour, so it keeps its radius and
       * border and therefore its exact shape. One rule for a next step and the Project page avatar.
       */
      const themeHoverOn = (background) => mix(themeVar, BOARD.mix.themeHover, background)
      /** The Project page avatar's own background: its accent tint (a coloured seat paints its seat surface instead). */
      const avatarFace = mix(accentVar, BOARD.mix.headingIcon)
      const SEAT = BOARD.projectIcons.seatPx
      const DRAWN = BOARD.drawnIcon
      /**
       * The seat of a coloured icon: each palette key sets its surface and ink for the light and dark theme with
       * `light-dark()`, which follows the root `color-scheme` DSH's theme presenter sets (as DSH's own styles do).
       */
      const paletteRules = Object.entries(DRAWN.palette).map(([key, tone]) => `.${S.root} [${HOOK.iconColor}="${key}"]{`
        + `${BOARD.cssVar.seatSurface}:light-dark(${tone.light.surface},${tone.dark.surface});${BOARD.cssVar.seatInk}:light-dark(${tone.light.ink},${tone.dark.ink})}`)
      /** A coloured icon's seat (paletteRules): its surface and ink. */
      const colouredSeat = `background-color:${cssVar(BOARD.cssVar.seatSurface)};color:${cssVar(BOARD.cssVar.seatInk)}`
      /** With a colour the glyph sits at the share of its seat the contract names. */
      const seatGlyph = (seat) => `width:${seat * DRAWN.glyphShare}px;height:${seat * DRAWN.glyphShare}px`
      const warnVar = cssVar(BOARD.token.warn)
      const reviewVar = cssVar(BOARD.token.review)
      const secondaryVar = cssVar(BOARD.token.secondary)
      const successVar = cssVar(BOARD.token.success)
      const errorVar = cssVar(BOARD.token.error)
      /** A watch's chip and card tones: running in the Watching tone, found green, what does not check amber, an old one muted. */
      const WATCH_TONE = Object.freeze({
        armed: cssVar(BOARD.token.watching), paused: warnVar, held: warnVar, fired: successVar, old: cssVar(BOARD.token.tertiary), retired: warnVar,
      })
      /** Each status's colour, for its chip's dot and tint, its counts and numerals and a condensed row's mark. */
      const TONE = Object.freeze({
        in_progress: accentVar, blocked: warnVar, awaiting_review: reviewVar,
        watching: cssVar(BOARD.token.watching), done: successVar, dropped: cssVar(BOARD.token.tertiary),
        // A watch that found what it waited for has stopped and asks for nothing.
        [BOARD.fired]: successVar,
      })
      /** Each session state's colour, for its badge: running is the accent, unknown a warning. */
      const SESSION_TONE = Object.freeze({ running: accentVar, waiting: warnVar, idle: secondaryVar, unknown: warnVar })
      /** Each procedure step status's colour, for its badge and its card row's edge: a task status's, or its own pending and skipped. */
      const STEP_TONE = Object.freeze({ ...TONE, pending: cssVar(BOARD.token.tertiary), skipped: cssVar(BOARD.token.tertiary) })
      /** Each Project session chip state's colour (text always names the state too). */
      const PROJECT_TONE = Object.freeze({
        [BOARD.projectState.starting]: warnVar, [BOARD.projectState.startFailed]: cssVar(BOARD.token.error),
        [BOARD.projectState.running]: accentVar, [BOARD.projectState.active]: accentVar, [BOARD.projectState.idle]: secondaryVar,
        [BOARD.projectState.archived]: cssVar(BOARD.token.tertiary), [BOARD.projectState.unavailable]: warnVar,
      })

      /** Each value's tone for the elements wearing it under `hooks`. A chip carries its own tone, so it reads right outside a task's row too. */
      const toneRules = (hooks, table) => Object.entries(table).map(([value, tone]) => hooks.map((hook) => `.${S.root} [${hook}="${value}"]`).join(',') + `{${BOARD.cssVar.tone}:${tone}}`)
      const condensedOf = (status) => `.${S.condensed}[${HOOK.status}="${status}"]`
      const M = BOARD.motion
      /**
       * The board's shared motions (BOARD.motion), CSS only: each class names its own keyframes. A move slides
       * from `fromY` and a recolor animates the registered status colour from `fromTone` (both set by the
       * scrollport); a row that moves and recolours wears both. Enter slides by `translate`, so it composes
       * with a positioning transform (the "Quoted" tip's). Changes of colour or state (a status, a pressed or
       * hovered control, a chevron turning) transition over the change token. Reduced motion turns all off.
       */
      const CHANGING = [
        ...[HOOK.status, HOOK.chip, HOOK.count, HOOK.sessionState, HOOK.stepState, HOOK.watchTone].map((hook) => `.${S.root} [${hook}]`),
        ...[S.card, S.line, S.homeRow, S.pulseTile, S.folder, S.crumb, S.sessionOpen, S.zoneToggle, S.toggle, S.chevron, S.quote, S.quoteMark, S.quoteBox, S.count, S.rowTitle, S.rowPath, S.currentQuote, S.link, S.groupToggle].map((name) => '.' + name),
      ]
      const motionCss = [
        `@property ${BOARD.cssVar.tone}{syntax:'<color>';inherits:true;initial-value:transparent}`,
        `@keyframes ${S.enter}{from{opacity:0;translate:0 ${M.entryPx}px}}`,
        `@keyframes ${S.exit}{to{opacity:0}}`,
        // Opening and closing regions grow from and shrink to no height (keywords interpolate: the board's
        // root allows it), clipped only while they move so a glow or focus ring is never cut afterwards.
        `.${S.root}{interpolate-size:allow-keywords}`,
        `@keyframes ${S.expand}{from{height:0;padding-block:0;opacity:0;overflow:hidden}to{overflow:hidden}}`,
        `@keyframes ${S.collapse}{from{overflow:hidden}to{height:0;padding-block:0;opacity:0;overflow:hidden}}`,
        `.${S.expand}{animation:${S.expand} ${M.enter.ms}ms ${M.enter.easing}}`,
        `.${S.collapse}{animation:${S.collapse} ${M.exit.ms}ms ${M.exit.easing} forwards}`,
        `@keyframes ${S.move}{from{transform:translateY(var(${M.fromY}))}}`,
        // One timeline even when React replaced the row. The chip normally declares its own tone.
        `@keyframes ${S.recolor}{from{transform:translateY(var(${M.fromY}));${BOARD.cssVar.tone}:var(${M.fromTone})}}`,
        `.${S.root} .${S.recolor} [${HOOK.chip}]{${BOARD.cssVar.tone}:inherit;transition:none}`,
        `.${S.enter}{animation:${S.enter} ${M.enter.ms}ms ${M.enter.easing} backwards}`,
        `.${S.exit}{animation:${S.exit} ${M.exit.ms}ms ${M.exit.easing} forwards}`,
        `li.${S.exit}:not(.${S.homeRow}){animation-duration:${M.surface.ms}ms;animation-timing-function:${M.surface.easing}}`,
        `.${S.move}{animation:${S.move} ${M.move.ms}ms ${M.move.easing}}`,
        `.${S.recolor}{animation:${S.recolor} ${M.change.ms}ms}`,
        `:is([${HOOK.task}], [${HOOK.sectionToggle}]).${S.recolor}{animation-duration:${M.surface.ms}ms;animation-timing-function:${M.surface.easing}}`,
        `.${S.groupToggle}.${S.recolor}{${BOARD.cssVar.tone}:var(--dsw-alias-label-secondary);color:${toneVar};transition:none}`,
        `:is(${CHANGING.join(',')}){transition-property:${BOARD.cssVar.tone},background-color,border-color,color,opacity,box-shadow,transform;transition-duration:${M.change.ms}ms}`,
        // Important: the reduced-motion choice beats every motion rule above, whatever its specificity.
        `@media ${M.query}{.${S.root},.${S.root} *{animation:none!important;transition:none!important}}`,
      ]
      const focusRing = 'outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px'
      const css = [
        `.${S.root}{${BOARD.cssVar.theme}:${cssVar(BOARD.cssVar.pageTheme)};${BOARD.cssVar.accent}:${BOARD.accent.fishball};${BOARD.cssVar.accentText}:${mix(accentVar, BOARD.mix.accentText, 'var(--dsw-alias-label-primary)')};position:relative;display:flex;flex-direction:column;gap:var(--fb-space-12);padding:${BOARD.panePx}px;height:100%;box-sizing:border-box;overflow:auto;overflow-x:hidden;overflow-anchor:none;font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-primary)}`,
        `[${BOARD.pageHook.root}]:not([${BOARD.pageHook.look}]) .${S.root}{${BOARD.cssVar.theme}:${cssVar(BOARD.token.tertiary)}}`,
        ...toneRules([HOOK.status, HOOK.count, HOOK.segment, HOOK.chip], Object.fromEntries([...statuses, BOARD.fired].map((status) => [status, TONE[status]]))),
        ...toneRules([HOOK.sessionState], SESSION_TONE),
        ...toneRules([HOOK.stepState], STEP_TONE),
        ...toneRules([HOOK.projectState], PROJECT_TONE),
        ...toneRules([HOOK.watchTone], WATCH_TONE),
        // Only the tab's own native controls: DSH's Buttons keep their own focus style.
        `${[S.toggle, S.link, S.groupToggle, S.quote, S.sessionOpen, S.segment, S.count, S.pulseTile, S.zoneToggle, S.rowTitle, S.rowPath, S.currentQuote, S.crumb, S.folder, S.judgeMark, S.projectAvatar, S.projectName, S.suggestion, S.settingsRow].map((name) => `.${name}:focus-visible`).join(',')}{${focusRing}}`,
        `.${S.screen}{display:flex;flex-direction:column;gap:var(--fb-space-12);min-width:0;overflow-wrap:anywhere}`,
        `.${S.screen} :is(h3,p){margin:0}`,
        `.${S.heading}{margin:0;font:var(--dsw-font-s-strong-14);flex:1;min-width:0}`,
        // A screen's header: the corner control never wraps and sits at the top right, so a screen switch never moves it.
        `.${S.top}{display:flex;align-items:center;gap:var(--fb-space-8);min-width:0}`,
        `.${S.corner}{flex:none;align-self:flex-start;display:inline-flex}`,
        `:is(.${S.corner},.${S.slot}) button{color:var(--dsw-alias-label-tertiary)}`,
        `:is(.${S.corner},.${S.slot}) button:hover,:is(.${S.corner},.${S.slot}) button:focus-visible{color:var(--dsw-alias-label-primary)}`,
        `.${S.heading}:focus{outline:none}`,
        `.${S.subheading}{font:var(--dsw-font-xs-strong-13)}`,
        `.${S.section}{display:flex;flex-direction:column;gap:var(--fb-space-8);padding:var(--fb-space-10) var(--fb-space-12);border-radius:var(--dsw-radius-md);min-width:0}`,
        // A Project's summary: the scope, its total and its open counts (no bar).
        `.${S.summary}{display:flex;flex-direction:column;gap:var(--fb-space-6);padding:var(--fb-space-8) var(--fb-space-10);border-radius:var(--dsw-radius-md);background:${mix(accentVar, BOARD.mix.summary, layer)}}`,
        `.${S.counts}{display:flex;flex-wrap:wrap;gap:var(--fb-space-2) var(--fb-space-10);font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary)}`,
        `.${S.count}{display:inline-flex;align-items:center;gap:var(--fb-space-4);white-space:nowrap;padding:0;border:0;background:none;color:inherit;font:inherit;cursor:pointer}`,
        `:is(.${S.count},.${S.chip})::before{content:"";width:6px;height:6px;border-radius:50%;background:${toneVar}}`,
        `.${S.count} strong{font:var(--dsw-font-xxs-strong-12);color:var(--dsw-alias-label-primary)}`,
        // The v3 stacked bar of the Project's open tasks (restored, the owner, 2026-12-06): each segment's share is
        // its count; a count change resizes it over the move token and a new segment grows in from nothing.
        `.${S.stack}{display:flex;height:8px;border-radius:var(--dsw-radius-xs);overflow:hidden;background:var(--dsw-alias-border-l2)}`,
        `.${S.segment}{display:block;flex:1 1 0;min-width:0;height:100%;padding:0;border:0;background:${toneVar};cursor:pointer;transition:flex-grow ${BOARD.motion.move.ms}ms ${BOARD.motion.move.easing}}`,
        `@starting-style{.${S.segment}{flex-grow:0}}`,
        `.${S.segment}:focus-visible{outline-offset:-2px}`,
        `.${S.segment}+.${S.segment}{box-shadow:inset 1px 0 0 ${layer}}`,
        `.${S.summary} :is(span.${S.count},span.${S.segment}){cursor:default}`,
        `.${S.scope},.${S.sectionBar}{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-space-8);flex-wrap:wrap}`,
        `.${S.scope} strong,.${S.sectionBar} h3{font:var(--dsw-font-xs-strong-13)}`,
        `:is(.${S.scope} small,.${S.tally}){font:var(--dsw-font-xxs-12);font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}`,
        `.${S.list}{display:flex;flex-direction:column;gap:var(--fb-space-6);margin:0;padding:0;list-style:none;min-width:0}`,
        `.${S.list}>li{display:flex;flex-direction:column;gap:var(--fb-space-6);min-width:0}`,
        // The "Quoted" tip: a small label just above where the quote was asked for; it never takes a click.
        `.${S.quoteTip}{position:absolute;z-index:5;transform:translate(-50%,calc(-100% - ${BOARD.quoteTip.gapPx}px));padding:var(--fb-space-4) var(--fb-space-8);border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-label-primary);color:${page};font:var(--dsw-font-xxs-strong-12);white-space:nowrap;pointer-events:none}`,
        `.${S.quoteTip}.${S.tipBelow}{transform:translate(-50%,${BOARD.quoteTip.gapPx}px)}`,
        // A screen's title bar and band: one opaque sticky unit spanning the pane's padding, on the pane's own
        // background (the owner, 2026-12-06, wants no tint of its own there).
        `:is(.${S.sticky},.${S.cockpit}){position:sticky;top:calc(-1*${BOARD.panePx}px);z-index:2;display:grid;gap:var(--fb-space-8);margin:calc(-1*${BOARD.panePx}px) calc(-1*${BOARD.panePx}px) 0;padding:${BOARD.panePx}px ${BOARD.panePx}px var(--fb-space-10);background:${page}}`,
        `.${S.crumbs}{flex:1;display:flex;align-items:center;gap:var(--fb-space-2);min-width:0;font:var(--dsw-font-xs-strong-13)}`,
        `:is(.${S.crumb},.${S.current}){min-width:0;padding:var(--fb-space-2) var(--fb-space-4);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;border-radius:var(--dsw-radius-xs)}`,
        // In a narrow bar an ancestor gives way first (the "…" toggle and its list size to their content).
        `.${S.crumbs}>.${S.crumb}{flex:0 ${BOARD.crumbGive} auto;min-width:${BOARD.crumbMinEm}em;max-width:${BOARD.crumbShare}}`,
        `.${S.crumbs} .${S.current}{flex:1 1 auto;min-width:${BOARD.currentShare};font:var(--dsw-font-s-strong-14)}`,
        `:is(.${S.crumb},.${S.folder}){border:0;background:none;font:inherit;color:inherit;cursor:pointer}`,
        `.${S.crumb},.${S.separator}{color:var(--dsw-alias-label-secondary)}`,
        // Home's crumb is the Fishball mark, as Home's title bar is: it reads as the way back to the overview.
        `.${S.crumbs} .${S.homeCrumb}{flex:none;display:inline-grid;place-items:center;color:${accentVar}}`,
        `.${S.current}:focus{outline:none}`,
        // A part's own display would beat the hidden attribute (a closed region kept its flex box): hidden always hides
        // inside the board.
        `.${S.root} [hidden]{display:none}`,
        `.${S.crumb}:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}`,
        `.${S.headingIcon}{flex:none;display:grid;place-items:center;width:${SEAT.heading}px;height:${SEAT.heading}px;border-radius:var(--dsw-radius-sm);background:${mix(accentVar, BOARD.mix.headingIcon)};color:${accentVar}}`,
        `.${S.folders}{display:grid;gap:var(--fb-space-6)}`,
        `.${S.zoneToggle}[aria-pressed="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}`,
        `.${S.folder}{display:flex;align-items:center;gap:var(--fb-space-10);width:100%;padding:var(--fb-space-8) var(--fb-space-10);text-align:start;border-radius:var(--dsw-radius-md)}`,
        `.${S.folderIcon}{flex:none;display:grid;place-items:center;box-sizing:border-box;width:${SEAT.folder}px;height:${SEAT.folder}px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-secondary)}`,
        `.${S.grow}{flex:1;min-width:0;display:grid}`,
        `.${S.grow} strong{font:var(--dsw-font-xs-strong-13);overflow-wrap:anywhere}`,
        `.${S.facts}{display:grid;grid-template-columns:1fr auto;gap:var(--fb-space-8) var(--fb-space-12);margin:0;font:var(--dsw-font-xs-13)}`,
        `.${S.facts} dt{color:var(--dsw-alias-label-secondary)}`,
        `.${S.facts} dd{margin:0;text-align:end}`,
        // It stays red under the pointer, where DSH's primary button takes its own colour.
        `button.${S.danger}:is(*,:hover:not(:disabled)){background:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-label-on-color)}`,
        // The filled areas; a field on one is filled as the pane is.
        `:is(.${S.section},.${S.folder},.${S.card},li.${S.condensed},.${S.stepNode},.${S.homeRow},.${S.projectStrip},.${S.projectMeta}){background:${layer}}`,
        `:is(.${S.section},.${S.card},li.${S.condensed},.${S.stepNode},.${S.projectStrip},.${S.projectMeta},.${S.archivedBanner},.${S.watchForm}){--fb-field-fill:${page}}`,
        // A card quotes its task when its plain parts are clicked (TaskCard): it reads as one target.
        `.${S.card}{display:flex;flex-direction:column;gap:var(--fb-space-6);padding:var(--fb-space-10) var(--fb-space-12);border-radius:var(--dsw-radius-md);min-width:0;cursor:pointer}`,
        `:is(.${S.card}:not(.${S.memo}),.${S.line},.${S.folder}):hover{background:${mix(accentVar, BOARD.mix.hover, layer)}}`,
        `.${S.head}{display:flex;align-items:flex-start;gap:var(--fb-space-6);min-width:0}`,
        // The quote button is the card's title with the quote mark at its right edge, the card's top right.
        `.${S.quote}{flex:1;min-width:0;display:flex;align-items:flex-start;gap:var(--fb-space-6);padding:0;border:0;background:none;color:inherit;font:var(--dsw-font-xs-strong-13);text-align:start;cursor:pointer}`,
        `.${S.title}{flex:1;min-width:0;overflow-wrap:anywhere}`,
        `:is(.${S.card},.${S.line}):hover .${S.quoteMark},.${S.quote}:focus-visible .${S.quoteMark}{color:${accentVar}}`,
        `.${S.chip}{flex-shrink:0;display:inline-flex;align-items:center;gap:var(--fb-space-6);height:20px;padding:0 var(--fb-space-8);border-radius:var(--dsw-radius-xl);background:${mix(toneVar, BOARD.mix.chip)};font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);white-space:nowrap}`,
        `.${S.meta}{display:flex;align-items:center;gap:var(--fb-space-8);min-width:0;flex-wrap:wrap;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary)}`,
        `.${S.slot}{margin-inline-start:auto;flex:none;display:inline-flex}`,
        // An awaiting-review card's Approve sits immediately left of Drop, the pair in the trailing place (approved design).
        `.${S.owners}{margin-inline-start:auto;flex:none;display:inline-flex;align-items:center;gap:var(--fb-space-4)}`,
        `.${S.owners}>.${S.slot}{margin-inline-start:0}`,
        `.${S.root} .${S.approve}{flex:none;height:${BOARD.slotPx}px;padding:0 var(--fb-space-10);--dsh-button-outline-color:${mix(reviewVar, BOARD.mix.reviewBorder)};color:${mix(reviewVar, BOARD.mix.approveText, 'var(--dsw-alias-label-primary)')};font:var(--dsw-font-xxs-strong-12)}`,
        `.${S.root} .${S.approve}:hover{background:${mix(reviewVar, BOARD.mix.approveHover, layer)}}`,
        `.${S.slot} button{box-sizing:border-box;width:${BOARD.slotPx}px;height:${BOARD.slotPx}px;min-width:${BOARD.slotPx}px;padding:0;display:inline-flex;align-items:center;justify-content:center}`,
        `.${S.slot} svg{flex:none}`,
        `.${S.mirror}{display:inline-flex;transform:scaleX(-1)}`,
        `.${S.tabTitle}{padding-inline-end:${BOARD.tabFadePx}px}`,
        `.${S.running}{font:var(--dsw-font-xxs-strong-12);color:var(--dsw-alias-label-primary)}`,
        `.${S.running}::before{content:"";display:inline-block;width:6px;height:6px;margin-inline-end:var(--fb-space-6);border-radius:50%;background:${accentVar}}`,
        `.${S.leadFailure}{color:${errorVar}}`,
        `.${S.noteBox}{display:flex;flex-direction:column;align-items:flex-start;gap:var(--fb-space-2);min-width:0}`,
        `.${S.note}{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary)}`,
        // The latest published report: distinct from the note, shown even when there is no note.
        `.${S.reportBox}{display:flex;flex-direction:column;align-items:flex-start;gap:var(--fb-space-2);min-width:0;width:100%;padding:0;border:0;border-radius:var(--dsw-radius-xs);background:none;font:inherit;color:inherit;text-align:left;cursor:pointer}`,
        `.${S.reportBox}:hover{background:var(--dsw-alias-interactive-bg-hover)}`,
        `.${S.reportLabel}{font:var(--dsw-font-xxs-strong-12);color:var(--dsw-alias-label-secondary)}`,
        `.${S.report}{display:block;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-primary)}`,
        `.${S.link}{padding:0;border:0;background:none;font:var(--dsw-font-xxs-strong-12);color:var(--dsw-alias-label-primary);cursor:pointer}`,
        `.${S.toggle}{flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:var(--dsw-radius-xs);background:none;color:var(--dsw-alias-label-tertiary);cursor:pointer}`,
        `.${S.toggle}:hover{background:var(--dsw-alias-interactive-bg-hover)}`,
        `[aria-expanded="false"]>.${S.chevron}{transform:rotate(-90deg)}`,
        // A closed task condensed to one line (the user, 2026-11-22: "condensing, not folding"): done glows green, dropped is grey.
        `li.${S.condensed}{gap:0;border-radius:var(--dsw-radius-sm)}`,
        `${condensedOf(BOARD.done)}{background:${mix(toneVar, BOARD.mix.doneFill, layer)};box-shadow:0 0 0 3px ${mix(toneVar, BOARD.mix.glowRing)},0 0 10px ${mix(toneVar, BOARD.mix.glowRing)}}`,
        // A task awaiting review is open (a full card) and waits on the owner: its card wears its own tone.
        `li[${HOOK.status}="${BOARD.awaitingReview}"]>.${S.card}{background:${mix(toneVar, BOARD.mix.chip, layer)}}`,
        `${condensedOf(BOARD.dropped)} .${S.title}{color:var(--dsw-alias-label-tertiary);text-decoration:line-through}`,
        `.${S.line}{display:flex;align-items:center;gap:var(--fb-space-8);width:100%;box-sizing:border-box;min-width:0;padding:var(--fb-space-6) var(--fb-space-10);cursor:pointer;border-radius:inherit}`,
        `.${S.line} .${S.quote}{align-items:center;font:var(--dsw-font-xs-13)}`,
        `.${S.mark}{display:inline-flex;flex-shrink:0;color:${toneVar}}`,
        `.${S.details}{display:flex;flex-direction:column;gap:var(--fb-space-6);padding:0 var(--fb-space-10) var(--fb-space-8)}`,
        `.${S.confirm}{display:flex;align-items:center;gap:var(--fb-space-8);flex-wrap:wrap;cursor:auto}`,
        `.${S.details} .${S.confirm}{padding-top:var(--fb-space-6)}`,
        // A field beside the buttons of its row.
        `.${S.input}{flex:1;min-width:120px}`,
        `.${S.group}{display:flex;flex-direction:column;gap:var(--fb-space-6)}`,
        `.${S.groupToggle}{align-self:flex-start;display:inline-flex;align-items:center;gap:var(--fb-space-4);padding:var(--fb-space-2) var(--fb-space-4) var(--fb-space-2) 0;border:0;background:none;font:var(--dsw-font-xxs-strong-12);color:var(--dsw-alias-label-secondary);cursor:pointer}`,
        `.${S.memo}{cursor:auto;background:${mix(accentVar, BOARD.mix.memo, layer)};box-shadow:inset 3px 0 0 ${accentVar}}`,
        `:is(.${S.memoText},.${S.watchPrompt}){margin:0;white-space:pre-wrap;overflow-wrap:anywhere}`,
        // Attached sessions hang off the title on a connector line (the approved mock).
        `.${S.sessions}{display:flex;flex-direction:column;gap:var(--fb-space-4);margin:0 0 0 var(--fb-space-6);padding:0 0 0 var(--fb-space-12);list-style:none;border-inline-start:1px solid var(--dsw-alias-border-l3)}`,
        `.${S.session}{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-space-6);min-width:0;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary)}`,
        `.${S.sessionOpen}{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;gap:var(--fb-space-6);min-width:0;min-height:24px;padding:0 var(--fb-space-6);margin-inline-start:calc(-1 * var(--fb-space-6));border-radius:var(--dsw-radius-xs);color:var(--dsw-alias-label-primary)}`,
        `.${S.sessionOpen}:hover{background:var(--dsw-alias-interactive-bg-hover)}`,
        `.${S.sessionOpen} .${S.chevron}{transform:rotate(-90deg)}`,
        `.${S.shortId}{font-family:var(--dsw-font-mono);color:var(--dsw-alias-label-tertiary)}`,
        `.${S.badge}{display:inline-flex;align-items:center;justify-self:start;gap:var(--fb-space-4);height:18px;padding:0 var(--fb-space-6);border:1px solid ${mix(toneVar, BOARD.mix.badge, 'var(--dsw-alias-border-l3)')};border-radius:var(--dsw-radius-xs);font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);white-space:nowrap}`,
        `.${S.badge} svg{color:${toneVar}}`,
        `.${S.notice}{margin:0;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary)}`,
        `.${S.error}{margin:0;padding:var(--fb-space-6) var(--fb-space-10);border-radius:var(--dsw-radius-sm);background:${mix('var(--dsw-alias-state-error-primary)', BOARD.mix.error)};font:var(--dsw-font-xxs-12);color:var(--dsw-alias-state-error-primary)}`,
        `.${S.empty}{margin:0;padding:var(--fb-space-16) var(--fb-space-12);text-align:center;border:1px dashed var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md);color:var(--dsw-alias-label-tertiary)}`,
        // Procedures (the approved mock, docs/design/taskboard-procedure): badges, the card's current stage, the flowchart.
        // A watching task's eye badge, in the Watching tone wherever it sits.
        `.${S.watchBadge}{${BOARD.cssVar.tone}:${cssVar(BOARD.token.watching)}}`,
        `.${S.loop}{display:inline-flex;flex:none;color:${reviewVar}}`,
        // The auto-judge scale (procedure-loops mock): the flow's mark opens the owner's text in place; the editor's field counts code points.
        `.${S.judge}{display:inline-block;vertical-align:-2px;margin-inline-end:var(--fb-space-4);color:${accentVar}}`,
        `.${S.judgeMark}{display:inline-grid;place-items:center;flex:none;width:20px;height:20px;padding:0;border:0;border-radius:var(--dsw-radius-xs);background:none;color:${accentVar};cursor:pointer}`,
        `.${S.judgeMark}:is(:hover,[aria-expanded=true]){background:${mix(accentVar, BOARD.mix.judgeMark)}}`,
        `.${S.judgeText}{margin:0;padding:var(--fb-space-4) var(--fb-space-8);border-inline-start:2px solid ${accentVar};font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}`,
        `.${S.charCount}{display:block;text-align:end;font:var(--dsw-font-xxs-12);font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary)}`,
        `:is(.${S.procHead},.${S.rowMeta}){display:flex;align-items:center;gap:var(--fb-space-6);min-width:0;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary)}`,
        `.${S.procHead} .${S.grow}{overflow-wrap:anywhere}`,
        `.${S.cardSteps}{display:grid;gap:var(--fb-space-6);margin:0;padding:0;list-style:none}`,
        `.${S.cardStep}{display:grid;gap:var(--fb-space-4);padding:var(--fb-space-6) var(--fb-space-8);border-radius:var(--dsw-radius-sm);border:1px solid var(--dsw-alias-border-l2);border-inline-start:3px solid ${toneVar}}`,
        // The head wraps rather than squeezing the step's name when its badge and Approve take the row.
        `:is(.${S.cardStepHead},.${S.unarchiveForm}){display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-space-6);min-width:0}`,
        `.${S.stepName}{flex:1 1 ${BOARD.stepNameEm}em;min-width:0;font:var(--dsw-font-xxs-strong-12);overflow-wrap:anywhere}`,
        `.${S.cardStep} .${S.sessions},.${S.stepNode} .${S.sessions}{margin:0}`,
        `.${S.noSession}{color:var(--dsw-alias-label-tertiary)}`,
        `.${S.flow}{display:grid;gap:0;margin:0;padding:0;list-style:none}`,
        `.${S.stage}{display:grid;gap:var(--fb-space-6);padding:var(--fb-space-8);border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md)}`,
        `.${S.stage}[${HOOK.parallel}]{border-style:dashed}`,
        `.${S.stage}[${HOOK.current}]{border:1.5px solid ${accentVar};box-shadow:0 0 0 3px ${mix(accentVar, BOARD.mix.glowRing)}}`,
        `.${S.flowView} .${S.stage}:not([${HOOK.parallel}]):not([${HOOK.current}]){padding:0;border-color:transparent}`,
        `.${S.parallel}{font:var(--dsw-font-xxs-strong-12);color:var(--dsw-alias-label-tertiary)}`,
        `.${S.stageSteps}{display:flex;flex-wrap:wrap;gap:var(--fb-space-6)}`,
        `.${S.stepNode}{flex:1 1 150px;min-width:0;display:grid;align-content:start;gap:var(--fb-space-6);padding:var(--fb-space-8);border-radius:var(--dsw-radius-sm)}`,
        `.${S.stepNode}[${HOOK.stepState}="pending"]{opacity:.6}`,
        `.${S.stepNode}[${HOOK.stepState}="skipped"] strong{text-decoration:line-through;color:var(--dsw-alias-label-tertiary)}`,
        `:is(.${S.stepTop},.${S.zoneHead}){display:flex;align-items:center;gap:var(--fb-space-6);min-width:0}`,
        `.${S.stepTop} strong{flex:1;min-width:0;font:var(--dsw-font-xs-strong-13);overflow-wrap:anywhere}`,
        `.${S.area}{min-height:56px;resize:vertical}`,
        `.${S.stageTools}{display:flex;align-items:center;gap:var(--fb-space-2);flex-wrap:wrap}`,
        `.${S.stageTools}>:first-child{margin-inline-end:auto}`,
        `.${S.connector}{position:relative;display:flex;align-items:center;justify-content:center;gap:var(--fb-space-8);min-height:28px;color:var(--dsw-alias-label-tertiary)}`,
        `.${S.endNode}{display:flex;justify-content:center}`,
        `.${S.field}{display:grid;gap:var(--fb-space-4);font:var(--dsw-font-xxs-strong-12);color:var(--dsw-alias-label-secondary)}`,
        `:is(.${S.grid},.${S.projectHeader},.${S.cardProc},.${S.zone},.${S.watchCard},.${S.watchBox}){display:grid;gap:var(--fb-space-8);min-width:0}`,
        // Home: the cockpit band (sticky, as a Project's breadcrumb unit is), its pulse numerals (no bar), and the zones.
        `.${S.root}{container-type:inline-size}`,
        `.${S.cockpit}{gap:var(--fb-space-12);padding-bottom:var(--fb-space-12);background:${page}}`,
        `.${S.cockpit} .${S.heading}{font:var(--dsw-font-base-strong-16)}`,
        `.${S.cockpit} .${S.headingIcon}{background:${accentVar};color:${BOARD.cockpit.ink}}`,
        // Main's mark while fishball-page is there: its published tile, light or dark, or an empty seat until the look is
        // known; the fish keeps its size but stays unseen (kit MainMark).
        `.${S.mainMark}{flex:none;display:grid;place-items:center}`,
        `[${BOARD.pageHook.root}] .${S.root} .${S.mainMark}{background:none}`,
        `[${BOARD.pageHook.root}] .${S.root} .${S.mainMark}>svg{visibility:hidden}`,
        `[${BOARD.pageHook.root}][${BOARD.pageHook.look}] .${S.root} .${S.mainMark}{background:${cssVar(BOARD.pageTile.light)} center/contain no-repeat}`,
        `[${BOARD.pageHook.root}][${BOARD.pageHook.look}] ${BOARD.pageTile.darkMode} .${S.root} .${S.mainMark}{background-image:${cssVar(BOARD.pageTile.dark)}}`,
        // A Project's own icon there: bare, or on its colour (the coloured seat rule below).
        `.${S.cockpit} .${S.projectMark}:not([${HOOK.iconColor}]){background:none;color:var(--dsw-alias-label-secondary)}`,
        `.${S.pulse}{display:grid;grid-template-columns:repeat(${BOARD.open.length},minmax(0,1fr));gap:var(--fb-space-6)}`,
        `.${S.pulseTile}{display:grid;align-content:start;justify-items:start;gap:var(--fb-space-2);min-width:0;padding:var(--fb-space-8);text-align:start;border-radius:var(--dsw-radius-sm);border:1px solid var(--dsw-alias-border-l2);border-top:3px solid ${toneVar};background:none;color:inherit;font:inherit;cursor:pointer}`,
        `.${S.pulseTile} strong{font:var(--dsw-font-l-20);font-variant-numeric:tabular-nums}`,
        `.${S.pulseTile} span{font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}`,
        `.${S.pulseTile}[aria-pressed="true"]{border-color:${toneVar}}`,
        `.${S.pulseTile}[aria-disabled="true"]{opacity:.4;cursor:default}`,
        `.${S.zoneHead} h3{margin:0;font:var(--dsw-font-xs-strong-13)}`,
        // The heading's tools (the filter's ×) sit at its far end.
        `.${S.zoneHead}>:not(h3):not(.${S.zoneCount}){margin-inline-start:auto}`,
        `.${S.zoneCount}{display:inline-grid;place-items:center;box-sizing:border-box;font:var(--dsw-font-xxs-strong-12);min-width:${BOARD.homePx.zoneCount}px;height:${BOARD.homePx.zoneCount}px;padding:0 var(--fb-space-6);border-radius:var(--fb-radius-round);background:var(--dsw-alias-interactive-bg-hover)}`,
        `.${S.zone}[${HOOK.zone}="${BOARD.zone.needs}"]{padding:var(--fb-space-10);border-radius:var(--dsw-radius-md);border:1px solid ${mix(reviewVar, BOARD.mix.reviewBorder)}}`,
        `.${S.zone}[${HOOK.zone}="${BOARD.zone.needs}"] .${S.zoneCount}{background:${reviewVar};color:${BOARD.cockpit.ink}}`,
        `.${S.homeList}{display:grid;gap:var(--fb-space-4);margin:0;padding:0;list-style:none}`,
        `.${S.homeRow}{display:flex;align-items:center;gap:var(--fb-space-8);min-width:0;padding:var(--fb-space-6) var(--fb-space-8);border-radius:var(--dsw-radius-sm)}`,
        `.${S.rowDot}{flex:none;width:8px;height:8px;border-radius:50%;background:${toneVar}}`,
        // A Home row's title and path, and the directory's current level, are quiet text buttons (the first and last quote).
        `:is(.${S.rowTitle},.${S.rowPath},.${S.currentQuote}){max-width:100%;padding:0;border:0;background:none;font:inherit;color:inherit;text-align:start;cursor:pointer;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}`,
        `.${S.rowTitle}{font:var(--dsw-font-xs-strong-13)}`,
        `:is(.${S.rowTitle},.${S.rowPath},.${S.currentQuote}):hover{text-decoration:underline}`,
        // The directory's current Project quotes it: its name in the accent's text colour, the quote mark boxed beside it.
        `.${S.currentQuote}{display:inline-flex;align-items:center;gap:var(--fb-space-6);color:${accentTextVar}}`,
        `.${S.quoteBox}{flex:none;display:inline-grid;place-items:center;box-sizing:border-box;width:${BOARD.quoteBoxPx}px;height:${BOARD.quoteBoxPx}px;border-radius:var(--dsw-radius-xs);background:${mix(accentVar, BOARD.mix.headingIcon)};color:${accentTextVar}}`,
        `.${S.currentQuote}:hover .${S.quoteBox}{background:${mix(accentVar, BOARD.mix.chip)}}`,
        `.${S.currentQuote}:active .${S.quoteBox}{background:${mix(accentVar, BOARD.cockpit.pressed)}}`,
        `.${S.rowMeta}>*+*::before{content:"·";margin-inline-end:var(--fb-space-6);color:var(--dsw-alias-label-tertiary)}`,
        `.${S.rowPath}{display:inline-flex;align-items:center;gap:var(--fb-space-4);flex:0 1 auto;min-width:0;font:inherit;color:inherit}`,
        // A zone's next row peeks as a top crop of a full row: the grid's fractional row is that share of the
        // row's own height and clips it, while the crop box (allowed to shrink) leaves the row at its full
        // height, so its padding, text and controls sit exactly as in a full row (the owner, 2026-12-06).
        `.${S.peek}{display:grid;grid-template-rows:${BOARD.peekShare};overflow:hidden;mask-image:linear-gradient(var(--dsw-alias-label-primary),transparent)}`,
        `.${S.peekCrop}{min-height:0}`,
        `.${S.zone}:has(>.${S.zoneHead} .${S.zoneToggle}[aria-pressed="false"]){cursor:pointer}`,
        `.${S.zoneToggle}{display:inline-flex;align-items:center;gap:var(--fb-space-4);margin:calc(-1 * var(--fb-space-2)) calc(-1 * var(--fb-space-6));padding:var(--fb-space-2) var(--fb-space-6);border:0;border-radius:var(--dsw-radius-xs);background:none;color:inherit;font:inherit;cursor:pointer}`,
        `.${S.rowState}{flex:none;max-width:${BOARD.rowStateShare};overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--dsw-alias-label-primary)}`,
        // The emptied board's next steps: each is one whole-row quote button as the Home row; its title wraps, never cut.
        `.${S.suggestion}{display:flex;align-items:center;gap:var(--fb-space-8);width:100%;box-sizing:border-box;min-height:36px;padding:var(--fb-space-6) var(--fb-space-8);text-align:start;overflow-wrap:anywhere;border-radius:var(--dsw-radius-sm);border:0;background-color:${layer};color:inherit;font:inherit;cursor:pointer}`,
        `.${S.suggestion}:hover{background-color:${themeHoverOn(layer)}}`,
        `.${S.suggestion} .${S.quoteMark}{color:${accentTextVar}}`,
        `.${S.source}{flex:none;max-width:32%;box-sizing:border-box;padding:var(--fb-space-2) var(--fb-space-6);border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-interactive-bg-hover);font:var(--dsw-font-xxs-strong-12)}`,
        `.${S.nextStatus}{display:flex;align-items:center;gap:var(--fb-space-8);padding-block:var(--fb-space-4);color:var(--dsw-alias-label-secondary)}`,
        `.${S.nextStatus} span{flex:none;display:inline-flex}`,
        `.${S.failedMark}{color:${errorVar}}`,
        `@keyframes ${S.spin}{to{rotate:1turn}}`,
        `.${S.spin}{animation:${S.spin} ${M.spin.ms}ms ${M.spin.easing} infinite}`,
        // PS1 Project header: icon avatar + live name + state chip + session/lifecycle actions, archived banner.
        `.${S.projectSettings}{display:grid;gap:var(--fb-space-4);min-width:0;padding:var(--fb-space-10);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover)}`,
        `.${S.settingsHead}{display:flex;align-items:center;gap:var(--fb-space-10)}`,
        `.${S.settingsRow} .${S.tally}{flex:none}`,
        // A long one is cut: the edit form has it whole.
        `.${S.purpose}{flex:1;min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}`,
        `.${S.settingsRow}{display:flex;align-items:center;gap:var(--fb-space-16);width:100%;min-width:0;padding:var(--fb-space-4) 0;border:0;border-radius:var(--dsw-radius-sm);background:none;font:inherit;color:inherit;text-align:start}`,
        `button.${S.settingsRow}{cursor:pointer}`,
        `.${S.projectStrip},.${S.projectMeta}{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-space-8);min-width:0;padding:var(--fb-space-8) var(--fb-space-10);border-radius:var(--dsw-radius-md)}`,
        `.${S.projectAvatar}{flex:none;display:inline-grid;place-items:center;box-sizing:border-box;width:${SEAT.avatar}px;height:${SEAT.avatar}px;padding:0;border:0;border-radius:50%;background:${avatarFace};color:${accentTextVar}}button.${S.projectAvatar}{cursor:pointer}`,
        // The avatar's hover face, where it opens the edit form, is the theme mix over its own background: the accent tint, or a coloured seat's
        // surface (the [iconColor] rule below sets that colour, so its hover names it and outranks it).
        `button.${S.projectAvatar}:hover{background-color:${themeHoverOn(avatarFace)}}`,
        `button.${S.projectAvatar}[${HOOK.iconColor}]:hover{background-color:${themeHoverOn(cssVar(BOARD.cssVar.seatSurface))}}`,
        ...paletteRules,
        `.${S.projectAvatar}[${HOOK.iconColor}]{${colouredSeat}}`,
        `.${S.cockpit} .${S.projectMark}[${HOOK.iconColor}]{${colouredSeat}}`,
        `.${S.projectMark}[${HOOK.iconColor}]>.${S.projectIcon}{${seatGlyph(SEAT.heading)}}`,
        `.${S.projectAvatar}[${HOOK.iconColor}]>.${S.projectIcon}{${seatGlyph(SEAT.avatar)}}`,
        `.${S.projectIcon}{display:block;flex:none}`,
        // A name's own width before the actions share its row: where both do not fit, the actions wrap under it whole.
        `.${S.projectIdentity}{flex:1 1 ${BOARD.projectNamePx}px;min-width:0;display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-space-6)}`,
        `.${S.projectName}{max-width:100%;padding:0;border:0;background:none;font:var(--dsw-font-xs-strong-13);color:inherit;text-align:start;overflow-wrap:anywhere;cursor:pointer}`,
        `.${S.projectName}:hover{text-decoration:underline}`,
        `.${S.projectActions}{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-space-4);margin-inline-start:auto;min-width:0}`,
        `.${S.sessionSlot}{flex:none;box-sizing:border-box;width:${BOARD.sessionSlotPx}px;overflow:hidden;white-space:nowrap}`,
        `.${S.sessionSlot}>svg{flex:none}`,
        // A Project session's root heads its strip with the browsing page's gap, not Home's: the strip keeps its height on the page.
        `.${S.cockpit}:has(>.${S.projectHeader}){gap:var(--fb-space-8)}`,
        `.${S.projectRename}{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-space-4);min-width:0;max-width:100%}`,
        `.${S.projectRename} .${S.input}{min-width:110px;max-width:100%}`,
        `.${S.projectLine}{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-space-6);min-width:0;flex:1 0 100%}`,
        `.${S.projectLine} .${S.notice},.${S.projectLine} .${S.error}{flex:1;min-width:0}`,
        `.${S.archivedBanner}{display:flex;flex-direction:column;gap:var(--fb-space-8);min-width:0;padding:var(--fb-space-10) var(--fb-space-12);border-radius:var(--dsw-radius-md);background:${mix(warnVar, BOARD.mix.chip, page)}}`,
        `.${S.archivedText}{margin:0;font:var(--dsw-font-xs-strong-13)}`,
        `.${S.unarchiveForm} .${S.input}{min-width:140px}`,
        `.${S.archivedDanger}{display:flex;justify-content:flex-end}`,
        `.${S.archivedDanger} button{color:var(--dsw-alias-state-error-primary)}`,
        `.${S.briefForm}{flex:1 0 100%;display:grid;gap:var(--fb-space-6);min-width:0;padding-top:var(--fb-space-6);border-top:1px solid var(--dsw-alias-border-l2)}`,
        // Watches (docs/design/simple-watch): the card, the box on a work task's card and the form.
        `.${S.watchCard}[${HOOK.watchTone}="paused"]{background:${mix(toneVar, BOARD.mix.memo, layer)}}`,
        `.${S.watchTop}{display:flex;align-items:flex-start;gap:var(--fb-space-8);flex-wrap:wrap;min-width:0}`,
        `.${S.watchTitleRow}{display:flex;align-items:center;gap:var(--fb-space-6);flex-wrap:wrap;min-width:0;flex:1}`,
        `.${S.watchTitleRow} .${S.quote}{flex:0 1 auto}`,
        `.${S.watchChip}{flex:none}`,
        `.${S.watchActions}{display:flex;align-items:center;gap:var(--fb-space-6);flex-wrap:wrap;margin-inline-start:auto}`,
        `.${S.watchLine}{display:flex;align-items:center;gap:var(--fb-space-6) var(--fb-space-10);flex-wrap:wrap;margin:0;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}`,
        `.${S.watchLine} time{font-variant-numeric:tabular-nums;font-weight:600;color:var(--dsw-alias-label-primary)}`,
        `.${S.watchHeld}{color:${mix(warnVar, BOARD.mix.warnText, 'var(--dsw-alias-label-primary)')}}`,
        `.${S.watchForm}{display:grid;gap:var(--fb-space-12);min-width:0;padding:var(--fb-space-12);border-radius:var(--dsw-radius-md);background:${mix(accentVar, BOARD.mix.reviewFill, layer)};cursor:auto}`,
        `.${S.watchForm} h3{margin:0;font:var(--dsw-font-s-strong-14)}`,
        `.${S.watchLabel}{font:var(--dsw-font-xxs-strong-12);color:var(--dsw-alias-label-secondary)}`,
        `.${S.watchMinutes}{flex:none;width:88px;min-width:0}`,
        ...motionCss,
        `@container (max-width:${BOARD.grid.narrowPx}px){.${S.pulse}{grid-template-columns:repeat(${BOARD.grid.narrowPulse},minmax(0,1fr))}}`,
      ].join('')
      return { css }
    }
    return { part }
  },
})
