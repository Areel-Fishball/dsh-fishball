/** The agents as models of DSH: what the lists show, and where a request goes. */
import { CONNECT, NTR, OWN_AGENTS, PROVIDER_NAME, TEXT } from './constants.js'
import { splitModel } from './ntr.js'
import { textOf } from './prompt.js'
import { failed } from './sessions.js'

/**
 * @param deps.ntr - ntr.js, `deps.sessions` - sessions.js
 * @param {() => string} deps.language
 * @param deps.llm - DSH's model service: what it knows of a model through DSH-NTR
 * @param deps.oneShot - DSH-NTR's `ntrLlm`: one answer without tools
 */
export function createAdapter({ ntr, sessions, language, llm, oneShot, askMs = OWN_AGENTS.askMs }) {
  const { provider } = OWN_AGENTS
  /** Agents asked for their models in this process: one that does not answer is listed by its name alone. */
  const asked = new Map()
  const failedToTell = new Set()

  /** What DSH-NTR knows of the agent's models and efforts once it was asked for them in this process, or after `waitMs`; `afresh`: asked again where it failed. */
  async function told(id, waitMs, afresh = false) {
    if (!asked.has(id) || (afresh && failedToTell.has(id))) {
      failedToTell.delete(id)
      asked.set(id, ntr.ask(id).catch(() => { failedToTell.add(id) }))
    }
    let timer
    await Promise.race([asked.get(id), new Promise((resolve) => { timer = setTimeout(resolve, waitMs) })])
    clearTimeout(timer)
    return ntr.catalog(id)
  }
  async function variantsOf(id) {
    const { variants } = await ntr.catalog(id)
    return variants.length > 0 ? variants : (await told(id, askMs)).variants
  }

  async function listModels() {
    const lists = await Promise.all((await ntr.agents()).map(async ({ id, title }) => {
      const variants = await variantsOf(id)
      // It may have told only now that it takes no tools.
      if (await ntr.refusal(id) !== undefined) return []
      return [{ provider, id, name: title }, ...variants.map((variant) => ({ provider, id: variant.id, name: `${title} · ${variant.name}` }))]
    }))
    return lists.flat()
  }

  async function resolveModel(_provider, model) {
    const { agent } = splitModel(model)
    const refusal = await ntr.refusal(agent)
    if (refusal !== undefined) throw new Error(refusal)
    let { name, reasoning } = await llm.resolveModelInfo(NTR.provider, model)
    // DSH refuses a chosen effort that is not among these, so an agent that has told nothing yet tells first: the owner may have chosen one before.
    if (reasoning === undefined && !(await ntr.catalog(agent)).probed) {
      await told(agent, NTR.reportMs, true);
      ({ name, reasoning } = await llm.resolveModelInfo(NTR.provider, model))
    }
    const images = (await ntr.all()).find(({ id }) => id === agent)?.agentCapabilities?.promptCapabilities?.image
    return {
      provider, id: model, name, context: { contextWindow: OWN_AGENTS.contextWindow }, systemPromptUpdate: 'in-history',
      inputModalities: images === false ? ['text'] : ['text', 'image'], ...(reasoning === undefined ? {} : { reasoning }),
    }
  }

  /**
   * One answer with no conversation of ours: DSH's summary of one, the guide's test message (../model/test.js) or the board's next steps. The agent gives it in a
   * session of its own, without tools. Its program may run since before the owner signed in, so one that says it is not signed in starts
   * anew and is asked once more.
   */
  async function * once({ model, system, messages, purpose, signal }) {
    const { agent, choice } = splitModel(model)
    const part = (isSystem) => messages.filter(({ role }) => (role === 'system') === isSystem)
    const request = {
      agentId: agent, ...(choice === undefined ? {} : { model: choice }), signal,
      system: [...(system === undefined ? [] : [system]), ...part(true).map(({ content }) => textOf(content))].join('\n\n'),
      content: [{ type: 'text', text: part(false).map(({ role, content }) => `${role}: ${textOf(content)}`).join('\n\n') }],
    }
    let text = ''
    yield { type: 'block-start', index: 0, blockType: 'text' }
    for (let anew = false; ; anew = true) {
      let end
      for await (const chunk of oneShot.stream(request)) {
        if (chunk.type === 'text-delta') {
          if (NTR.nothing.test(chunk.text)) continue
          text += chunk.text
          yield { type: 'text-delta', index: 0, text: chunk.text }
        } else if (chunk.type === 'finish') {
          end = chunk
          break
        }
      }
      if (end === undefined) return
      const message = end.reason.failure?.message
      const signedOut = end.reason.kind === 'error' && CONNECT.signedOut.test(message)
      if (signedOut && !anew && text === '' && await ntr.add({ id: agent }).then(() => true, () => false)) continue
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      // Only now that its program runs may DSH-NTR know that it takes no tools; a conversation would be refused.
      const refusal = end.reason.kind === 'stop' && purpose === undefined ? await ntr.refusal(agent) : undefined
      if (refusal !== undefined) yield failed(refusal, 'MODEL_UNSUPPORTED')
      else if (end.reason.kind === 'stop' && text.trim() === '') yield failed(TEXT.empty[language()], OWN_AGENTS.emptyTurn)
      else yield end.reason.kind === 'stop' ? end : { type: 'finish', reason: { kind: end.reason.kind, failure: { message: message ?? TEXT.stopped, code: signedOut ? 'AUTH' : end.reason.kind } } }
      return
    }
  }

  async function * stream(options) {
    const single = options.sessionId === undefined && options.purpose === undefined && options.tools === undefined
    if (single || options.purpose === 'compaction') yield * once(options)
    else if (options.purpose !== undefined || options.sessionId === undefined) yield failed(TEXT.purpose, 'unsupported_purpose')
    else yield * sessions.turn(options)
  }

  return {
    providerInfo: () => ({ id: provider, name: PROVIDER_NAME[language()] }),
    providerRetryPolicy: () => undefined,
    imageRequestPricing: () => undefined,
    imageRequestTarget: (_provider, _model, { width, height, bytes }) => ({ width, height, maxImageBytes: bytes, imageTargetBytes: bytes }),
    listModels, resolveModel, stream,
    async prepareCall(name, model) { return { model: await resolveModel(name, model), stream } },
  }
}
