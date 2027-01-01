/**
 * The model provider under which DSH sees the owner's coding agents (fishball-core src/own-agents/). Shared because a Session on it
 * must be told from one on a model: fishball-heartbeat keeps no cache warm there, where each beat would be a whole turn of the agent.
 */
export const AGENT_PROVIDER = 'fishball-agents'

/** Whether a live DSH Agent runs on a coding agent now. */
export const onCodingAgent = (agent) => agent?.model?.current?.()?.provider === AGENT_PROVIDER
