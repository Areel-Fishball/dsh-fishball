/**
 * What an agent asks leave for while it runs a Fishball session. Fishball's own tools pass, because DSH judges each call itself; anything
 * else is a tool of the agent's own that its owner has not allowed there, and is refused at once. Nobody is asked.
 */
import { NTR, PERMISSION } from './constants.js'

/** Whether a name is one of the session's Fishball tools and nothing more: the whole name has to match. */
const isFishballs = (name, tools) => typeof name === 'string' && tools.includes(PERMISSION.tool.exec(name)?.[1])

/** @param running - `() => Map<conversation id, tool names[]>` of the conversations whose turn runs */
export function watchPermissions({ ntr, running, logger, everyMs = PERMISSION.everyMs }) {
  let timer
  /** ACP lets a request leave out what the agent said when it announced the call, its title too. */
  async function namesOf({ sessionId, toolName, toolCall }) {
    return [toolName, toolCall?.title ?? (toolCall?.toolCallId && await ntr.announced(sessionId, toolCall.toolCallId))]
  }
  async function look() {
    const conversations = running()
    if (conversations.size === 0) return
    const { permissions, elicitations } = await ntr.pending()
    await Promise.all([
      ...permissions.filter(({ dshSessionId }) => conversations.has(dshSessionId)).map(async (request) => {
        const tools = conversations.get(request.dshSessionId)
        const allowed = request.askKind !== NTR.question && (await namesOf(request)).some((name) => isFishballs(name, tools))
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
