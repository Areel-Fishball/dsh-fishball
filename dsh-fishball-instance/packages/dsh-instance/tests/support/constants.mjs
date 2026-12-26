/**
 * Vocabulary several of dsh-instance's test areas share: the package modules the shared worlds load,
 * the K3 / K3a contracts the shared fakes play (README "The hosted token"; the connector's
 * dshConnectorTokens, restated here because a test never imports another package), and the fakes'
 * own texts. An area's constants.mjs builds on these instead of restating them.
 */

/** The package modules the shared worlds load, relative to the package root. */
export const MODULE = Object.freeze({
  host: 'host.js',
  runtime: 'src/native-runtime/index.js',
  constants: 'src/native-runtime/constants.js',
  credential: 'src/native-runtime/credential.js',
  files: 'src/native-runtime/files.js',
})

/**
 * The Fishball set's member libraries, which the instance places with the set at every start
 * (README "Plugins for Fishball": never listed or uninstalled).
 */
export const MEMBERS = Object.freeze(['fishball-heartbeat', 'fishball-shared', 'fishball-taskboard'])
/** Protected before the members were: the child's base bundles, the set, the retired fishball-ui and dsh-instance. */
export const EARLIER_PROTECTED = Object.freeze(['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'fishball-amenities', 'fishball-core', 'fishball-ui', 'dsh-instance'])
/** Fishball plugin management (README "Plugins for Fishball"): packages the child owns. */
export const PROTECTED = Object.freeze([...EARLIER_PROTECTED, ...MEMBERS])

/** K3a HOSTED_IMPORT names: the reserved parent's credential in the child, and the channel's ops. */
export const HOSTED_IMPORT = Object.freeze({
  credentialRef: 'DSH_AGENT_TOKEN',
  savedRecord: 'fishball-core/hosted-agent',
  /** The child's one record of the entry, value and agent id in force (`{url, entryKey, value, agentId?}`). */
  bindingRecord: 'dsh-instance/hosted-parent',
  /** Where versions before 1.5.0 kept a copy of the value in the main DSH: this, then the entry key's SHA-256. */
  hostCopyPrefix: 'dsh-instance/hosted-',
  ops: Object.freeze({ recover: 'recover-hosted', bind: 'bind-hosted' }),
})

/** <DSH_HOME>/fishball/hosted.json (README "The hosted token"). */
export const HOSTED_RECORD = Object.freeze({ dir: 'fishball', file: 'hosted.json' })

/** K3 dshConnectorTokens (tokens.d.ts): its apiVersion, entry states and `OpenRefusalCode`; how the fake's next open fails. */
export const TOKENS = Object.freeze({
  service: 'dshConnectorTokens',
  apiVersion: 2,
  olderApiVersion: 1,
  entry: Object.freeze({ enabled: 'enabled', disabled: 'disabled', deleted: 'deleted' }),
  open: Object.freeze({ disabled: 'entry-disabled', deleted: 'entry-deleted', notOwned: 'not-owned', failed: 'operation-failed' }),
  fail: Object.freeze({ reject: 'reject', throws: 'throws', refuse: 'refuse' }),
})

/** The kind of every credential record the fakes store (dsh-credentials). */
export const GRANT = 'grant'

/** MULTI-2: additional targets' credentials (MULTI-0 TARGETS names), which the reserved parent never reads or replaces. */
export const EXTRA_CREDENTIALS = Object.freeze([
  Object.freeze({ ref: 'FISHBALL_TARGET_TOKEN_t_abcdefghijklmnop__e_abcdefghijklmnop', tokenRecord: 'fishball-core/token-t-abcdefghijklmnop-e-abcdefghijklmnop', grantRecord: 'fishball-core/connect-t-abcdefghijklmnop-e-abcdefghijklmnop', value: 'multi-extra-a', origin: 'https://remote-a.example' }),
  Object.freeze({ ref: 'FISHBALL_TARGET_TOKEN_t_bcdefghijklmnopq__e_bcdefghijklmnopq', tokenRecord: 'fishball-core/token-t-bcdefghijklmnopq-e-bcdefghijklmnopq', grantRecord: 'fishball-core/connect-t-bcdefghijklmnopq-e-bcdefghijklmnopq', value: 'multi-extra-b', origin: 'https://remote-b.example' }),
])

/** What the fakes plant or throw: recognisable test texts, never real secrets. */
export const FAKE = Object.freeze({
  openFailed: 'dshi-test open failed',
  /** An older version's copy of a value in the main DSH, before its entry key. */
  hostCopy: 'dsht_FBTEST-HOST-COPY-',
  readOnlyCode: 'DSHI_TEST_READ_ONLY',
  readOnly: 'dshi-test credential store is read-only',
  wireClosed: 'dshi-test wire closed',
  /** A launch's id, before the launch's number (fakeLifecycle). */
  launch: 'dshi-test-launch-',
})

/**
 * The Fishball port with none requested (README "Fishball port and Exposed URL"): the launch the
 * instance's status reports as `launch` `{requestedPort, port, busy}` (beside `configuredPort`)
 * while no `childPort` was used, with no ready child (port null). A runtime's `launchPorts()` answers its requestedPort and busy.
 */
export const NO_PORT = Object.freeze({ requestedPort: null, port: null, busy: false })

/**
 * The host row's config fields (`enabled`; `childPort`, the Fishball port: README "Fishball port and
 * Exposed URL"), the loader's volatile update they follow, and the level of its warnings (host.js).
 */
export const ROW_CONFIG = Object.freeze({ enabled: 'enabled', childPort: 'childPort', volatileUpdate: 'loader/volatile-update', warnLevel: 'warn' })

/**
 * The host row's world (host-row.mjs): the query tag its modules carry, the builtin it swaps, what
 * its fake context answers, the service the row provides, and the fake runtime's interrupted start.
 */
export const ROW = Object.freeze({
  tag: 'dshirow',
  fsPromises: 'node:fs/promises',
  installAnchor: '',
  logLevels: Object.freeze(['debug', 'info', 'warn', 'error']),
  service: 'nativeFishballRuntime',
  /** The launch's child-side row field with the parent's URL. */
  targetField: 'targetUrl',
  interrupted: 'START_INTERRUPTED',
  state: Object.freeze({ ready: 'ready', stopped: 'stopped' }),
})
