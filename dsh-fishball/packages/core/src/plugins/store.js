/**
 * The one plugin request there can be, kept so that a restart neither loses the owner's card nor forgets an install that was running.
 */
import { PLUGINS } from './constants.js'

const { store: STORE, state: STATE, kind: KIND } = PLUGINS
const isText = (value) => typeof value === 'string' && value !== ''
const requestSchema = Object.freeze({
  parse(value) {
    const known = isText(value?.id) && Object.values(STATE).includes(value.state) && Object.values(KIND).includes(value.kind)
    // Every state after the search names the exact package.
    if (!known || (value.state !== STATE.finding && !(isText(value.name) && isText(value.version)))) throw new TypeError(STORE.malformed)
    return value
  },
})

/**
 * @param ctx - a Cordis context with `ctx.storage.domain`
 * @param storageDomain - `{defineDomain, domainTable}` from `@deepseek-ai/dsh-storage-domain`
 * @returns {Promise<{read(): object|undefined, write(request: object): Promise<void>, clear(): Promise<void>, close(): Promise<void>}>}
 */
export async function openPluginRequest(ctx, { defineDomain, domainTable }) {
  const domain = await ctx.storage.domain.open(defineDomain({
    name: STORE.domain, version: STORE.version, tables: { [STORE.table]: domainTable(requestSchema) },
  }))
  const table = domain.table(STORE.table)
  return Object.freeze({
    read: () => table.get(STORE.key),
    write: (request) => table.put(STORE.key, request),
    clear: () => table.delete(STORE.key),
    close: () => domain.close(),
  })
}
