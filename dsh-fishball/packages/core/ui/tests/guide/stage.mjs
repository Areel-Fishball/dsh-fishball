/**
 * The guide's real scene and what moves it (client.guide-scene.js, client.guide-motion.js) without a browser: the chunks, loaded through
 * `window.__ModuleLoader__` into a document that only holds what is appended and written, on a clock, frames, a size and a reduced-motion setting
 * of the case's own. Nothing is laid out: what a case reads is what the guide writes, its transforms and opacities.
 */
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { UI } from '../support/ui-page.mjs'

const CHUNKS = Object.freeze(['client.guide-words.js', 'client.guide-agents.js', 'client.guide-scene.js', 'client.guide-style.js', 'client.guide-motion.js'])
const FRAME_MS = 1000 / 60
const FROM_MS = 1000
/** The names of ui/src/look.js that the scene uses. */
const FB = Object.freeze({ over: 'fb-over' })

/** A node on a page with no layout: `box` is where it says it is. */
function element(tag, box = { left: 0, top: 0, width: 0, height: 0 }) {
  const attributes = new Map()
  const listeners = new Map()
  const style = { setProperty(name, value) { style[name] = value } }
  const node = {
    tag, attributes, style, children: [], className: '', offsetHeight: 0, animations: [], box,
    setAttribute(name, value) { attributes.set(name, String(value)) }, getAttribute: (name) => attributes.get(name) ?? null, removeAttribute(name) { attributes.delete(name) },
    append(...nodes) { for (const one of nodes) { one.parent = node; node.children.push(one) } }, prepend(...nodes) { for (const one of nodes) { one.parent = node; node.children.unshift(one) } },
    remove() { if (node.parent) node.parent.children = node.parent.children.filter((one) => one !== node); node.parent = undefined },
    getBoundingClientRect: () => ({ ...node.box, right: node.box.left + node.box.width, bottom: node.box.top + node.box.height }),
    addEventListener(type, run) { listeners.set(type, run) }, removeEventListener(type) { listeners.delete(type) }, tells(type, event) { listeners.get(type)?.(event) }, listening: () => listeners.size,
    closest: () => null, animate(...args) { node.animations.push(args) },
  }
  return node
}
export const within = (node) => [node, ...node.children.flatMap(within)]
/** The numbers of each function of a transform, by its name. */
export const numbersOf = (transform) => Object.fromEntries([...(transform ?? '').matchAll(/(\w+)\(([^)]*)\)/g)].map(([, name, args]) => [name, args.split(/[ ,]+/).map(Number.parseFloat)]))

/** The chunks' parts as one kit, and the world they run in. */
function load(world) {
  const parts = []
  world.window.__ModuleLoader__ = { load: ({ factory }) => parts.push(factory()) }
  for (const chunk of CHUNKS) runInNewContext(readFileSync(UI.file(chunk), 'utf8'), world, { filename: chunk })
  return parts.reduce((kit, { part }) => ({ ...kit, ...part(kit) }), { FB })
}
/** The kit alone, for the places, which need no page. */
export const sceneKit = () => load({ window: { matchMedia: () => ({ matches: true }) }, document: {} })

