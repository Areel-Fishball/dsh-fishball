/** One record per session that a coding agent runs: which agent, the copy of its definition, and what it was told (`heard`: the last message of a turn that it ended). */
import { OWN_AGENTS } from './constants.js'

const isText = (value) => typeof value === 'string' && value !== ''
const schema = Object.freeze({
  parse(value) {
    const known = isText(value?.sessionId) && isText(value.agent) && isText(value.definition) && isText(value.agentSession)
      && (value.acpSession === undefined || isText(value.acpSession)) && (value.choice === undefined || isText(value.choice)) && (value.heard === undefined || isText(value.heard)) && (value.told === undefined || typeof value.told === 'object')
    if (!known) throw new TypeError('fishball own agents: not a session record')
    return value
  },
})

export async function openOwnAgentSessions(ctx, { defineDomain, domainTable }) {
  const { domain: name, version, table } = OWN_AGENTS.store
  const domain = await ctx.storage.domain.open(defineDomain({ name, version, tables: { [table]: domainTable(schema) } }))
  return { table: domain.table(table), close: () => domain.close() }
}
