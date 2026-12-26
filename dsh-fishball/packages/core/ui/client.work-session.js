/**
 * The work session reader, browser half (`SEAM_WORK_SESSION`; core's src/work-session/): the owner
 * reads one session that Fishball manages on a connected DSH, down to every message, thought,
 * command, result and diff, on Fishball's own page.
 *
 * - It is one DSH main panel (`main`, keyed `WORK.panel`), so the sidebar stays and every other
 *   navigation closes it; Back returns to the conversation that was on screen.
 * - It only reads. Core relays the session's record a page at a time; the page's one stream (topic
 *   `kit.topic.workSession`) says when there is more, and a read at least every `renewMs` keeps it saying so.
 *   Nothing here sends a word to that session, and nothing read here reaches a model.
 * - It draws record entries (`RecordEntry`, the connector's mcp-schema) by their `type` and `kind`,
 *   never by an engine's or a tool's name, so a session of another engine needs nothing here.
 * - Every text is another device's: DSH's own blocks draw it as text, never as HTML.
 * - Others open it through the client service `WORK.client`; what is open is `kit.openedSession`, which
 *   the sidebar marks its rows by.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.work-session.js',
  factory(require) {
    const React = require('react')
    const {
      Button, CodeBlock, DiffBlock, DisclosureRow, MarkdownText, ReadBlock, StateDot, Tag, TerminalBlock, TextShimmer, Tooltip, UserMessageBubble,
      IconAgentsOutlineRegular, IconChevronDownOutlineRegular, IconChevronLeftOutlineRegular, IconCodeOutlineRegular, IconEditOutlineRegular, IconFolderOpenOutlineRegular,
      IconGlobeOutlineRegular, IconListPenOutlineRegular, IconSearchOutlineRegular, IconTerminalOutlineRegular, IconThinkOutlineRegular,
    } = require('@deepseek-ai/dsh-client-ui-primitives')
    const h = React.createElement

    /** `route`, `query`, the topic's key (`keyOf`), `renewMs`, `client` and the refusals restate fishball-shared's `SEAM_WORK_SESSION`, the entry words the connector's `RECORD`: a chunk imports no module. */
    const WORK = Object.freeze({
      name: 'fishball-ui: work session',
      slot: 'main',
      panel: 'fishball-work-session',
      client: 'fishballWorkSession',
      route: 'api/fishball/work-session',
      query: Object.freeze({ targetId: 'targetId', endpointEpoch: 'endpointEpoch', sessionId: 'sessionId', before: 'before', after: 'after', entry: 'entry', reader: 'reader' }),
      readerWords: 2,
      keyOf: (endpointEpoch, sessionId) => `${endpointEpoch}/${sessionId}`,
      renewMs: 25_000,
      type: Object.freeze({ turn: 'turn', message: 'message', reasoning: 'reasoning', tool: 'tool', plan: 'plan', approval: 'approval', question: 'question', note: 'note' }),
      role: Object.freeze({ assistant: 'assistant', context: 'context' }),
      kind: Object.freeze({ command: 'command', read: 'read', agent: 'agent' }),
      status: Object.freeze({ running: 'running', done: 'done', failed: 'failed' }),
      ended: 'ended',
      completed: 'completed',
      compacted: 'compacted',
      /** The session's state → DSH's dot for it, as the sidebar's session rows draw it. */
      dot: Object.freeze({ running: 'ongoing', waiting: 'warning', idle: 'done' }),
      stepDot: Object.freeze({ in_progress: 'ongoing', completed: 'done', running: 'ongoing', done: 'done' }),
      stepIdle: 'idle',
      refusal: Object.freeze({ disconnected: 'disconnected', unsupported: 'record-unsupported', failed: 'record-failed' }),
      /** Refusals after which this session can no longer be read here: it left Fishball, or its device did. */
      gone: Object.freeze(['forbidden', 'not-managed', 'unknown-session', 'unknown-target']),
      hook: Object.freeze({ root: 'data-fishball-work-session', entry: 'data-fishball-work-entry', status: 'data-fishball-work-status', notice: 'data-fishball-work-notice' }),
      icon: 14,
      backIcon: 16,
      /** Within this many pixels of its end the text follows what arrives. */
      nearEndPx: 48,
      css: Object.freeze({
        id: 'fishball-work-session-style', root: 'fb-work', head: 'fb-work-head', names: 'fb-work-names', title: 'fb-work-title', facts: 'fb-work-facts', body: 'fb-work-body', column: 'fb-work-column',
        row: 'fb-work-row', nested: 'fb-work-nested', user: 'fb-work-user', who: 'fb-work-who', text: 'fb-work-text', summary: 'fb-work-summary', detail: 'fb-work-detail', think: 'fb-work-think', more: 'fb-work-more',
        steps: 'fb-work-steps', step: 'fb-work-step', end: 'fb-work-end', latest: 'fb-work-latest', note: 'fb-work-note', older: 'fb-work-older',
      }),
    })
    const TEXT = Object.freeze({
      en: Object.freeze({
        back: 'Back', openTask: 'Open task', openAll: 'Open all', closeAll: 'Fold all', latest: 'Latest', older: 'Earlier messages', whole: 'Show all', retry: 'Retry',
        running: 'Running', waiting: 'Waiting for you', idle: 'Idle',
        principal: 'From Fishball', user: 'Typed on that device', agent: 'From another session', context: 'Added by the system', images: (count) => `${count} image${count === 1 ? '' : 's'}, not shown`,
        think: 'Thinking', command: 'Run', read: 'Read', edit: 'Edit', search: 'Search', web: 'Web', kindAgent: 'Subagent', plan: 'Plan', approval: 'Approval', question: 'Question',
        agentHidden: 'Its steps are not shown yet', input: 'Input', output: 'Output', reason: 'Reason', answer: 'Answer',
        failed: 'Failed', stopped: 'Stopped', exit: (code) => `Exit code ${code}`, signal: (name) => `Signal ${name}`,
        decision: Object.freeze({ 'allowed-once': 'Allowed', rejected: 'Rejected', cancelled: 'Cancelled', unavailable: 'Nobody could answer' }),
        completed: 'Turn finished', ended: 'Turn stopped', turnFailed: 'Turn failed', compacted: 'Earlier context was compacted',
        disconnected: 'Disconnected. This is what arrived before.', disconnectedEmpty: 'This device is not connected.', gone: 'Fishball no longer manages this session.',
        unsupported: 'Update the connector on this device first.', readFailed: 'Reading failed.',
      }),
      zh: Object.freeze({
        back: '返回', openTask: '打开任务', openAll: '全部展开', closeAll: '全部收起', latest: '回到最新', older: '更早的内容', whole: '看全部', retry: '重试',
        running: '运行中', waiting: '等你处理', idle: '已停下',
        principal: '鱼丸发出', user: '在那台设备上输入', agent: '其他会话发出', context: '系统附加内容', images: (count) => `${count} 张图片，暂不显示`,
        think: '思考', command: '运行', read: '读取', edit: '修改', search: '搜索', web: '网页', kindAgent: '子代理', plan: '计划', approval: '批准', question: '提问',
        agentHidden: '子代理的过程暂不显示', input: '输入', output: '输出', reason: '原因', answer: '回答',
        failed: '失败', stopped: '已停止', exit: (code) => `退出码 ${code}`, signal: (name) => `信号 ${name}`,
        decision: Object.freeze({ 'allowed-once': '已批准', rejected: '已拒绝', cancelled: '已取消', unavailable: '没有人能回答' }),
        completed: '本轮结束', ended: '本轮已停止', turnFailed: '本轮失败', compacted: '较早的内容已压缩',
        disconnected: '连接已断开，以下是断开前的内容', disconnectedEmpty: '这台设备没有连接', gone: '鱼丸已不再管理这个会话',
        unsupported: '请先更新这台设备上的连接器', readFailed: '读取失败',
      }),
    })
    const blockLabels = (zh) => {
      const fold = zh
        ? { copy: '复制', copied: '已复制', collapseAria: '收起', collapse: '收起', expandAria: (n) => `展开其余 ${n} 行`, expand: (n) => `展开其余 ${n} 行`, codeLabel: '代码', wrapLabel: '自动换行', unwrapLabel: '不换行' }
        : { copy: 'Copy', copied: 'Copied', collapseAria: 'Collapse', collapse: 'Collapse', expandAria: (n) => `Show ${n} more lines`, expand: (n) => `Show ${n} more lines`, codeLabel: 'Code', wrapLabel: 'Wrap lines', unwrapLabel: 'Do not wrap' }
      return zh
        ? { ...fold, window: (shown, total) => `${shown} / ${total} 行`, commandLine: (n) => `命令第 ${n} 行`, signal: (s) => `信号 ${s}`, exitCode: (c) => `退出码 ${c}`, noExitCode: '没有退出码', running: '运行中', failed: '失败', done: '完成', noOutput: '没有输出' }
        : { ...fold, window: (shown, total) => `${shown} of ${total} lines`, commandLine: (n) => `Command line ${n}`, signal: (s) => `signal ${s}`, exitCode: (c) => `exit ${c}`, noExitCode: 'no exit code', running: 'Running', failed: 'Failed', done: 'Done', noOutput: 'No output' }
    }
    const C = WORK.css
    const css = [
      `.${C.root}{display:flex;flex-direction:column;height:100%;min-height:0;min-width:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);position:relative;animation:fb-work-in .22s cubic-bezier(.2,.8,.2,1)}`,
      '@keyframes fb-work-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
      `.${C.head}{display:flex;align-items:center;gap:8px;flex:none;min-height:56px;box-sizing:border-box;padding:8px 20px 8px 12px;border-bottom:.5px solid var(--dsw-alias-border-l2)}`,
      `.${C.names}{flex:1;min-width:0;display:grid;gap:2px}`,
      `.${C.title}{margin:0;font:var(--dsw-font-s-strong-14);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:plaintext}`,
      `.${C.facts}{display:flex;align-items:center;gap:6px;min-width:0;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`,
      `.${C.facts}>*+span[data-fact]::before{content:"·";margin-inline-end:6px}`,
      `.${C.body}{flex:1;min-height:0;overflow-y:auto;overflow-anchor:none}`,
      `.${C.column}{box-sizing:border-box;width:100%;max-width:848px;margin:0 auto;padding:20px 24px 72px;display:flex;flex-direction:column;gap:10px}`,
      `.${C.row}{min-width:0;animation:fb-work-in .22s cubic-bezier(.2,.8,.2,1)}`,
      `.${C.user}{display:flex;flex-direction:column;align-items:flex-end;gap:4px;margin:4px 0 8px;white-space:pre-wrap;overflow-wrap:anywhere}`,
      `.${C.who}{font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-tertiary)}`,
      `.${C.text}{font:var(--dsw-font-s-14);overflow-wrap:anywhere;margin:2px 0}`,
      `.${C.summary}{min-width:0;flex:0 1 auto;margin-inline-start:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xs-13);unicode-bidi:plaintext}`,
      `.${C.summary}[data-code]{font-family:var(--ds-font-family-code,monospace);font-size:12px}`,
      `.${C.detail}{display:grid;gap:8px;min-width:0;padding:6px 0 6px 22px}`,
      `.${C.think}{color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xs-13);white-space:pre-wrap;overflow-wrap:anywhere}`,
      `.${C.end}{display:flex;align-items:center;gap:10px;margin:6px 0;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-tertiary)}`,
      `.${C.end}::before,.${C.end}::after{content:"";flex:1;border-top:.5px solid var(--dsw-alias-border-l2)}`,
      `.${C.latest}{position:absolute;inset-inline:0;bottom:20px;display:flex;justify-content:center;pointer-events:none;animation:fb-work-in .18s ease-out}`,
      `.${C.latest}>button{pointer-events:auto;background:var(--dsw-alias-bg-base);box-shadow:var(--dsw-elevation-panel)}`,
      `.${C.note}{margin:0;padding:8px 20px;background:var(--dsw-alias-state-warn-tertiary);color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xxs-12);animation:fb-work-in .18s ease-out}`,
      `.${C.nested}{margin-inline-start:22px}`,
      `.${C.more}{justify-self:start}`,
      `.${C.steps}{display:grid;gap:4px;margin:0;padding:0;list-style:none;font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-secondary)}`,
      `.${C.step}{display:flex;align-items:center;gap:8px}`,
      `.${C.note}[data-tone="plain"]{background:var(--dsw-alias-interactive-bg-hover)}`,
      `.${C.note}{display:flex;align-items:center;gap:12px}`,
      `.${C.older}{display:flex;justify-content:center}`,
      `@media (max-width:480px){.${C.column}{padding:14px 14px 72px}}`,
      `@media (prefers-reduced-motion:reduce){.${C.root},.${C.row},.${C.latest},.${C.note}{animation:none}}`,
    ].join('')

    /** A call's icon by what it does; its word is TEXT's of the same name. */
    const KIND_ICON = Object.freeze({
      command: IconTerminalOutlineRegular, read: IconFolderOpenOutlineRegular, edit: IconEditOutlineRegular, search: IconSearchOutlineRegular, web: IconGlobeOutlineRegular, agent: IconAgentsOutlineRegular,
    })
    const T = WORK.type
    const firstLine = (text) => text.trimStart().split('\n', 1)[0]

    /** The entries as rows: a turn's start draws nothing, and neighbouring texts the system added for the model are one row. */
    function rowsOf(entries) {
      const rows = []
      for (const entry of entries) {
        if (entry.type === T.turn && entry.state !== WORK.ended) continue
        const last = rows.at(-1)
        if (entry.role === WORK.role.context && last?.role === WORK.role.context && !last.truncated && !entry.truncated) rows[rows.length - 1] = Object.freeze({ ...last, text: `${last.text}\n\n${entry.text}` })
        else rows.push(entry)
      }
      return rows
    }

    /** The red word a folded call shows: its exit code or signal when it has one, else that it failed or was stopped. */
    function failureOf(entry, t) {
      if (typeof entry.signal === 'string') return t.signal(entry.signal)
      if (entry.status === WORK.status.failed) return Number.isInteger(entry.exitCode) && entry.exitCode !== 0 ? t.exit(entry.exitCode) : t.failed
      return null
    }

    const Code = ({ text, labels }) => h(CodeBlock, { code: text, copyLabel: labels.copy, copiedLabel: labels.copied })
    const Part = ({ label, text, labels }) => (text ? h(React.Fragment, null, h('span', { className: C.who }, label), h(Code, { text, labels })) : null)

    /** What one call did, by DSH's own block for its kind; any other shows its input and output as they are. */
    function ToolDetail({ entry, live, t, labels }) {
      const { kind, output = '' } = entry
      if (kind === WORK.kind.command) {
        const running = live && entry.status === WORK.status.running
        // A command that failed before it ran has no exit code; DSH's block then says so. One that is done without one is a terminal that still runs.
        const ended = running ? {} : { output, exitCode: entry.exitCode ?? (entry.status === WORK.status.done ? undefined : null), ...(entry.signal === undefined ? {} : { signal: entry.signal }) }
        return h(TerminalBlock, { command: entry.title || entry.input, cwd: entry.cwd, running, labels, ...ended })
      }
      if (entry.diffs) return h(DiffBlock, { diffs: entry.diffs.map(({ path, old, new: text }) => ({ path, oldText: old, newText: text })), labels })
      if (kind === WORK.kind.read && Number.isInteger(entry.startLine)) {
        const lines = output.split('\n').map((text, index) => ({ number: entry.startLine + index, text }))
        return h(ReadBlock, { label: entry.title, lines, totalLines: lines.length, labels })
      }
      return h(React.Fragment, null,
        kind === WORK.kind.agent ? h('span', { className: C.who }, t.agentHidden) : null,
        h(Part, { label: t.input, text: entry.input, labels }), h(Part, { label: t.output, text: output, labels }))
    }

    const Lines = ({ children }) => h('div', { className: C.think }, children)
    const Steps = ({ steps }) => h('ul', { className: C.steps }, steps.map((step, index) => h('li', { key: index, className: C.step }, h(StateDot, { state: WORK.stepDot[step.status] ?? WORK.stepIdle }), step.text)))

    /** A folded entry: its icon, word, one line of what it is about, its detail, and a tag that shows while folded too. */
    function foldOf(entry, live, t, labels) {
      if (entry.type === T.reasoning) return { icon: IconThinkOutlineRegular, title: t.think, summary: firstLine(entry.text), detail: () => h(Lines, null, entry.text) }
      if (entry.role === WORK.role.context) return { icon: IconCodeOutlineRegular, title: t.context, summary: firstLine(entry.text), detail: () => h(Lines, null, entry.text) }
      if (entry.type === T.note) return { icon: IconCodeOutlineRegular, title: entry.code === WORK.compacted ? t.compacted : entry.code, summary: firstLine(entry.text), detail: () => h(Lines, null, entry.text) }
      if (entry.type === T.plan) return { icon: IconListPenOutlineRegular, title: t.plan, summary: entry.steps.find((step) => step.status === 'in_progress')?.text ?? entry.steps[0]?.text ?? '', detail: () => h(Steps, { steps: entry.steps }) }
      if (entry.type === T.question) {
        return { icon: IconListPenOutlineRegular, title: t.question, summary: entry.questions[0] ?? '', detail: () => h(React.Fragment, null, h(Lines, null, entry.questions.join('\n')), h(Part, { label: t.answer, text: entry.answer, labels })) }
      }
      if (entry.type === T.approval) {
        return { icon: IconListPenOutlineRegular, title: t.approval, summary: entry.summary, tag: entry.decision === undefined ? undefined : { tone: 'neutral', text: t.decision[entry.decision] ?? entry.decision }, detail: () => h(Lines, null, entry.reason ?? entry.summary) }
      }
      const failure = failureOf(entry, t)
      const agent = entry.kind === WORK.kind.agent
      return {
        icon: KIND_ICON[entry.kind] ?? IconCodeOutlineRegular, title: agent ? t.kindAgent : KIND_ICON[entry.kind] ? t[entry.kind] : entry.name, code: !agent, summary: firstLine(entry.title || entry.input || ''),
        tag: failure !== null ? { tone: 'danger', text: failure } : agent ? { tone: 'neutral', text: t.agentHidden } : undefined, detail: () => h(ToolDetail, { entry, live, t, labels }),
      }
    }

    /**
     * One entry's row. `all` is the header's open/fold press (`{open, n}`), which holds until the row is
     * pressed again. Memoised: a session has hundreds, and an update replaces only the entries it names.
     */
    const Row = React.memo(function Row({ entry, live, t, labels, all, showWhole }) {
      const [own, setOwn] = React.useState({ open: false, n: 0 })
      const whole = entry.truncated ? h(Button, { type: 'button', size: 'sm', variant: 'outline', className: C.more, onClick: () => showWhole(entry.id) }, t.whole) : null
      const pictures = entry.images ? h('span', { className: C.who }, t.images(entry.images)) : null
      if (entry.type === T.message && entry.role === WORK.role.assistant) return h('div', { className: C.text }, h(MarkdownText, { text: entry.text, labels: { code: labels } }), whole)
      if (entry.type === T.message && entry.role !== WORK.role.context) {
        return h('div', { className: C.user }, h('span', { className: C.who }, t[entry.role]), entry.text === '' ? null : h(UserMessageBubble, null, entry.text), pictures, whole)
      }
      if (entry.type === T.turn) {
        const word = entry.outcome === WORK.completed ? t.completed : entry.outcome === WORK.status.failed ? t.turnFailed : t.ended
        return h(React.Fragment, null, h('div', { className: C.end }, word), entry.reason === undefined ? null : h(Lines, null, entry.reason))
      }
      const { icon, title, summary, code, tag, detail } = foldOf(entry, live, t, labels)
      const open = own.n >= all.n ? own.open : all.open
      const running = live && entry.status === WORK.status.running
      return h(DisclosureRow, {
        icon: h(icon, { size: WORK.icon }), title, open, expandable: true, expandOnRowClick: true, previewChevron: true, keepContentWhenOpen: true, running,
        onToggle: () => setOwn({ open: !open, n: all.n }),
        collapsedContent: h('span', { className: C.summary, 'data-code': code ? '' : undefined }, running ? h(TextShimmer, null, summary) : summary),
        headerAccessory: tag === undefined ? undefined : h(Tag, { tone: tag.tone }, tag.text),
      }, open ? h('div', { className: C.detail }, detail(), pictures, whole) : null)
    })

    /**
     * The open session and what was read of it: `{target, entries, title, state, name, older, refusal}`.
     * One read at a time: a change told meanwhile asks for one more after it, so the last read is never
     * older than the last change. An answer for a session no longer open is dropped.
     * `known` is all that was read; `entries` shows it from `floor`, the oldest place read without a gap.
     * A call from further back that ends now is known before what lies between, so it waits for its page.
     */
    function reader() {
      const CLOSED = Object.freeze({ target: null, entries: Object.freeze([]), title: '', state: null, name: '', older: false, refusal: null })
      let state = CLOSED
      let next
      let reading
      let known = new Map()
      let floor
      /** This page to core, which follows one session for it. getRandomValues also works on an HTTP LAN origin. */
      const id = globalThis.crypto.getRandomValues(new Uint32Array(WORK.readerWords)).join('-')
      const listeners = new Set()
      const publish = (changes) => { state = Object.freeze({ ...state, ...changes }); for (const listener of [...listeners]) listener() }

      async function ask(target, part = {}) {
        const url = new URL(WORK.route, document.baseURI)
        const { targetId, endpointEpoch, sessionId } = target
        for (const [name, value] of Object.entries({ targetId, endpointEpoch, sessionId, reader: id, ...part })) url.searchParams.set(WORK.query[name], value)
        let answer
        try { answer = await (await fetch(url, { credentials: 'same-origin', cache: 'no-store' })).json() } catch { answer = undefined }
        // Closed, or another session opened, while this was on its way.
        if (state.target !== target) return undefined
        return answer?.ok === true ? answer : { ok: false, code: answer?.code ?? WORK.refusal.failed }
      }
      function take(entries) {
        // A page read earlier but answered later must not undo a newer state of an entry.
        for (const entry of entries) if (!(known.get(entry.id)?.seq > entry.seq)) known.set(entry.id, Object.freeze(entry))
        return Object.freeze([...known.values()].filter((entry) => entry.pos >= floor).sort((a, b) => a.pos - b.pos))
      }

      /** Moves the floor to the start of a page read backwards; with nothing older there is none. */
      const lower = ({ entries, more }) => { floor = more ? entries[0].pos : -Infinity }

      function refresh() {
        const { target } = state
        if (target === null) return
        if (reading?.target === target) { reading.again = true; return }
        const run = { target, again: true }
        reading = run
        void (async () => {
          while (run.again && state.target === target) {
            run.again = false
            const first = next === undefined
            const answer = await ask(target, first ? {} : { after: next })
            if (answer === undefined) break
            if (!answer.ok) { publish({ refusal: answer.code }); continue }
            next = answer.next
            if (first) lower(answer)
            publish({ entries: take(answer.entries), title: answer.title, state: answer.state, name: answer.target, refusal: null, ...(first ? { older: answer.more } : {}) })
            if (!first && answer.more) run.again = true
          }
          if (reading === run) reading = undefined
        })()
      }
      /** Tells core that nothing is read here now; without it the session stays followed for a minute. */
      function leave() {
        if (state.target === null) return
        const url = new URL(WORK.route, document.baseURI)
        url.searchParams.set(WORK.query.reader, id)
        void fetch(url, { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(() => {})
      }

      return Object.freeze({
        get: () => state,
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
        open(target) {
          next = undefined
          known = new Map()
          floor = undefined
          state = CLOSED
          publish({ target: Object.freeze({ ...target }), title: target.title ?? '' })
          refresh()
        },
        close() { leave(); if (state.target !== null) publish(CLOSED) },
        leave,
        refresh,
        /** `arriving` is called right before the older entries are shown. */
        async older(arriving) {
          const answer = await ask(state.target, { before: floor })
          if (answer?.ok) {
            lower(answer)
            arriving()
            publish({ entries: take(answer.entries), older: answer.more })
          }
          else if (answer !== undefined) publish({ refusal: answer.code })
        },
        /** Replaces one cut entry by the whole one, as far as the connector sends it. */
        async whole(id) {
          const answer = await ask(state.target, { entry: id })
          if (answer?.ok) publish({ entries: take(answer.entries) })
          else if (answer !== undefined) publish({ refusal: answer.code })
        },
      })
    }

    /** What the reader says above the text when the last read was refused. */
    function noticeOf(refusal, empty, t) {
      if (refusal === null) return null
      if (refusal === WORK.refusal.disconnected) return { text: empty ? t.disconnectedEmpty : t.disconnected }
      if (WORK.gone.includes(refusal)) return { text: t.gone }
      if (refusal === WORK.refusal.unsupported) return { text: t.unsupported }
      return { text: t.readFailed, retry: true }
    }

    function makePanel(ctx, kit, session, changes) {
      return function FishballWorkSession() {
        const lang = kit.useLang(ctx)
        const t = TEXT[lang]
        const labels = React.useMemo(() => blockLabels(lang === 'zh'), [lang])
        const { target, entries, title, state, name, older, refusal } = React.useSyncExternalStore(session.subscribe, session.get)
        const { frame, health } = React.useSyncExternalStore(changes.subscribe, changes.get)
        const rows = React.useMemo(() => rowsOf(entries), [entries])
        const [all, setAll] = React.useState({ open: false, n: 0 })
        const body = React.useRef(null)
        // Whether the reader follows the end, and the height just before earlier entries came in above.
        const [atEnd, setAtEnd] = React.useState(true)
        const heightBefore = React.useRef(null)
        const key = target === null ? null : WORK.keyOf(target.endpointEpoch, target.sessionId)
        const count = frame[key]
        React.useEffect(() => { if (count !== undefined) session.refresh() }, [count])
        React.useEffect(() => {
          setAtEnd(true)
          setAll({ open: false, n: 0 })
          const timer = setInterval(session.refresh, WORK.renewMs)
          return () => clearInterval(timer)
        }, [target])
        React.useLayoutEffect(() => {
          const node = body.current
          if (node === null) return
          if (heightBefore.current !== null) { node.scrollTop += node.scrollHeight - heightBefore.current; heightBefore.current = null } else if (atEnd) node.scrollTop = node.scrollHeight
        }, [rows])
        if (target === null) return null
        const live = state === 'running' || state === 'waiting'
        const notice = noticeOf(refusal, entries.length === 0, t)
        const showOlder = () => void session.older(() => { heightBefore.current = body.current?.scrollHeight ?? null })
        return h('section', { className: C.root, 'aria-label': title, [WORK.hook.root]: target.sessionId },
          h('header', { className: C.head },
            h(Tooltip, { label: t.back, side: 'bottom', portal: true }, h(Button, { type: 'button', size: 'sm', variant: 'ghost', className: kit.css.iconButton, 'aria-label': t.back, onClick: () => ctx.layout.selectPanel(null) }, h(IconChevronLeftOutlineRegular, { size: WORK.backIcon }))),
            h('div', { className: C.names },
              h('h2', { className: C.title, title }, title),
              h('div', { className: C.facts },
                state === null || notice !== null ? null : h(React.Fragment, null, h(StateDot, { state: WORK.dot[state] ?? WORK.dot.idle }), h('span', null, t[state] ?? t.idle)),
                [name, target.task?.title].filter(Boolean).map((fact) => h('span', { key: fact, 'data-fact': '' }, fact)))),
            target.task === undefined ? null : h(Button, { type: 'button', size: 'sm', variant: 'ghost', onClick: () => target.task.open() }, t.openTask),
            h(Button, { type: 'button', size: 'sm', variant: 'ghost', onClick: () => setAll({ open: !all.open, n: all.n + 1 }) }, all.open ? t.closeAll : t.openAll)),
          h(kit.StreamNotice, { health, lang }),
          notice === null ? null : h('p', { className: C.note, role: 'status', [WORK.hook.notice]: refusal }, notice.text, notice.retry ? h(Button, { type: 'button', size: 'sm', variant: 'outline', onClick: session.refresh }, t.retry) : null),
          h('div', { ref: body, className: C.body, tabIndex: 0, onScroll: () => { const node = body.current; setAtEnd(node.scrollHeight - node.scrollTop - node.clientHeight < WORK.nearEndPx) } },
            h('div', { className: C.column },
              older ? h('div', { className: C.older }, h(Button, { type: 'button', size: 'sm', variant: 'outline', onClick: showOlder }, t.older)) : null,
              rows.map((entry) => h('div', { key: entry.id, className: entry.parent === undefined ? C.row : `${C.row} ${C.nested}`, [WORK.hook.entry]: entry.type, [WORK.hook.status]: entry.status },
                h(Row, { entry, live, t, labels, all, showWhole: session.whole }))))),
          atEnd ? null : h('div', { className: C.latest }, h(Button, { type: 'button', size: 'sm', variant: 'outline', onClick: () => { setAtEnd(true); body.current.scrollTop = body.current.scrollHeight } }, h(IconChevronDownOutlineRegular, { size: WORK.icon }), t.latest)))
      }
    }

    function workSessionPart(kit) {
      function apply(ctx) {
        const session = reader()
        const changes = kit.topicStream({ topic: kit.topic.workSession, initial: Object.freeze({}), valid: (frame) => frame !== null && typeof frame === 'object' && !Array.isArray(frame) })
        ctx.effect(() => kit.mountStyle(C.id, css), WORK.name + ': styles')
        ctx.effect(() => ctx.slots.inject(WORK.slot, () => ctx.slots.register({ name: WORK.slot, key: WORK.panel }, makePanel(ctx, kit, session, changes))), WORK.name + ': panel')
        const close = () => { session.close(); kit.openedSession.set(null) }
        // Any other panel or conversation the owner goes to closes the reader, and with it its reads.
        ctx.effect(() => ctx.layout.panelInfo.subscribe(() => { if (ctx.layout.panelInfo.getSnapshot().activePanelId !== WORK.panel) close() }), WORK.name + ': leaving')
        ctx.effect(() => close, WORK.name + ': stop')
        // The tab closes or is put away; one that comes back reads again.
        ctx.effect(() => {
          const shown = (event) => { if (event.persisted) session.refresh() }
          addEventListener('pagehide', session.leave)
          addEventListener('pageshow', shown)
          return () => { removeEventListener('pagehide', session.leave); removeEventListener('pageshow', shown) }
        }, WORK.name + ': tab')
        ctx.provide(WORK.client, Object.freeze({
          open(target) {
            session.open(target)
            ctx.layout.selectPanel(WORK.panel)
            kit.openedSession.set(WORK.keyOf(target.endpointEpoch, target.sessionId))
          },
        }))
      }
      return Object.freeze({ name: WORK.name, inject: ['slots', 'layout', 'locale'], apply })
    }
    return { workSessionPart }
  },
})
