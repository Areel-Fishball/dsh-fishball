/** Main's two plugin tools (DESIGN §43). They only ask: the owner's card decides, and installs.js does it. */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { renderJson } from '../tool-output.js'
import { PLUGINS } from './constants.js'

const TEXT = Object.freeze({
  install: 'Ask the owner on a card to install a DSH plugin into this Fishball. Use it when the owner wants a plugin or agreed to one you recommended. Give exactly one of: '
    + 'package, when the npm name is known; folder, for a plugin the owner made; looking_for, when they only said what it should do. '
    + 'One plugin at a time: for several, ask for the next one after the outcome of the last. '
    + 'It returns at once; nothing is installed before the owner agrees, and you are told the outcome. For a folder whose code changed, call it again.',
  package: 'The npm package name, with @version only if the owner named one.',
  folder: 'The absolute path of the plugin’s folder on the device Fishball runs on.',
  lookingFor: 'What the plugin should do, in the owner’s language and words. A hidden session then finds one on npm.',
  remove: 'Ask the owner on a card to uninstall a plugin of this Fishball. It returns at once, and you are told the outcome.',
  removed: 'The plugin’s package name.',
})
const STRING = Object.freeze({ type: 'string' })
const JSON_OUTPUT = Object.freeze({ schema: { type: 'json' }, render: renderJson })

/** @param {object} installs installs.js */
export const pluginTools = (installs) => [
  defineTool({
    name: PLUGINS.tool.install, description: TEXT.install, output: JSON_OUTPUT,
    parameters: { package: { ...STRING, description: TEXT.package }, folder: { ...STRING, description: TEXT.folder }, looking_for: { ...STRING, description: TEXT.lookingFor } },
    execute: ({ package: spec, folder, looking_for: lookingFor }) => installs.install({ package: spec, folder, lookingFor }),
  }),
  defineTool({
    name: PLUGINS.tool.remove, description: TEXT.remove, output: JSON_OUTPUT,
    parameters: { package: { ...STRING, required: true, description: TEXT.removed } },
    execute: ({ package: name }) => installs.remove({ package: name }),
  }),
]
