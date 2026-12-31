/** What the packers of every component share: npm's names, and how a pack is kept apart from the user's own configuration. */
export const REGISTRY = 'https://registry.npmjs.org'

export const JUNK = Object.freeze({
  directories: Object.freeze(['test', 'tests', '__tests__', 'spikes', '.runtime', 'coverage', '.bin']),
  names: Object.freeze(['.DS_Store', '.env', '.npmrc', 'pnpm-lock.yaml', 'package-lock.json']),
  patterns: Object.freeze([/\.test\.[^/]+$/, /\.log$/, /\.sqlite/, /\.db$/, /^\.env\./]),
})

export const COMMAND = Object.freeze({
  npm: 'npm',
  pnpm: 'pnpm',
  ignoreScripts: '--ignore-scripts',
  registry: '--registry=' + REGISTRY,
  offline: '--offline',
  noLockfile: '--config.lockfile=false',
  userconfig: '/dev/null',
})

export const ISOLATION = Object.freeze({
  npmSetting: /^npm_config_/i,
  home: 'home',
  globalconfig: 'npmrc-global',
  npmCache: 'npm-cache',
  xdg: Object.freeze(['config', 'data', 'cache', 'state']),
  xdgVariable: (name) => 'XDG_' + name.toUpperCase() + '_HOME',
  maxOutputBytes: 256 * 1024 * 1024,
})

export const MANIFEST = Object.freeze({ bundled: 'bundleDependencies' })
