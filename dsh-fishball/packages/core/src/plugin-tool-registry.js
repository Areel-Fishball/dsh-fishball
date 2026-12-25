/** The tool root of a search for a plugin: only what tool-registry.js FINDER_ALLOWED names, whichever layer registers more. */
import { applyPluginFinder } from './tool-registry.js'
export { inject } from './tool-registry.js'
export const name = 'fishball-plugin-tool-registry'
export const apply = (ctx) => applyPluginFinder(ctx)
