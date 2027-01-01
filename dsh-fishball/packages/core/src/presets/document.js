/**
 * A preset as its file: front matter and Markdown, in the form of DSH's own SKILL.md, so that the installed SDK's reader decides what a file
 * says (its standalone parser is not exported, SK-SEAM E9). The program writes the front matter.
 */
import path from 'node:path'
import { FileSystemSkillProvider } from '@deepseek-ai/dsh-skill-filesystem'
import { FS_SERVICE, FS_TYPE, UNVERSIONED } from '../skills/confined-reader.js'

const DIRECTORY = path.join(path.sep, 'skill')
const FILE = path.join(DIRECTORY, 'SKILL.md')
const TARGET = Object.freeze({ targetKey: FILE, displayPath: FILE })
/** What the reader takes of a candidate is its locator; it replaces the rest with what it parses. */
const CANDIDATE = Object.freeze({
  name: '', description: '', invocation: Object.freeze({}), source: 'custom', rank: 0, locator: Object.freeze({ path: FILE, directory: DIRECTORY }),
})
const READER = Object.freeze({ includeDefaultRoots: false, customSkillDirs: Object.freeze([]), watch: false })
const nothing = () => {}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const textOr = (value, otherwise) => (typeof value === 'string' && value.trim() !== '' ? value : otherwise)

/** What a preset says beside its text, each left out when it is not given. `removed`: taken away, and kept only for the Projects that were started with it. */
const EXTRA = Object.freeze({ quote: 'string', agent: 'string', model: 'string', effort: 'string', removed: 'boolean' })
const extras = (values) => Object.fromEntries(Object.entries(EXTRA).filter(([key, type]) => typeof values[key] === type && values[key] !== '' && values[key] !== false).map(([key]) => [key, values[key]]))

/** `{title, when, body, updatedAt, ...EXTRA}` of `document`, or undefined when it cannot be read as `name`. */
export async function parseDocument(name, document) {
  const fs = {
    resolve: async () => TARGET, processPath: () => FILE, readText: async () => document,
    stat: async () => ({ type: FS_TYPE.file, version: UNVERSIONED, size: Buffer.byteLength(document) }),
  }
  const ctx = { inject: nothing, get: (service) => (service === FS_SERVICE ? fs : undefined), logger: { warn: nothing, info: nothing, debug: nothing } }
  const lifetime = new AbortController()
  const provider = new FileSystemSkillProvider(ctx, { signal: lifetime.signal, invalidate: nothing }, READER)
  let parsed
  try { parsed = await provider.get({ ...CANDIDATE, provider: provider.name }, {}) } finally {
    lifetime.abort()
    await provider.dispose()
  }
  if (parsed?.name !== name) return undefined
  const metadata = isRecord(parsed.metadata) ? parsed.metadata : {}
  return {
    title: textOr(metadata.title, name), when: parsed.description, body: parsed.content, updatedAt: textOr(metadata.updatedAt, null), ...extras(metadata),
  }
}

/** Every value is written as JSON, which YAML reads as the same value: nothing in it can end or add a line of the front matter. */
export function composeDocument({ name, title, when, body, updatedAt, ...rest }) {
  return ['---', ...Object.entries({ name, description: when, metadata: { title, updatedAt, ...extras(rest) } }).map(([key, value]) => `${key}: ${JSON.stringify(value)}`), '---', '', body, ''].join('\n')
}
