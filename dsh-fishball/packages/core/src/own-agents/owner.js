/**
 * The owner's account for the agents in a Fishball that an instance runs. That DSH has a private home, and DSH-NTR starts an agent in its
 * DSH's environment, so Claude Code or Codex would look for the owner's sign-in where there is none. DSH-NTR lays a definition's own `env`
 * over that environment for everything it starts of the agent (a session, the list of models, the look at the sign-in, a single answer), so
 * the owner's folders are written there, in DSH-NTR's list of this DSH. Nothing else is handed on: PATH is the main DSH's already, and the
 * home of this DSH and DSH-NTR's folder stay private.
 */
import fs from 'node:fs'
import { userInfo } from 'node:os'
import path from 'node:path'
import { OWNER } from './constants.js'

/** The account's home, name and shell with the folders that follow from the home, or `{}` where the system does not tell them. */
export function ownersEnvironment({ account = userInfo, platform = process.platform } = {}) {
  let own
  try { own = account() } catch { return {} }
  const { homedir: home, username, shell } = own
  const { join } = platform === 'win32' ? path.win32 : path.posix
  return Object.freeze({
    ...Object.fromEntries(OWNER.home.map((name) => [name, home])), ...Object.fromEntries(OWNER.name.map((name) => [name, username])), ...(shell ? { SHELL: shell } : {}),
    ...Object.fromEntries(Object.entries(platform === 'win32' ? OWNER.windows : OWNER.folders).map(([name, folder]) => [name, join(home, folder)])),
  })
}

/** `definition` with the owner's variables; what the owner set for the agent stands. */
export const asOwner = (definition, owner) => (owner === undefined ? definition : { ...definition, env: { ...owner, ...definition.env } })

/**
 * Keeps the owner's variables in every definition of DSH-NTR's list, also in one the owner adds while DSH runs.
 * @param {() => Promise<object[]>} deps.definitions the definitions whole
 * @param {(definition: object) => Promise<unknown>} deps.save
 * @param {string} deps.file DSH-NTR's list, watched
 * @param {() => object | undefined} deps.owner the variables, read at every look; `undefined` where there is nothing to give (now)
 * @returns `{look(), settled(), close()}`; `look` is for when `owner` may answer otherwise; `settled` waits for the definitions that are
 *   there, and tries again what failed
 */
export function keepOwner({ definitions, save, file, owner, everyMs = OWNER.everyMs, logger }) {
  let work = Promise.resolve()
  let failed = false
  const look = () => {
    work = work.then(async () => {
      failed = false
      const variables = owner()
      if (variables === undefined) return
      for (const definition of await definitions()) {
        if (Object.keys(variables).every((name) => definition.env?.[name] !== undefined)) continue
        await save(asOwner(definition, variables))
      }
    }).catch((error) => { failed = true; logger.warn('the owner\'s home was not given to the agents: %s', error.message) })
    return work
  }
  // By time, not by events: DSH-NTR puts a new file in the place of the old one.
  const changed = (now, before) => { if (now.mtimeMs !== before.mtimeMs) void look() }
  fs.watchFile(file, { interval: everyMs, persistent: false }, changed)
  void look()
  return Object.freeze({ look, settled: () => (failed ? look() : work), close: () => fs.unwatchFile(file, changed) })
}
