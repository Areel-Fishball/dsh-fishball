/**
 * "Install to Fishball" on a plugin's page in the main DSH (DSH's `plugins.detail.actions` slot), a chunk of the
 * instance's client.js: one button for a plugin the owner has here, or a tag when Fishball has it too. Fishball
 * installs it itself (src/host/fishball-installs.js); this DSH's copy does not change.
 *
 * The button opens a dialog that says what would be installed and from where; only the owner's Install there
 * starts it, and Cancel stops it while it runs. A plugin DSH itself ships is only turned on, with no dialog.
 */
window.__ModuleLoader__.load({
  id: 'dsh-instance',
  chunk: 'client.install.js',
  factory(require) {
    const React = require('react')
    const { Button, Modal, StateDot, Tag } = require('@deepseek-ai/dsh-client-ui-primitives')
    const h = React.createElement

    const ID = 'dsh-instance-install'
    const SLOT = 'plugins.detail.actions'
    /** The routes (src/host/fishball-installs.js), relative to DSH's page. */
    const ROUTE = Object.freeze({ look: 'api/dsh-instance/plugins/look', check: 'api/dsh-instance/plugins/check', install: 'api/dsh-instance/plugins/install', cancel: 'api/dsh-instance/plugins/cancel' })
    const POST = Object.freeze({ method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: Object.freeze({ 'content-type': 'application/json' }) })
    const UNREADABLE = Object.freeze({ ok: false, code: 'no-answer' })
    const OFFER = Object.freeze({ install: 'install', use: 'use', present: 'present' })
    /** The dialog's steps. */
    const STEP = Object.freeze({ checking: 'checking', confirm: 'confirm', installing: 'installing', done: 'done', failed: 'failed' })
    const TOO_LATE = 'too-late'
    const STYLE = Object.freeze({
      body: Object.freeze({ display: 'grid', gap: '8px', font: 'var(--dsw-font-xs-13)', overflowWrap: 'anywhere' }),
      line: Object.freeze({ display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }),
      hint: Object.freeze({ margin: 0, color: 'var(--dsw-alias-label-tertiary)', fontSize: '12px' }),
      error: Object.freeze({ margin: 0, color: 'var(--dsw-alias-state-error-primary)' }),
      reason: Object.freeze({ margin: 0, maxHeight: '160px', overflow: 'auto', whiteSpace: 'pre-wrap', fontFamily: 'var(--dsw-font-markdown-code-font-family)', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' }),
    })

    const en = {
      install: 'Install to Fishball',
      use: 'Use in Fishball',
      working: 'Working…',
      present: 'In Fishball',
      presentOff: 'In Fishball, switched off',
      notRunning: 'Fishball is not running, so nothing can be installed there.',
      title: 'Install {name} to Fishball?',
      ownCopy: 'Fishball gets its own copy. This DSH does not change.',
      sameFolder: 'Fishball loads it from the same folder as this DSH. This DSH does not change.',
      trust: 'A plugin runs with your permissions. Install only what you trust.',
      source: 'From {source}',
      checking: 'Looking the package up…',
      confirm: 'Install',
      installing: 'Installing into Fishball…',
      cancelInstall: 'Cancel installation',
      cancelling: 'Cancelling…',
      tooLate: 'It is too late to cancel: the plugin is being loaded.',
      done: '{name} is installed in Fishball.',
      doneRestart: '{name} is installed in Fishball. It runs after Fishball restarts.',
      cancel: 'Cancel',
      close: 'Close',
      failed: 'It was not installed ({code}).',
      'code.not-ready': 'It was not installed, because Fishball is not running.',
      'code.no-answer': 'Fishball did not answer. It may have stopped; its state is in Settings → Fishball.',
      'code.already-installed': 'Fishball already has this plugin.',
      'code.not-installable': 'This plugin cannot be installed to Fishball.',
      'code.cancelled': 'The installation was cancelled. Nothing changed.',
      'code.not-found': 'It was not installed: no registry has this package or version.',
      'code.network': 'It was not installed: the registry could not be reached.',
      'code.build-blocked': 'It was not installed: it wants to run install scripts. Open Fishball and install it on the Plugins page there, which asks you about them.',
    }
    const zh = {
      install: '安装到 Fishball',
      use: '在 Fishball 中使用',
      working: '处理中…',
      present: 'Fishball 中已有',
      presentOff: 'Fishball 中已有，未启用',
      notRunning: 'Fishball 未在运行，暂时装不了。',
      title: '把 {name} 安装到 Fishball？',
      ownCopy: 'Fishball 会装一份自己的，本 DSH 不会改变。',
      sameFolder: 'Fishball 和本 DSH 从同一个文件夹加载它，本 DSH 不会改变。',
      trust: '插件以你的权限运行，请只安装你信任的插件。',
      source: '来自 {source}',
      checking: '正在查找这个包…',
      confirm: '安装',
      installing: '正在安装到 Fishball…',
      cancelInstall: '取消安装',
      cancelling: '正在取消…',
      tooLate: '已来不及取消：插件正在加载。',
      done: '{name} 已安装到 Fishball。',
      doneRestart: '{name} 已安装到 Fishball，重启 Fishball 后开始运行。',
      cancel: '取消',
      close: '关闭',
      failed: '没有安装成功（{code}）。',
      'code.not-ready': '没有安装：Fishball 未在运行。',
      'code.no-answer': 'Fishball 没有响应，可能已经停止。可以在“设置 → Fishball”查看它的状态。',
      'code.already-installed': 'Fishball 中已有这个插件。',
      'code.not-installable': '这个插件不能安装到 Fishball。',
      'code.cancelled': '安装已取消，没有任何改变。',
      'code.not-found': '没有安装：安装源里没有这个包或这个版本。',
      'code.network': '没有安装：连不上安装源。',
      'code.build-blocked': '没有安装：它要运行安装脚本。请打开 Fishball，在它的插件页里安装，那里会问你是否允许。',
    }

    async function post(path, payload) {
      try {
        const answer = await (await fetch(new URL(path, document.baseURI).toString(), { ...POST, body: JSON.stringify(payload) })).json()
        return typeof answer?.ok === 'boolean' ? answer : UNREADABLE
      } catch { return UNREADABLE }
    }
    const failure = (t, code) => (Object.hasOwn(en, 'code.' + code) ? t('code.' + code) : t('failed', { code }))

    /** What a failed step says: the words for its code, and what DSH or pnpm printed. */
    const Failure = ({ t, answer }) => h(React.Fragment, null,
      h('p', { role: 'alert', style: STYLE.error }, failure(t, answer.code)),
      answer.reason ? h('pre', { style: STYLE.reason }, answer.reason) : null)

    /** One install, from the look-up to its outcome. `onClose(changed)` ends it. */
    function InstallDialog({ t, name, onClose }) {
      const [view, setView] = React.useState({ step: STEP.checking })
      const [stopping, setStopping] = React.useState(null)
      const requestId = React.useRef(null)
      React.useEffect(() => {
        let live = true
        void post(ROUTE.check, { name }).then((answer) => { if (live) setView({ step: answer.ok ? STEP.confirm : STEP.failed, answer }) })
        return () => { live = false }
      }, [])
      const install = async () => {
        requestId.current = crypto.randomUUID()
        setView({ ...view, step: STEP.installing })
        const answer = await post(ROUTE.install, { name, requestId: requestId.current })
        setView({ step: answer.ok ? STEP.done : STEP.failed, answer })
      }
      /** The install answers once DSH has stopped and put the files back; until then the dialog stays. */
      const stop = async () => {
        if (stopping !== null) return
        setStopping('cancelling')
        const { outcome } = await post(ROUTE.cancel, { requestId: requestId.current })
        setStopping(outcome === TOO_LATE ? 'tooLate' : null)
      }
      const { step, answer } = view
      const close = () => (step === STEP.installing ? void stop() : onClose(step === STEP.done || step === STEP.failed))
      const button = (variant, onClick, words, disabled = false) => h(Button, { key: words, type: 'button', variant, disabled, onClick }, t(words))
      const waiting = (words) => h('p', { role: 'status', style: STYLE.line }, h(StateDot, { state: 'ongoing' }), t(words))
      const hint = (key, params) => h('p', { style: STYLE.hint }, t(key, params))
      const [body, footer] = {
        [STEP.checking]: () => [waiting('checking'), button('outline', close, 'cancel')],
        [STEP.confirm]: () => [
          h(React.Fragment, null,
            h('p', { style: STYLE.line }, h('strong', null, answer.name), answer.version ? h(Tag, { tone: 'neutral' }, answer.version) : null),
            answer.description ? h('p', { style: { margin: 0 } }, answer.description) : null,
            hint('source', { source: answer.source }), hint(answer.folder ? 'sameFolder' : 'ownCopy'), hint('trust')),
          h(React.Fragment, null, button('outline', close, 'cancel'), button('primary', () => void install(), 'confirm')),
        ],
        [STEP.installing]: () => [waiting(stopping ?? 'installing'), button('outline', close, 'cancelInstall', stopping !== null)],
        [STEP.done]: () => [h('p', { role: 'status', style: STYLE.line }, h(StateDot, { state: 'done' }), t(answer.restart ? 'doneRestart' : 'done', { name })), button('primary', close, 'close')],
        [STEP.failed]: () => [h(Failure, { t, answer }), button('primary', close, 'close')],
      }[step]()
      return h(Modal, { open: true, onClose: close, closeLabel: t('close'), title: t('title', { name }), footer }, h('div', { style: STYLE.body, 'data-fishball-install': step }, body))
    }

    /** The page's button or tag; nothing for a plugin Fishball cannot be offered. */
    function InstallAction({ t, name }) {
      const [found, setFound] = React.useState(null)
      const [open, setOpen] = React.useState(false)
      const [use, setUse] = React.useState({ busy: false })
      const mounted = React.useRef(true)
      const look = async () => { const answer = await post(ROUTE.look, { name }); if (mounted.current) setFound(answer) }
      React.useEffect(() => { mounted.current = true; void look(); return () => { mounted.current = false } }, [])
      const turnOn = async () => {
        setUse({ busy: true })
        const answer = await post(ROUTE.install, { name, requestId: crypto.randomUUID() })
        if (!mounted.current) return
        setUse({ busy: false, answer })
        void look()
      }
      if (!found?.ok || !found.offer) return null
      if (found.offer === OFFER.present) return h('span', { 'data-fishball-present': name }, h(Tag, { tone: 'neutral' }, t(found.enabled ? 'present' : 'presentOff')))
      const shipped = found.offer === OFFER.use
      const words = shipped ? 'use' : 'install'
      return h(React.Fragment, null,
        use.answer?.ok === false ? h(Failure, { t, answer: use.answer }) : null,
        h(Button, {
          type: 'button', size: 'sm', variant: 'outline', disabled: !found.ready || use.busy, 'aria-busy': use.busy, 'data-fishball-install-to': name,
          ...(found.ready ? {} : { title: t('notRunning') }), onClick: () => (shipped ? void turnOn() : setOpen(true)),
        }, t(use.busy ? 'working' : words)),
        open ? h(InstallDialog, { t, name, onClose: (changed) => { setOpen(false); if (changed) void look() } }) : null)
    }

    const installPlugin = Object.freeze({
      name: ID,
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(ID)
        ctx.effect(() => ctx.locale.register(ID, { en, zh }), ID + ': dictionaries')
        ctx.effect(() => ctx.slots.inject(SLOT, () => ctx.slots.register({ name: SLOT, id: ID, locale: ID },
          ({ subject }) => (subject?.kind === 'bundle' ? h(InstallAction, { key: subject.pkg.name, t, name: subject.pkg.name }) : null))), ID + ': action')
      },
    })
    return { installPlugin }
  },
})
