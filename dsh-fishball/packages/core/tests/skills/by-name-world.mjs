/**
 * Child side of ../standard-skills-by-name-system.test.mjs: on the ops of the world with the real core and task board
 * (../project/owner-answer/world.mjs) it keeps every model request's messages whole, one by one with their source, registers a
 * skill for every session of the DSH, and reads the look the owner's settings and the board give main.
 */
import { CORE_WORLD } from '../support/core-world-names.mjs'
import { ops as boardOps } from '../project/owner-answer/world.mjs'

export { prepare, ready } from '../project/owner-answer/world.mjs'

const textOf = (content) => (Array.isArray(content) ? content.map((block) => block?.text ?? '').join('\n') : String(content ?? ''))

export function ops(input) {
  const { ctx, model, world } = input
  const base = boardOps(input)
  const requests = []
  const respond = model.respond.bind(model)
  model.respond = (options) => {
    requests.push({
      sessionId: options.sessionId ?? null, system: options.system ?? '', tools: (options.tools ?? []).map(({ name }) => name),
      messages: (options.messages ?? []).map(({ role, source, content }) => ({ role, source: source?.kind ?? null, name: source?.name ?? null, text: textOf(content) })),
    })
    return respond(options)
  }
  const mainIcon = () => ctx.get(CORE_WORLD.services.instance).mainIcon
  return {
    ...base,
    nameRequests: ({ sessionId, from = 0 }) => requests.slice(from).filter((request) => request.sessionId === sessionId),
    nameMark: () => requests.length,
    /** A skill of the whole DSH, as a plugin registers one. */
    nameRegister({ name, description, content }) { ctx.skills.register({ name, description, content, source: name }); return true },
    /** Whether the session's own scope knows the skill (so one that is not delivered is held back, not unknown). */
    async nameKnown({ sessionId, name }) { return await ctx.skills.get(name, { scope: await world.agentOf(sessionId) }) !== undefined },
    /** The user messages in the session's log, as DSH keeps them. */
    async nameLogged({ sessionId }) {
      return (await world.logEvents(sessionId)).filter((event) => event.type === 'user/message').map(({ data }) => ({ source: data.source?.kind ?? null, content: data.content }))
    },
    nameChoice: () => mainIcon().choice(),
  }
}
