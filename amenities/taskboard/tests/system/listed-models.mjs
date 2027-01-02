/**
 * World ops over one more provider of DSH's (LISTED), whose models a case decides: what GET models is made from. Its
 * models answer as the scripted provider beside it does (the judge's model, DSH's default), which stays as it is.
 */
import { FakeAdapter } from 'fishball-test-helpers/fake-llm'
import { deferred } from 'fishball-test-helpers/wait'
import { LISTED } from './constants.mjs'

export function listedModelOps(ctx) {
  let models = []
  let registration
  let prepared = 0
  let hold
  const named = (info) => {
    const { name = info.id, reasoning } = models.find(({ id }) => id === info.id) ?? {}
    return { ...info, provider: LISTED.provider, name, ...(reasoning === undefined ? {} : { reasoning }) }
  }
  class ListedAdapter extends FakeAdapter {
    providerInfo(provider) { return { id: provider, name: LISTED.providerName } }
    async listModels(provider) {
      const answer = await Promise.all(models.map(({ id }) => this.resolveModel(provider, id)))
      const held = hold
      if (held?.reached === false) { held.reached = true; await held.promise }
      return answer
    }
    async resolveModel(provider, id, signal) { return named(await super.resolveModel(provider, id, signal)) }
    async prepareCall(provider, id) {
      prepared += 1
      const call = await super.prepareCall(provider, id)
      return { ...call, model: named(call.model) }
    }
  }
  return {
    /**
     * The provider's models are `list` ([{id, name, reasoning?}]; `reasoning`: dsh-llm's LlmModelReasoningInfo) from now on. Its first use registers it, which DSH tells; after that
     * DSH tells the change only when `told` (its llm service then publishes llm/adapters-updated).
     */
    listedModels({ list, told = false }) {
      models = list
      if (!registration) registration = ctx.llm.registerAdapter([LISTED.provider], new ListedAdapter())
      else if (told) registration.replace([LISTED.provider])
      return true
    },
    /** How many calls were prepared at its models so far: making the list prepares one per model. */
    listedPrepared: () => prepared,
    /** The next reading of its models is held, with the answer it had, until listedRelease; listedHeld: whether it is. */
    listedHold() { hold = { ...deferred(), reached: false }; return true },
    listedHeld: () => hold?.reached === true,
    listedRelease() { hold?.resolve(); hold = undefined; return true },
    /** An event of DSH's, as its services emit it on the host. */
    hostEvent({ event, args }) { ctx.emit(event, ...args); return true },
  }
}
