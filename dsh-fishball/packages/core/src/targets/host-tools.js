/**
 * The hosted parent's sidebar tools. dsh-instance's child-side row provides `dshInstanceUiTools` in the embedded
 * Fishball: the tools that show Fishball in the main DSH (a notice, the fish's light, its look), under the names a
 * connector contributed them with before 1.5.0. `withHostTools` adds them to the parent's link, so the bridge, the
 * notices and the offers use one tool list and one call, as for any other DSH.
 */
import { SEAM_HOST_TOOLS } from '../../contracts/constants.js'
import { emitIsolated, subscribe } from '../link/index.js'

/** @param {object} ctx core's main row context. @returns the host's tools now (none without the row), `call` and `onChange`. */
export function createHostTools(ctx) {
  const listeners = new Set()
  const service = () => {
    const found = ctx.get(SEAM_HOST_TOOLS.service)
    return found?.apiVersion === SEAM_HOST_TOOLS.apiVersion ? found : undefined
  }
  ctx.inject([SEAM_HOST_TOOLS.service], () => { emitIsolated(listeners, undefined) })
  return Object.freeze({
    tools: () => service()?.tools ?? [],
    call: async (name, args) => (await service()?.call(name, args)) ?? { ok: false, code: SEAM_HOST_TOOLS.unavailable },
    onChange: (fn) => subscribe(listeners, fn),
  })
}

/**
 * `link` with the host's tools in its list, in place of same-named ones of the connector (one before 1.5.0 still
 * contributes them). An empty list stays empty: the link lists nothing, or only later. Every other member is the link's own.
 * @returns {{link: object, dispose(): void}}
 */
export function withHostTools(link, host) {
  const listeners = new Set()
  const merged = (listed) => {
    const added = host.tools()
    if (listed.length === 0 || added.length === 0) return listed
    const names = new Set(added.map(({ name }) => name))
    return Object.freeze([...listed.filter(({ name }) => !names.has(name)), ...added])
  }
  const announce = () => emitIsolated(listeners, merged(link.tools()))
  const disposers = [link.onTools(announce), host.onChange(() => { if (link.tools().length > 0) announce() })]
  const own = {
    tools: () => merged(link.tools()),
    onTools: (fn) => subscribe(listeners, fn),
    callTool: (name, args, options) => (host.tools().some((tool) => tool.name === name) ? host.call(name, args) : link.callTool(name, args, options)),
  }
  return {
    // The link keeps private fields, so its other members run on the link itself.
    link: new Proxy(link, {
      get(target, key) {
        if (Object.hasOwn(own, key)) return own[key]
        const value = target[key]
        return typeof value === 'function' ? value.bind(target) : value
      },
    }),
    dispose() { for (const off of disposers) off(); listeners.clear() },
  }
}
