import { importRuntime } from 'fishball-test-helpers/runtime'
import { CORE_WORLD } from './support/core-world-names.mjs'
import { L00 } from './l00/names.mjs'
import { ops as admissionOps } from './l00/world.mjs'
export { prepare, ready } from './l00/world.mjs'

export function ops(input) {
  const sent = []
  return {
    ...admissionOps(input),
    async armEarly({ marker }) {
      const { createUserMessage } = await importRuntime(CORE_WORLD.llm)
      // The manager is already live. Send synchronously from the next creation, without catching refusal.
      input.ctx.on('agent/created', ({ agent }) => {
        agent.inject(createUserMessage({ content: [{ type: 'text', text: marker }], source: { kind: L00.dsh.ownerSource } }))
        sent.push(agent.id)
      }, { global: true })
      return true
    },
    sentEarly: () => sent,
  }
}
