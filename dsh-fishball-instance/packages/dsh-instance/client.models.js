/**
 * The instance's own plugin settings page (I-HOST; requirements 1.33 Q-D1 = B: "Reconnect is on the
 * instance plugin's own settings page"; R-ARCH-05: "its only browser code is its own plugin
 * settings page (status, Retry, Reconnect, model sync, Open in window)"; 1.41 Q-G3, Q-G7). It moved
 * here from dsh-connector-ui's `client.instance.js`: dsh-connector-ui draws no instance card any
 * more. A chunk of the instance's `client.js`, which loads it with the status line chunk.
 *
 * The main DSH holds `enabled`, needed before the child exists, and the Fishball port (`childPort`,
 * the owner, 2026-12-06: a DSH-level setting; Fishball only shows it). The actual parent is fixed;
 * additional targets are configured inside Fishball, never through this instance page. No token
 * and no credential reference is editable here. Above the switch:
 * - the status line (client.status.js) with Retry, and Retry's notice after a deleted hosted entry;
 * - Reconnect: a new hosted token imported into the child once (R11; always shown, Q-B2);
 * - Open Fishball: the child's Fishball page in a new tab, through one admission (Q7 = A);
 * The fields are the row's volatile config: DSH's settings form can write volatile fields only.
 */
