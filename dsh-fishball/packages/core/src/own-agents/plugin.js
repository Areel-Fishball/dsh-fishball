/**
 * DSH-NTR in Fishball's own DSH, as the settings page shows it beside the model: whether it is there, which agents it offers, and the
 * installation at the owner's press; for the first-run guide also the agents that can be connected (connect.js).
 * The same rules and words as the connector keeps for a connected DSH (its src/external-agents/plugin.js); core imports no connector code, so they stand here again, and the connector's table and this one are compared by
 * tests/connector-contract-drift.test.mjs.
 *
 * - Only the version that was tested with this DSH is installed, only when asked, and nothing here removes it or touches its settings.
 * - Another version that the owner has installed is used, and is never replaced by an older one.
 */
import { getDshRuntimeVersion } from '@deepseek-ai/dsh-app-boot'
import { HTTP, jsonResponse, RouteRegistrationHelper } from '../http/routes.js'
import { PLUGINS } from '../plugins/constants.js'
import { createConnect } from './connect.js'
import { PLUGIN } from './constants.js'

const { state: STATE, problem: PROBLEM } = PLUGIN

/** Whether the version `a` is older than `b`: both are plain releases, as every one of the plugin's is. */
function isOlder(a, b) {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number))
  const at = left.findIndex((part, index) => part !== right[index])
  return at >= 0 && left[at] < right[at]
}

/**
 * @param {object} ctx the row's context
 * @param {{ntr: () => object | undefined, dshVersion?: string, logger: {warn: Function}}} deps `ntr`: ntr.js while DSH-NTR runs
 */
export function createPlugin(ctx, { ntr, dshVersion = getDshRuntimeVersion(), logger }) {
  const wanted = PLUGIN.tested[dshVersion]
  /** The installation that runs, and why the last one did not work. */
  let installing
  let problem

  const connector = createConnect({ ntr, logger })

  const manager = () => ctx.get(PLUGINS.service)
  const installed = async () => (await manager()?.listBundles({ names: [PLUGIN.package] }))?.find(({ name, installed: there }) => name === PLUGIN.package && there)
  /** The version a press puts in, or undefined. */
  const offeredTo = (bundle) => (wanted !== undefined && installing === undefined && (bundle === undefined || (bundle.version !== undefined && isOlder(bundle.version, wanted))) ? wanted : undefined)

  async function look(bundle) {
    if (installing !== undefined) return { state: STATE.installing, agents: [] }
    if (bundle === undefined) return { state: STATE.notInstalled, agents: [] }
    if (!bundle.enabled || ctx.get(PLUGIN.service) === undefined) return { state: STATE.off, agents: [] }
    try {
      const usable = (await ntr().agents()).map(({ id, title }) => ({ agent: id, name: title ?? id }))
      // Only the guide needs them, so a DSH-NTR without that answer is still one that works.
      const choices = await connector.choices().catch(() => [])
      return { state: bundle.version === wanted ? STATE.ready : STATE.untested, agents: usable, choices }
    } catch { return { state: STATE.unsupported, agents: [] } }
  }

  async function run(bundle) {
    const result = bundle === undefined
      ? await manager().installBundle(`${PLUGIN.package}@${wanted}`, { saveExact: true, expected: { name: PLUGIN.package, version: wanted } })
      : (await manager().updateBundle(PLUGIN.package, wanted)).result
    if (result?.application === PLUGIN.application.applied) return undefined
    if (result?.application === PLUGIN.application.restart) return PROBLEM.restart
    const kind = result?.packageResult?.kind
    logger.warn('installing dsh-ntr failed (%s)', kind ?? result?.error?.code ?? result?.application)
    return PLUGIN.failure[kind] ?? PROBLEM.failed
  }

  async function list() {
    const bundle = await installed()
    const offered = offeredTo(bundle)
    return {
      ok: true, ...await look(bundle), ...(bundle?.version === undefined ? {} : { version: bundle.version }),
      ...(offered === undefined ? {} : { offered }), ...(problem === undefined || installing !== undefined ? {} : { problem }),
    }
  }

  return Object.freeze({
    list,
    /** Starts putting in the tested version where that changes something, and answers at once; `list` tells how it goes. */
    async install() {
      const bundle = await installed()
      if (offeredTo(bundle) !== undefined) {
        problem = undefined
        installing = run(bundle).catch((error) => { logger.warn('installing dsh-ntr failed (%s)', error.code ?? error.name); return PROBLEM.failed })
          .then((found) => { problem = found; installing = undefined })
      }
      return list()
    },
    /** Starts connecting one agent where DSH-NTR runs, and answers at once: one it names, or one of the owner's own, `{name, command}`. */
    async connect(agent, own) {
      const [name, command] = [own?.name, own?.command].map((text) => (typeof text === 'string' ? text.trim() : ''))
      if (ntr() !== undefined) await (own === undefined ? connector.connect(agent) : name !== '' && command !== '' ? connector.connectOwn({ name, command }) : undefined)
      return list()
    },
  })
}

/** The owner-only routes of the settings page. No model has a way to them. @returns {() => Promise<void>} withdraws them */
export function registerPluginRoutes(ctx, plugin, logger) {
  const answer = (act) => async (request) => {
    try { return jsonResponse(HTTP.ok, await act(request)) } catch (error) {
      logger.warn('dsh-ntr could not be looked up (%s)', error.code ?? error.name)
      return jsonResponse(PLUGIN.unavailable.status, { ok: false, code: PLUGIN.unavailable.code })
    }
  }
  return new RouteRegistrationHelper(ctx.connection.fetch).install([
    { path: PLUGIN.route.list, methods: [HTTP.post], fetch: answer(() => plugin.list()) },
    { path: PLUGIN.route.install, methods: [HTTP.post], fetch: answer(() => plugin.install()) },
    { path: PLUGIN.route.connect, methods: [HTTP.post], fetch: answer(async (request) => { const body = await request.json().catch(() => null); return plugin.connect(body?.agent, body?.own) }) },
  ])
}
