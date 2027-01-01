/**
 * The look of every page comes from shared variables and shared classes (.agents/skills/ui-development/SKILL.md, "Look"). This check
 * reads the CSS that the client code carries as text and says what breaks that, with the way to mend it.
 *
 * `node scripts/ui-style.mjs` checks; `--update` lowers the counts of `ui-style.json` after a clean-up. What stood before the check
 * existed is counted there by file and rule: a count may only fall, so new code is clean and old code gets cleaner.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CONFIG = join(ROOT, 'scripts', 'ui-style.json')
const ENCODING = 'utf8'

export const RULE = Object.freeze({ color: 'raw-color', size: 'raw-size', edge: 'border-on-fill', motion: 'no-transition', own: 'own-style', repeat: 'repeated-style' })
const MEND = Object.freeze({
  [RULE.color]: 'Use a colour variable, for example var(--dsw-alias-label-secondary). If none fits, add one where the variables are defined, never here.',
  [RULE.size]: 'Use a variable: var(--dsw-font-*) for text, var(--dsw-radius-*) for corners, a spacing variable for margin, padding and gap. If none fits, add one where the variables are defined, never here.',
  [RULE.edge]: 'An area with a background has no border. Take the border away, or the background.',
  [RULE.motion]: 'What appears or disappears does so with a transition. Use the shared show/hide class, or give this class a transition.',
  [RULE.own]: 'No style for one element: no #id selector and no inline style with fixed values. Use a shared class.',
  [RULE.repeat]: 'The same declarations stand in another rule already. Use that class instead of a copy.',
})

const SIZED = /^(font|font-size|border-radius|margin|padding|gap|row-gap|column-gap|(margin|padding)-[a-z-]+|border-[a-z-]+-radius)$/
const COLOUR = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab|lab|lch)\(/i
const LENGTH = /(?<![\w.-])-?(\d*\.)?\d+(px|r?em|pt)\b/g
const DECLARATION = /^\s*(-{0,2}[a-z][a-z0-9-]*)\s*:\s*([\s\S]+)$/
const BLOCK = /([^{};`]*)\{([^{}]*)\}/g
const INLINE = /style(?:=\{|:\s*)\{([^{}]*)\}/g
const HIDES = /^(display:none|visibility:hidden|opacity:0)$/
const STATE = /\[|:not\(|:has\(/
const MOVES = /^(transition|animation)/
const FILLED = /^(?!none$|transparent$|inherit$|unset$|initial$)/
const EDGED = /^(?!0$|none$|0 |inherit$|unset$)/
const LEAST_REPEATED = 3

/** A value without what is taken from variables. */
const withoutVariables = (value) => {
  let left = value
  for (let before; before !== left;) { before = left; left = left.replace(/var\([^()]*\)/g, '') }
  return left
}
const isZero = (length) => Number.parseFloat(length) === 0

