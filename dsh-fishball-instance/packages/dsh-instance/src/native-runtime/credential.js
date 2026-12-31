/**
 * The `mcp-credential` channel of the lifecycle wire (constants.js HOSTED): how the host keeps the hosted child's own
 * token working. Two requests, each answered once:
 * - `recover-hosted`: every token value the child holds for its parent (`{values}`, none for a new installation);
 * - `bind-hosted {url, entryKey, value, agentId?}`: the entry, value and agent id to use from now on, written to one
 *   record that core reads (link/credentials.js).
 * Frames are JSON strings `{id, op, …}`; replies `{id, ok: true, …}` or `{id, ok: false, code}`. The channel rides
 * the authenticated lifecycle wire (mutual HMAC proof, wire.js), so nobody else can write to it. No value is ever
 * logged, and a refusal carries a code only.
 */
import { HOSTED, REFUSAL, NativeRuntimeError } from './constants.js'
import { createChannelClient, createChannelReceiver } from './channel-rpc.js'

const { op: OP, code: CODE } = HOSTED
const isValue = (value) => typeof value === 'string' && value !== ''

/**
 * The host's end, over the current wire's transport.
 * @param transport - `{send(text), onMessage(fn) → dispose, onClose(fn) → dispose}`
 * @param {{timeoutMs: number, bindTimeoutMs?: number}} options - the recovery's bound, and the binding's (default
 *   `timeoutMs`; the host gives it the credential lock wait too, constants.js)
 * @returns A client. A request with no answer in time, on a closed transport or after `close()` rejects with the code
 *   `CREDENTIAL_CHANNEL_UNAVAILABLE`: an unanswered recovery is not "holds nothing".
 */
export function createCredentialClient(transport, { timeoutMs, bindTimeoutMs = timeoutMs }) {
  const rpc = createChannelClient(transport, CODE.unavailable)
  return Object.freeze({
    async bindHosted(binding) {
      const reply = await rpc.request({ op: OP.bind, ...binding }, bindTimeoutMs)
      return reply.ok === true ? { ok: true } : { ok: false, code: reply.code === REFUSAL.invalid ? REFUSAL.invalid : REFUSAL.unwritable }
    },
    async recoverHosted() {
      const reply = await rpc.request({ op: OP.recover }, timeoutMs)
      if (reply.ok !== true || !Array.isArray(reply.values) || !reply.values.every(isValue)) throw new NativeRuntimeError(CODE.unavailable)
      return { values: reply.values }
    },
    close: () => rpc.close(),
  })
}

/**
 * The child's end (the child-side row, instance code in the child). It answers on the transport a request came in
 * on, so a reply never crosses to a newer wire.
 * @param deps
 * @param deps.credentials - the child DSH's `credentials` service
 * @param {() => string | undefined} deps.targetUrl - the parent URL this child was launched with; a binding for
 *   another one is refused
 * @returns {{attach(transport): void, close(): void}}
 */
export function createCredentialReceiver({ credentials, targetUrl }) {
  async function answer(request) {
    if (request.op === OP.bind) {
      const { url, entryKey, value, agentId } = request
      if (url !== targetUrl() || !isValue(entryKey) || !isValue(value) || (agentId !== undefined && !isValue(agentId))) return { ok: false, code: REFUSAL.invalid }
      await credentials.modifyRecord(HOSTED.bindingRecord, async (current) => {
        const prior = current?.payload
        if (prior?.url === url && prior.entryKey === entryKey && prior.value === value && prior.agentId === agentId) return undefined
        return { kind: HOSTED.bindingKind, payload: { url, entryKey, value, ...(agentId === undefined ? {} : { agentId }) } }
      })
      return { ok: true }
    }
    if (request.op === OP.recover) {
      const [binding, saved, reference] = await Promise.all([
        credentials.readRecord(HOSTED.bindingRecord), credentials.readRecord(HOSTED.savedRecord), credentials.resolve(HOSTED.credentialRef),
      ])
      return { ok: true, values: [...new Set([binding?.payload?.value, saved?.payload?.token, reference?.value].filter(isValue))] }
    }
    return { ok: false, code: REFUSAL.invalid }
  }
  return createChannelReceiver(answer, (request) => ({ ok: false, code: request.op === OP.bind ? REFUSAL.unwritable : REFUSAL.invalid }))
}
