/**
 * The proof route (token-proof, 1.5.0): the connector shows a client that it already knows the
 * client's credential, before the client sends it.
 *
 * Over https the certificate tells a client which server answers. On a loopback address over plain
 * http nothing does: while DSH is off, a program of another account can hold its port and would be
 * sent the token. So Fishball first asks for a proof here: an HMAC challenge and response over a
 * nonce of its own. It never sends the credential, only `key_id`, a hash that names it.
 *
 * - The key is made from the digest the connector keeps, so no value is stored for this, and a
 *   usable token entry and a refresh token of a live sign-in both have one. An unknown, switched off
 *   or deleted credential is `invalid_client`, as at the token route.
 * - `address` is the literal host and port the client dialled. It must be the address this request
 *   arrived at, and the answer covers it, so a program on another port or address cannot pass the
 *   question on to the real DSH and use its answer.
 * It runs on the token endpoint's pipeline (`formRoute`): the same gate, form rules and limits. An
 * answer says nothing else: the key has 256 random bits behind it.
 */
import { createHmac } from 'node:crypto'
import { CREDENTIAL_PROOF, OAUTH_ERROR } from '../../../mcp-schema/index.js'
import { DIGEST_ENCODING } from './constants.js'
import { digestOf } from './digest.js'

const refused = (error) => Object.freeze({ ok: false, error, countedFailure: false })
const { fields: FIELD, algorithm, label, separator } = CREDENTIAL_PROOF
const NONCE = new RegExp(CREDENTIAL_PROOF.noncePattern)

/** The name of a proof key on the wire. A proof key is the digest of a credential's stored digest. */
const keyIdOf = (key) => digestOf(key)

/**
 * @param deps.tokenRegistry - C-TOKENS' K1 `TokenRegistry` (`digests`)
 * @param deps.tokenStore - the K1 `OAuthTokenStore` (`refreshKeys`)
 * @returns `{handle(form, ctx)}`, the K1b GrantHandler shape `formRoute` runs
 */
export function createCredentialProof({ tokenRegistry, tokenStore }) {
  return Object.freeze({
    /** Not counted among an address's token requests: a link asks before each of its requests. */
    grantsNothing: true,
    async handle(form, { arrivedAt }) {
      const [keyId, nonce, address] = [form[FIELD.keyId], form[FIELD.nonce], form[FIELD.address]]
      if (keyId === undefined || nonce === undefined || !NONCE.test(nonce) || address === undefined || address !== arrivedAt) return refused(OAUTH_ERROR.invalidRequest)
      const key = [...tokenRegistry.digests().map(digestOf), ...tokenStore.refreshKeys()].find((candidate) => keyIdOf(candidate) === keyId)
      if (key === undefined) return refused(OAUTH_ERROR.invalidClient)
      const proof = createHmac(algorithm, key).update([label, address, nonce].join(separator)).digest(DIGEST_ENCODING)
      return Object.freeze({ ok: true, body: Object.freeze({ [FIELD.proof]: proof }) })
    },
  })
}
