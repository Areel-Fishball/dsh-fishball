/**
 * Vocabulary of the pages area. Product values come from the requirements: the instance README
 * ("Settings card", "Disable third-party plugins", the states under "Ready") and DSH's plugin-manager README
 * (slot names and keys). Data hooks (`data-fishball-*`, `data-dsh-instance-*`) are the card's own
 * published handles; `data-fbtest-*` / `data-primitive` are the helpers' stand-in handles.
 */
export const PAGE_UI = Object.freeze({
  id: 'dsh-instance',
  settingsSectionId: 'fishball',
  entry: 'client.js',
  chunks: Object.freeze(['client.card.js', 'client.fishball-settings.js']),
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
})

/** The card's own handles. */
export const HOOK = Object.freeze({
  state: 'data-fishball-instance-state', code: 'data-fishball-instance-code', detail: 'data-fishball-instance-detail',
  withoutPlugins: 'data-fishball-instance-without-plugins', restartNeeded: 'data-fishball-instance-restart-needed',
  open: 'data-dsh-instance-open', plugins: 'data-dsh-instance-plugins', reconnect: 'data-dsh-instance-reconnect',
  retry: 'data-fishball-instance-retry', safeStart: 'data-fishball-instance-safe-start',
  restart: 'data-fishball-instance-restart', restartConfirm: 'data-fishball-instance-restart-confirm', restartSafe: 'data-fishball-instance-restart-safe',
  childPort: 'data-fishball-instance-child-port',
})
/** The card's action buttons by name (the dialog's own are found in the dialog). */
export const ACTIONS = Object.freeze(['open', 'plugins', 'restart', 'retry', 'safeStart', 'reconnect'])

/** The English labels as the README names them; `cancel` and `restarting` are the dialog's and the pending button's. */
export const LABEL = Object.freeze({
  open: 'Open Fishball', plugins: 'Open Plugins page', restart: 'Restart', retry: 'Start again', safeStart: 'Disable third-party plugins',
  reconnect: 'Reconnect', restartSafe: 'Disable third-party plugins', enabled: 'Enabled', port: 'Fishball port', save: 'Save',
  cancel: 'Cancel', restarting: 'Restarting…', restartNeeded: 'Restart needed',
})

/** The restart route's bodies and refusals (routes.js JSDoc). */
export const RESTART = Object.freeze({ plain: Object.freeze({}), safe: Object.freeze({ withoutPlugins: true }), refusal: 'instance-disabled', otherRefusal: 'fbtest-other-refusal' })

/** Open: the connector UI's trusted panel, the views and the new tab (README "Open Fishball", "Open Plugins page"). */
export const OPEN = Object.freeze({
  portal: 'dshConnectorUiPortal', chat: 'chat', plugins: 'plugins',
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

/** The status's `launch` ports of the Restart needed cases: a requested port, an automatic one, another saved one. */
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

/** The hosted credential reference the page must never name (README "The hosted token"). */
export const CREDENTIAL_REF = 'DSH_AGENT_TOKEN'

/** The status cadence (status has no event; read once a second while mounted and visible). */
export const POLL = Object.freeze({ everyMs: 1000, windowMs: 2500, minReads: 2 })

export const CJK = /[\u4e00-\u9fff]/
/** Harness handles of the helpers' stand-ins. */
export const STAND = Object.freeze({ primitive: 'data-primitive', variant: 'data-fbtest-variant' })
