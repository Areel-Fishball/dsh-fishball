/** The Task board's resources: the row's constants as the browser needs them (`BOARD`) and its en/zh copy (a part of client.js). */
window.__ModuleLoader__.load({
  id: 'fishball-taskboard',
  chunk: 'client.resources.js',
  factory() {
    function part({ entry }) {
      /** The row's constants as this chunk needs them (restated: a browser chunk imports no module). */
      const BOARD = Object.freeze({
        name: entry.name,
        locale: 'fishball-taskboard',
        kind: 'fishball-taskboard',
        /**
         * The board's motion tokens (the owner, 2026-12-06): what appears, leaves, moves and changes colour or
         * state, as CSS (client.style.js, one class per motion); the scrollport only measures and adds the
         * classes. `fromY` and `fromTone` are the custom properties a move reads: where the row was and its
         * status colour then. Reduced motion turns every one off.
         */
        motion: Object.freeze({
          query: '(prefers-reduced-motion: reduce)',
          enter: Object.freeze({ ms: 160, easing: 'ease-out' }),
          exit: Object.freeze({ ms: 100, easing: 'ease-in' }),
         move: Object.freeze({ ms: 160, easing: 'ease-out' }),
          // Samples of the ask deck surface spring (ζ = 0.9, 3.2 Hz), settled at the last frame.
          surface: Object.freeze({ ms: 420, easing: 'linear(0,.1017,.2989,.4984,.6637,.7867,.8718,.9272,.9614,.9815,.9925,.998,1.0005,1.0014,1.0015,1.0013,1)' }),
          change: Object.freeze({ ms: 120 }),
          spin: Object.freeze({ ms: 1000, easing: 'linear' }),
          entryPx: 6,
          fromY: '--fb-tb-from-y', fromTone: '--fb-tb-from-tone',
        }),
        route: Object.freeze({
          board: 'api/fishball-taskboard/board', events: 'api/fishball-taskboard/events',
          settings: 'api/fishball-taskboard/settings', models: 'api/fishball-taskboard/models',
          drop: 'api/fishball-taskboard/drop', approve: 'api/fishball-taskboard/approve', reopen: 'api/fishball-taskboard/reopen',
          projectDelete: 'api/fishball-taskboard/project/delete',
          projectRename: 'api/fishball-taskboard/project/rename',
          projectArchive: 'api/fishball-taskboard/project/archive', projectUnarchive: 'api/fishball-taskboard/project/unarchive',
          projectSession: 'api/fishball-taskboard/project-session', projectStart: 'api/fishball-taskboard/project/start',
          procedure: 'api/fishball-taskboard/procedure',
          taskSession: 'api/fishball-taskboard/task-session',
          suggestions: 'api/fishball-taskboard/suggestions',
          watchSave: 'api/fishball-taskboard/watch/save', watchPause: 'api/fishball-taskboard/watch/pause', watchResume: 'api/fishball-taskboard/watch/resume',
        }),
        /** The report and Project-session lookups' query keys (the host's ROUTE.*Param) and the page view service's client name. */
        taskSessionQuery: '?taskId=',
        projectSessionQuery: '?projectId=',
        /** The emptied board's next steps: its query (main's session, the language shown), how far its round got and the source without a Project. */
        suggestions: Object.freeze({
          query: ({ sessionId, language }) => '?' + new URLSearchParams({ sessionId, lang: language }),
          phase: Object.freeze({ loading: 'loading', ready: 'ready', none: 'none', failed: 'failed' }),
          memo: 'memo',
        }),
        /**
         * A quote's second line, its source, opens with `sourceMark`; what would break either of its two lines becomes a space.
         * `unseen` (src/constants/unseen.js UNSEEN, restated): a joiner or tag where it belongs, captured and kept, or a bidi,
         * zero-width or tag character or variation selector that could hide words from the owner, left out.
         */
        quote: Object.freeze({
          /** How a sent one is drawn: this rule claims it before DSH's own quote rule (order -10) does, and this slot draws it. */
          sent: Object.freeze({
            service: 'uiConversation', id: 'fishball-board-quote', order: -20, slot: 'conversation.user.text.node',
            block: /^(?: {0,3}>[^\n]*(?:\n|$))+/gmu, mark: /^ {0,3}> ?/, source: / · [tmp]_[\w-]+$/,
          }),
          sourceMark: '— ', lineBreaks: /[\p{Cc}\p{Zl}\p{Zp}]+/gu,
          unseen: /(\u{1F3F4}(?:\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}|\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}|\u{e0067}\u{e0062}\u{e0077}\u{e006c}\u{e0073})\u{E007F}|\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*|[0-9#*]\uFE0F\u20E3|(?<=[\p{L}\p{N}\p{M}])\u200C(?=\p{Script=Arabic})|(?<=[\u094d\u09cd\u0a4d\u0acd\u0b4d\u0bcd\u0c4d\u0ccd\u0d4d\u0dca])[\u200C\u200D]|(?<=\p{L})\u200D(?=[\u094d\u09cd\u0a4d\u0acd\u0b4d\u0bcd\u0c4d\u0ccd\u0d4d\u0dca])|\p{Unified_Ideograph}[\uFE00-\uFE02\u{E0100}-\u{E01EF}]|(?<=(?![\u180B-\u180F])\p{Script=Mongolian})[\u180B-\u180D\u180F])|[\u061C\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u{E0000}-\u{E007F}\p{Variation_Selector}]/gu,
        }),
        pageView: Object.freeze({ client: 'fishballPageView' }),
        /** The client service that opens a work session's page (fishball-shared `SEAM_WORK_SESSION.client`); without it the session rows are plain text. */
        workSession: Object.freeze({ client: 'fishballWorkSession' }),
        /** The presets (fishball-shared `SEAM_PRESETS`, core's DESIGN §51.5): core's route for the count, fishball-ui's panel that shows them, and the event it sends when one is deleted. */
        presets: Object.freeze({ route: 'api/fishball/presets?projectId=', client: 'fishballPresets', changed: 'fishball:presets' }),
        /** What a Project is for, whole (the board's own route; its project-edit.js). */
        projectGoal: 'api/fishball-taskboard/project/goal?projectId=',
        /** The board's own client service: fishball-page's sidebar opens the page of a Project without an open session through it (its SIDEBAR.boardView). */
        service: 'fishballTaskboardView',
        /** Home in the view's navigation: no Project (the host's Projects at Home have no parent). */
        home: null,
        homeCrumb: 'home',
        crumbKey: Object.freeze({ more: 'more', current: 'current' }),
        /** The "Quoted" tip: how long it shows (ms) and its gap above the pointer (px). */
        quoteTip: Object.freeze({ ms: 1500, gapPx: 8 }),
        /** A narrow title bar: an ancestor takes at most `crumbShare`, shrinks `crumbGive` times faster than the current level down to `crumbMinEm`; the current level keeps `currentShare`. */
        crumbShare: '40%', crumbGive: 100, crumbMinEm: 1.5, currentShare: '40%',
        /** A breadcrumb longer than this many levels (Home included) folds its middle ancestors behind "…". */
        shortPath: 3,
        ellipsis: '…',
        /** The reads name the owner's IANA zone; the server keeps the last valid one as the board's day (§6). */
        zoneQuery: '?tz=',
        /** DSH's remote events after which the model list may differ (src/constants/host.js modelsChanged, restated). */
        modelsChanged: Object.freeze({
          client: 'remote',
          events: Object.freeze(['llm/adapters-updated', 'llm/models-updated', 'settings/document-updated', 'credentials/record-updated', 'credentials/reference-updated']),
        }),
        /** Core's page stream (fishball-shared `SEAM_PAGE_STREAM`, restated): fishball-ui's service and the board's topic; frames are `{managerSessionId, board}`. */
        pageStream: Object.freeze({ client: 'fishballPageStream', topic: 'fishball-taskboard' }),
        health: Object.freeze({ live: 'live', closed: 'closed' }),
        /**
         * The open statuses in the counts' order (Task Board v4, the owner 2026-12-09): what runs, is stuck, waits on the
         * owner, then the watching tasks (a kind of its own, counted apart). There is no To do.
         */
        open: Object.freeze(['in_progress', 'blocked', 'awaiting_review', 'watching']),
        closed: Object.freeze(['done', 'dropped']),
        /** The stacked bar's statuses: work only; watching tasks never enter it (the owner, 2026-12-09). */
        bar: Object.freeze(['in_progress', 'blocked', 'awaiting_review']),
        /** A watching task (the host's TASK_KIND.watching and STATUS.watching) and its arm's fired state, shown as its own chip. */
        watching: 'watching',
        fired: 'fired',
        blocked: 'blocked',
        awaitingReview: 'awaiting_review',
        /** A block whose hook asks the owner a question (the host's HOOK.feedback): Home lists it under Needs you. */
        feedbackHook: 'userFeedback',
        done: 'done',
        dropped: 'dropped',
        running: 'running',
        wakeState: Object.freeze({ waiting: 'waiting', waitingForOwner: 'waiting-for-owner' }),
        /** The Reopen line's bound, restated from the host (OWNER.instructionChars), in its unit: code points of the trimmed line. */
        instructionChars: 500,
        key: Object.freeze({ enter: 'Enter', escape: 'Escape' }),
        /** The keyCode of a key an input method took. */
        imeKeyCode: 229,
        pathSeparator: '/',
        classSeparator: ' ',
        textSeparator: ' · ',
        /** A count's copy key ends in its singular or plural form (`running1`, `runningN`). */
        plural: Object.freeze({ one: '1', many: 'N' }),
        listSeparator: ', ',
        /** A close's outcomes for a session it could not stop or release, or a restart interrupted (the host's SESSION_OUTCOME.failed, .unstopped, .unknown). */
        failedOutcomes: Object.freeze(['failed', 'unstopped', 'unknown']),
        routeSeparator: ' / ',
        /** A session's short id: this prefix and the first characters of its id (the mock's `S-…`). */
        shortId: Object.freeze({ prefix: 'S-', length: 6, kind: /^[a-z]+[-_]/i }),
        /** The `reason` of a `reopenFailed` whose Session's earlier turn has not ended (core TASK_SESSIONS.reopenError). */
        reopenStillRunning: 'task-reopen-still-running',
        code: Object.freeze({
          reopenFailed: 'TASK_REOPEN_FAILED', openWork: 'project-open-work', aboveArchived: 'project-above-archived',
          stale: 'stale', unavailable: 'board-unavailable', reviewUnavailable: 'REVIEW_UNAVAILABLE',
          reviewStatusChanged: 'REVIEW_STATUS_CHANGED', reviewReplaced: 'REVIEW_REPLACED', reviewSessionBusy: 'REVIEW_SESSION_BUSY',
        }),
        http: Object.freeze({ ok: 200 }),
        /** A Project start's failed handoff: the codes safe to show (one lowercase token, never a path or message), and the host's own untyped code (PROJECT.run.failedCode) shown for any other. */
        handoff: Object.freeze({ code: /^[a-z][a-z0-9_-]{0,63}$/, failed: 'handoff-failed' }),
        screen: Object.freeze({ board: 'board', settings: 'settings', procedures: 'procedures', editor: 'editor', flow: 'flow', task: 'task' }),
        /** Home's cockpit (docs/design/taskboard-home): the light ink on accent fills and a pressed quote box's tone share. */
        cockpit: Object.freeze({ ink: 'var(--dsw-alias-label-on-color)', pressed: '30%' }),
        /** Home's zones (docs/design/taskboard-home), in their order: what needs the owner, what runs, what is stuck. */
        zone: Object.freeze({ needs: 'needs', running: 'running', blocked: 'blocked', filter: 'filter', unassigned: 'unassigned', memos: 'memos', next: 'next' }),
        /**
         * The top numeral a row zone presses (the owner, 2026-12-09): a zone has no click of its own and calls its numeral's,
         * so the numeral is highlighted and its status listed. The pairs are the zones' own statuses (Needs you is what awaits
         * review, Running what is in progress, Blocked what is blocked).
         */
        zoneStatus: Object.freeze({ needs: 'awaiting_review', running: 'in_progress', blocked: 'blocked' }),
        /** The numerals' grid: `narrowPulse` per row below `narrowPx`. */
        grid: Object.freeze({ narrowPx: 380, narrowPulse: 2 }),
        /** The size of Home's zone count (CSS px). */
        homePx: Object.freeze({ zoneCount: 18 }),
        /** How much of a Home row the state may take before it ellipsizes. */
        rowStateShare: '60%',
        /**
         * Home's row zones (Needs you, Running, Blocked) show this many rows; the next one peeks at this
         * share of its height, and the zone expands into Home's filter of its own (the owner, 2026-12-06).
         */
        zoneRows: 2, peekShare: '0.5fr',
        /** Procedures, restated from the host: the library's actions and bounds (the editor disables what the host refuses), the outline's joiners. */
        procedure: Object.freeze({
          action: Object.freeze({ create: 'create', update: 'update', delete: 'delete' }),
          stages: 20, steps: 5,
          /** A step's auto-judge instructions, restated from PROCEDURE.autoJudgeChars, counted as "n / max" under its field. */
          autoJudgeChars: 1000, countSeparator: ' / ',
          outline: Object.freeze({ parallel: ' ‖ ', next: ' → ' }),
        }),
        /** The select value of "no auto-update model": the settings route takes it as `null`. */
        offModel: '',
        /** Intl options of the board's clock: a same-day time, or a date and time. */
        clock: Object.freeze({
          day: Object.freeze({ year: 'numeric', month: '2-digit', day: '2-digit' }),
          time: Object.freeze({ hour: '2-digit', minute: '2-digit' }),
          dated: Object.freeze({ month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
        }),
        header: Object.freeze({ slot: 'conversation.session.header.actions', id: 'fishball-taskboard', order: 92 }),
        tabSlot: 'sidebar.right.pane.tab',
        tabTitleSlot: 'sidebar.right.pane.tab.title',
        /** What DSH fades at the end of an open tab's label (CSS px; its dockkit, 0.4.0). */
        tabFadePx: 30,
        guide: Object.freeze({ id: 'board', order: 60 }),
        tooltip: Object.freeze({ side: 'bottom', align: 'end', portal: true }),
        button: Object.freeze({ type: 'button', size: 'sm', variant: 'ghost' }),
        variant: Object.freeze({ primary: 'primary', outline: 'outline' }),
        native: Object.freeze({ button: 'button', text: 'text', checkbox: 'checkbox' }),
        icon: 16,
        /** The board pane's padding (CSS px): the sticky unit spans it so cards scroll under it. */
        panePx: 12,
        smallIcon: 14,
        /** The Project strip's seat for Open Project session: the design's 136px, widened for DSH's small button around the English Open (139px). */
        sessionSlotPx: 140,
        /** The width a Project's name and state keep in the strip before the actions wrap under them (CSS px). */
        projectNamePx: 160,
        /** The owner's Drop / Reopen slot (CSS px): the action and the Cancel replacing it share it, so the way back covers the pressed control. */
        slotPx: 28,
        /** A note longer than this many code points, or with a line break, is clamped behind "Show more". */
        note: Object.freeze({ clampChars: 120, lineBreak: '\n' }),
        /** A watch's bounds, restated from the host (constants/prompt-watch.js); there is no longest interval. */
        watch: Object.freeze({ minMinutes: 1, defaultMinutes: 60, dayMinutes: 1440, promptChars: 4000, rows: 3, secondMs: 1000, digits: /^\d+$/ }),
        /** The quote glyph of the approved mock (DSH ships no quote icon), drawn at the card's top right. */
        quoteGlyph: Object.freeze({ viewBox: '0 0 24 24', path: 'M4 5h7v6l-4 6H4l3-6H4z M14 5h7v6l-4 6h-3l3-6h-3z', stroke: 1.6 }),
        /** The folder glyph of the approved v3 mock (DSH's own folder icons are open or filled). */
        folderGlyph: Object.freeze({ viewBox: '0 0 24 24', paths: Object.freeze(['M3 7a2 2 0 0 1 2-2h5l2 2.5h7a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z', 'M3 10h18']), stroke: 1.5, size: 19 }),
        /**
         * PS1 built-in Project icons (docs/design/project-session §2.1/§7). A classic browser chunk cannot import
         * the host's PROJECT_ICONS or core's fishball-page copy, so the ids and SVG paths are restated here; the
         * bundle parity test and taskboard tests tie this copy to amenities/taskboard/src/constants/projects.js and
         * dsh-fishball/packages/core/ui/fishball-page/client.js PROJECT_ICONS / PROJECT.shapes (change all together).
         */
        projectIcons: Object.freeze({
          ids: Object.freeze(['folder', 'flag', 'rocket', 'book', 'wrench', 'flask']),
          default: 'folder',
          box: 24, size: 19, avatarPx: 28,
          /** The seats a Project icon sits in (CSS px): the rounded box of a procedure row, the round avatar of the header. */
          seatPx: Object.freeze({ folder: 30, avatar: 36, heading: 26 }),
          /** The label key of a Project whose self-drawn icon is shown. */
          drawn: 'drawn',
          shapes: Object.freeze({
            folder: 'M3 6h6l2 2h10v10H3z',
            flag: 'M5 3h2v18H5z M7.5 4h10l-2.2 3.5L17.5 11h-10z',
            rocket: 'M12 2c2.8 2 4.2 5 4.2 8.2L19 13l-1.1 2.1-3.1-1H9.2l-3.1 1L5 13l2.8-2.8C7.8 7 9.2 4 12 2z M10.4 16h3.2l-.8 5h-1.6z',
            book: 'M4 4h7v15H6a2 2 0 01-2-2z M13 4h7v13a2 2 0 01-2 2h-5z',
            wrench: 'M14.5 3a5 5 0 00-4.9 6.3L3 15.9V21h5.1l6.6-6.6A5 5 0 0021 9.5l-2.8 2.8-2.7-.4-.4-2.7L17.9 6.4A5 5 0 0014.5 3z',
            flask: 'M9 3h6v2h-1v4.2l4.2 7.4A2 2 0 0116.5 20h-9a2 2 0 01-1.7-3.4L10 9.2V5H9z M8.5 14h7l1.5 2.6a1 1 0 01-.9 1.4h-8.2a1 1 0 01-.9-1.4z',
          }),
        }),
        /**
         * Self-drawn Project icons (docs/project-icon.md). The server stores only canonical shapes, but a browser must
         * still whitelist each tag, attribute name and the characters of each value before creating SVG nodes (never HTML/CSS
         * text). Restated from amenities/taskboard/src/constants/projects.js PROJECT_DRAWN (geometry, paint) and the
         * palette of core's drawn-icon region (fishball-ui src/drawn-icon.js DRAWN_ICON.tones): change together.
         * Canonical numbers are JS String(Number) output, so an exponent may carry "+".
         */
        drawnIcon: Object.freeze({
          geometry: Object.freeze({
            path: Object.freeze(['d']), circle: Object.freeze(['cx', 'cy', 'r']), rect: Object.freeze(['x', 'y', 'width', 'height', 'rx', 'ry']),
            line: Object.freeze(['x1', 'y1', 'x2', 'y2']), polyline: Object.freeze(['points']), polygon: Object.freeze(['points']),
          }),
          paint: Object.freeze({
            fill: Object.freeze(['currentColor', 'none']), stroke: Object.freeze(['currentColor', 'none']),
            'stroke-linecap': Object.freeze(['butt', 'round', 'square']), 'stroke-linejoin': Object.freeze(['miter', 'round', 'bevel']),
            'fill-rule': Object.freeze(['nonzero', 'evenodd']),
          }),
          strokeWidth: 'stroke-width',
          pathData: 'd',
          /** Value characters: numbers and lists of them; path data adds its command letters. */
          numberChars: /^[0-9+\-.eE ,]+$/,
          pathChars: /^[0-9+\-.eE ,MmLlHhVvCcSsQqTtAaZz]+$/,
          /** The canonical viewBox: [minX, minY, size, size]. */
          viewBoxLength: 4, viewBoxSeparator: ' ',
          /** The React names of the hyphenated SVG attributes (React warns on the hyphenated forms). */
          reactProp: Object.freeze({ 'stroke-width': 'strokeWidth', 'stroke-linecap': 'strokeLinecap', 'stroke-linejoin': 'strokeLinejoin', 'fill-rule': 'fillRule' }),
          /** With a colour the glyph takes this share of its seat (contract: 2/3). */
          glyphShare: 2 / 3,
          /** The palette: the seed (Main's theme colour) and each theme's seat surface and glyph ink. */
          palette: Object.freeze({
            mint: Object.freeze({ seed: '#009579', light: Object.freeze({ surface: '#c9f2e6', ink: '#006452' }), dark: Object.freeze({ surface: '#123f38', ink: '#7fe4c6' }) }),
            blue: Object.freeze({ seed: '#3974ed', light: Object.freeze({ surface: '#d8e7ff', ink: '#2253b6' }), dark: Object.freeze({ surface: '#1d375e', ink: '#a7caff' }) }),
            amber: Object.freeze({ seed: '#d78017', light: Object.freeze({ surface: '#ffebca', ink: '#924700' }), dark: Object.freeze({ surface: '#513519', ink: '#ffce82' }) }),
            violet: Object.freeze({ seed: '#8756cb', light: Object.freeze({ surface: '#eddefd', ink: '#7136af' }), dark: Object.freeze({ surface: '#412858', ink: '#dcb3ff' }) }),
            magenta: Object.freeze({ seed: '#ec0a6e', light: Object.freeze({ surface: '#fcd8e8', ink: '#6f1744' }), dark: Object.freeze({ surface: '#411e32', ink: '#f096c2' }) }),
            coral: Object.freeze({ seed: '#de5946', light: Object.freeze({ surface: '#fae4e1', ink: '#6a3734' }), dark: Object.freeze({ surface: '#3e2b2b', ink: '#eab6b2' }) }),
            leaf: Object.freeze({ seed: '#579538', light: Object.freeze({ surface: '#e4eedf', ink: '#344f2e' }), dark: Object.freeze({ surface: '#293429', ink: '#b4ceac' }) }),
            slate: Object.freeze({ seed: '#697991', light: Object.freeze({ surface: '#e7eaed', ink: '#3b4452' }), dark: Object.freeze({ surface: '#2c3037', ink: '#bbc3d0' }) }),
          }),
        }),
        /** Project session lifecycle states the header chip can show (archived wins; active splits into running/idle). */
        projectState: Object.freeze({ starting: 'starting', active: 'active', startFailed: 'start-failed', running: 'running', idle: 'idle', archived: 'archived', unavailable: 'unavailable' }),
        /** Project name bound (the host's LIMITS.titleChars.max), counted in code points. */
        projectNameChars: 200,
        /** The approved procedure mock's glyphs DSH does not ship: the flow, the owner-review loop, a tick and the stage moves. */
        flowGlyph: Object.freeze({ viewBox: '0 0 24 24', stroke: 1.5, paths: Object.freeze([
          'M9.5 2.5h5a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 8 6V4a1.5 1.5 0 0 1 1.5-1.5Z',
          'M4 16.5h5a1.5 1.5 0 0 1 1.5 1.5v2A1.5 1.5 0 0 1 9 21.5H4A1.5 1.5 0 0 1 2.5 20v-2A1.5 1.5 0 0 1 4 16.5Z',
          'M15 16.5h5a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1-1.5 1.5h-5a1.5 1.5 0 0 1-1.5-1.5v-2a1.5 1.5 0 0 1 1.5-1.5Z',
          'M12 7.5v4.5M6.5 16.5V12h11v4.5',
        ]) }),
        loopGlyph: Object.freeze({ viewBox: '0 0 24 24', stroke: 1.6, paths: Object.freeze(['M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3', 'M18.5 2.5v4.5H14M5.5 21.5V17H10']) }),
        tickGlyph: Object.freeze({ viewBox: '0 0 16 16', stroke: 1.6, paths: Object.freeze(['m3.5 8.5 3 3 6-7']) }),
        upGlyph: Object.freeze({ viewBox: '0 0 16 16', stroke: 1.4, paths: Object.freeze(['M8 13V3M4 7l4-4 4 4']) }),
        downGlyph: Object.freeze({ viewBox: '0 0 16 16', stroke: 1.4, paths: Object.freeze(['M8 3v10M4 9l4 4 4-4']) }),
        /** The procedure-loops mock's auto-judge mark: a small scale (DSH ships none). */
        judgeGlyph: Object.freeze({ viewBox: '0 0 24 24', stroke: 1.6, paths: Object.freeze(['M12 3.5v16M7.5 20h9M4.5 7h15', 'm4.5 7-2.5 6a2.5 2.5 0 0 0 5 0Zm15 0-2.5 6a2.5 2.5 0 0 0 5 0Z']) }),
        glyphPx: Object.freeze({ step: 12, loop: 13, judge: 13, judgeSummary: 11 }),
        /** A card step's name keeps at least this width (em) before its badge and Approve wrap below it. */
        stepNameEm: 8,
        headingIconPx: 18,
        /** The directory's quote box beside the current Project's name (CSS px). */
        quoteBoxPx: 20,
        /** What a click on a card's plain parts leaves to the control it landed on, or to an open confirmation (it never quotes then). */
        interactive: 'button,a,input,textarea,select,summary,label,[data-fishball-confirm]',
        /** What an opened Drop or Reopen puts the focus on: Reopen's line, Drop's button. */
        confirmFocus: 'input,button',
        styleId: 'fishball-taskboard-style',
        /** Log lines of the board's own failures (never shown to the owner). */
        log: Object.freeze({ entryOpen: 'fishball-taskboard: open on entry failed' }),
        /** Fishball's magenta (fishball-ui's brand). Fills and marks only: #EC0A6E is 4.36:1 on white, under the 4.5:1 text minimum. */
        accent: Object.freeze({ fishball: '#EC0A6E' }),
        /** Fishball's smiling fish (the FishMark body, hero view box, smiling eye). */
        fish: Object.freeze({
          viewBox: '1.6 4.6 17.8 17.8',
          body: 'M7.4 16.6 L7.4 9.9 L11.3 5.6 L18.4 5.6 L18.4 12.7 L14.1 16.6 Z M7.4 16.6 L2.6 21.4 L7.4 21.4 Z',
          smileEye: 'M15.0 6.9 L17.0 8.9 L16.4 9.5 L15.0 8.1 L13.6 9.5 L13.0 8.9 Z',
          fill: 'currentColor',
        }),
        /**
         * `accentText`: the accent as small text, mixed toward the theme's primary label (mix.accentText) so it stays readable in light and dark.
         * `pageTheme`: Main's theme colour as fishball-page publishes it on <html> (its `--fishball-theme`, restated), which `theme` takes.
         */
        cssVar: Object.freeze({ pageTheme: '--fishball-theme', accent: '--fb-tb-accent', accentText: '--fb-tb-accent-text', tone: '--fb-tb-tone', fill: '--fb-tb-fill', theme: '--fb-tb-theme', seatSurface: '--fb-tb-seat-surface', seatInk: '--fb-tb-seat-ink' }),
        /** fishball-page's hooks on <html> (its PAGE.root and AVATAR.iconAttr, restated): the page is there, and it has published main's look. */
        pageHook: Object.freeze({ root: 'data-fishball-page', look: 'data-fishball-main-icon' }),
        /** Main's appearance tile as fishball-page draws and publishes it on <html> (its AVATAR.avatarVar, restated: a data: URL per mode), and DSH's dark-palette hook that picks one. */
        pageTile: Object.freeze({ light: '--fishball-main-avatar-light', dark: '--fishball-main-avatar-dark', darkMode: 'body[data-ds-dark-theme]' }),
        token: Object.freeze({
          secondary: '--dsw-alias-label-secondary', tertiary: '--dsw-alias-label-tertiary',
          warn: '--dsw-alias-state-warn-primary', success: '--dsw-alias-state-success-primary', error: '--dsw-alias-state-error-primary',
          /** DSH's violet state colour: no other status uses it, so awaiting review reads apart from in progress (accent), blocked (amber) and done (green). */
          review: '--dsw-alias-state-done-primary', watching: '--dsw-alias-state-business-primary',
        }),
        /** View-only disclosure keys (never saved, reset when the tab remounts); each names a state flipped from its default. */
        flip: Object.freeze({ details: 'details:', note: 'note:', checked: ':checked' }),
        // themeHover: the main session's theme colour (--fb-tb-theme, docs/project-icon.md "Main theme colour") at 30%,
        // mixed into the hovered button's own background colour: a next step's and the Project page
        // avatar's; no overlay element or image layer is stacked on either (the hover rule).
        mix: Object.freeze({ headingIcon: '9%', chip: '14%', summary: '4%', memo: '5%', glowRing: '14%', doneFill: '6%', error: '8%', reviewBorder: '45%', reviewFill: '5%', badge: '45%', hover: '6%', themeHover: '30%', approveText: '60%', approveHover: '8%', accentText: '70%', warnText: '45%', judgeMark: '12%' }),
        /** Locale key prefixes of the server's vocabularies; a value without copy is shown as given (or not at all, `wake.`). */
        vocab: Object.freeze({ status: 'status.', session: 'session.', wake: 'wake.', step: 'step.', next: 'next.' }),
        /** The public hooks of the tab's markup (what tests and other parts may read). */
        hook: Object.freeze({
          root: 'data-fishball-taskboard', task: 'data-fishball-task', status: 'data-status', condensed: 'data-condensed', chip: 'data-fishball-status',
          title: 'data-fishball-title', summary: 'data-fishball-taskboard-summary', count: 'data-fishball-count',
          suggestion: 'data-fishball-suggestion', fish: 'data-fishball-fish', quote: 'data-fishball-quote', running: 'data-fishball-running', leadFailure: 'data-fishball-lead-failure', unmerged: 'data-fishball-unmerged', review: 'data-fishball-review-node', merge: 'data-fishball-merge', accepted: 'data-fishball-accepted',
          confirm: 'data-fishball-confirm', reopenInput: 'data-fishball-reopen-input',
          section: 'data-fishball-status-section', sectionToggle: 'data-fishball-section-toggle', note: 'data-fishball-note', details: 'data-fishball-task-details', memo: 'data-fishball-memo', empty: 'data-fishball-empty',
          report: 'data-fishball-report', reportTask: 'data-fishball-report-task',
          foreign: 'data-fishball-foreign', sessionRow: 'data-fishball-session-row', sessionState: 'data-fishball-session-state',
          unassigned: 'data-fishball-unassigned', wake: 'data-fishball-wake', settings: 'data-fishball-settings',
          model: 'data-fishball-updater-model', mayFinish: 'data-fishball-project-may-finish', paused: 'data-fishball-paused', action: 'data-fishball-action',
          sticky: 'data-fishball-sticky', breadcrumb: 'data-fishball-breadcrumb', crumb: 'data-fishball-crumb',
          deleteDialog: 'data-fishball-delete-dialog',
          procedure: 'data-fishball-procedure', step: 'data-fishball-step', stepState: 'data-fishball-step-state', stage: 'data-fishball-stage',
          editor: 'data-fishball-procedure-editor', flow: 'data-fishball-procedure-flow', field: 'data-fishball-field',
          judge: 'data-fishball-judge', judgeText: 'data-fishball-judge-text', charCount: 'data-fishball-char-count',
          current: 'data-current', parallel: 'data-parallel',
          quoteTip: 'data-fishball-quote-tip', zone: 'data-fishball-zone', homeRow: 'data-fishball-home-row', pulse: 'data-fishball-pulse',
          watchTone: 'data-fishball-watch-tone', watchForm: 'data-fishball-watch-form', watchCost: 'data-fishball-watch-cost', watchLeft: 'data-fishball-watch-left', watchCheck: 'data-fishball-watch-check', watchFound: 'data-fishball-watch-found',
          peek: 'data-fishball-peek', group: 'data-fishball-group',
          bar: 'data-fishball-status-bar', segment: 'data-fishball-segment', segmentCount: 'data-count', watch: 'data-fishball-watch',
          projectStrip: 'data-fishball-project-strip', projectPresets: 'data-fishball-project-presets', projectGoal: 'data-fishball-project-goal', projectStartError: 'data-fishball-project-start-error', projectMeta: 'data-fishball-project-meta', projectState: 'data-fishball-project-state',
          projectName: 'data-fishball-project-name', projectNameInput: 'data-fishball-project-name-input', projectAvatar: 'data-fishball-project-avatar',
          projectGlyph: 'data-fishball-project-glyph', projectPath: 'data-fishball-project-path',
          projectLine: 'data-fishball-project-line', archivedBanner: 'data-fishball-archived-banner',
          unarchiveInput: 'data-fishball-unarchive-input', startBrief: 'data-fishball-start-brief',
          // A Project's icon colour (the palette key) and its drawn SVG (its revision).
          iconColor: 'data-fishball-icon-color', drawnIcon: 'data-fishball-drawn-icon',
        }),
        /** The board's root wears its mode: the board is read-only, so always `view`. */
        mode: Object.freeze({ view: 'view' }),
        /** The buttons that tests address (their hook values). */
        action: Object.freeze({
          resume: 'resume', settings: 'settings', back: 'back',
          ancestors: 'ancestors', deleteProject: 'delete-project', confirmDelete: 'confirm-delete-project',
          openProjectSession: 'open-project-session', editProject: 'edit-project', renameProject: 'rename-project',
          saveProjectName: 'save-project-name', cancelProjectName: 'cancel-project-name', archiveProject: 'archive-project',
          confirmArchive: 'confirm-archive-project', unarchiveProject: 'unarchive-project', moreProject: 'more-project',
          startWithBrief: 'start-with-brief', confirmStartBrief: 'confirm-start-brief', retryStart: 'retry-start', retryProject: 'retry-project',
          newWatch: 'new-watch', watchSave: 'watch-save', watchPause: 'watch-pause', watchResume: 'watch-resume', watchEdit: 'watch-edit',
          drop: 'drop', confirmDrop: 'confirm-drop', approve: 'approve', reopen: 'reopen', confirmReopen: 'confirm-reopen', cancel: 'cancel',
          procedures: 'procedures', newProcedure: 'new-procedure', openProcedure: 'open-procedure', saveProcedure: 'save-procedure',
          deleteProcedure: 'delete-procedure', confirmDeleteProcedure: 'confirm-delete-procedure', taskProcedure: 'task-procedure', openSession: 'open-session', approveStep: 'approve-step',
          expandZone: 'expand-zone', clearFilter: 'clear-filter',
          addStage: 'add-stage', addStep: 'add-step', addMerge: 'add-merge', moveUp: 'move-up', moveDown: 'move-down', removeStage: 'remove-stage', removeStep: 'remove-step',
        }),
        /** The owner actions: the route each posts to, its success copy (given `title`) and, for a close, the copy naming sessions it could not stop. */
        owner: Object.freeze({
          drop: Object.freeze({ name: 'drop', route: 'drop', done: 'dropped', unstopped: 'droppedUnstopped' }),
          approve: Object.freeze({ name: 'approve', route: 'approve', done: 'approved', unstopped: 'approvedUnstopped' }),
          reopen: Object.freeze({ name: 'reopen', route: 'reopen', done: 'reopened' }),
          deleteProject: Object.freeze({ name: 'deleteProject', route: 'projectDelete', done: 'projectDeleted', unstopped: 'projectDeletedUnstopped', stale: 'projectChanged' }),
          approveStep: Object.freeze({ name: 'approveStep', route: 'approve', done: 'approved', unstopped: 'approvedStepUnstopped' }),
          saveProcedure: Object.freeze({ name: 'saveProcedure', route: 'procedure', done: 'procedureSaved', stale: 'procedureChanged' }),
          deleteProcedure: Object.freeze({ name: 'deleteProcedure', route: 'procedure', done: 'procedureDeleted' }),
          watchCreate: Object.freeze({ name: 'watchCreate', route: 'watchSave', done: 'watchCreatedDone' }),
          watchChange: Object.freeze({ name: 'watchChange', route: 'watchSave', done: 'watchChangedDone' }),
          watchPause: Object.freeze({ name: 'watchPause', route: 'watchPause', done: 'watchPausedDone' }),
          watchResume: Object.freeze({ name: 'watchResume', route: 'watchResume', done: 'watchResumedDone' }),
        }),
        settingCopy: Object.freeze({ done: 'settingSaved' }),
        css: Object.freeze({
          root: 'fb-tb', heading: 'fb-tb-heading', list: 'fb-tb-list', head: 'fb-tb-head',
          card: 'fb-tb-card', title: 'fb-tb-title', memoText: 'fb-tb-memo-text', meta: 'fb-tb-meta', note: 'fb-tb-note', noteBox: 'fb-tb-note-box',
          reportBox: 'fb-tb-report-box', reportLabel: 'fb-tb-report-label', report: 'fb-tb-report',
          link: 'fb-tb-link',
          chip: 'fb-tb-chip', summary: 'fb-tb-summary', counts: 'fb-tb-counts', count: 'fb-tb-count', scope: 'fb-tb-scope', tally: 'fb-tb-tally',
          sticky: 'fb-tb-sticky', homeCrumb: 'fb-tb-home-crumb', crumbs: 'fb-tb-crumbs', crumb: 'fb-tb-crumb', current: 'fb-tb-current', separator: 'fb-tb-separator',
          headingIcon: 'fb-tb-heading-icon', mainMark: 'fb-tb-main-mark', projectMark: 'fb-tb-project-mark',
          folders: 'fb-tb-folders', sectionBar: 'fb-tb-section-bar', folder: 'fb-tb-folder', folderIcon: 'fb-tb-folder-icon', grow: 'fb-tb-grow',
          danger: 'fb-tb-danger',
          suggestion: 'fb-tb-suggestion', source: 'fb-tb-source', nextStatus: 'fb-tb-next-status', spin: 'fb-tb-spin', failedMark: 'fb-tb-failed-mark',
          quote: 'fb-tb-quote', quoteMark: 'fb-tb-quote-mark', running: 'fb-tb-running', leadFailure: 'fb-tb-lead-failure', owners: 'fb-tb-owners', approve: 'fb-tb-approve', slot: 'fb-tb-slot', confirm: 'fb-tb-confirm', input: 'fb-tb-input',
          toggle: 'fb-tb-toggle', chevron: 'fb-tb-chevron', mirror: 'fb-tb-mirror', tabTitle: 'fb-tb-tab-title', condensed: 'fb-tb-condensed', line: 'fb-tb-line', mark: 'fb-tb-mark', details: 'fb-tb-details',
          group: 'fb-tb-group', groupToggle: 'fb-tb-group-toggle', memo: 'fb-tb-memo', section: 'fb-tb-section', subheading: 'fb-tb-subheading',
          notice: 'fb-tb-notice', error: 'fb-tb-error', empty: 'fb-tb-empty',
          sessions: 'fb-tb-sessions', session: 'fb-tb-session', sessionOpen: 'fb-tb-session-open', shortId: 'fb-tb-short-id', badge: 'fb-tb-badge',
          screen: 'fb-tb-screen', top: 'fb-tb-top', corner: 'fb-tb-corner',
          watchBadge: 'fb-tb-watch-badge', loop: 'fb-tb-loop', judge: 'fb-tb-judge', judgeMark: 'fb-tb-judge-mark', judgeText: 'fb-tb-judge-text', charCount: 'fb-tb-char-count', facts: 'fb-tb-facts',
          cardProc: 'fb-tb-card-proc', procHead: 'fb-tb-proc-head', cardSteps: 'fb-tb-card-steps', cardStep: 'fb-tb-card-step', cardStepHead: 'fb-tb-card-step-head', stepName: 'fb-tb-step-name', noSession: 'fb-tb-no-session',
          flow: 'fb-tb-flow', flowView: 'fb-tb-flow-view', stage: 'fb-tb-stage', parallel: 'fb-tb-parallel', stageSteps: 'fb-tb-stage-steps', stepNode: 'fb-tb-step-node', stepTop: 'fb-tb-step-top',
          quoteTip: 'fb-tb-quote-tip', cockpit: 'fb-tb-cockpit', pulse: 'fb-tb-pulse', pulseTile: 'fb-tb-pulse-tile', zone: 'fb-tb-zone', zoneHead: 'fb-tb-zone-head', zoneCount: 'fb-tb-zone-count',
          homeList: 'fb-tb-home-list', homeRow: 'fb-tb-home-row', rowDot: 'fb-tb-row-dot', rowTitle: 'fb-tb-row-title', rowMeta: 'fb-tb-row-meta', rowPath: 'fb-tb-row-path', rowState: 'fb-tb-row-state',
          zoneToggle: 'fb-tb-zone-toggle', peek: 'fb-tb-peek', peekCrop: 'fb-tb-peek-crop', quoteBox: 'fb-tb-quote-box', stack: 'fb-tb-stack', segment: 'fb-tb-segment', currentQuote: 'fb-tb-current-quote', tipBelow: 'fb-tb-tip-below',
          // The shared motions: each class names its own @keyframes.
          enter: 'fb-tb-enter', exit: 'fb-tb-exit', move: 'fb-tb-move', recolor: 'fb-tb-recolor', expand: 'fb-tb-expand', collapse: 'fb-tb-collapse',
          stageTools: 'fb-tb-stage-tools', connector: 'fb-tb-connector', endNode: 'fb-tb-end-node', field: 'fb-tb-field', area: 'fb-tb-area', grid: 'fb-tb-grid',
          projectStrip: 'fb-tb-project-strip', projectSettings: 'fb-tb-project-settings', settingsHead: 'fb-tb-settings-head', settingsRow: 'fb-tb-settings-row', purpose: 'fb-tb-purpose', projectMeta: 'fb-tb-project-meta', projectAvatar: 'fb-tb-project-avatar', projectIdentity: 'fb-tb-project-identity',
          projectName: 'fb-tb-project-name', projectActions: 'fb-tb-project-actions',
          projectIcon: 'fb-tb-project-icon', projectRename: 'fb-tb-project-rename', projectLine: 'fb-tb-project-line',
          archivedBanner: 'fb-tb-archived-banner', archivedText: 'fb-tb-archived-text', unarchiveForm: 'fb-tb-unarchive-form', archivedDanger: 'fb-tb-archived-danger',
          briefForm: 'fb-tb-brief-form',
          sessionSlot: 'fb-tb-session-slot',
          projectHeader: 'fb-tb-project-header',
          watchCard: 'fb-tb-watch-card', watchTop: 'fb-tb-watch-top', watchTitleRow: 'fb-tb-watch-title-row', watchChip: 'fb-tb-watch-chip', watchActions: 'fb-tb-watch-actions', watchBox: 'fb-tb-watch-box',
          watchPrompt: 'fb-tb-watch-prompt', watchLine: 'fb-tb-watch-line', watchHeld: 'fb-tb-watch-held', watchForm: 'fb-tb-watch-form', watchLabel: 'fb-tb-watch-label', watchMinutes: 'fb-tb-watch-minutes',
        }),
      })

      const en = {
        title: 'Task Board',
        guideDescription: 'Tasks and the sessions working on them',
        foreign: 'The task board belongs to Fishball.', unavailable: 'Task Board Not Available',
        memos: 'Memos', empty: 'Nothing Yet', statusSection: '{status} ({n})', showDetails: 'Show Details',
        home: 'Home', projectScope: 'Project + subprojects',
        needsYou: 'Needs You', runningZone: 'Running', question: 'Question', stepReviewOf: 'Review stage {stage}/{stages}: {step}', stageOf: 'Stage {stage}/{stages}', accept: 'Accept', acceptTask: 'Accept {title}', projectPath: 'Project Path', earlierProjects: 'Earlier Projects',
        tally1: '1 task · {open} unfinished', tallyN: '{n} tasks · {open} unfinished',
        deleteProject: 'Delete Project', deleteTitle: 'Delete {path}?', projectsToDelete: 'Projects to Delete', tasksToDrop: 'Tasks to Drop',
        sessionsToStop: 'Sessions to Stop and Release', taskDestination: 'Task Destination',
        projectDeleted: 'Project Deleted: {title}', projectDeletedUnstopped: 'Project Deleted: {title}, these sessions may still run: {sessions}', projectChanged: 'Not Done, this project has changed: check it and try again',
        // PS1 Project header, icons and lifecycle.
        projectSession: 'Project Session', openProjectSession: 'Open Project Session', projectSettings: 'Project Settings', edit: 'Edit', purpose: 'Purpose', presets: 'Presets', presetsCount: '{own} Here, {above} from Above',
        editProject: 'Edit Project (icon: {icon})',
        'projectIcon.folder': 'Folder', 'projectIcon.flag': 'Flag', 'projectIcon.rocket': 'Rocket', 'projectIcon.book': 'Book', 'projectIcon.wrench': 'Wrench', 'projectIcon.flask': 'Flask', 'projectIcon.drawn': 'Drawn Icon',
        projectStartError: 'Reason: {code}',
        'projectState.starting': 'Starting', 'projectState.active': 'Active', 'projectState.start-failed': 'Start Failed', 'projectState.running': 'Running', 'projectState.idle': 'Idle', 'projectState.archived': 'Archived', 'projectState.unavailable': 'Unavailable',
        archiveProject: 'Archive Project', archiveTitle: 'Archive project “{name}”?', archiveOpen: 'Unfinished tasks: {count}',
        archivedBanner: 'Project Archived', unarchiveAbove: 'Unarchive “{name}” first', unarchiveProject: 'Unarchive Project', unarchiveLabel: 'Optional Instruction', unarchivePlaceholder: 'Optional instruction for the session',
        renameProject: 'Rename Project', renameProjectOf: 'Rename project: {name}', projectName: 'Project Name',
        moreProjectActions: 'More Project Actions', retry: 'Retry', retryStart: 'Retry Start', startWithBrief: 'Start with Brief',
        briefGoal: 'Goal', briefCriteria: 'Acceptance Criteria', briefBackground: 'Background', start: 'Start',
        openProjectUnavailable: 'Session Not Available',
        showMore: 'Show More', showLess: 'Show Less', settings: 'Settings', boardSettings: 'Task Board Settings',
        reportLabel: 'Latest Report', checkedBy: 'Checked: {checked}',
        'status.in_progress': 'In Progress', 'status.blocked': 'Blocked', 'status.awaiting_review': 'Awaiting Review', 'status.watching': 'Watching', 'status.fired': 'Fired', 'status.done': 'Done', 'status.dropped': 'Dropped',
        // A watching task's card: its badge and what it watches for (the hook's title), armed or fired.
        watchBadge: 'Watch', watchUnarmed: 'No Armed Watch',
        // Watches (docs/design/simple-watch): the form, the card's facts and controls, and an old watch's line.
        watchNew: 'New Watch', watchChange: 'Edit Watch', watchPrompt: 'What should I watch for?', watchEvery: 'Every', watchMinutes: 'minutes',
        watchCost1: 'One model turn per check · Up to 1 turn a day', watchCostN: 'One model turn per check · Up to {n} turns a day',
        watchCostRare: 'One model turn per check · Less than one turn a day', watchCostUnknown: 'Whole minutes, 1 or more',
        watchStart: 'Start Watch', watchSave: 'Save', watchEdit: 'Edit', watchPause: 'Pause', watchResume: 'Resume',
        watchCreatedDone: 'Watch Started', watchChangedDone: 'Watch Saved', watchPausedDone: 'Watch Paused', watchResumedDone: 'Watch Resumed',
        'watchState.armed': 'Active', 'watchState.paused': 'Paused', 'watchState.fired': 'Found', 'watchState.held': 'Waiting', 'watchState.old': 'Old Watch', 'watchState.retired': 'Script Watch Retired',
        watchEach1: 'Every minute', watchEachN: 'Every {n} minutes', watchNextIn: 'Next check in', watchDue: 'Checking Now', watchFoundAt: 'Found {time}:',
        watchNoCheck: 'No Checks Yet', watchChecked: 'Last check {time}', watchCheckFailed: 'Last Check Failed, {time}{code}',
        'watchHold.board-paused': 'Not Checking, task board paused', 'watchHold.stopped': 'Not Checking, task stopped', 'watchHold.archived': 'Not Checking, Project archived',
        watchOldLine: 'Old trigger · {kind}', watchFiredAt: 'fired {time}', watchNextAt: 'next {time}',
        watchOldScheduled: 'No longer checks: create a new watch and drop this one',
        'watchHookKind.timer': 'timer', 'watchHookKind.time': 'time', 'watchHookKind.taskDone': 'another task done',
        watchScriptGone: 'Fired, no longer checks',
        watchRetiredSub: 'No longer checks, the condition may not have been met',
        loading: 'Loading…', lost: 'Reconnecting…', closed: 'Disconnected, reopen this tab',
        changed: 'Not Done, this task has changed: check it and try again',
        procedureChanged: 'Not Saved, changed elsewhere meanwhile: save again to replace that change, or cancel to keep it',
        reviewStatusChanged: 'Not Done, the task is now {status}', reviewReplaced: 'Not Done, a newer review was filed',
        reviewSessionBusy: 'Not Done, session {session} is {state}',
        staleCleanup: 'Its sessions may still run',
        startNotDone: 'Start Failed ({code})',
        refused: 'Refused ({code}). {hint}', failed: 'Not Done, try again',
        // The summary.
        openByStatus: 'Open tasks by status',
        // The emptied board's next steps.
        nextSteps: 'Next Steps', 'next.loading': 'Generating Suggestions…', 'next.none': 'No Suggestions', 'next.failed': 'Suggestions Failed', memoSource: 'Memo',
        // A card.
        quoteTask: 'Quote {title} in Fishball chat', quoteLabel: 'Task', quoteProjectLabel: 'Project', quotedTip: 'Quoted',
        quoteRefused: 'Quote Not Added',
        openTaskUnavailable: 'Session Not Available',
        draftLeftScope: 'Not Saved, the Project of this procedure has left this board',
        running1: '1 session running', runningN: '{n} sessions running',
        unmerged: 'Not Merged: {branch}',
        'leadFailure.start': 'Task Session Start Failed ({code}), its manager can start it again',
        'leadFailure.give-up': 'Given Up by the Task Session: {reason}',
        'leadFailure.turn': 'Task Session Failed{code}, message it to retry or check its model in Settings',
        sessionsOf: 'Sessions attached to {title}', untitledSession: 'Untitled Session',
        'session.running': 'running', 'session.waiting': 'waiting for you', 'session.idle': 'idle', 'session.unknown': 'unknown', unassigned: 'Unassigned Sessions',
        'wake.due': 'Wakes Fishball', 'wake.next': 'Next check {time}', 'wake.waiting': 'Waiting for the Next Opportunity', 'wake.answer': 'Waiting for Your Answer',
        'wake.unknown': 'State Unknown', 'wake.waiting-for-owner': 'Waiting for You', 'wake.paused': 'Paused by Your Stop',
        // The owner's Drop, Approve and Reopen.
        cancel: 'Cancel',
        dropTask: 'Drop Task', dropConfirm: 'Drop this task? Its sessions are stopped and handed back to you. It keeps its history.', confirmDrop: 'Drop',
        dropped: 'Task Dropped', droppedUnstopped: 'Task Dropped, these sessions may still run: {sessions}',
        reopenTask: 'Reopen Task', reopenPlaceholder: 'Why and how to go on (required)', confirmReopen: 'Reopen', reopened: 'Task Reopened',
        reopenStillRunning: 'Session Still Working, reopen the task later',
        approve: 'Approve', approveTask: 'Approve {title}', approved: 'Approved: {title}',
        reviewUnavailable: 'Session {session} Not Responding, try again later',
        approvedUnstopped: 'Approved: {title}, these sessions may still run: {sessions}',
        approvedStepUnstopped: 'Approved: {title}, these sessions may still run: {sessions}',
        // Procedures.
        procedures: 'Procedures', globalProcedures: 'Global Procedures', global: 'Global', newProcedure: 'New Procedure', editProcedure: 'Edit Procedure',
        procedureName: 'Name', stepName: 'Step Name', instruction: 'Instruction', autoJudge: 'Auto-judge Instructions', ownerReview: 'Owner Review', parallel: 'Parallel',
        addStage: 'Add Stage', addStep: 'Add Parallel Step', moveUp: 'Move Up', moveDown: 'Move Down', removeStage: 'Remove Stage', removeStep: 'Remove Step',
        save: 'Save', back: 'Back', deleteProcedure: 'Delete Procedure', deleteNamed: 'Delete {name}?', tasksUsing: 'Tasks using it', proceduresToDelete: 'Procedures to Delete', presetsToDelete: 'Presets to Delete',
        accepted: 'Accepted', merge: 'Merge', mergeInto: 'Into the branch the task started from', addMerge: 'Add Merge', mergeFailed: 'Merge Failed',
        procedure: 'Procedure', noSession: 'No Session', stages1: '1 stage', stagesN: '{n} stages',
        procedureSaved: 'Saved: {title}', procedureDeleted: 'Deleted: {title}',
        'step.pending': 'Pending', 'step.skipped': 'Skipped',
        'wake.opening': 'Opening Session…', 'wake.away': 'DSH Not Connected', 'wake.asks-skip': 'Skip Requested', 'wake.asks-change': 'Change Requested', 'wake.checking': 'Checking', 'wake.asks-pause': 'Pause Requested', 'wake.watch-retired': 'Waits for a Retired Script Watch',
        // Settings.
        updaterModel: 'Auto-update Model', updaterOff: 'Off',
        updaterPrivacy: 'Updates procedure steps that have auto-judge instructions',
        modelsFailed: 'Models Not Loaded', settingSaved: 'Setting Saved',
        projectMayFinish: 'Let Project sessions mark tasks as finished',
        paused: 'Tasks do not wake Fishball until you resume or send it a message', resume: 'Resume',
      }
      const zh = {
        title: '任务板',
        guideDescription: '任务和做这些任务的会话',
        foreign: '任务板属于 Fishball。', unavailable: '任务板不可用',
        memos: '备忘', empty: '还没有内容', statusSection: '{status}（{n}）', showDetails: '显示详情',
        home: '首页', projectScope: '项目及子项目',
        needsYou: '需要你处理', runningZone: '运行中', question: '问题', stepReviewOf: '复核第 {stage}/{stages} 阶段：{step}', stageOf: '第 {stage}/{stages} 阶段', accept: '接受', acceptTask: '接受 {title}', projectPath: '项目路径', earlierProjects: '上层项目',
        tally1: '1 项任务 · {open} 项未完成', tallyN: '{n} 项任务 · {open} 项未完成',
        deleteProject: '删除项目', deleteTitle: '删除 {path}？', projectsToDelete: '要删除的项目', tasksToDrop: '要放弃的任务',
        sessionsToStop: '要停止并交还的会话', taskDestination: '任务去向',
        projectDeleted: '项目已删除：{title}', projectDeletedUnstopped: '项目已删除：{title}，这些会话可能仍在运行：{sessions}', projectChanged: '未完成，项目已有变化，核对后重试',
        projectSession: '项目会话', openProjectSession: '打开项目会话', projectSettings: '项目设定', edit: '编辑', purpose: '用途', presets: '预设', presetsCount: '本级 {own} 个，来自上级 {above} 个',
        editProject: '编辑项目（图标：{icon}）',
        'projectIcon.folder': '文件夹', 'projectIcon.flag': '旗帜', 'projectIcon.rocket': '火箭', 'projectIcon.book': '书本', 'projectIcon.wrench': '扳手', 'projectIcon.flask': '烧瓶', 'projectIcon.drawn': '画的图标',
        projectStartError: '原因：{code}',
        'projectState.starting': '启动中', 'projectState.active': '活跃', 'projectState.start-failed': '启动失败', 'projectState.running': '运行中', 'projectState.idle': '空闲', 'projectState.archived': '已归档', 'projectState.unavailable': '不可用',
        archiveProject: '归档项目', archiveTitle: '归档项目“{name}”？', archiveOpen: '还有 {count} 个未完成的任务',
        archivedBanner: '项目已归档', unarchiveAbove: '先取消归档“{name}”', unarchiveProject: '取消归档项目', unarchiveLabel: '可选指示', unarchivePlaceholder: '给会话的可选指示',
        renameProject: '重命名项目', renameProjectOf: '重命名项目：{name}', projectName: '项目名称',
        moreProjectActions: '更多项目操作', retry: '重试', retryStart: '重试启动', startWithBrief: '用简报启动',
        briefGoal: '目标', briefCriteria: '验收标准', briefBackground: '背景', start: '启动',
        openProjectUnavailable: '会话不可用',
        showMore: '展开', showLess: '收起', settings: '设置', boardSettings: '任务板设置',
        reportLabel: '最新报告', checkedBy: '已检查：{checked}',
        'status.in_progress': '进行中', 'status.blocked': '受阻', 'status.awaiting_review': '待复核', 'status.watching': '观察中', 'status.fired': '已触发', 'status.done': '已完成', 'status.dropped': '已放弃',
        watchBadge: '观察', watchUnarmed: '没有已布置的观察',
        watchNew: '新建观察', watchChange: '编辑观察', watchPrompt: '要观察什么？', watchEvery: '每隔', watchMinutes: '分钟检查一次',
        watchCost1: '每次检查调用模型一轮，每天最多 1 轮', watchCostN: '每次检查调用模型一轮，每天最多 {n} 轮',
        watchCostRare: '每次检查调用模型一轮，平均每天不到 1 轮', watchCostUnknown: '整数分钟，至少 1 分钟',
        watchStart: '开始观察', watchSave: '保存', watchEdit: '编辑', watchPause: '暂停', watchResume: '恢复',
        watchCreatedDone: '已开始观察', watchChangedDone: '观察已保存', watchPausedDone: '观察已暂停', watchResumedDone: '观察已恢复',
        'watchState.armed': '活跃', 'watchState.paused': '已暂停', 'watchState.fired': '已找到', 'watchState.held': '等待中', 'watchState.old': '旧版观察', 'watchState.retired': '脚本观察已停用',
        watchEach1: '每分钟检查一次', watchEachN: '每 {n} 分钟检查一次', watchNextIn: '距下次检查还有', watchDue: '正在检查', watchFoundAt: '{time} 找到：',
        watchNoCheck: '尚未检查', watchChecked: '上次检查 {time}', watchCheckFailed: '上次检查失败，{time}{code}',
        'watchHold.board-paused': '未在检查，任务板已暂停', 'watchHold.stopped': '未在检查，任务已停止', 'watchHold.archived': '未在检查，所属项目已归档',
        watchOldLine: '原触发器 · {kind}', watchFiredAt: '已于 {time} 触发', watchNextAt: '下次 {time}',
        watchOldScheduled: '不再检查：新建观察，再放弃这个',
        'watchHookKind.timer': '倒计时', 'watchHookKind.time': '指定时间', 'watchHookKind.taskDone': '另一任务完成',
        watchScriptGone: '已触发，不再检查',
        watchRetiredSub: '不再检查，条件未必已满足',
        loading: '加载中……', lost: '重新连接中……', closed: '连接已断开，重新打开此标签页',
        changed: '未完成，任务已有变化，核对后重试',
        procedureChanged: '未保存，别处刚改过：再次保存会替换那次修改，取消则保留',
        reviewStatusChanged: '未完成，任务现在是{status}', reviewReplaced: '未完成，已有更新的复核请求',
        reviewSessionBusy: '未完成，会话 {session} {state}',
        staleCleanup: '它的会话可能仍在运行',
        startNotDone: '启动失败（{code}）',
        refused: '被拒绝（{code}）。{hint}', failed: '未完成，再试一次',
        openByStatus: '按状态统计的未结束任务',
        nextSteps: '下一步', 'next.loading': '生成建议中……', 'next.none': '无建议', 'next.failed': '建议生成失败', memoSource: '备忘',
        quoteTask: '在 Fishball 对话中引用 {title}', quoteLabel: '任务', quoteProjectLabel: '项目', quotedTip: '已引用',
        quoteRefused: '引用添加失败',
        openTaskUnavailable: '会话不可用',
        draftLeftScope: '未保存，流程所属的项目已移出此任务板',
        running1: '1 个会话运行中', runningN: '{n} 个会话运行中',
        unmerged: '未合并：{branch}',
        'leadFailure.start': '任务会话启动失败（{code}），它的经理可以重新启动',
        'leadFailure.give-up': '任务会话已放弃：{reason}',
        'leadFailure.turn': '任务会话出错{code}，给它发消息重试，或在设置里检查它的模型',
        sessionsOf: '{title} 的关联会话', untitledSession: '无标题会话',
        'session.running': '运行中', 'session.waiting': '等待你处理', 'session.idle': '空闲', 'session.unknown': '未知', unassigned: '未分配的会话',
        'wake.due': '唤醒 Fishball', 'wake.next': '下次检查 {time}', 'wake.waiting': '等待下一次时机', 'wake.answer': '等待你回答',
        'wake.unknown': '状态未知', 'wake.waiting-for-owner': '等待你处理', 'wake.paused': '已因你的停止而暂停',
        cancel: '取消',
        dropTask: '放弃任务', dropConfirm: '放弃此任务？它的会话会被停止并交还给你。任务记录会保留。', confirmDrop: '放弃',
        dropped: '任务已放弃', droppedUnstopped: '任务已放弃，这些会话可能仍在运行：{sessions}',
        reopenTask: '重新打开任务', reopenPlaceholder: '原因和如何继续（必填）', confirmReopen: '重新打开', reopened: '任务已重新打开',
        reopenStillRunning: '会话仍在工作，稍后再打开',
        approve: '批准', approveTask: '批准 {title}', approved: '已批准：{title}',
        reviewUnavailable: '会话 {session} 未响应，稍后重试',
        approvedUnstopped: '已批准：{title}，这些会话可能仍在运行：{sessions}',
        approvedStepUnstopped: '已批准：{title}，这些会话可能仍在运行：{sessions}',
        procedures: '流程', globalProcedures: '全局流程', global: '全局', newProcedure: '新建流程', editProcedure: '编辑流程',
        procedureName: '名称', stepName: '步骤名称', instruction: '说明', autoJudge: '自动判断说明', ownerReview: '由你复核', parallel: '并行',
        addStage: '添加阶段', addStep: '添加并行步骤', moveUp: '上移', moveDown: '下移', removeStage: '移除阶段', removeStep: '移除步骤',
        save: '保存', back: '返回', deleteProcedure: '删除流程', deleteNamed: '删除 {name}？', tasksUsing: '使用它的任务', proceduresToDelete: '要删除的流程', presetsToDelete: '要删除的预设',
        accepted: '已验收', merge: '合并', mergeInto: '合并到任务开始时的分支', addMerge: '添加合并', mergeFailed: '合并失败',
        procedure: '流程', noSession: '无会话', stages1: '1 个阶段', stagesN: '{n} 个阶段',
        procedureSaved: '已保存：{title}', procedureDeleted: '已删除：{title}',
        'step.pending': '待开始', 'step.skipped': '已跳过',
        'wake.opening': '开启会话中……', 'wake.away': 'DSH 未连接', 'wake.asks-skip': '请求跳过', 'wake.asks-change': '请求更改流程', 'wake.checking': '检查中', 'wake.asks-pause': '请求暂停', 'wake.watch-retired': '等待的脚本观察已停用',
        updaterModel: '自动更新模型', updaterOff: '关闭',
        updaterPrivacy: '更新带自动判断说明的流程步骤',
        modelsFailed: '模型加载失败', settingSaved: '设置已保存',
        projectMayFinish: '允许项目会话自行标注任务完成',
        paused: '在你恢复或给 Fishball 发消息之前，任务不会唤醒它', resume: '恢复',
      }
      return { BOARD, en, zh, S: BOARD.css, HOOK: BOARD.hook }
    }
    return { part }
  },
})
