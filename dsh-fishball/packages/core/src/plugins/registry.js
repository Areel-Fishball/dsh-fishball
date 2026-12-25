/**
 * What the search for a plugin reads of npm: the packages marked as DSH plugins that match some words, and one package's facts and
 * README. It reads the registries DSH's plugin manager would install from, in its order, so a user behind a mirror searches that
 * mirror. Reading only: the version the owner is asked about comes from DSH's own inspection (installs.js), never from here.
 */
import { PLUGINS } from './constants.js'

const N = PLUGINS.npm
const TEXT = Object.freeze({
  status: (status) => `the registry answered ${status}`, tooLarge: 'the registry answered more than is read here',
  unusable: 'the registry gave no usable answer', none: 'no registry could be read',
})

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const string = (value) => (typeof value === 'string' ? value : '')
const short = (value) => [...string(value)].slice(0, N.descriptionChars).join('')

async function bodyOf(response) {
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > N.maxBytes) throw new Error(TEXT.tooLarge)
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/**
 * @param {{registries(): Promise<string[]>, fetch?: typeof fetch}} options `registries`: base URLs, the first asked first.
 * @returns {{search(query: string, signal?: AbortSignal): Promise<object[]>, read(name: string, signal?: AbortSignal): Promise<object|undefined>}}
 *   both reject with a plain reason when no registry could be read; `read` answers undefined for an unknown package.
 */
export function createPluginRegistry({ registries, fetch: get = fetch }) {
  /** The first registry's answer to `route` that is `usable`, or undefined when every one that answered says there is no such thing. */
  async function ask(route, signal, usable = isRecord) {
    let failure
    let missing = false
    for (const base of await registries()) {
      try {
        const timeout = AbortSignal.timeout(N.timeoutMs)
        const response = await get(new URL(route, base.endsWith('/') ? base : base + '/'), { signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]), headers: { accept: 'application/json' } })
        if (response.status === 404) { missing = true; await response.body?.cancel(); continue }
        if (!response.ok) throw new Error(TEXT.status(response.status))
        const body = await bodyOf(response)
        if (!usable(body)) throw new Error(TEXT.unusable)
        return body
      } catch (error) {
        if (signal?.aborted) throw error
        failure = error
      }
    }
    if (missing && failure === undefined) return undefined
    throw new Error(`${TEXT.none}: ${failure?.message ?? TEXT.unusable}`)
  }

  return Object.freeze({
    async search(query, signal) {
      const words = [...string(query)].slice(0, N.queryChars).join('').trim()
      const body = await ask(`-/v1/search?${new URLSearchParams({ text: `${N.keyword} ${words}`.trim(), size: String(N.results) })}`, signal, (answer) => Array.isArray(answer?.objects))
      if (body === undefined) throw new Error(TEXT.unusable)
      return body.objects.flatMap((item) => (isRecord(item?.package) && typeof item.package.name === 'string' ? [{
        name: item.package.name, version: string(item.package.version), description: short(item.package.description), updated: string(item.package.date),
        ...(Number.isFinite(item.downloads?.weekly) ? { weeklyDownloads: item.downloads.weekly } : {}),
      }] : []))
    },
    async read(name, signal) {
      const body = await ask(name.replace('/', '%2f'), signal)
      if (body === undefined) return undefined
      const version = string(body['dist-tags']?.latest)
      const manifest = isRecord(body.versions?.[version]) ? body.versions[version] : {}
      const readme = [...(string(body.readme) || string(manifest.readme))]
      return {
        name, version, description: short(manifest.description ?? body.description), updated: string(body.time?.[version]),
        isDshPlugin: manifest.dsh?.bundle !== undefined, ...(typeof manifest.engines?.dsh === 'string' ? { needsDsh: manifest.engines.dsh } : {}),
        ...(typeof manifest.deprecated === 'string' ? { deprecated: short(manifest.deprecated) } : {}),
        readme: readme.slice(0, N.readmeChars).join(''), ...(readme.length > N.readmeChars ? { readmeCut: true } : {}),
      }
    },
  })
}
