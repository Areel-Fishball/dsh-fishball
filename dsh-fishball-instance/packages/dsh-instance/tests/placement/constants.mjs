/**
 * Vocabulary of the placement cases. Every value is a requirement, never read from the code
 * (README "Placement"):
 * - the child's profile links fishball-core: a checkout's own folder, or, for an installed instance,
 *   the runtime's copy `<runtime>/core/<version>-<12 hex>/packages/core`, one per content. A checkout's
 *   core brings its member packages as workspace folders, linked beside it;
 * - `dependencies["fishball-core"]` is `link:<absolute folder>`, `dsh.profile.bundles` has it last, and
 *   fishball-placement.json records that it was placed, so the owner's off stays off;
 * - what earlier versions left goes: the withdrawn packages, the core's old copy, members a placement
 *   declared (file:./vendor/<name>, or a link: into a checkout); what the owner declared stays;
 * - the launch overlay (README "How it starts", R-HOST-04, design §6.2): DSH's hmr row untouched, origin and port,
 *   the two instance rows, the isolation of instructions and skills; no guard row, no token.
 */

/** Placement's refusal codes (README "Placement"). */
export const CODE = Object.freeze({ incompatible: 'PROFILE_INCOMPATIBLE', record: 'INVALID_PLACEMENT_RECORD', liveRepo: 'INVALID_FISHBALL_LIVE_REPO', interrupted: 'START_INTERRUPTED' })

export const MANIFEST = 'package.json'
export const LINK = 'link:'

/** The hosted plugin, and its own packages: [name, its folder in a (fake) checkout, its folder in an older one]. */
export const SET = Object.freeze({ core: 'fishball-core', version: '1.0.0-alpha.1', prefix: 'fishball-' })
export const MEMBERS = Object.freeze([
  ['fishball-heartbeat', ['amenities', 'heartbeat'], ['packages', 'fishball-heartbeat']],
  ['fishball-shared', ['dsh-fishball', 'packages', 'shared'], ['packages', 'shared']],
  ['fishball-taskboard', ['amenities', 'taskboard'], ['packages', 'fishball-taskboard']],
])
/** Packages an earlier version placed that no longer exist. */
export const WITHDRAWN = Object.freeze(['fishball-amenities', 'fishball-board', 'fishball-consultant'])
/** The owner's own packages in the child: a bundle, and a package that is none. */
export const OWNER = Object.freeze({ bundle: 'fbtest-owner-bundle', plugin: 'unrelated-plugin' })

/** The fake checkout FISHBALL_REPO or fishballLiveRepo points at, and the fake packages in it. */
export const FAKE_REPO = Object.freeze({
  env: 'FISHBALL_REPO',
  root: 'checkout',
  coreFolder: Object.freeze(['dsh-fishball', 'packages', 'core']),
  modules: 'node_modules',
  patch: 'cordis.patch.yml',
  source: 'src/index.js',
  engines: Object.freeze({ dsh: '>=0.4.0-rc.1 <0.4.1-0' }),
  /** An engines.dsh range no SDK of the matrix meets (makes core incompatible). */
  impossibleEngine: '>=99.0.0',
})

/** An installed instance (released.mjs): where npm puts it, and the runtime's copies of its core. */
export const RELEASED = Object.freeze({
  instance: 'installed/node_modules/dsh-instance',
  /** What a start reads of the installed package. */
  files: Object.freeze([MANIFEST, 'src']),
  profile: 'host/profile',
  store: Object.freeze(['fishball', 'runtime', 'core']),
  /** `<store>/<version>-<12 hex>`, and the core's folder in it. */
  copy: (version) => new RegExp('^' + version.replaceAll('.', '[.]') + '-[0-9a-f]{12}$'),
  inCopy: Object.freeze(['packages', 'core']),
})