window.__ModuleLoader__.load({
  id: 'dsh-instance',
  chunk: 'client.models.js',
  factory(require) {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const { Button, IconRightUpOutlineRegular, SettingsForm, SettingsFormModel, SettingsValueField, Switch } = require('@deepseek-ai/dsh-client-ui-primitives')

    const h = React.createElement

    /**
     * The row's identity. The row id is the settings namespace DSH serves and also the package
     * name, so the slot key the Plugins page dispatches is `<package>#<row id>` (§0.2, D22). The
     * card's locale namespace is the status line's (`shared.locale`), so its words and the line's
     * are one dictionary.
     */
    const PLUGIN = Object.freeze({
      id: 'dsh-instance',
      slot: 'plugins.bundle.config',
      settings: Object.freeze({ slot: 'fishball.settings.editor', order: 10 }),
    })
    /** The form's two views; `summary` is the row's one-liner, `page` the form and its Save. */
    const VIEW = Object.freeze({ summary: 'summary', page: 'page' })
    /**
     * The launch fields: the parent URL is supplied by the host, not editable here. `childPort` is
     * host.js Config's EXPOSURE.childPortField with EXPOSURE.port's bounds (restated: a browser chunk
     * cannot import the Node constants; keep in step). It applies at the next start.
     */
    const FIELD = Object.freeze({ enabled: 'enabled', childPort: 'childPort' })
    const LAUNCH_FIELDS = Object.freeze([FIELD.enabled, FIELD.childPort])
    const PORT = Object.freeze({ min: 1, max: 65535 })
    /**
     * The page's own actions (src/host/routes.js INSTANCE_ROUTE, page-relative): Reconnect answers
     * `{ok}` or `{ok: false, code}`; Open answers `{ok: true, url}`, opened in a new tab with no
     * opener and no referrer, and never kept.
     */
    const ACTION = Object.freeze({
      reconnectPath: 'api/dsh-instance/reconnect',
      openPath: 'api/dsh-instance/open',
      portalService: 'dshConnectorUiPortal',
      request: Object.freeze({ method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: Object.freeze({ 'content-type': 'application/json' }) }),
      unreadable: 'request-failed',
      langs: Object.freeze(['zh', 'en']),
      fallbackLang: 'en',
      target: '_blank',
      features: 'noopener,noreferrer',
      ready: 'ready',
    })
    /**
     * The staged spelling of the boolean field. `SettingsFormModel` stages every field as text and
     * parses it on save; DSH ships field factories for text and numbers only, so `enabled` names
     * its own two spellings and nothing else parses.
     */
    const FLAG = Object.freeze({ on: 'true', off: 'false' })
    /**
     * The card's own classes. The status line's classes, `hint` and `statusRow` included, and the
     * layout tokens come from the status-line module (`layout.classes`, `layout.style`), which
     * defines those rules once for both pages; the model block reuses them.
     */
    const OWN_CLS = Object.freeze({ page: 'fb-instance-page', section: 'fb-instance-section', sectionTitle: 'fb-instance-section-title', actions: 'fb-instance-actions', feature: 'fb-instance-feature', toggleRow: 'fb-instance-toggle-row', toggleText: 'fb-instance-toggle-text', error: 'fb-instance-error', compact: 'fb-instance-compact', syncHead: 'fb-instance-sync-head', compactHead: 'fb-instance-compact-head' })
    /** DSH's small-button glyph size. */
    const ICON_PX = 14
    /**
     * The card's own rules, over the status line's layout tokens: DSH's Plugins page rhythm (a titled
     * section per part, its rows in a layer-1 card) and its settings rows (words left, control right).
     */
    const cardCss = (STYLE, STATUS_CLS) => [
      // One grid for the page's sections: DSH's Plugins page spaces only its own slot entries, so the
      // page's parts sit in one wrapper and take DSH's section gap from it.
      `.${OWN_CLS.page}{display:grid;gap:${STYLE.sectionGap};min-width:0}`,
      `.${OWN_CLS.section}{display:grid;gap:${STYLE.blockGap};color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13);line-height:${STYLE.lineHeight}}`,
      `.${OWN_CLS.sectionTitle}{margin:0;font:var(--dsw-font-s-strong-14)}`,
      `.${OWN_CLS.actions}{display:flex;flex-wrap:wrap;align-items:center;gap:${STYLE.stackGap}}`,
      // A card row's content (the card's own rules give each row its padding and the rule between rows).
      `.${OWN_CLS.feature}{display:grid;gap:${STYLE.stackGap}}`,
      `.${OWN_CLS.toggleRow}{display:flex;align-items:center;justify-content:space-between;gap:${STYLE.gap};color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13);line-height:${STYLE.lineHeight}}`,
      `.${OWN_CLS.toggleText}{font-weight:500}`,
      `.${OWN_CLS.error}{margin:0;color:var(--dsw-alias-state-error-primary);font-size:${STYLE.hintSize};line-height:${STYLE.lineHeight}}`,
      `.${OWN_CLS.compactHead}{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:${STYLE.stackGap}}`,
      // The Fishball page has one enclosing card, not a separate card per Instance control.
      `.${OWN_CLS.compact}{gap:${STYLE.blockGap};padding:${STYLE.rowPadding};overflow:visible}`,
      `.${OWN_CLS.compact} .${STATUS_CLS.card}{border:0;background:none;overflow:visible}`,
      `.${OWN_CLS.compact} .${STATUS_CLS.card}>*{padding:0}`,
      `.${OWN_CLS.compact} .${STATUS_CLS.statusHead}{flex-wrap:wrap}`,
      `.${OWN_CLS.compact} .${STATUS_CLS.statusTitle}{display:none}`,
      `.${OWN_CLS.compact} .${OWN_CLS.section}{border-top:.5px solid var(--dsw-alias-border-l2);padding-top:${STYLE.blockGap}}`,
    ].join('')

    // Locale dictionaries are flat key→text maps (the service looks a key up verbatim), so the
    // per-field labels are spelled `field.<name>`.
    const en = {
      title: 'Instance',
      summary: 'Fishball\'s private instance: how DSH starts it.',
      'field.enabled': 'Enabled',
      // The design's range phrase for the Fishball port (mockup.js check('port')).
      'port.range': '1–65535',
      // The design's approved tip for the Fishball port (copy.js fb.port, before the port moved here).
      portHint: 'A fixed local port for Fishball\'s DSH, so a tunnel can point straight at it. Empty: automatic. Restart Fishball to apply; if the port is busy, Fishball does not start until it is free or changed. Sign-in stays required on this port.',
      launch: 'Launch',
      actions: 'Fishball',
      reconnect: 'Reconnect',
      reconnecting: 'Reconnecting…',
      'reconnected.rebound': 'Fishball re-bound to its existing hosted entry.',
      'reconnected.paired': 'Fishball stored the new hosted token and paired.',
      'reconnected.stored': 'Fishball stored the token, but pairing was not confirmed: {reason}',
      reconnectHint: 'Reuses the existing hosted entry when its credential is available.',
      'reconnectReason.pairing-not-confirmed': 'the connector has not reported Fishball online and paired yet.',
      'reconnectRefused.rebind-not-confirmed': 'The existing credential was handed to Fishball, but the connector has not confirmed the connection.',
      'reconnectRefused.hosted-entry-disabled': 'The hosted entry is disabled. Enable it in the connector and try again.',
      'reconnectRefused.hosted-binding-unavailable': 'The existing hosted binding could not be verified. No replacement was created.',
      'reconnectRefused.not-ready': 'Fishball is not running.',
      'reconnectRefused.connector-missing': 'There is no connector in this DSH.',
      'reconnectRefused.operation-failed': 'The connector could not create a token.',
      'reconnectRefused.credentials-unwritable': 'Fishball could not store the token. Delete the new hosted entry in the connector\'s settings.',
      open: 'Open Fishball',
      'openRefused.hostname-refused': 'Open DSH at 127.0.0.1 or localhost to open Fishball.',
      'openRefused.not-ready': 'Fishball is not running.',
      refused: 'Refused: {code}',
      enabledHint: 'Start Fishball\'s private instance after DSH is ready. Saving it off stops the instance at once and saving it on starts it; its private data is kept.',
      unavailable: 'This plugin is not loaded, so it cannot be configured right now.',
      readOnly: 'This deployment stores settings read-only.',
      save: 'Save',
      saving: 'Saving…',
      saveFailed: 'The deployment did not accept these values; they were left for you to correct.',
    }
    const zh = {
      title: '实例',
      summary: 'Fishball 的私有实例：DSH 如何启动它。',
      'field.enabled': '启用',
      'port.range': '1–65535',
      portHint: 'Fishball 所在 DSH 的固定本地端口，方便隧道直接指向它。留空：自动分配。重启 Fishball 后生效；如果启动时端口被占用，Fishball 不会启动，直到端口空闲或被修改。此端口仍需登录。',
      launch: '启动',
      actions: 'Fishball',
      reconnect: '重新连接',
      reconnecting: '正在重新连接…',
      'reconnected.rebound': 'Fishball 已重新绑定现有的托管条目。',
      'reconnected.paired': 'Fishball 已保存新的托管 token 并完成配对。',
      'reconnected.stored': 'Fishball 已保存 token，但尚未确认配对：{reason}',
      reconnectHint: '凭据可用时，重新使用现有的托管条目。',
      'reconnectReason.pairing-not-confirmed': '连接器尚未报告 Fishball 已在线并完成配对。',
      'reconnectRefused.rebind-not-confirmed': '现有凭据已交给 Fishball，但连接器尚未确认连接。',
      'reconnectRefused.hosted-entry-disabled': '托管条目已停用。请在连接器中启用后重试。',
      'reconnectRefused.hosted-binding-unavailable': '无法验证现有的托管绑定，未创建替代条目。',
      'reconnectRefused.not-ready': 'Fishball 未在运行。',
      'reconnectRefused.connector-missing': '本 DSH 中没有连接器。',
      'reconnectRefused.operation-failed': '连接器无法创建 token。',
      'reconnectRefused.credentials-unwritable': 'Fishball 无法保存该 token。请在连接器设置中删除新的托管条目。',
      open: '打开 Fishball',
      'openRefused.hostname-refused': '请用 127.0.0.1 或 localhost 打开 DSH，再打开 Fishball。',
      'openRefused.not-ready': 'Fishball 未在运行。',
      refused: '已拒绝：{code}',
      enabledHint: 'DSH 就绪后启动 Fishball 的私有实例。保存为关闭会立即停止它，保存为开启会启动它；私有数据保留。',
      unavailable: '该插件当前未加载，暂时无法配置。',
      readOnly: '本部署的设置为只读。',
      save: '保存',
      saving: '保存中…',
      saveFailed: '本部署没有接受这些值，已保留供你修改。',
    }

    /**
     * `enabled` as a staged text field. The effective value of an unset field is the schema
     * default, true, so an unset field formats as "true" rather than as an empty switch.
     */
    const enabledField = Object.freeze({
      field: FIELD.enabled,
      format: (value) => String(value !== false),
      parse: (text) => {
        const spelled = text.trim()
        if (spelled === FLAG.on) return { kind: 'set', value: true }
        if (spelled === FLAG.off) return { kind: 'set', value: false }
        return undefined
      },
    })

    /**
     * The Fishball port as a staged text field, spelled out like `enabledField`: empty clears it
     * (automatic); a whole number within PORT is set; anything else does not parse, so the field shows
     * invalid and Save writes nothing out of bounds.
     */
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

    /** The form frame's copy, read from this card's dictionary. */
    function formLabels(t) {
      return {
        unavailable: t('unavailable'),
        readOnly: t('readOnly'),
        saveFailed: t('saveFailed'),
        save: t('save'),
        saving: t('saving'),
      }
    }

    /**
     * The staged form over the row's live config: one Save writes `enabled` and `childPort`.
     * @param scope - the row's configuration form (`configForms.get`).
     * @returns the page's snapshot, its form actions and its disposer.
     */
    function launchSection(scope) {
      const form = new SettingsFormModel(scope, [
        enabledField,
        childPortField,
      ])
      const store = form.bind(() => ({
        ...form.shell(),
        fields: Object.fromEntries(LAUNCH_FIELDS.map((field) => [field, form.field(field)])),
      }))
      return { store, actions: form.actions(), dispose: () => form.dispose() }
    }

    /** One page action. @returns its answer, or `{ok: false, code: ACTION.unreadable}`. */
    /**
     * One POST of the page (ACTION.request) and its JSON answer when `accept` takes it; anything
     * else (unreachable, unreadable, a shape `accept` refuses) is `unreadable()`, the caller's own
     * refusal shape.
     */
    async function postRequest(path, payload, accept, unreadable) {
      try {
        const response = await fetch(new URL(path, document.baseURI).toString(), { ...ACTION.request, body: JSON.stringify(payload ?? {}) })
        const answer = await response.json()
        if (accept(answer)) return answer
      } catch { /* unreachable or unreadable: the refusal below */ }
      return unreadable()
    }

    /** One page action: `{ok, …}` as the route answers it, or `{ok: false, code: ACTION.unreadable}`. */
    const actionRequest = (path, payload) => postRequest(path, payload, (answer) => typeof answer?.ok === 'boolean', () => ({ ok: false, code: ACTION.unreadable }))

    /** A refusal's words: its own when known, else the code itself. */
    const refusalText = (t, prefix, code) => (Object.hasOwn(en, prefix + code) ? t(prefix + code) : t('refused', { code }))

    /**
     * Reconnect and Open Fishball (R11; Q-G3, Q7 = A). Reconnect is always shown (Q-B2). Open asks
     * for one admission under this page's own hostname and opens it in a new tab.
     */
    function Actions({ t, state, CLS, lang, compact, openPortal }) {
      const [view, setView] = React.useState({ busy: false })
      const ready = state === ACTION.ready
      const reconnect = async () => {
        setView({ busy: true })
        const answer = await actionRequest(ACTION.reconnectPath)
        const outcome = 'reconnected.' + answer.outcome
        const message = !answer.ok ? refusalText(t, 'reconnectRefused.', answer.code)
          : Object.hasOwn(en, outcome) && answer.outcome !== 'stored' ? t(outcome)
            : t('reconnected.stored', { reason: refusalText(t, 'reconnectReason.', answer.code ?? 'pairing-not-confirmed') })
        setView({ busy: false, message, error: !answer.ok })
      }
      const open = async () => {
        if (openPortal()) return
        const answer = await actionRequest(ACTION.openPath, { lang: ACTION.langs.includes(lang) ? lang : ACTION.fallbackLang })
        if (answer.ok && typeof answer.url === 'string') { window.open(answer.url, ACTION.target, ACTION.features); return }
        setView({ busy: false, message: refusalText(t, 'openRefused.', answer.code), error: true })
      }
      // One card row: the two actions on the left, Reconnect's hint and its outcome under them.
      return h('div', { className: CLS.card },
        h('div', { className: CLS.feature },
          h('div', { className: CLS.actions },
            h(Button, { type: 'button', size: 'sm', variant: 'primary', icon: h(IconRightUpOutlineRegular, { size: ICON_PX }), disabled: !ready, 'data-dsh-instance-open': true, onClick: () => void open() }, t('open')),
            h(Button, { type: 'button', size: 'sm', variant: 'outline', disabled: view.busy, 'aria-busy': view.busy, 'data-dsh-instance-reconnect': true, onClick: () => void reconnect() },
              view.busy ? t('reconnecting') : t('reconnect'))),
          compact ? null : h('p', { className: CLS.hint }, t('reconnectHint')),
          view.message ? h('p', { className: view.error ? CLS.error : CLS.hint, role: view.error ? 'alert' : 'status' }, view.message) : null))
    }

    /** The launch draft belongs to the mounted editor, not the shared Config form. */
    function InstanceLaunch({ scope, t, CLS, compact }) {
      const [section, setSection] = React.useState(null)
      React.useEffect(() => {
        const current = launchSection(scope)
        setSection(current)
        return current.dispose
      }, [scope])
      return h('section', { className: CLS.section },
        compact ? null : h('h3', { className: CLS.sectionTitle }, t('launch')),
        section === null ? null : h(LaunchForm, { section, t, CLS, compact }))
    }

    function LaunchForm({ section, t, CLS, compact }) {
      const { store, actions } = section
      const portId = React.useId()
      const subscribe = React.useCallback((listener) => store.subscribe(listener), [store])
      const getSnapshot = React.useCallback(() => store.getSnapshot(), [store])
      const state = React.useSyncExternalStore(subscribe, getSnapshot)
      return h(SettingsForm, { labels: formLabels(t), state, onSave: actions.save, onDiscard: actions.discard },
        h('div', { key: FIELD.enabled, className: CLS.card },
          h('div', { className: CLS.feature },
            h('label', { className: CLS.toggleRow },
              h('span', { className: CLS.toggleText }, t('field.enabled')),
              h(Switch, {
                checked: state.fields[FIELD.enabled].text === FLAG.on,
                label: t('field.enabled'),
                disabled: !state.writable || state.saving,
                onChange: (on) => actions.edit(FIELD.enabled, on ? FLAG.on : FLAG.off),
              })),
            compact ? null : h('p', { className: CLS.hint }, t('enabledHint'))),
          // The Fishball port (the status line's `port` words): applies at the next start, which the
          // status line's Restart needed tag says while it differs from the running launch's.
          h('div', { key: FIELD.childPort, className: CLS.feature, 'data-fishball-instance-child-port': true },
            h(SettingsValueField, {
              id: portId, label: t('port'), text: state.fields[FIELD.childPort].text, numeric: true, placeholder: t('port.automatic'),
              invalid: state.fields[FIELD.childPort].invalid, invalidLabel: t('port.range'),
              disabled: !state.writable || state.saving, onEdit: (text) => actions.edit(FIELD.childPort, text),
            }),
            compact ? null : h('p', { className: CLS.hint }, t('portHint')))))
    }

    /** Both placements share one editor and one status poll per mounted editor. */
    function makeCard(scope, t, shared, CLS, neutralTone, activeLang, openPortal) {
      const { InstanceStatus, useInstanceStatus } = shared
      return function FishballInstanceCard({ compact }) {
        const [status, setStatus] = useInstanceStatus()
        const statusLine = h(InstanceStatus, { t, status, setStatus })
        const actions = h(Actions, { t, state: status?.state, CLS, lang: activeLang(), compact, openPortal })
        return h(compact ? 'section' : 'div', { className: compact ? [CLS.page, CLS.card, CLS.compact].join(' ') : CLS.page },
          compact ? h('div', { className: CLS.compactHead }, h('h2', { className: CLS.sectionTitle }, t('title')), statusLine) : statusLine,
          compact ? actions : h('section', { className: CLS.section }, h('h3', { className: CLS.sectionTitle }, t('actions')), actions),
          h(InstanceLaunch, { scope, t, CLS, compact }))
      }
    }

    /**
     * The page as a client plugin over the status line chunk (the instance's client.js loads both
     * chunks and starts the result as a sub-plugin of its row).
     * @param shared - the status-line module's `shared` export (client.status.js).
     * @param layout - its `layout` export: the line's classes, rules, tokens and neutral tone.
     */
    exports.instancePlugin = (shared, layout) => ({
      name: PLUGIN.id,
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        const t = ctx.locale.bind(shared.locale)
        const words = shared.dictionaries
        ctx.effect(() => ctx.locale.register(shared.locale, { en: { ...words.en, ...en }, zh: { ...words.zh, ...zh } }), PLUGIN.id + ': dictionaries')
        // One sheet: the status line's rules and the page's own, under the line's sheet id.
        ctx.effect(() => shared.mountStyle(layout.style.id, layout.css + cardCss(layout.style, layout.classes)), PLUGIN.id + ': styles')
        const CLS = Object.freeze({ ...layout.classes, ...OWN_CLS })
        // Registered while the Host serves this row's settings namespace, so the row's Configure
        // control appears only where a configuration exists (the Plugins page asks slot keys for it).
        ctx.effect(() => {
          const scope = ctx.configForms.get(PLUGIN.id)
          const Card = makeCard(scope, t, shared, CLS, layout.neutralTone, () => ctx.locale.getLocale().active,
             () => ctx.get(ACTION.portalService)?.open?.() === true)
          return ctx.configForms.whileServed([PLUGIN.id], () => {
            const legacy = ctx.slots.inject(PLUGIN.slot, () => ctx.slots.register({
              name: PLUGIN.slot,
              key: PLUGIN.id,
              locale: shared.locale,
            }, ({ view }) => view === VIEW.page ? h(Card) : t('summary')))
            const settings = ctx.slots.inject(PLUGIN.settings.slot, () => ctx.slots.register({
              name: PLUGIN.settings.slot,
              id: PLUGIN.id,
              order: PLUGIN.settings.order,
              label: () => t('title'),
              locale: shared.locale,
            }, () => h(Card, { compact: true })))
            return () => { settings(); legacy() }
          })
        }, PLUGIN.id + ': settings page')
      },
    })
    return module.exports
  },
})
