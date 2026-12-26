/** The product package as the static checks see it (folder → npm name), and the settings of the analysis. */
import os from 'node:os'
import path from 'node:path'
import { ENV } from '../constants.mjs'
import { packageDir } from '../repo.mjs'

/** The one product package of the repository. */
export const PRODUCT = Object.freeze({
  connector: Object.freeze({ name: 'dsh-agent-connector', dir: packageDir('dsh-connector') }),
})

export const JS_FILE = /\.(?:c|m)?js$/

export const NPM = Object.freeze({
  /** The npm beside the Node that runs the tests, else the system's. */
  path: [path.dirname(process.execPath), '/opt/homebrew/bin', '/usr/bin', '/bin'].join(path.delimiter),
  /** A real npm pack (lifecycle scripts included) on a throwaway copy, offline. */
  args: Object.freeze(['pack', '--dry-run', '--json']),
  timeoutMs: 120000,
  maxStdoutBytes: 16 * 1024 * 1024,
  tempPrefix: 'dsh-test-pack-',
  /** Throwaway copies live under the run's homes (the runner's isolated tree), else the OS temp dir. */
  tempRoot: process.env[ENV.homes] ?? path.join(os.tmpdir(), 'dsh-test-static'),
})

export const WORKER = Object.freeze({
  specifiers: path.join(import.meta.dirname, 'specifiers-worker.mjs'),
  execArgv: Object.freeze(['--expose-internals', '--no-warnings']),
})
