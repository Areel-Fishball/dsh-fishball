/**
 * The first-run guide's press that connects one of the owner's agents to Fishball (docs/design/first-run-guide.md): DSH-NTR gets its
 * definition and starts it once, which shows whether it can be used and brings its models into DSH's lists.
 *
 * Which agents there are is DSH-NTR's answer alone, with the command it would start each one with. An agent that could not be used stays
 * in its list: DSH-NTR takes no agent back under an id that was deleted, so "once more" starts the one that is there anew.
 */
import { CONNECT } from './constants.js'

const { state: STATE } = CONNECT

/** @param {{ntr: () => object | undefined, logger: {warn: Function}}} deps `ntr`: ntr.js while DSH-NTR runs */
export function createConnect({ ntr, logger }) {
  /** How the last press ended for each agent, for as long as DSH runs. */
  const states = new Map()

  async function run(line, agent) {
    try {
      await line.add(agent)
      await line.toldModels(agent.id, { fresh: !agent.added })
      return await line.refusal(agent.id) === undefined ? STATE.connected : STATE.unsupported
    } catch (error) {
      logger.warn('the agent %s could not be connected: %s', agent.id, error.message)
      return CONNECT.signedOut.test(error.message) ? STATE.signedOut : STATE.silent
    }
  }

  return Object.freeze({
    /** The agents DSH-NTR has or knows: `{agent, name, state?}`, without a state while one could be added. */
    async choices() {
      return (await ntr().found()).map(({ id, name, added, missing }) => {
        const state = states.get(id) ?? (added ? STATE.connected : missing ? STATE.missing : undefined)
        return { agent: id, name, ...(state === undefined ? {} : { state }) }
      })
    },
    /** Starts connecting `id` and answers at once; `choices` tells how it goes. An agent that DSH-NTR doesn't name or doesn't find is not touched. */
    async connect(id) {
      const line = ntr()
      const agent = (await line.found()).find((one) => one.id === id)
      if (agent === undefined || agent.missing || states.get(id) === STATE.connecting) return
      states.set(id, STATE.connecting)
      void run(line, agent).then((state) => states.set(id, state))
    },
  })
}
