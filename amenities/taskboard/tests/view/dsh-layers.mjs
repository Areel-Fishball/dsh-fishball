/**
 * DSH's own Modal, Menu, Switch and Checkbox under the scripted Task board page (harness only): the components of the primitives client that the DSH under
 * test ships, run over the page's React and document, so where a dialog begins, what Escape and a press beside it do and where the
 * focus returns are DSH's code and no double. What stands in here, and is therefore not proved:
 * - react-dom's portal: both are drawn in place, and the page's elements exist only with boardTab's `dom`;
 * - layout and pictures: nothing is measured, and what is in front of what is not known (dialog-focus-hosted.test.mjs asks a browser);
 * - a Menu that marks a chosen row (the shared choice) is dsh-test-support's, whose mark `menu-choice` reads.
 */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { dshPackageDir } from 'fishball-test-helpers/dsh'
import { primitivesFor } from 'fishball-test-helpers/dsh-primitives'
import { jsxRuntime, reactDomModules, snapshotStore } from 'fishball-test-helpers/react-shim'
import { DSH_PAGE } from 'fishball-test-helpers/scripted-page'

const CLIENT = Object.freeze({ package: 'dsh-client-ui-primitives', file: path.join('lib', 'client.js') })
/** The globals of a browser's page that the client reads, as its function's parameters. */
const GLOBALS = Object.freeze(['window', 'document', 'navigator', 'Node', 'Element', 'HTMLElement', 'HTMLButtonElement', 'MutationObserver', 'ResizeObserver'])
class SilentObserver { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } }

let compiled
/** The client's source, compiled once for every page of this process. */
const clientFunction = () => (compiled ??= vm.compileFunction(fs.readFileSync(path.join(dshPackageDir(CLIENT.package), CLIENT.file), 'utf8'), [...GLOBALS]))

/** The primitives client's exports over the world's React and document. */
function load(world) {
  const { document, dom } = world
  // The shim has no cloneElement, which DSH's Menu gives its anchor's place with.
  const React = { ...world.React, cloneElement: (element, props) => ({ ...element, props: { ...element.props, ...props } }) }
  const factories = new Map()
  const window = {
    __ModuleLoader__: { load: ({ chunk, factory }) => factories.set(chunk && './' + chunk, factory) },
    addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  }
  const { Element } = dom
  clientFunction()(window, document, { userAgent: '', platform: '', maxTouchPoints: 0 }, Element, Element, Element, Element, SilentObserver, SilentObserver)
  const modules = new Map(Object.entries({ react: React, 'react/jsx-runtime': jsxRuntime(React), ...reactDomModules(), '@deepseek-ai/dsh-client-store': { createSnapshotStore: snapshotStore } }))
  const require = (id) => { if (!modules.has(id)) modules.set(id, factories.get(id)(require)); return modules.get(id) }
  return require(undefined)
}

/** The page modules (createWorld's `platform`) of a world whose board draws DSH's own layers; loaded at their first drawing, once the page has its document. */
export function dshLayers(world) {
  const { React } = world
  let client
  const own = (name) => (client ??= load(world))[name]
  const standIns = primitivesFor(React, { version: world.version })
  const extra = {
    Modal: (props) => React.createElement(own('Modal'), props),
    Switch: (props) => React.createElement(own('Switch'), props),
    Checkbox: (props) => React.createElement(own('Checkbox'), props),
    Menu: (props) => React.createElement(Object.hasOwn(props, 'selectedId') ? standIns.Menu : own('Menu'), props),
  }
  return { [DSH_PAGE.modules.primitives]: primitivesFor(React, { version: world.version, extra }) }
}
