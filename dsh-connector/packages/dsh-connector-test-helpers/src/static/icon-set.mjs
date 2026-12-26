/**
 * The connector's icon as the ICON-SET rows check it: a paper plug on an ink tile, drawn for this package. The values
 * restate the approved drawing, never read from an implementation, and the SVG reader the rows share is here too.
 *
 * Users: integration/package-icons (manifest, asset, DSH's manifest reader), the package's tests/marks (the managed-row
 * mark) and tests/oauth-web (the approval page's inline icon).
 */
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { versionsDir } from '../config.mjs'
import { PRODUCT } from './constants.mjs'

/** The plug's paths, in drawing order: its prongs, its body and its cord. */
export const PLUG = Object.freeze({
  paths: Object.freeze(['M9.5 4v4.5M14.5 4v4.5', 'M6.5 8.5h11V11a5.5 5.5 0 0 1-11 0z', 'M12 16.5V20']),
  stroke: 2, cap: 'round', join: 'round',
})

/** The icon: the tile, then the plug's group. */
export const ICON = Object.freeze({
  viewBox: '0 0 24 24',
  tile: Object.freeze({ tag: 'rect', width: 24, height: 24, rx: 5, fill: '#101010' }),
  glyph: Object.freeze({ tag: 'g', stroke: '#F2F2EE', 'stroke-width': PLUG.stroke, 'stroke-linecap': PLUG.cap, 'stroke-linejoin': PLUG.join }),
})
/** The top-level drawing elements in order. */
export const ICON_ORDER = Object.freeze(['tile', 'glyph'])
/** The numeric attributes compared as numbers (so `5` and `5.0` are one value). */
export const NUMERIC = Object.freeze(['width', 'height', 'rx', 'stroke-width'])

/** The product package and the icon it declares. */
export const CONNECTOR_ICON = Object.freeze({ name: PRODUCT.connector.name, icon: './assets/connector-icon.svg', file: path.join(PRODUCT.connector.dir, 'assets', 'connector-icon.svg') })

// --------------------------------------------------------------------------------------------- the reader

const SAXES = 'saxes'
/** saxes, the XML parser the installed SDK ships (no XML parser is installed in this checkout). */
const saxesOf = (sdk) => createRequire(path.join(versionsDir, sdk, 'package.json'))(SAXES)

/**
 * Parse `text` as well-formed XML (throws on any error, e.g. an unterminated comment) into
 * `{tag, attrs, children}` elements; text and comments are dropped.
 */
export function parseXml(sdk, text) {
  const { SaxesParser } = saxesOf(sdk)
  const parser = new SaxesParser()
  const root = { tag: null, attrs: {}, children: [] }
  const stack = [root]
  let failure = null
  parser.on('error', (e) => { failure ??= e })
  parser.on('opentag', (node) => {
    const el = { tag: node.name, attrs: { ...node.attributes }, children: [] }
    stack.at(-1).children.push(el)
    stack.push(el)
  })
  parser.on('closetag', () => { stack.pop() })
  parser.write(text).close()
  if (failure) throw failure
  if (root.children.length !== 1) throw new Error('not one root element: ' + root.children.length)
  return root.children[0]
}

export const readIcon = (sdk, entry) => parseXml(sdk, fs.readFileSync(entry.file, 'utf8'))

/** Every element under `el`, depth first, `el` included. */
export const walk = (el) => [el, ...el.children.flatMap(walk)]

/** The differences between element `el` and the expected shape `want` (`tag` plus attributes). */
export function shapeMismatch(el, want, what) {
  const out = []
  if (el?.tag !== want.tag) return [`${what}: <${el?.tag}> where <${want.tag}> was expected`]
  for (const [k, v] of Object.entries(want)) {
    if (k === 'tag') continue
    const got = el.attrs[k]
    const same = NUMERIC.includes(k) ? Number(got) === v : got === v
    if (!same) out.push(`${what}: ${k}=${JSON.stringify(got)}, want ${JSON.stringify(v)}`)
  }
  return out
}

/** The differences between one icon's drawing and the approved one: order, shapes, the plug's paths, nothing else. */
export function iconMismatch(svg) {
  const drawn = svg.children
  const out = drawn.length === ICON_ORDER.length ? [] : [`${drawn.length} top-level elements (${drawn.map((e) => e.tag).join(', ')}), want ${ICON_ORDER.length}`]
  ICON_ORDER.forEach((key, i) => out.push(...shapeMismatch(drawn[i], ICON[key], key)))
  if (JSON.stringify(glyphPaths(svg)) !== JSON.stringify(PLUG.paths)) out.push('the glyph is not the plug: ' + JSON.stringify(glyphPaths(svg)))
  return out
}

/** The glyph group's path data, in order. */
export const glyphPaths = (svg) => (svg.children.find((e) => e.tag === ICON.glyph.tag)?.children ?? []).filter((e) => e.tag === 'path').map((e) => e.attrs.d)
