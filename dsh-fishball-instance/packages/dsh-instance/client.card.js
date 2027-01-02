/**
 * The instance's one settings card (R-ARCH-05: "its only browser code is its own plugin settings
 * page"), a chunk of the instance's client.js. DSH's Plugins page and the Fishball section of DSH's
 * Settings draw the same card:
 * - the state, its reason and detail, and the hosted token's notice;
 * - Open Fishball and Restart; after a failed start Start again and Disable third-party plugins instead;
 *   Reconnect only while Fishball runs and is not connected to this DSH;
 * - the row's two settings, Enabled and the Fishball port, with one Save. They are volatile config:
 *   DSH's settings form can write volatile fields only.
 * No token and no credential reference is shown or editable here.
 */
window.__ModuleLoader__.load({
  id: 'dsh-instance',
  chunk: 'client.card.js',
  factory(require) {
    const React = require('react')
    const { Button, IconRightUpOutlineRegular, Modal, SettingsForm, SettingsFormModel, SettingsValueField, StateDot, Switch, Tag } = require('@deepseek-ai/dsh-client-ui-primitives')
    const h = React.createElement

    /** The row id is the settings namespace, the package name and the locale namespace (§0.2, D22). */
    const CARD = Object.freeze({
      id: 'dsh-instance',
      pluginSlot: 'plugins.bundle.config',
      settingsSlot: Object.freeze({ name: 'fishball.settings.editor', order: 10 }),
      /** DSH's Plugins page asks for the row's one-liner or its page. */
      pageView: 'page',
      portal: 'dshInstanceUiPortal',
      icon: 14,
    })
    /** The page's routes (src/host/routes.js INSTANCE_ROUTE), relative to DSH's page. */
    const ROUTE = Object.freeze({ status: 'api/dsh-instance/status', restart: 'api/dsh-instance/restart', reconnect: 'api/dsh-instance/reconnect', open: 'api/dsh-instance/open' })
    const REQUEST = Object.freeze({
      get: Object.freeze({ method: 'GET', cache: 'no-store', credentials: 'same-origin' }),
      post: Object.freeze({ method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: Object.freeze({ 'content-type': 'application/json' }) }),
      unreadable: 'request-failed',
    })
    /** Open: Fishball's page in a new tab with no opener and no referrer; the URL is never kept. */
    const OPEN = Object.freeze({ langs: Object.freeze(['zh', 'en']), fallbackLang: 'en', target: '_blank', features: 'noopener,noreferrer' })
    /** Status has no event, so the open card reads it once a second while the tab is visible. */
    const POLL_MS = 1000
    /** How long Fishball may take to pair after it is up before the card offers Reconnect. */
    const PAIRING_MS = 5000
    const STATE = Object.freeze({
      loading: 'loading', ready: 'ready', failed: 'failed',
      /** Restart is offered in these states and shown disabled in the moving ones. */
      restartable: Object.freeze(['ready', 'stopped']), moving: Object.freeze(['starting', 'stopping']),
      tone: Object.freeze({ ready: 'info', failed: 'danger' }), neutral: 'neutral', warning: 'warning',
      /** DSH's StateDot per state; any other state is moving and shows DSH's spinner. */
      dot: Object.freeze({ ready: 'done', failed: 'error', stopped: 'idle', disabled: 'idle', unavailable: 'warning' }), pendingDot: 'ongoing', dotPx: 8, pendingDotPx: 12,
    })
    /** The row's settings; `childPort`'s bounds are host.js Config's (EXPOSURE.port), restated for the browser. */
    const FIELD = Object.freeze({ enabled: 'enabled', childPort: 'childPort' })
    const PORT = Object.freeze({ min: 1, max: 65535 })
    /** `SettingsFormModel` stages every field as text; `enabled` has these two spellings. */
    const FLAG = Object.freeze({ on: 'true', off: 'false' })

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
      `:where(.${FB.unseen}){position:absolute;width:1px;height:1px;margin:0;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}`,
      `:where(.${FB.radio}){position:absolute;width:1px;height:1px;margin:0;opacity:0}`,
      `:where(.${FB.over}){position:absolute;inset:0;pointer-events:none}`,
      `:where(.${FB.two}){display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}`,
      `:where(.${FB.glyph}){flex:none;display:inline-flex;color:var(--dsw-alias-label-tertiary)}`,
      `.${FB.icon}{width:28px;padding:0;color:var(--dsw-alias-label-secondary)}`,
    ])
    // #endregion look
    const CLS = Object.freeze({ card: 'fb-instance-card', head: 'fb-instance-head', title: 'fb-instance-title', row: 'fb-instance-row', part: 'fb-instance-part', toggle: 'fb-instance-toggle', hint: 'fb-instance-hint', error: 'fb-instance-error', code: 'fb-instance-code' })
    /** DSH's theme tokens only, so light and dark follow DSH; the gaps copy its settings rows. */
    const css = [
      ...LOOK_RULES,
      `.${CLS.card}{display:grid;min-width:0;border-radius:var(--dsw-radius-xl);background:var(--dsw-alias-settings-card-fill);box-shadow:inset 0 0 0 .5px var(--dsw-alias-settings-card-stroke);color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13);line-height:1.5}`,
      `.${CLS.part}{display:grid;gap:var(--fb-space-12);padding:var(--fb-space-12) var(--fb-space-16);min-width:0}`,
      `.${CLS.part}+.${CLS.part}{border-top:.5px solid var(--dsw-alias-border-l2)}`,
      `.${CLS.head},.${CLS.row}{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fb-space-8)}`,
      `.${CLS.title}{margin:0;font:var(--dsw-font-s-strong-14)}`,
      `.${CLS.toggle}{display:flex;align-items:center;justify-content:space-between;gap:var(--fb-space-16);font-weight:500}`,
      `.${CLS.hint},.${CLS.error}{margin:0;font-size:var(--dsw-font-xxs-12-font-size);overflow-wrap:anywhere}`,
      `.${CLS.hint}{color:var(--dsw-alias-label-tertiary)}`,
      `.${CLS.error}{color:var(--dsw-alias-state-error-primary)}`,
      `.${CLS.code}{font-family:var(--dsw-font-markdown-code-font-family);font-size:var(--dsw-font-xxs-12-font-size);color:var(--dsw-alias-label-secondary)}`,
    ].join('')

    // Flat key→text maps (the locale service looks a key up verbatim).
    const en = {
      title: 'Fishball instance',
      summary: 'Fishball\'s private instance: how DSH starts it.',
      'state.loading': 'checking', 'state.disabled': 'disabled', 'state.waiting': 'waiting', 'state.starting': 'starting', 'state.ready': 'running',
      'state.stopping': 'stopping', 'state.stopped': 'stopped', 'state.failed': 'failed', 'state.unavailable': 'unavailable',
      withoutPlugins: 'third-party plugins disabled',
      withoutPluginsHint: 'This start loaded none of the plugins you installed or turned on. Open Fishball, turn off or uninstall the one that causes trouble on its Plugins page, then restart to load the others.',
      'reason.PROFILE_INCOMPATIBLE': 'Fishball itself cannot load in the instance, so it did not start. The detail gives the reason.',
      'reason.INVALID_MAIN_HOME': 'The DSH home is not a canonical real path. Start DSH with a home that is its own real path, not one through a symlink such as /tmp (on macOS, /private/tmp rather than /tmp).',
      'reason.NATIVE_CHILD_EXITED': 'Fishball stopped unexpectedly. If this began after you installed a plugin, press Disable third-party plugins, open Fishball and turn that one off on its Plugins page.',
      'reason.CHILD_PORT_BUSY': 'The saved Fishball port is in use by another program, or this user may not use it, so Fishball did not start. It does not move to another port, because a tunnel pointed at this port would then reach the other program. Free the port or change it below, then press Start again.',
      open: 'Open Fishball',
      restart: 'Restart',
      restarting: 'Restarting…',
      retry: 'Start again',
      safeStart: 'Disable third-party plugins',
      safeStartHint: 'Disabling applies to this start only and uninstalls nothing. The other plugins load again at the next normal restart.',
      restartTitle: 'Restart Fishball?',
      restartDescription: 'Running work in Fishball stops and the Fishball window reloads. If a plugin causes trouble, restart with Disable third-party plugins: it applies to this start only and uninstalls nothing, and the other plugins load again at the next normal restart.',
      restartSafe: 'Disable third-party plugins',
      cancel: 'Cancel',
      close: 'Close',
      restartNeeded: 'Restart needed',
      reconnect: 'Reconnect',
      reconnecting: 'Reconnecting…',
      notLinked: 'Fishball is running but not connected to this DSH.',
      'reconnected.rebound': 'Fishball re-bound to its existing hosted entry.',
      'reconnected.paired': 'Fishball stored the new hosted token and paired.',
      'reconnected.stored': 'Fishball stored the token, but pairing was not confirmed: {reason}',
      'reconnectReason.pairing-not-confirmed': 'the connector has not reported Fishball online and paired yet.',
      'reconnectRefused.rebind-not-confirmed': 'The existing credential was handed to Fishball, but the connector has not confirmed the connection.',
      'reconnectRefused.hosted-entry-disabled': 'The hosted entry is disabled. Enable it in the connector and try again.',
      'reconnectRefused.hosted-binding-unavailable': 'The existing hosted binding could not be verified. No replacement was created.',
      'reconnectRefused.not-ready': 'Fishball is not running.',
      'reconnectRefused.connector-missing': 'This DSH has no connector, or one older than 1.5.0. Update it on the Plugins page, then restart DSH.',
      'reconnectRefused.operation-failed': 'The connector could not create a token.',
      'reconnectRefused.credentials-unwritable': 'Fishball could not store the token. Delete the new hosted entry in the connector\'s settings.',
      'openRefused.hostname-refused': 'Open DSH at 127.0.0.1 or localhost to open Fishball.',
      'openRefused.not-ready': 'Fishball is not running.',
      'restartRefused.instance-disabled': 'The instance is switched off, so there is nothing to restart.',
      refused: 'Refused: {code}',
      'notice.hosted-entry-deleted': 'The hosted token entry was deleted in the connector, so starting again created no token. To connect again, press Reconnect, or generate a new token in the connector\'s settings and paste it into the token field in Fishball\'s settings, or use Connect there.',
      'notice.hosted-record-unreadable': 'Could not read or create the hosted token record (fishball/hosted.json), so Fishball cannot pair or appear in the sidebar. Check the permissions and contents of <DSH_HOME>/fishball/ and restart DSH.',
      enabled: 'Enabled',
      port: 'Fishball port',
      portAutomatic: 'Automatic',
      portRange: '1–65535',
      portHint: 'A fixed local port for Fishball\'s DSH, so a tunnel can point straight at it. Empty: automatic. Applies after a restart; if the port is busy, Fishball does not start until it is free or changed. Sign-in stays required on this port.',
      unavailable: 'This plugin is not loaded, so it cannot be configured right now.',
      readOnly: 'This deployment stores settings read-only.',
      save: 'Save',
      saving: 'Saving…',
      saveFailed: 'The deployment did not accept these values; they were left for you to correct.',
    }
    const zh = {
      title: 'Fishball 实例',
      summary: 'Fishball 的私有实例：DSH 如何启动它。',
      'state.loading': '检查中', 'state.disabled': '已禁用', 'state.waiting': '等待中', 'state.starting': '启动中', 'state.ready': '运行中',
      'state.stopping': '停止中', 'state.stopped': '已停止', 'state.failed': '失败', 'state.unavailable': '无法读取',
      withoutPlugins: '已禁用第三方插件',
      withoutPluginsHint: '这次启动没有加载你装的或打开的插件。请打开 Fishball，在它的插件页里关掉或卸载出问题的那个，再重启以加载其余的。',
      'reason.PROFILE_INCOMPATIBLE': 'Fishball 自身无法在实例中加载，所以没有启动。详情里写有原因。',
      'reason.INVALID_MAIN_HOME': 'DSH home 不是规范的真实路径。请让 DSH 使用它自身的真实路径，而不是经过 /tmp 之类符号链接的路径（macOS 上应使用 /private/tmp，而不是 /tmp）。',
      'reason.NATIVE_CHILD_EXITED': 'Fishball 意外停止。如果是装了某个插件之后开始的，请点“禁用第三方插件”，再打开 Fishball，在它的插件页里把它关掉。',
      'reason.CHILD_PORT_BUSY': '保存的 Fishball 端口已被其他程序占用，或当前用户无权使用，所以 Fishball 没有启动。它不会改用其他端口，因为指向此端口的隧道会因此连到那个程序。请释放该端口或在下方修改，然后点击“重新启动”。',
      open: '打开 Fishball',
      restart: '重启',
      restarting: '正在重启…',
      retry: '重新启动',
      safeStart: '禁用第三方插件',
      safeStartHint: '禁用只对这次启动生效，不会卸载插件；下次正常重启时，其他插件会照常加载。',
      restartTitle: '重启 Fishball？',
      restartDescription: 'Fishball 中正在进行的工作会停止，Fishball 窗口会重新加载。如果是插件出了问题，可以选“禁用第三方插件”来重启：只对这次启动生效，不会卸载插件；下次正常重启时，其他插件会照常加载。',
      restartSafe: '禁用第三方插件',
      cancel: '取消',
      close: '关闭',
      restartNeeded: '需要重启',
      reconnect: '重新连接',
      reconnecting: '正在重新连接…',
      notLinked: 'Fishball 正在运行，但没有连上本 DSH。',
      'reconnected.rebound': 'Fishball 已重新绑定现有的托管条目。',
      'reconnected.paired': 'Fishball 已保存新的托管 token 并完成配对。',
      'reconnected.stored': 'Fishball 已保存 token，但尚未确认配对：{reason}',
      'reconnectReason.pairing-not-confirmed': '连接器尚未报告 Fishball 已在线并完成配对。',
      'reconnectRefused.rebind-not-confirmed': '现有凭据已交给 Fishball，但连接器尚未确认连接。',
      'reconnectRefused.hosted-entry-disabled': '托管条目已停用。请在连接器中启用后重试。',
      'reconnectRefused.hosted-binding-unavailable': '无法验证现有的托管绑定，未创建替代条目。',
      'reconnectRefused.not-ready': 'Fishball 未在运行。',
      'reconnectRefused.connector-missing': '本 DSH 中没有连接器，或版本低于 1.5.0。请在插件页更新后重启 DSH。',
      'reconnectRefused.operation-failed': '连接器无法创建 token。',
      'reconnectRefused.credentials-unwritable': 'Fishball 无法保存该 token。请在连接器设置中删除新的托管条目。',
      'openRefused.hostname-refused': '请用 127.0.0.1 或 localhost 打开 DSH，再打开 Fishball。',
      'openRefused.not-ready': 'Fishball 未在运行。',
      'restartRefused.instance-disabled': '实例已关闭，没有可重启的内容。',
      refused: '已拒绝：{code}',
      'notice.hosted-entry-deleted': '连接器中的托管 token 条目已被删除，所以重新启动没有创建 token。要重新连接，请点击“重新连接”；或在连接器设置中生成新 token，粘贴到 Fishball 设置的 token 输入框；或在那里使用 Connect。',
      'notice.hosted-record-unreadable': '无法读取或创建托管 token 记录（fishball/hosted.json），因此 Fishball 无法自动配对或显示在侧边栏。请检查 <DSH_HOME>/fishball/ 目录权限及文件内容后重启 DSH。',
      enabled: '启用',
      port: 'Fishball 端口',
      portAutomatic: '自动',
      portRange: '1–65535',
      portHint: 'Fishball 所在 DSH 的固定本地端口，方便隧道直接指向它。留空：自动分配。重启后生效；如果端口被占用，Fishball 不会启动，直到端口空闲或被修改。此端口仍需登录。',
      unavailable: '该插件当前未加载，暂时无法配置。',
      readOnly: '本部署的设置为只读。',
      save: '保存',
      saving: '保存中…',
      saveFailed: '本部署没有接受这些值，已保留供你修改。',
    }
    const known = (key) => Object.hasOwn(en, key)
    /** A refusal's words: its own when known, else the code itself. */
    const refusalText = (t, prefix, code) => (known(prefix + code) ? t(prefix + code) : t('refused', { code }))

    /** One route's JSON answer when `accept` takes it, else undefined (unreachable, unreadable, another shape). */
    async function request(path, init, accept) {
      try {
        const answer = await (await fetch(new URL(path, document.baseURI).toString(), init)).json()
        return accept(answer) ? answer : undefined
      } catch { return undefined }
    }
    const isStatus = (value) => typeof value?.state === 'string'
    const isAnswer = (value) => typeof value?.ok === 'boolean'
    const post = (path, payload, accept) => request(path, { ...REQUEST.post, body: JSON.stringify(payload ?? {}) }, accept)
    const action = async (path, payload) => (await post(path, payload, isAnswer)) ?? { ok: false, code: REQUEST.unreadable }

    /** The instance's status while the card is mounted: read at once, then every POLL_MS, one read at a time. */
    function useInstanceStatus() {
      const [status, setStatus] = React.useState(undefined)
      React.useEffect(() => {
        const abort = new AbortController()
        let reading = false
        const poll = () => {
          if (reading || document.hidden) return
          reading = true
          void request(ROUTE.status, { ...REQUEST.get, signal: abort.signal }, isStatus)
            .then((next) => { if (next !== undefined && !abort.signal.aborted) setStatus(next) })
            .finally(() => { reading = false })
        }
        poll()
        const timer = setInterval(poll, POLL_MS)
        return () => { clearInterval(timer); abort.abort() }
      }, [])
      return [status, setStatus]
    }

    /** Whether Fishball has been up for PAIRING_MS without a confirmed connection to this DSH. */
    function useUnlinked(status) {
      const [unlinked, setUnlinked] = React.useState(false)
      const waiting = status?.state === STATE.ready && status.linked !== true
      React.useEffect(() => {
        if (!waiting) { setUnlinked(false); return undefined }
        const timer = setTimeout(() => setUnlinked(true), PAIRING_MS)
        return () => clearTimeout(timer)
      }, [waiting])
      return waiting && unlinked
    }

    /**
     * Whether the running child was launched with another Fishball port than the saved one, which
     * applies at the next start.
     */
    const restartNeeded = (status) => status?.state === STATE.ready && status.launch?.configuredPort !== undefined && status.launch.configuredPort !== status.launch.requestedPort

    /** The state line: the title, the state, its code and the two marks. */
    function Head({ t, status, state }) {
      const dot = STATE.dot[state]
      return h('div', { className: CLS.head, role: 'status' },
        h('h3', { className: CLS.title }, t('title')),
        h(Tag, { tone: STATE.tone[state] ?? STATE.neutral },
          h('span', { className: CLS.row },
            dot === undefined ? h(StateDot, { state: STATE.pendingDot, size: STATE.pendingDotPx }) : h(StateDot, { state: dot, size: STATE.dotPx }),
            t('state.' + state))),
        status?.withoutPlugins === true ? h(Tag, { tone: STATE.warning }, h('span', { 'data-fishball-instance-without-plugins': true }, t('withoutPlugins'))) : null,
        restartNeeded(status) ? h(Tag, { tone: STATE.warning }, h('span', { 'data-fishball-instance-restart-needed': true }, t('restartNeeded'))) : null,
        status?.code ? h('code', { className: CLS.code }, status.code) : null)
    }

    /** What the state means, each line only when there is something to say. */
    function Explanation({ t, status }) {
      const hint = (key, text, props = {}) => h('p', { key, className: CLS.hint, ...props }, text)
      return h(React.Fragment, null,
        known('reason.' + status?.code) ? hint('reason', t('reason.' + status.code)) : null,
        // A failed start's specific cause (host.js, already sanitized and bounded by the route).
        typeof status?.detail === 'string' && status.detail ? hint('detail', status.detail, { 'data-fishball-instance-detail': true }) : null,
        known('notice.' + status?.notice) ? hint('notice', t('notice.' + status.notice), { role: 'status', 'data-fishball-instance-notice': status.notice }) : null,
        status?.withoutPlugins === true && status.state === STATE.ready ? hint('without', t('withoutPluginsHint')) : null)
    }

    /** The buttons, and one line for what the last press answered. */
    function Actions({ t, status, setStatus, state, lang, openPortal }) {
      const [running, setRunning] = React.useState(null)
      const [confirming, setConfirming] = React.useState(false)
      const [message, setMessage] = React.useState(null)
      const unlinked = useUnlinked(status)
      const ready = state === STATE.ready
      const failed = state === STATE.failed
      const say = (text, error = false) => setMessage({ text, error })
      const run = async (name, step) => { setMessage(null); setRunning(name); try { await step() } finally { setRunning(null) } }
      const restart = (withoutPlugins) => run('restart', async () => {
        setConfirming(false)
        const next = await post(ROUTE.restart, withoutPlugins ? { withoutPlugins } : {}, isStatus)
        if (next !== undefined) setStatus(next)
        if (typeof next?.refused === 'string') say(refusalText(t, 'restartRefused.', next.refused), true)
      })
      const reconnect = () => run('reconnect', async () => {
        const answer = await action(ROUTE.reconnect)
        if (!answer.ok) return say(refusalText(t, 'reconnectRefused.', answer.code), true)
        if (answer.outcome !== 'stored' && known('reconnected.' + answer.outcome)) return say(t('reconnected.' + answer.outcome))
        return say(t('reconnected.stored', { reason: refusalText(t, 'reconnectReason.', answer.code ?? 'pairing-not-confirmed') }))
      })
      const open = () => run('open', async () => {
        const answer = await action(ROUTE.open, { lang: OPEN.langs.includes(lang) ? lang : OPEN.fallbackLang })
        if (answer.ok && typeof answer.url === 'string') window.open(answer.url, OPEN.target, OPEN.features)
        else say(refusalText(t, 'openRefused.', answer.code), true)
      })
      const button = (props, text) => h(Button, { type: 'button', size: 'sm', variant: 'outline', ...props }, text)
      const busy = running !== null
      return h(React.Fragment, null,
        h('div', { className: CLS.row },
          failed ? h(React.Fragment, null,
            button({ variant: 'primary', disabled: busy, 'aria-busy': running === 'restart', 'data-fishball-instance-retry': true, onClick: () => void restart(false) }, running === 'restart' ? t('restarting') : t('retry')),
            button({ disabled: busy, 'data-fishball-instance-safe-start': true, onClick: () => void restart(true) }, t('safeStart')))
            : h(React.Fragment, null,
              button({ variant: 'primary', icon: h(IconRightUpOutlineRegular, { size: CARD.icon }), disabled: !ready || busy, 'data-dsh-instance-open': true, onClick: () => { if (!openPortal()) void open() } }, t('open')),
              STATE.restartable.includes(state) || STATE.moving.includes(state)
                ? button({ disabled: busy || STATE.moving.includes(state), 'aria-busy': running === 'restart', 'data-fishball-instance-restart': true, onClick: () => setConfirming(true) }, running === 'restart' ? t('restarting') : t('restart'))
                : null,
              unlinked ? button({ disabled: busy, 'aria-busy': running === 'reconnect', 'data-dsh-instance-reconnect': true, onClick: () => void reconnect() }, running === 'reconnect' ? t('reconnecting') : t('reconnect')) : null)),
        failed ? h('p', { className: CLS.hint }, t('safeStartHint')) : null,
        unlinked ? h('p', { className: CLS.hint }, t('notLinked')) : null,
        message ? h('p', { className: message.error ? CLS.error : CLS.hint, role: message.error ? 'alert' : 'status' }, message.text) : null,
        h(Modal, {
          open: confirming,
          onClose: () => setConfirming(false),
          title: t('restartTitle'),
          closeLabel: t('close'),
          description: t('restartDescription'),
          footer: h(React.Fragment, null,
            h(Button, { type: 'button', variant: 'outline', onClick: () => setConfirming(false) }, t('cancel')),
            h(Button, { type: 'button', variant: 'outline', 'data-fishball-instance-restart-safe': true, onClick: () => void restart(true) }, t('restartSafe')),
            h(Button, { type: 'button', variant: 'primary', 'data-fishball-instance-restart-confirm': true, onClick: () => void restart(false) }, t('restart'))),
        }))
    }

    /** `enabled` as staged text; unset reads as the schema default, true. */
    const enabledField = Object.freeze({
      field: FIELD.enabled,
      format: (value) => String(value !== false),
      parse: (text) => (text === FLAG.on || text === FLAG.off ? { kind: 'set', value: text === FLAG.on } : undefined),
    })
    /** The port as staged text: empty clears it (automatic); anything but a whole number within PORT is invalid. */
    const childPortField = Object.freeze({
      field: FIELD.childPort,
      format: (value) => (typeof value === 'number' ? String(value) : ''),
      parse: (text) => {
        const spelled = text.trim()
        if (spelled === '') return { kind: 'clear' }
        const port = Number(spelled)
        return Number.isInteger(port) && port >= PORT.min && port <= PORT.max ? { kind: 'set', value: port } : undefined
      },
    })

    /** The two settings with one Save. The draft belongs to the mounted card, not the shared config form. */
    function Settings({ scope, t }) {
      const [section, setSection] = React.useState(null)
      React.useEffect(() => {
        const form = new SettingsFormModel(scope, [enabledField, childPortField])
        const store = form.bind(() => ({ ...form.shell(), fields: Object.fromEntries(Object.values(FIELD).map((field) => [field, form.field(field)])) }))
        setSection({ store, actions: form.actions() })
        return () => form.dispose()
      }, [scope])
      return section === null ? null : h(SettingsRows, { ...section, t })
    }
    function SettingsRows({ store, actions, t }) {
      const portId = React.useId()
      const subscribe = React.useCallback((listener) => store.subscribe(listener), [store])
      const state = React.useSyncExternalStore(subscribe, React.useCallback(() => store.getSnapshot(), [store]))
      const disabled = !state.writable || state.saving
      const { enabled, childPort } = state.fields
      return h(SettingsForm, { labels: { unavailable: t('unavailable'), readOnly: t('readOnly'), saveFailed: t('saveFailed'), save: t('save'), saving: t('saving') }, state, onSave: actions.save, onDiscard: actions.discard },
        h('label', { className: CLS.toggle }, h('span', null, t('enabled')),
          h(Switch, { checked: enabled.text === FLAG.on, label: t('enabled'), disabled, onChange: (on) => actions.edit(FIELD.enabled, on ? FLAG.on : FLAG.off) })),
        h('div', { 'data-fishball-instance-child-port': true },
          h(SettingsValueField, { id: portId, label: t('port'), text: childPort.text, numeric: true, placeholder: t('portAutomatic'), invalid: childPort.invalid, invalidLabel: t('portRange'), disabled, onEdit: (text) => actions.edit(FIELD.childPort, text) }),
          h('p', { className: CLS.hint }, t('portHint'))))
    }

    /** One card and one status poll per place it is mounted in. */
    function InstanceCard({ scope, t, lang, openPortal }) {
      const [status, setStatus] = useInstanceStatus()
      const state = status?.state ?? STATE.loading
      return h('section', { className: CLS.card, 'data-fishball-instance-state': state, ...(status?.code ? { 'data-fishball-instance-code': status.code } : {}) },
        h('div', { className: CLS.part },
          h(Head, { t, status, state }),
          h(Explanation, { t, status }),
          h(Actions, { t, status, setStatus, state, lang, openPortal })),
        h('div', { className: CLS.part }, h(Settings, { scope, t })))
    }

    /** The card as a client plugin, a sub-plugin of the instance's row (client.js). */
    const cardPlugin = Object.freeze({
      name: CARD.id,
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        const t = ctx.locale.bind(CARD.id)
        ctx.effect(() => ctx.locale.register(CARD.id, { en, zh }), CARD.id + ': dictionaries')
        ctx.effect(() => {
          const style = document.createElement('style')
          style.id = CARD.id + '-style'
          style.textContent = css
          document.head.appendChild(style)
          return () => style.remove()
        }, CARD.id + ': styles')
        // Registered while the Host serves this row's settings namespace, so a Configure control
        // appears only where a configuration exists.
        ctx.effect(() => {
          const scope = ctx.configForms.get(CARD.id)
          const card = () => h(InstanceCard, { scope, t, lang: ctx.locale.getLocale().active, openPortal: () => ctx.get(CARD.portal)?.open?.() === true })
          return ctx.configForms.whileServed([CARD.id], () => {
            const disposers = [
              ctx.slots.inject(CARD.pluginSlot, () => ctx.slots.register({ name: CARD.pluginSlot, key: CARD.id, locale: CARD.id }, ({ view }) => (view === CARD.pageView ? card() : t('summary')))),
              ctx.slots.inject(CARD.settingsSlot.name, () => ctx.slots.register({ name: CARD.settingsSlot.name, id: CARD.id, order: CARD.settingsSlot.order, label: () => t('title'), locale: CARD.id }, card)),
            ]
            return () => { for (const dispose of disposers.reverse()) dispose() }
          })
        }, CARD.id + ': settings card')
      },
    })
    return { cardPlugin }
  },
})
