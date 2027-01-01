/** Ops of ../presets-dsh.test.mjs in a booted DSH with core: sessions composed with a declared preset, by DSH's own registry. */
import { randomUUID } from 'node:crypto'
import { importRuntime } from 'fishball-test-helpers/runtime'
import { until } from 'fishball-test-helpers/wait'
import { ops as coreOps } from '../support/core-world-ext.mjs'
export { prepare, ready } from '../support/core-world-ext.mjs'

export function ops(input) {
  const { ctx } = input
  const base = coreOps(input)
  const own = (id) => id.startsWith('fishball-preset-')
  return {
    ...base,
    declared: async () => (await ctx.agentPresets.list()).filter(({ id }) => own(id)).map(({ id, name, description }) => ({ id, name, description })),
    /** One turn of session `sessionId`, made with `preset` or opened as its header says; its system prompt and the tools it has. */
    async turn({ sessionId, preset }) {
      const { installModelSelection, assembleContextFor } = await importRuntime('dsh-agent')
      const { renderPrompt } = await importRuntime('dsh-system-prompt')
      const { provider, model } = ctx.agentDefaultModel.currentSelection()
      const setup = (id) => async (agentCtx) => { installModelSelection(agentCtx); await ctx.agentPresets.mount(agentCtx, id) }
      let agent = ctx.agents.get(sessionId)
      if (agent === undefined && preset !== undefined) ({ agent } = await ctx.agents.create({ sessionId, meta: { cwd: process.cwd(), agentPreset: preset }, agentOptions: { provider, model }, setup: setup(preset) }))
      if (agent === undefined) {
        const handle = await ctx.sessionPersistence.open(sessionId, 'read')
        const { agentPreset } = handle.header
        await handle.close()
        ;({ agent } = await ctx.agents.resume({ resumeSessionId: sessionId, agentOptions: { provider, model }, setup: setup(agentPreset) }))
      }
      const ended = () => agent.session.snapshotEvents().filter(({ type }) => type === 'turn/end').length
      const before = ended()
      agent.followup({ id: randomUUID(), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'fbtest go on' }] })
      await until(() => ended() > before, 20_000, 20)
      await ctx.sessions.flush(agent.session)
      const logged = agent.session.snapshotEvents().filter(({ type }) => type === 'system/message').map(({ data }) => JSON.stringify(data.message.content))
      return { system: renderPrompt(await agent.ctx.systemPrompt.assemble(assembleContextFor(agent))), logged, tools: ctx.tools.getAll(agent).map(({ name }) => name).sort() }
    },
  }
}