/** A stage of `width` by `height` at (`left`, `top`) in its window. `nodes` are its bodies by kind and id. `sized: false`: its size is not told yet, as in the moment in which React has drawn it; `resize({})` tells it. */
export function createStagePage({ width = 960, height = 440, left = 0, top = 0, calm = false, sized = true, window: [innerWidth, innerHeight] = [width, height + 240] } = {}) {
  let now = FROM_MS
  let ids = 0
  let drawing = []
  let drawn = 0
  let asked = 0
  /** A window that was just hidden still draws the frame that was asked for before. */
  let late = false
  const timers = new Map()
  const listeners = { window: new Map(), document: new Map(), query: new Set() }
  const on = (map) => ({ addEventListener(type, run) { map.set(type, run) }, removeEventListener(type, run) { if (map.get(type) === run) map.delete(type) } })
  const query = { get matches() { return calm }, addEventListener(_type, run) { listeners.query.add(run) }, removeEventListener(_type, run) { listeners.query.delete(run) } }
  const body = element('body')
  const document = { body, hidden: false, activeElement: null, createElement: (tag) => element(tag), createElementNS: (_space, tag) => element(tag), ...on(listeners.document) }
  const observers = new Set()
  const window = { innerWidth, innerHeight, matchMedia: () => query, ...on(listeners.window) }
  const world = {
    window, document, performance: { now: () => now }, requestAnimationFrame: (draw) => { asked += 1; drawing.push(draw) },
    setTimeout: (run, ms = 0) => { timers.set(++ids, { run, at: now + ms }); return ids }, clearTimeout: (id) => timers.delete(id),
    ResizeObserver: class { constructor(run) { this.run = run; observers.add(this) } observe() { this.on = true } unobserve() { this.on = false } disconnect() { observers.delete(this) } },
  }
  const kit = load(world)
  const stage = kit.createStage()
  const [scene, sea] = [element('section'), element('div', { left, top, width, height })]
  stage.scene(scene)
  stage.sea(sea)
  const nodes = new Map()
  const [svg] = sea.children
  const [tail, kid, fish, sign] = svg.children
  const page = {
    kit, stage, scene, sea, svg, tail, kid, fish, sign, nodes, element, document, body,
    now: () => now, drawn: () => drawn, asked: () => asked, asleep: () => drawing.length === 0, waiting: () => timers.size,
    listening: () => listeners.document.size + listeners.window.size + listeners.query.size + scene.listening() + [...observers].filter(({ on: watches }) => watches).length,
    node(kind, id) { const key = `${kind}:${id}`; if (!nodes.has(key)) { const node = element('button'); nodes.set(key, node); stage.node(kind, id)(node) } return nodes.get(key) },
    /** Shows a scene, with a body for each agent and model in it, as the guide draws them. */
    show(at) {
      for (const id of new Set([...at.known ?? [], ...at.found ?? []])) page.node('tile', id)
      for (const id of at.joined ?? []) page.node('copy', id)
      for (const id of at.pellets ?? []) page.node('pellet', id)
      stage.show(at)
      return page
    },
    /** Where a body is and how it looks now. */
    at(kind, id) { const { style } = page.node(kind, id); const { translate: [x, y], rotate: [turn], scale: [k] } = numbersOf(style.transform); return { x, y, k, turn, o: Number(style.opacity) } },
    swims(node = fish) { const { translate: [x, y], rotate: [turn], scale: [k] } = numbersOf(node.getAttribute('transform').replace(/ translate\([^)]*\)$/, '')); return { x, y, k, turn: turn - 45, o: Number(node.style.opacity) } },
    resize(next) { Object.assign(sea.box, next); for (const one of observers) if (one.on) one.run() },
    point(x, y) { scene.tells('pointermove', { clientX: x, clientY: y }) }, unpoint() { scene.tells('pointerleave') },
    calm(value) { calm = value; for (const run of [...listeners.query]) run({ matches: value }) },
    /** The page is scrolled by `px`. */
    scroll(px) { sea.box.top -= px; listeners.document.get('scroll')?.() },
    tellWindow(type) { listeners.window.get(type)?.() },
    hide(value) { document.hidden = value; late = value; listeners.document.get('visibilitychange')?.() },
    /** `ms` go by: the timers that are due, each at its time, and a frame, when one is asked for. */
    pass(ms) {
      for (const end = now + ms; now + FRAME_MS <= end;) {
        const next = now + FRAME_MS
        for (;;) {
          const due = [...timers].filter(([, timer]) => timer.at <= next).sort(([, a], [, b]) => a.at - b.at)[0]
          if (!due) break
          timers.delete(due[0])
          now = Math.max(now, due[1].at)
          due[1].run()
        }
        now = next
        if (document.hidden && !late) continue
        late = false
        const draws = drawing
        drawing = []
        for (const draw of draws) { drawn += 1; draw(now) }
      }
      return page
    },
  }
  if (sized) page.resize({})
  return page
}
