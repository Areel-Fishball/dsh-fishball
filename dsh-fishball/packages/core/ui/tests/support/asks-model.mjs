/**
 * The ask deck's pure model (client.asks-model.js) loaded in this realm through its chunk loader, over
 * client.asks-resources.js's ASKS_UI part. No DOM, no React, nothing of core runs.
 * `frontOf` draws one front card (client.asks-card.js) over the test helpers' React, for what stands in what on it: no browser, no layout.
 */
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { createReactShim, fakePrimitives } from 'fishball-test-helpers/react-shim'
import { UI } from './ui-page.mjs'

const CHUNK = Object.freeze({ resources: 'client.asks-resources.js', model: 'client.asks-model.js', motion: 'client.asks-motion.js', style: 'client.asks-style.js', card: 'client.asks-card.js' })
/** One chunk's part(kit): the chunk registers through window.__ModuleLoader__.load({factory}); factory() answers {part}. */
function partOf(file, kit) {
  let registered
  const window = { __ModuleLoader__: { load(entry) { registered = entry } } }
  vm.runInThisContext('(function (window) {' + readFileSync(UI.file(file), 'utf8') + '\n})', { filename: file })(window)
  return registered.factory(() => { throw new Error('fbtest: the chunk required a module') }).part(kit)
}
let resourcesOnce
let modelOnce
/** The resources part: ASKS_UI, LAYOUT, MOTION, HOVER, IMAGE, COPY. */
export const asksResources = () => (resourcesOnce ??= partOf(CHUNK.resources))
/** The model part: entriesOf, roundsOf, roundIdOf, queuedOf, viewerOf, wireAnswerOf, heldOf, answerBodyOf, … */
export const asksModel = () => (modelOnce ??= partOf(CHUNK.model, { ASKS_UI: asksResources().ASKS_UI }))
/** The front card of the first open question of `frame` in main's conversation, as a tree of `{tag, props, children}`; `entry` overrides what the model made of it. */
export function frontOf(frame, { lang = 'en', entry = {} } = {}) {
  const shim = createReactShim()
  const { React } = shim
  const kit = [CHUNK.motion, CHUNK.style, CHUNK.card].reduce((known, file) => ({ ...known, ...partOf(file, known) }), { React, h: React.createElement, ui: fakePrimitives(React), ...asksResources(), ...asksModel() })
  const nothing = () => {}
  const [found] = kit.entriesOf(frame, frame.managerSessionId)
  shim.mount('front', () => React.createElement(kit.FrontCard, {
    entry: { ...found, ...entry }, copy: kit.COPY[lang], lang, labels: {}, status: null, text: '', chosen: undefined, locked: false, projects: [],
    onScroll: nothing, onPick: nothing, onSkip: nothing, onReviewed: nothing, onZoom: nothing, renderRow: () => null,
  }))
  return shim.treeOf('front')
}
