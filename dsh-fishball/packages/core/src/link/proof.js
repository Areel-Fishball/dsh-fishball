/**
 * No credential goes to a plain http target before the target proved that it knows it (token-proof,
 * 1.5.0). https has its certificate; http is loopback only (target.js), and while the DSH there is
 * off, a program of another account can hold its port. Before 1.5.0 it was sent the token.
 *
 * `provenFetch` wraps the fetch every OAuth request of an epoch goes through, so there is no way past
 * it: not a retry, not the SDK asking again after a 401 on an open link. A request whose form or
 * Basic header carries a token or a refresh token first asks MCP.paths.proof at the target's own
 * origin (the connector's CREDENTIAL_PROOF, an HMAC challenge and response over a fresh nonce and the
 * dialled address) and is sent only when the answer is right. The metadata cannot move this: where
 * the credential goes and who is asked are both the target's origin (the callers' own checks).
 * A code exchange carries no shared secret yet, so it passes.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { LINK, MCP } from '../../contracts/constants.js'
import { LINK_MCP } from './constants.js'

const { algorithm, label, separator, fields: FIELD } = MCP.credentialProof
const NONCE_BYTES = 32
const BASIC = /^basic\s+/i
const FORM = 'application/x-www-form-urlencoded'
const SECRET_FIELDS = Object.freeze(['client_secret', 'refresh_token'])
const HEX = 'hex'
/** The port a URL leaves out for its scheme. */
const HTTP_PORT = '80'

const digestOf = (value) => createHash(algorithm).update(value).digest(HEX)

/** The target did not prove that it knows the credential: nothing was sent to it. */
export class TargetUnproven extends Error {}
/** The target proves nothing because it does not know the credential: as if it had refused it. */
export class CredentialUnknown extends Error {}

/** The token or refresh token a request carries, or `undefined`. */
function credentialOf(headers, form) {
  const authorization = headers.get('authorization') ?? ''
  if (BASIC.test(authorization)) {
    const pair = Buffer.from(authorization.replace(BASIC, ''), 'base64').toString()
    return pair.slice(pair.indexOf(':') + 1)
  }
  const field = SECRET_FIELDS.find((name) => form.has(name))
  return field === undefined ? undefined : form.get(field)
}

/** Asks `url`'s origin for the proof of `credential`; throws unless it is right. */
async function prove(fetch, url, credential, signal) {
  const key = digestOf(digestOf(credential))
  const nonce = randomBytes(NONCE_BYTES).toString('base64url')
  const address = `${url.hostname}:${url.port || HTTP_PORT}`
  const response = await fetch(url.origin + MCP.paths.proof, {
    method: 'POST', redirect: LINK_MCP.redirect, signal, headers: { 'content-type': FORM },
    body: new URLSearchParams({ [FIELD.keyId]: digestOf(key), [FIELD.nonce]: nonce, [FIELD.address]: address }).toString(),
  })
  const answer = await response.json().catch(() => undefined)
  if (response.status === LINK.httpStatus.unauthorized && answer?.error === 'invalid_client') throw new CredentialUnknown()
  const expected = Buffer.from(createHmac(algorithm, key).update([label, address, nonce].join(separator)).digest(HEX))
  const given = Buffer.from(typeof answer?.[FIELD.proof] === 'string' ? answer[FIELD.proof] : '')
  if (!response.ok || given.length !== expected.length || !timingSafeEqual(given, expected)) throw new TargetUnproven()
}

/** `fetch`, asking a plain http target for its proof before each request that carries a credential. */
export function provenFetch(fetch) {
  return async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    if (url.protocol === LINK.hosts.loopbackScheme) {
      const credential = credentialOf(new Headers(init.headers), new URLSearchParams(typeof init.body === 'string' || init.body instanceof URLSearchParams ? init.body : ''))
      if (credential !== undefined) await prove(fetch, url, credential, init.signal)
    }
    return fetch(input, init)
  }
}