/** The stand-in for pnpm (fake-pnpm.mjs) and the lockfile of a profile an earlier version installed into. */
export const PNPM = Object.freeze({
  file: 'fake-pnpm.mjs', report: 'pnpm-runs.jsonl', lockfile: 'pnpm-lock.yaml',
  install: Object.freeze(['install', '--offline']),
  /** What it does: rewrites the lockfile from the manifest, fails, or never ends; `missing`: there is no pnpm. */
  mode: Object.freeze({ ok: 'ok', fail: 'fail', hang: 'hang', missing: 'missing' }),
})

/** The DSH-shipped agent preset rows (K3 guards.d.ts ShippedPresetRow): core's patch switches them off. */
export const SHIPPED_PRESETS = Object.freeze(['preset-standard', 'preset-ptc', 'preset-cordis', 'preset-minimal'])
/** The rows core's guard patch owns (K3 guards.d.ts GuardedRow); the overlay never touches one. */
export const GUARDED_ROWS = Object.freeze([
  'ui-subagent', 'ui-schedule', 'schedule', 'ui-permission', 'ui-agent-preset', 'entry-customization',
  'ui-open-in-app', 'open-in-app', 'ui-sidebar-terminal', 'terminal-controller', 'dsh-instance', 'ui-model-selection',
])
/** DSH's policy rows core's patch sets (K3 IntendedPolicy); the overlay never patches them (R-HOST-04). */
export const POLICY_ROWS = Object.freeze(['sandbox-policy', 'approval', 'permission', 'agent-preset-registry'])

/** Where the child lives below the main home (README "Where"). */
export const CHILD = Object.freeze({
  runtime: Object.freeze(['fishball', 'runtime']),
  profile: Object.freeze(['fishball', 'runtime', 'dsh-home', 'profiles', 'fishball']),
  secret: 'control.secret',
  modules: 'node_modules',
  /** Where earlier versions kept their copies, and how they declared them. */
  vendor: 'vendor',
  vendored: (name) => 'file:./vendor/' + name,
  record: Object.freeze({ file: 'fishball-placement.json', format: 1, mode: 0o600 }),
  /** The installed DSH package whose installation the child runs. */
  anchor: Object.freeze(['@deepseek-ai', 'dsh', 'package.json']),
  bootPackage: '@deepseek-ai/dsh-app-boot',
  binName: 'fishball',
})

/** HOST-EP-03 row 6 / R-HOST-04 / design §6.2: what the launch overlay may carry. */
export const OVERLAY = Object.freeze({
  /** DSH's configuration reload: no overlay entry unless live development watches module roots. */
  hmr: 'hmr',
  /** The refusal of a profile that lacks a row the launcher needs. */
  unsupported: 'UNSUPPORTED_PROFILE',
  /** The two instance runtime rows (Q-5; I-HOST, I-READY): the lifecycle row and the child-side row. */
  runtimeRows: Object.freeze(['fishball-native-child', 'dsh-instance-child']),
  /** The child's own origin and port (V2 PG-ORIGIN). */
  origin: Object.freeze(['webserver', 'web-runtime']),
  isolation: Object.freeze({
    instructions: Object.freeze({ id: 'agent-instructions', name: '@deepseek-ai/dsh-agent-instructions', field: 'projectRootMarkers' }),
    skills: Object.freeze({ id: 'skill-filesystem', name: '@deepseek-ai/dsh-skill-filesystem', field: 'includeDefaultRoots', home: 'dshHome', agentsHome: 'agentsHome', customDirs: 'customSkillDirs' }),
    /** The user's real agents folder under the OS home (DSH's ~/.agents default). */
    userAgentsDir: '.agents',
  }),
  presetRow: /^preset-/,
  presetOpKeys: Object.freeze(['id', 'config']),
  /** A panel or settings row (withdrawn settings section, R-HOST-11). */
  settingsRow: /settings/,
  /** The shape of a lifecycle secret or an admission key. */
  hex64: /[0-9a-f]{64}/i,
})