/** `[[name, value]]` of a rule's body, or undefined when the braces hold no CSS. */
function declarationsIn(body) {
  const parts = body.replace(/\/\*[\s\S]*?\*\//g, '').split(';').filter((part) => part.trim() !== '').map((part) => DECLARATION.exec(part))
  if (parts.length === 0 || parts.includes(null)) return undefined
  const found = parts.map(([, name, value]) => [name, value.trim().replace(/\s+/g, ' ').replace(/\s*!important$/, '')])
  // An object literal reads like one declaration whose value is quoted or holds a comma and a colon.
  return found.some(([, value]) => /^['"`]/.test(value) || /,\s*[\w'"]+\s*:/.test(value)) ? undefined : found
}

/** @returns `[{rule, line, text}]` of one file's text; `seen` holds the bodies of the files before it. */
export function problemsIn(text, seen = new Map()) {
  const problems = []
  const lineAt = (index) => text.slice(0, index).split('\n').length
  const blocks = []
  for (const match of text.matchAll(BLOCK)) {
    const declarations = declarationsIn(match[2])
    if (declarations !== undefined) blocks.push({ selector: match[1].trim().split('\n').at(-1).trim(), declarations, line: lineAt(match.index + match[1].length) })
  }
  const moving = blocks.filter(({ declarations }) => declarations.some(([name]) => MOVES.test(name))).map(({ selector }) => selector)
  for (const { selector, declarations, line } of blocks) {
    const add = (rule, told) => problems.push({ rule, line, text: `${selector} { ${told} }` })
    for (const [name, value] of declarations) {
      if (name.startsWith('--')) continue
      const own = withoutVariables(value)
      if (COLOUR.test(own)) add(RULE.color, `${name}: ${value}`)
      if (SIZED.test(name) && [...own.matchAll(LENGTH)].some(([length]) => !isZero(length))) add(RULE.size, `${name}: ${value}`)
    }
    const valueOf = (pattern) => declarations.find(([name]) => pattern.test(name))?.[1]
    const edge = valueOf(/^border$/)
    const fill = valueOf(/^background(-color)?$/)
    if (edge !== undefined && fill !== undefined && EDGED.test(edge) && FILLED.test(fill)) add(RULE.edge, `border: ${edge}; background: ${fill}`)
    const hides = declarations.find(([name, value]) => HIDES.test(`${name}:${value}`))
    const names = selector.match(/\.[\w$-]+|\$\{[^}]*/g) ?? []
    if (hides && STATE.test(selector) && !moving.some((other) => other === selector || names.some((name) => other.includes(name)))) add(RULE.motion, hides.join(': '))
    if (/(^|[\s,>+~])#[a-z]/i.test(selector)) add(RULE.own, declarations[0].join(': '))
    if (declarations.length >= LEAST_REPEATED) {
      const body = declarations.map((one) => one.join(':')).toSorted().join(';')
      if (seen.has(body)) add(RULE.repeat, `as ${seen.get(body)}`)
      else seen.set(body, selector)
    }
  }
  for (const match of text.matchAll(INLINE)) if (/:\s*(-?\d*[1-9]|['"`][^'"`]*\d(px|r?em)|['"`]#)/.test(match[1])) problems.push({ rule: RULE.own, line: lineAt(match.index), text: match[0].slice(0, 120) })
  return problems
}

const filesOf = ({ files, except }) => execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: ENCODING }).split('\n')
  .filter((file) => new RegExp(files).test(file) && !new RegExp(except).test(file)).toSorted()

/** @returns `{told, known}`: what is wrong in words, and the counts as they are now */
export function check(config = JSON.parse(readFileSync(CONFIG, ENCODING)), read = (file) => readFileSync(join(ROOT, file), ENCODING), files = filesOf(config)) {
  const seen = new Map()
  const known = {}
  const told = []
  for (const file of files) {
    const found = Map.groupBy(problemsIn(read(file), seen), ({ rule }) => rule)
    for (const rule of Object.values(RULE)) {
      const problems = found.get(rule) ?? []
      const before = config.known[file]?.[rule] ?? 0
      if (problems.length > 0) (known[file] ??= {})[rule] = problems.length
      if (problems.length > before) told.push([`${file}: ${rule}: ${problems.length}, at most ${before}. ${MEND[rule]}`, ...problems.map(({ line, text }) => `  ${file}:${line}  ${text}`)].join('\n'))
      if (problems.length < before) told.push(`${file}: ${rule}: only ${problems.length} left of ${before}. Run \`node scripts/ui-style.mjs --update\` and commit scripts/ui-style.json.`)
    }
  }
  for (const file of Object.keys(config.known)) if (!files.includes(file)) told.push(`${file} is gone. Run \`node scripts/ui-style.mjs --update\` and commit scripts/ui-style.json.`)
  return { told, known }
}

/** The counts after a clean-up: none is higher than before. */
export const lowered = (before, now) => Object.fromEntries(Object.entries(now).map(([file, rules]) =>
  [file, Object.fromEntries(Object.entries(rules).map(([rule, count]) => [rule, Math.min(count, before[file]?.[rule] ?? 0)]).filter(([, count]) => count > 0))]).filter(([, rules]) => Object.keys(rules).length > 0))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = JSON.parse(readFileSync(CONFIG, ENCODING))
  if (process.argv.includes('--update')) {
    config.known = lowered(config.known, check(config).known)
    writeFileSync(CONFIG, `${JSON.stringify(config, null, 2)}\n`)
  }
  const { told } = check(config)
  if (told.length > 0) {
    console.error(told.join('\n'))
    process.exitCode = 1
  }
}
