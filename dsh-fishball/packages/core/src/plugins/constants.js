/**
 * Installing plugins from the chat (DESIGN §43): the names, limits and words of main's two tools, of the hidden search Session and of
 * the owner's cards. Data only.
 */

/** Where a plugin comes from. */
const SOURCE = Object.freeze({ npm: 'npm', folder: 'folder' })
/** What the one request there can be is doing. `working` covers an install and a removal. */
const STATE = Object.freeze({ finding: 'finding', asked: 'asked', working: 'working' })
const KIND = Object.freeze({ install: 'install', remove: 'remove' })
const FINDER_TOOL = Object.freeze({ search: 'plugin_search', read: 'plugin_read', installed: 'plugin_installed', result: 'plugin_result' })
const FOUND = Object.freeze({ found: 'found', none: 'none', failed: 'failed' })

export const PLUGINS = Object.freeze({
  /** DSH's plugin manager (dsh-plugin-manager), read on use, and the launcher's facts with its own pnpm, if it has one. */
  service: 'pluginManager', profile: 'profileContext',
  source: SOURCE, state: STATE, kind: KIND,
  /** Main's tools. */
  tool: Object.freeze({ install: 'plugin_install', remove: 'plugin_remove' }),
  setupId: 'fishball-core-plugins',
  /** The first-run guide's owner-only route (routes.js): it packs a folder the owner typed. */
  route: Object.freeze({ folder: '/api/fishball/plugins/folder', field: 'folder', refused: 409, malformed: 400 }),
  /** What Fishball itself is made of: never replaced or removed from the chat. */
  own: Object.freeze(['fishball-core', 'fishball-heartbeat', 'fishball-taskboard', 'fishball-shared', 'dsh-fishball-bundle', 'dsh-instance', 'dsh-fishball-instance']),
  /** The one stored request (installs.js). */
  store: Object.freeze({ domain: 'fishball_core_plugins', table: 'request', version: 1, key: 'current', malformed: 'fishball-core: malformed plugin request' }),
  /** The waiting-panel source, and the wake queue's source of the outcomes. */
  waiting: 'fishball-core:plugins', wakeSource: 'fishball-core-plugins',
  /** An npm package name, with an optional exact version or tag. */
  spec: /^((?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*)(?:@([a-z0-9][a-z0-9.+-]*))?$/i,
  /** A semver version: npm installs no other, and the owner is shown it as it is. */
  version: /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/,
  limits: Object.freeze({ lookingForChars: 1000, reasonChars: 300, diagnosticChars: 600 }),
  /** The packed copies of the owner's folders, under Fishball's own folder: DSH installs from there, so each stays while it is installed. */
  packed: Object.freeze({
    directory: 'plugins', extension: '.tgz', timeoutMs: 60_000, outputBytes: 1_048_576,
    command: 'pnpm',
    /**
     * The folder's own scripts and pnpmfile must not run before the owner agreed, and a folder that names another package manager (or
     * another pnpm) must still pack with this one: pnpm would refuse it or download that version. pnpm 10 reads the last two, 11 the third.
     */
    arguments: Object.freeze(['pack', '--config.ignore-scripts=true', '--config.ignore-pnpmfile=true', '--config.pm-on-fail=ignore',
      '--config.manage-package-manager-versions=false', '--config.package-manager-strict=false', '--out']),
  }),
  /** How a missing pnpm shows: DSH's word for it, a spawn that found none, or a launcher's wrapper that exits as a shell does. */
  noPnpm: Object.freeze({ kind: 'pnpm-missing', exitCode: 127, text: /pnpm[^\n]*ENOENT|ENOENT[^\n]*pnpm|pnpm: (?:command )?not found|exited with 127/,
    neverStarted: /^\s*(?:Command failed with ENOENT: [^\n]*\n)?spawn [^\n]* ENOENT\s*$/ }),
  /** DSH's plugin manager words this module reads (dsh-plugin-manager types.ts, 0.3.0-rc.2 to rc.5). */
  host: Object.freeze({
    accepted: 'accepted', refused: 'refused', registry: 'registry', alreadyInstalled: 'already-installed', notBundle: 'not-a-bundle', notFound: 'not-found', network: 'network',
    applied: 'applied', restart: 'restart-required', install: 'install', incompatible: 'incompatible-version', buildBlocked: 'build-blocked', filePrefix: 'file:',
  }),
  /** Why a request was refused or did not work, for main. */
  code: Object.freeze({
    input: 'invalid-input', busy: 'busy', unavailable: 'plugins-unavailable', own: 'part-of-fishball', installed: 'already-installed', notInstalled: 'not-installed',
    folder: 'folder-unusable', notPlugin: 'not-a-plugin', notFound: 'not-found', noPnpm: 'pnpm-missing', failed: 'failed',
  }),
  /** The search Session (find-session.js). It takes at most ten minutes. */
  finder: Object.freeze({
    preset: 'fishball-plugin-finder', sessionPrefix: 'session-fishball-plugin-', origin: 'subagent', sandbox: 'read-only', approval: 'never',
    /** Where the Session starts, beside the packed copies; it reads and writes nothing there. */
    directory: 'search',
    sourceKind: 'fishball-plugin-search', limitMs: 600_000, closeMs: 30_000,
    tool: FINDER_TOOL, status: FOUND,
    code: Object.freeze({ timeout: 'search-timeout', noResult: 'search-no-result', cancelled: 'search-cancelled', failed: 'search-failed' }),
    cancel: Object.freeze({ kind: 'hook', reason: 'fishball-plugin-search' }),
  }),
  /** What the search reads of a registry (registry.js). `keyword`: how a DSH plugin marks itself on npm. */
  npm: Object.freeze({
    fallback: 'https://registry.npmjs.org/', keyword: 'keywords:dsh-plugin', results: 20, timeoutMs: 15_000, maxBytes: 20_000_000, readmeChars: 12_000,
    descriptionChars: 300, queryChars: 200,
  }),
})
