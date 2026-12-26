/**
 * The proof route (src/mcp/oauth/credential-proof.js; K1 CREDENTIAL_PROOF): the connector proves that it
 * knows a credential to a client that names it, without either sending it.
 * Techniques: EP (request classes), DT (which credentials have a proof), ST (a switched off entry, a rotated
 * and a revoked sign-in). The expected proof is computed here from K1's words.
 */
import assert from 'node:assert/strict'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import http from 'node:http'
import test from 'node:test'
import { CREDENTIAL_PROOF, FAILURE_LIMIT, GATE_SURFACE, HTTP_METHOD, PATHS, RATE_LIMITS, REQUEST_GATE } from '../../mcp-schema/index.js'
import { createFailureLimiter, createOAuthTokenStore, createTokenEndpoint } from '../../src/mcp/oauth/index.js'

const { fields: F, algorithm, label, separator } = CREDENTIAL_PROOF
const HOST = '127.0.0.1'
const sha = (value) => createHash(algorithm).update(value).digest('hex')
const keyOf = (credential) => sha(sha(credential))
const nonce = () => randomBytes(32).toString('base64url')
const proofOf = (credential, address, n) => createHmac(algorithm, keyOf(credential)).update([label, address, n].join(separator)).digest('hex')

function table() {
  const map = new Map()
  return { get: (k) => map.get(k), entries: () => map.entries(), put: async (k, v) => { map.set(k, v) }, delete: async (k) => { map.delete(k) } }
}

/** The endpoint's own proof route on a listener; `usable` are the token values the registry admits. */
async function world(t, { host = HOST, usable = [] } = {}) {
  const store = createOAuthTokenStore({ refresh: table(), chains: table() })
  const entries = [...usable]
  const endpoint = createTokenEndpoint({
    gate: { check: () => ({ pass: true }) }, failureLimiter: createFailureLimiter(), tokenStore: store,
    tokenRegistry: { digests: () => entries.map(sha), match: () => undefined }, pairStore: { pairOf: () => undefined },
    secure: false, approvalOrigin: (_req, origin) => origin, now: Date.now,
  })
  const { handler } = endpoint.routes.find((route) => route.path === PATHS.proof)
  const server = http.createServer(handler)
  await new Promise((resolve) => server.listen(0, host, resolve))
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve) }))
  const { port } = server.address()
  const address = `${HOST}:${port}`
  return {
    store, entries, address, port,
    async ask(credential, more = {}) {
      const form = { [F.keyId]: sha(keyOf(credential)), [F.nonce]: nonce(), [F.address]: address, ...more }
      const body = new URLSearchParams(Object.entries(form).filter(([, value]) => value !== undefined))
      const response = await fetch(`http://${address}${PATHS.proof}`, { method: 'POST', body })
      return { status: response.status, body: await response.json(), form }
    },
  }
}

test('PRF-EP-01 a known token: the proof is the HMAC over its label, the dialled address and the nonce; two nonces give two proofs', async (t) => {
  const w = await world(t, { usable: ['other', 'dsht_known'] })
  const [one, two] = [await w.ask('dsht_known'), await w.ask('dsht_known')]
  for (const { status, body, form } of [one, two]) assert.deepEqual([status, body], [200, { proof: proofOf('dsht_known', w.address, form.nonce) }])
  assert.notEqual(one.body.proof, two.body.proof)
})

const BAD = [
  ['no key id', { [F.keyId]: undefined }], ['no nonce', { [F.nonce]: undefined }], ['a short nonce', { [F.nonce]: 'a'.repeat(42) }],
  ['a nonce with a separator in it', { [F.nonce]: 'a'.repeat(42) + '\n' }], ['a long nonce', { [F.nonce]: 'a'.repeat(44) }],
  ['no address', { [F.address]: undefined }], ['another port', { [F.address]: HOST + ':1' }], ['a name for the address', { [F.address]: 'localhost' }],
]
for (const [name, more] of BAD) {
  test('PRF-EP-02 ' + name + ' is invalid_request, with no proof', async (t) => {
    const w = await world(t, { usable: ['dsht_known'] })
    const { status, body } = await w.ask('dsht_known', more)
    assert.deepEqual([status, body.error, body.proof], [400, 'invalid_request', undefined])
  })
}

test('PRF-EP-03 the address is where the request arrived, not its Host header or the name dialled', async (t) => {
  const w = await world(t, { usable: ['dsht_known'] })
  const elsewhere = '127.0.0.1:47999'
  const answer = await new Promise((resolve, reject) => {
    const body = new URLSearchParams({ [F.keyId]: sha(keyOf('dsht_known')), [F.nonce]: nonce(), [F.address]: elsewhere }).toString()
    const req = http.request({ host: HOST, port: w.port, path: PATHS.proof, method: 'POST', headers: { host: elsewhere, 'content-type': 'application/x-www-form-urlencoded', 'content-length': body.length } }, (res) => { res.resume(); resolve(res.statusCode) })
    req.on('error', reject); req.end(body)
  })
  assert.equal(answer, 400)
  assert.equal((await w.ask('dsht_known', { [F.address]: `localhost:${w.port}` })).status, 400)
})

test('PRF-DT-01 an unknown or switched off token is invalid_client and never locks the client out; switched on again it is proved', async (t) => {
  const w = await world(t, { usable: ['dsht_known'] })
  for (let i = 0; i <= FAILURE_LIMIT.perKeyPerWindow; i += 1) {
    const { status, body } = await w.ask('dsht_unknown')
    assert.deepEqual([status, body.error, body.proof], [401, 'invalid_client', undefined])
  }
  w.entries.length = 0
  assert.equal((await w.ask('dsht_known')).status, 401)
  w.entries.push('dsht_known')
  assert.equal((await w.ask('dsht_known')).status, 200)
})

test('PRF-ST-01 a refresh token is proved while its sign-in lives, the one last rotated away included; a revoked sign-in has none', async (t) => {
  const w = await world(t)
  const record = { chainId: 'c', entryKey: 'e', clientId: 'https://agent.example/a', audience: 'http://x/', generation: 0 }
  await w.store.putRefresh(sha('refresh-1'), record)
  assert.equal((await w.ask('refresh-1')).status, 200)
  await w.store.putRefresh(sha('refresh-1'), { ...record, spentAt: 1 })
  await w.store.putRefresh(sha('refresh-2'), record)
  for (const value of ['refresh-1', 'refresh-2']) {
    const { body, form } = await w.ask(value)
    assert.equal(body.proof, proofOf(value, w.address, form.nonce))
  }
  await w.store.revokeChain('c')
  assert.equal((await w.ask('refresh-2')).status, 401)
})

test('PRF-EP-04 a dual-stack listener reports an IPv4 client as ::ffff:127.0.0.1; the address is still 127.0.0.1', async (t) => {
  const w = await world(t, { host: '::', usable: ['dsht_known'] })
  assert.equal((await w.ask('dsht_known')).status, 200)
})

test('PRF-BVA-01 a client asks before each of its requests: more proofs than an address may have tokens in a minute', async (t) => {
  const w = await world(t, { usable: ['dsht_known'] })
  for (let i = 0; i <= RATE_LIMITS.tokenRequestsPerWindow; i += 1) assert.equal((await w.ask('dsht_known')).status, 200, String(i))
})

test('PRF-EP-05 the route is on the token surface, POST only', () => {
  assert.deepEqual(REQUEST_GATE.routes[GATE_SURFACE.token][PATHS.proof], [HTTP_METHOD.post])
})
