/**
 * Vocabulary of the pages area. Product values come from the requirements: the instance README
 * ("Settings card", "Disable Third-Party Plugins", the states under "Ready") and DSH's plugin-manager README
 * (slot names and keys). Data hooks (`data-fishball-*`, `data-dsh-instance-*`) are the card's own
 * published handles; `data-fbtest-*` / `data-primitive` are the helpers' stand-in handles.
 */
export const PAGE_UI = Object.freeze({
  id: 'dsh-instance',
  settingsSectionId: 'fishball',
  entry: 'client.js',
  chunks: Object.freeze(['client.card.js', 'client.install.js', 'client.fishball-settings.js']),
  base: 'http://127.0.0.1:47000/',
  langs: Object.freeze(['en', 'zh']),
})

/** The instance's routes (README "Settings card"). */
export const ROUTE = Object.freeze({
  status: '/api/dsh-instance/status',
  restart: '/api/dsh-instance/restart',
  reconnect: '/api/dsh-instance/reconnect',
  open: '/api/dsh-instance/open',
})

/** The child's states (README "Ready"), plus what the status route answers for a state it cannot read. */
export const STATE = Object.freeze({ disabled: 'disabled', waiting: 'waiting', starting: 'starting', ready: 'ready', stopping: 'stopping', stopped: 'stopped', failed: 'failed', unavailable: 'unavailable' })

/** Slots (DSH plugin-manager README "Configuration pages"; DSH's Settings window and its Fishball section). */
export const SLOT = Object.freeze({
  bundleConfig: 'plugins.bundle.config',
  settingsSection: 'settings.section',
  fishballEditor: 'fishball.settings.editor',
  /** Actions on a plugin's page (DSH plugin-manager slot contract), where Install to Fishball stands. */
  detailActions: 'plugins.detail.actions',
})

/** The card's own handles. */
export const HOOK = Object.freeze({
  state: 'data-fishball-instance-state', code: 'data-fishball-instance-code', detail: 'data-fishball-instance-detail',
  withoutPlugins: 'data-fishball-instance-without-plugins', restartNeeded: 'data-fishball-instance-restart-needed',
  open: 'data-dsh-instance-open', reconnect: 'data-dsh-instance-reconnect',
  retry: 'data-fishball-instance-retry', safeStart: 'data-fishball-instance-safe-start',
  restart: 'data-fishball-instance-restart', restartConfirm: 'data-fishball-instance-restart-confirm', restartSafe: 'data-fishball-instance-restart-safe',
  childPort: 'data-fishball-instance-child-port',
})
/** The card's action buttons by name (the dialog's own are found in the dialog). */
export const ACTIONS = Object.freeze(['open', 'restart', 'retry', 'safeStart', 'reconnect'])

/** The English labels as the README names them; `cancel` and `restarting` are the dialog's and the pending button's. */
export const LABEL = Object.freeze({
  open: 'Open Fishball', restart: 'Restart', retry: 'Start Again', safeStart: 'Disable Third-Party Plugins',
  reconnect: 'Reconnect', restartSafe: 'Disable Third-Party Plugins', enabled: 'Enabled', port: 'Fishball Port', save: 'Save',
  cancel: 'Cancel', restarting: 'Restarting…', restartNeeded: 'Restart Needed',
})

/** The restart route's bodies and refusals (routes.js JSDoc). */
export const RESTART = Object.freeze({ plain: Object.freeze({}), safe: Object.freeze({ withoutPlugins: true }), refusal: 'instance-disabled', otherRefusal: 'fbtest-other-refusal' })

/** Open: the connector UI's trusted panel, and the new tab (README "Open Fishball"). */
export const OPEN = Object.freeze({
  portal: 'dshInstanceUiPortal',
  url: 'http://127.0.0.1:47001/fbtest-admission', target: '_blank', features: Object.freeze(['noopener', 'noreferrer']), refusal: 'hostname-refused',
})

