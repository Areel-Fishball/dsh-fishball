/**
 * The test message of the first-run guide's model step (docs/design/first-run-guide.md): one short question to a model, through DSH's own
 * model service, as a conversation's request goes there. Every model takes the same way, one behind an API and an external agent alike.
 *
 * - The request belongs to no session and has no tools, so nothing is left of it in DSH.
 * - A model is asked once: what came out is kept while DSH runs, whoever asks for it. A changed provider or key makes it void, and a
 *   failed one is asked again only when the owner wants it.
 */
import { HTTP, jsonResponse, RouteRegistrationHelper } from '../http/routes.js'
import { selectionOf } from './selection.js'

export const MODEL_TEST = Object.freeze({
  /** The page's half is TEST in ui/client.guide-model.js. */
  route: '/api/fishball/model/test',
  /** The default model and the task sessions' one. */
  most: 2,
  question: 'Reply with OK.',
  /** An agent may first have to start: DSH-NTR gives that a minute. */
  limitMs: 90_000,
  state: Object.freeze({ testing: 'testing', ok: 'ok', failed: 'failed' }),
  /** What the page has a sentence for. */
  problem: Object.freeze({ signIn: 'sign-in', model: 'model', quota: 'quota', busy: 'busy', unreachable: 'unreachable', silent: 'silent', failed: 'failed' }),
  /** How a model answers that did answer; DSH's other ends are failures. */
  answered: Object.freeze(['stop', 'max-tokens']),
  event: Object.freeze({
    /** Another provider, address or key: what was found out, or is being found out, is of the old one. */
    provider: 'llm/adapters-updated', settings: 'settings/document-updated', key: 'credentials/reference-updated',
    /** A sign-in. A provider renews one in the middle of a request too, so it leaves a running test alone. */
    signIn: 'credentials/record-updated',
  }),
})
const { state: STATE, problem: PROBLEM } = MODEL_TEST

/** DSH's failure codes (dsh-llm LLM_FAILURE_CODES) with a sentence of their own. */
const PROBLEM_OF = Object.freeze({
  AUTH: PROBLEM.signIn, MISSING_CREDENTIAL: PROBLEM.signIn, INVALID_CREDENTIAL: PROBLEM.signIn, ACCOUNT_SIGN_IN_REQUIRED: PROBLEM.signIn, ACCOUNT_TOKEN_INVALID: PROBLEM.signIn,
  UNKNOWN_MODEL: PROBLEM.model, MODEL_UNSUPPORTED: PROBLEM.model, QUOTA: PROBLEM.quota, ACCOUNT_QUOTA: PROBLEM.quota, RATE_LIMIT: PROBLEM.busy,
  TRANSPORT: PROBLEM.unreachable, STREAM_CLOSED: PROBLEM.unreachable, TIMEOUT: PROBLEM.silent, EMPTY_RESPONSE: PROBLEM.silent,
})
const keyOf = ({ provider, model }) => JSON.stringify([provider, model])

/** @param {{llm: () => object, logger: {warn: Function}, limitMs?: number}} deps `llm`: DSH's model service, read on use */
export function createModelTest({ llm, logger, limitMs = MODEL_TEST.limitMs }) {
  /** What is known of each model, `{state, problem?, stop}`. */
  const tests = new Map()

  /** Why the model did not answer, or undefined when it did. */
  async function question(selection, signal) {
    const call = await llm().prepareCall(selection, signal)
    let spoke = false
    for await (const chunk of call.stream({ ...call.config, messages: [{ role: 'user', content: [{ type: 'text', text: MODEL_TEST.question }] }], signal })) {
      spoke ||= Boolean(chunk.text) || Boolean(chunk.block?.text)
      if (chunk.type !== 'finish') continue
      const { kind, failure } = chunk.reason
      if (MODEL_TEST.answered.includes(kind)) return spoke ? undefined : { code: 'EMPTY_RESPONSE' }
      return failure ?? { code: kind }
    }
    return { code: 'EMPTY_RESPONSE' }
  }

  function start(key, selection) {
    const over = new AbortController()
    const late = Promise.withResolvers()
    const timer = setTimeout(() => late.resolve({ code: 'TIMEOUT' }), limitMs)
    const test = { state: STATE.testing, stop() { clearTimeout(timer); over.abort(); late.resolve() } }
    tests.set(key, test)
    // Not every provider ends at once when it is told to, so the limit does not wait for it.
    void Promise.race([question(selection, over.signal).catch((error) => error), late.promise]).then((failure) => {
      test.stop()
      if (tests.get(key) !== test) return
      if (failure === undefined) { test.state = STATE.ok; return }
      test.state = STATE.failed
      test.problem = PROBLEM_OF[failure.code] ?? (failure.status === 404 || failure.code === 'HTTP_404' ? PROBLEM.model : PROBLEM.failed)
      logger.warn('the test message to %s got no answer (%s)', key, failure.code ?? failure.name)
    })
    return test
  }
  const forget = (which) => { for (const [key, test] of tests) if (which(test)) { tests.delete(key); test.stop() } }

  return Object.freeze({
    /**
     * How each of `selections` stands, in their order; one that is not known is asked now, with `again` a failed one too. A test that still
     * runs for a model that is not among them stops.
     */
    look(selections, { again = false } = {}) {
      const keys = selections.map(keyOf)
      for (const [key, test] of tests) if (test.state === STATE.testing && !keys.includes(key)) { tests.delete(key); test.stop() }
      return selections.map((selection, at) => {
        const known = tests.get(keys[at])
        const { state, problem } = known === undefined || (again && known.state === STATE.failed) ? start(keys[at], selection) : known
        return { provider: selection.provider, model: selection.model, state, ...(problem === undefined ? {} : { problem }) }
      })
    },
    /** Another provider, address or key. */
    changed: () => forget(() => true),
    /** A sign-in came or was renewed. */
    signedIn: () => forget(({ state }) => state !== STATE.testing),
    close: () => forget(() => true),
  })
}

/** The owner-only route and what makes a result void. No model has a way to it. @returns {() => Promise<void>} withdraws both */
export function registerModelTest(ctx, logger, options) {
  const llm = () => ctx.get('llm')
  const test = createModelTest({ llm, logger, ...options })
  const { event } = MODEL_TEST
  ctx.on(event.provider, test.changed)
  ctx.on(event.key, test.changed)
  ctx.on(event.signIn, test.signedIn)
  ctx.on(event.settings, (ns) => { if (llm()?.listConfigurableProviders().some(({ settingsNs }) => settingsNs === ns)) test.changed() })
  const answer = async (request) => {
    const body = await request.json().catch(() => undefined)
    const selections = (Array.isArray(body?.models) ? body.models : []).map(selectionOf)
    if (selections.length === 0 || selections.length > MODEL_TEST.most || selections.includes(undefined)) return jsonResponse(HTTP.badRequest, { ok: false })
    return jsonResponse(HTTP.ok, { ok: true, models: test.look(selections, { again: body.again === true }) })
  }
  const withdraw = new RouteRegistrationHelper(ctx.connection.fetch).install([{ path: MODEL_TEST.route, methods: [HTTP.post], fetch: answer }])
  return () => { test.close(); return withdraw() }
}
