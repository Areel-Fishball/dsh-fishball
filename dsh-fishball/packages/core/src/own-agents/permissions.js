/**
 * What an agent asks leave for while it runs a Fishball session. Fishball's own tools pass, because DSH judges each call itself; anything
 * else is a tool of the agent's own, which no Fishball session needs, and is refused at once. Nobody is asked.
 */
import { NTR, PERMISSION } from './constants.js'

/** Whether the request is for one of the session's Fishball tools and nothing more: the whole name has to match. */
function isFishballs({ toolName, toolCall }, tools) {
  return [toolName, toolCall?.title].some((name) => typeof name === 'string' && name.startsWith(PERMISSION.prefix) && tools.includes(name.slice(PERMISSION.prefix.length)))
}

/** @param running - `() => Map<conversation id, tool names[]>` of the conversations whose turn runs */
export function watchPermissions({ ntr, running, logger, everyMs = PERMISSION.everyMs }) {
  let timer
  async function look() {
    const conversations = running()
    if (conversations.size === 0) return
    const { permissions, elicitations } = await ntr.pending()
    await Promise.all([
      ...permissions.filter(({ dshSessionId }) => conversations.has(dshSessionId)).map((request) => {
        const allowed = request.askKind !== NTR.question && isFishballs(request, conversations.get(request.dshSessionId))
        const kinds = allowed ? [PERMISSION.allow] : PERMISSION.reject
        return ntr.answer(request.requestId, request.options.find(({ kind }) => kinds.includes(kind))?.optionId)
      }),
      ...elicitations.filter(({ dshSessionId }) => conversations.has(dshSessionId)).map(({ requestId }) => ntr.decline(requestId, PERMISSION.cancel)),
    ])
  }
  const next = () => {
    timer = setTimeout(() => { void look().catch((error) => logger.warn('a request of an agent was not answered: %s', error.message)).then(next) }, everyMs)
    timer.unref()
  }
  next()
  return () => clearTimeout(timer)
}
