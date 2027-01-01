/**
 * The guide's real fish (client.guide-motion.js) without a browser: the guide's chunks up to it, loaded through `window.__ModuleLoader__`
 * into a document that only holds what is appended and written, on a clock, frames and a reduced-motion setting of the case's own. Nothing
 * is laid out: what a case reads is what the fish writes, its transforms and opacities.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { UI } from '../support/ui-page.mjs'
import { MOTION } from './constants.mjs'

/** A node that is on a page with no layout: `at` is the box it says it has. */
function element(tag, at = { left: 0, top: 0, width: 0, height: 0 }) {
  const attributes = new Map()
  return {
    tag, attributes, style: {}, className: '', children: [], offsetHeight: 0, animations: [],
    setAttribute(name, value) { attributes.set(name, String(value)) },
    removeAttribute(name) { attributes.delete(name) },
    append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node) } },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this); this.parent = undefined },
    getBoundingClientRect: () => ({ ...at, right: at.left + at.width, bottom: at.top + at.height }),
    closest: () => null,
    animate(...args) { this.animations.push(args) },
  }
}
export const within = (node) => [node, ...node.children.flatMap(within)]

/** A transform as [name, numbers] in its order. */
const functionsOf = (transform) => [...(transform ?? '').matchAll(/([\w]+)\(([^)]*)\)/g)].map(([, name, args]) => [name, args.split(',').map(Number.parseFloat)])
const valueOf = (transform, name) => functionsOf(transform).find(([one]) => one === name)?.[1]
/** Whether a transform has a part that leaves the plane of the screen. */
export const isDeep = (transform) => functionsOf(transform).some(([name]) => /3d$|[XYZ]$|^perspective$/.test(name) && !/^(?:translate|scale|skew)[XY]$/.test(name))

/** The fish at rest in `at`, `size` px large. `frames` gets one entry for each frame that it draws. */
export function createFish({ at = MOTION.at, size = MOTION.size, calm = false } = {}) {
  let now = MOTION.fromMs
  let ids = 0
  let drawing = []
  const timers = new Map()
  const listeners = new Set()
  const body = element('body')
  const window = { innerWidth: MOTION.window.width, innerHeight: MOTION.window.height, matchMedia(query) {
    assert.equal(query, MOTION.calm)
    return { get matches() { return calm }, addEventListener(_type, run) { listeners.add(run) }, removeEventListener(_type, run) { listeners.delete(run) } }
  }, addEventListener() {}, removeEventListener() {} }
  const document = { body, createElement: (tag) => element(tag), createElementNS: (_space, tag) => element(tag) }
  const parts = []
  window.__ModuleLoader__ = { load: ({ factory }) => parts.push(factory()) }
  const world = {
    window, document, performance: { now: () => now }, requestAnimationFrame: (draw) => drawing.push(draw),
    setTimeout: (run, ms = 0) => { timers.set(++ids, { run, at: now + ms }); return ids }, clearTimeout: (id) => timers.delete(id),
  }
  for (const chunk of MOTION.chunks) runInNewContext(readFileSync(UI.file(chunk), 'utf8'), world, { filename: chunk })
  const kit = parts.reduce((all, { part, ...rest }) => ({ ...all, ...rest, ...part?.({ ...all, ...rest }) }), {})

  const fish = kit.createFish()
  const [layer] = body.children
  const C = kit.GUIDE_CSS
  const [drawn] = layer.children.filter(({ className }) => className === C.fish)
  const frames = []
  /** What the fish and the start of its light have in this frame. */
  function look() {
    const { transform } = drawn.style
    const [x, y] = valueOf(transform, 'translate')
    // The ribbon is widest where it starts.
    const [light] = layer.children.filter(({ className }) => className === C.tail).sort((a, b) => valueOf(b.style.transform, 'scale')[1] - valueOf(a.style.transform, 'scale')[1])
    const start = valueOf(light.style.transform, 'translate')
    return { at: now, transform, functions: functionsOf(transform), x, y, size: valueOf(transform, 'scale')[0], yaw: valueOf(transform, 'rotateY')?.[0], deep: within(layer).filter(({ style }) => isDeep(style.transform)), light: [start[0] - x, start[1] - y] }
  }
  /** `ms` go by: the timers that are due, each at its time, and a frame every `MOTION.frameMs`, when one is asked for. */
  function pass(ms) {
    const from = frames.length
    for (const end = now + ms; now + MOTION.frameMs <= end;) {
      const next = now + MOTION.frameMs
      for (;;) {
        const due = [...timers].filter(([, timer]) => timer.at <= next).sort(([, a], [, b]) => a.at - b.at)[0]
        if (!due) break
        timers.delete(due[0])
        now = Math.max(now, due[1].at)
        due[1].run()
      }
      now = next
      const draws = drawing
      drawing = []
      for (const draw of draws) draw(now)
      if (draws.length > 0) frames.push(look())
    }
    return frames.slice(from)
  }
  fish.appear({ x: at[0], y: at[1], size })
  const page = { fish, layer, drawn, frames, pass, look, element, now: () => now, asleep: () => drawing.length === 0, onPage: () => body.children.includes(layer), calm(value) { calm = value; for (const run of [...listeners]) run({ matches: value }) } }
  pass(MOTION.restMs)
  assert.ok(page.asleep(), 'the fish at rest still draws')
  return page
}