/** README "Reconnect": offered once Fishball has run this long without a confirmed connection. */
export const PAIRING_MS = 5000
/** The Reconnect answers the page tells apart (README "The hosted token"), and a refusal. */
export const RECONNECT = Object.freeze({
  rebound: Object.freeze({ ok: true, outcome: 'rebound' }),
  paired: Object.freeze({ ok: true, outcome: 'paired' }),
  stored: Object.freeze({ ok: true, outcome: 'stored', code: 'pairing-not-confirmed' }),
  refused: Object.freeze({ ok: false, code: 'connector-missing' }),
})
/** Stored-only Reconnect acknowledges storage without promising successful pairing. */
export const STORED_COPY = Object.freeze({
  en: Object.freeze({ stored: /(?:stored|saved)/i, pairingBoundary: /(?:not|doesn['’]t|unconfirmed).*pair|pair.*(?:not|unconfirmed|pending)/i }),
  zh: Object.freeze({ stored: /(?:保存|存储)/, pairingBoundary: /(?:不|未).*配对|配对.*(?:不|未|待)/ }),
})

/** The status's `launch` ports of the Restart Needed cases: a requested port, an automatic one, another saved one. */
export const PORTS = Object.freeze({ requested: 8443, actual: 52011, other: 9000 })

/**
 * The settings with one Save (README "Settings card"): Enabled and the Fishball port (row config
 * `childPort`, 1–65535, empty = unset), written as DSH ConfigForm ops.
 */
export const PORT_FORM = Object.freeze({
  field: 'childPort',
  enabled: 'enabled',
  placeholder: 'Automatic',
  invalid: '1–65535',
  min: 1,
  max: 65535,
  set: (path, value) => ({ op: 'set', path: [path], value }),
  unset: (path) => ({ op: 'unset', path: [path] }),
})

/** Install to Fishball (README "Plugins for Fishball"; client.install.js header): its routes, handles and words. */
export const INSTALL = Object.freeze({
  id: 'dsh-instance-install',
  route: Object.freeze({
    look: '/api/dsh-instance/plugins/look', check: '/api/dsh-instance/plugins/check',
    install: '/api/dsh-instance/plugins/install', cancel: '/api/dsh-instance/plugins/cancel',
  }),
  hook: Object.freeze({ button: 'data-fishball-install-to', present: 'data-fishball-present', step: 'data-fishball-install' }),
  words: Object.freeze({
    en: Object.freeze({
      install: 'Install to Fishball', use: 'Use in Fishball', working: 'Working…', present: 'In Fishball', presentOff: 'In Fishball, Off',
      confirm: 'Install', cancel: 'Cancel', cancelInstall: 'Cancel Installation', close: 'Close',
      notRunning: /^Fishball Not Running$/, ownCopy: /its own copy/, sameFolder: /same folder/, trust: /with your permissions/, unchanged: /This DSH does not change/,
      cancelling: /Cancelling/, tooLate: /^Too Late to Cancel$/, done: / Installed$/, doneRestart: / Installed, restart Fishball to run it$/,
      failed: Object.freeze({
        'not-ready': /^Installation Failed, Fishball not running$/, 'no-answer': /^Not Responding, check Settings > Fishball$/, 'already-installed': /^Already Installed$/, 'not-installable': /^Not Installable$/,
        cancelled: /^Cancelled$/, 'not-found': /^Package Not Found$/, network: /^Registry Unreachable$/, 'build-blocked': /install scripts.*Plugins page/,
      }),
    }),
    zh: Object.freeze({
      install: '安装到 Fishball', use: '在 Fishball 中使用', working: '处理中……', present: 'Fishball 中已有', presentOff: 'Fishball 中已有，未启用',
      confirm: '安装', cancel: '取消', cancelInstall: '取消安装', close: '关闭',
      notRunning: /^Fishball 未运行$/, ownCopy: /一份自己的/, sameFolder: /同一个文件夹/, trust: /你的权限/, unchanged: /本 DSH 不会改变/,
      cancelling: /^取消中……$/, tooLate: /^来不及取消$/, done: / 已安装$/, doneRestart: / 已安装，重启 Fishball 后运行$/,
      failed: Object.freeze({
        'not-ready': /^安装失败，Fishball 未运行$/, 'no-answer': /^未响应，检查「设置 > Fishball」$/, 'already-installed': /^已安装$/, 'not-installable': /^不支持安装$/,
        cancelled: /^已取消$/, 'not-found': /^没有找到这个包$/, network: /^无法连接安装源$/, 'build-blocked': /安装脚本.*插件页/,
      }),
    }),
  }),
})

/** The hosted credential reference the page must never name (README "The hosted token"). */
export const CREDENTIAL_REF = 'DSH_AGENT_TOKEN'

/** The status cadence (status has no event; read once a second while mounted and visible). */
export const POLL = Object.freeze({ everyMs: 1000, windowMs: 2500, minReads: 2 })

export const CJK = /[\u4e00-\u9fff]/
/** Harness handles of the helpers' stand-ins. */
export const STAND = Object.freeze({ primitive: 'data-primitive', variant: 'data-fbtest-variant', modalClose: 'data-fbtest-modal-close' })
