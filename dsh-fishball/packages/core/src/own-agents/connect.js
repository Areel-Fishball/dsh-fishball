/**
 * The first-run guide's press that connects one of the owner's agents to Fishball (docs/design/first-run-guide.md): DSH-NTR gets its
 * definition and starts it once, which shows whether it can be used and brings its models into DSH's lists.
 *
 * Which agents there are is DSH-NTR's answer alone, with the command it would start each one with; the owner can name one more, with a command
 * of their own, which goes to DSH-NTR as it was typed. An agent that could not be used stays
 * in its list: DSH-NTR takes no agent back under an id that was deleted, so "once more" starts the one that is there anew.
 */
import { randomBytes } from 'node:crypto'
import { CONNECT } from './constants.js'

const { state: STATE } = CONNECT

const newId = (name) => [CONNECT.own.prefix, name.toLowerCase().slice(0, CONNECT.own.nameChars).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), randomBytes(CONNECT.own.newBytes).toString('hex')].filter(Boolean).join('-')

/** @param {{ntr: () => object | undefined, logger: {warn: Function}}} deps `ntr`: ntr.js while DSH-NTR runs */
export function createConnect({ ntr, logger }) {
  /** How the last press ended for each agent, for as long as DSH runs. */
  const states = new Map()
  /** The agent that the owner set up last, `{id, name}`. One that did not connect is the one that another try changes. */
  let own

  function begin(line, agent) {
    states.set(agent.id, STATE.connecting)
    void run(line, agent).then((state) => states.set(agent.id, state))
  }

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
    /** The agents DSH-NTR has or knows: `{agent, name, state?, own?}`, without a state while one could be added; `own`: the one the owner set up last. */
    async choices() {
      const found = await ntr().found()
      // Until it is saved, and where DSH-NTR refused it, only Fishball knows it.
      const all = own === undefined || found.some(({ id }) => id === own.id) ? found : [...found, own]
      return all.map(({ id, name, added, missing }) => {
        const state = states.get(id) ?? (added ? STATE.connected : missing ? STATE.missing : undefined)
        return { agent: id, name, ...(state === undefined ? {} : { state }), ...(id === own?.id ? { own: true } : {}) }
      })
    },
    /** Starts connecting `id` and answers at once; `choices` tells how it goes. An agent that DSH-NTR doesn't name or doesn't find is not touched. */
    async connect(id) {
      const line = ntr()
      const agent = (await line.found()).find((one) => one.id === id)
      if (agent === undefined || agent.missing || states.get(id) === STATE.connecting) return
      begin(line, agent)
    },
    /** The same for an agent of the owner's own: its name and the command that starts it, arguments included. */
    connectOwn({ name, command }) {
      const before = states.get(own?.id)
      if (before === STATE.connecting) return
      const again = own !== undefined && before !== STATE.connected
      const id = again ? own.id : newId(name)
      own = { id, name }
      begin(ntr(), { id, definition: { id, title: name, command }, added: again, own: true })
    },
  })
}
