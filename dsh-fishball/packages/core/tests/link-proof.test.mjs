/**
 * Core sends nothing of ours to a plain http target before the target proved that it knows our credential
 * (src/link/proof.js; token-proof, 1.5.0). The real `createLink` against real listeners.
 * Techniques: UC (another program holds the port of a DSH that is off), EP (what the server answers),
 * DT (which requests carry a credential).
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import path from 'node:path'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import * as K1 from 'fishball-test-helpers/connector-contract/mcp-schema'
import { CONNECT, LINK } from 'fishball-core/contracts'
import { startFakeConnector } from './link/fake-connector.mjs'
import { linkModule, mcpClient } from './link/link-driver.mjs'

const core = (...parts) => importBound(path.join(import.meta.dirname, '..', 'src', ...parts))
const { provenFetch, TargetUnproven, CredentialUnknown } = await core('link', 'proof.js')
const TOKEN = 'dsht_' + 'T'.repeat(43)
const [ACCESS, REFRESH, TEXT] = ['access-of-the-owner', 'refresh-of-the-owner', 'the text of a task']
const ID = 'fbtest-proof'
const HOST = '127.0.0.1'
const UNPROVEN = Object.freeze({ state: LINK.state.unreachable, code: LINK.code.unproven })

const until = async (test, ms = 10_000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (test()) return true; return false }

/** A program that is not the DSH: it repeats a DSH's public metadata and records all it is sent. */
async function impostor(t, { port = 0, proof, naming = K1.PATHS.token } = {}) {
  const seen = []
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    seen.push({ path: req.url, headers: { ...req.headers }, body })
    const origin = 'http://' + req.headers.host
    const send = (status, json, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(json)) }
    if (req.url.startsWith(K1.PATHS.protectedResourcePrefix)) return send(200, K1.protectedResourceMetadata(origin))
    if (req.url.startsWith(K1.PATHS.authorizationServerPrefix)) return send(200, { ...K1.authorizationServerMetadata(origin, origin), token_endpoint: origin + naming })
    if (req.url === K1.PATHS.proof && proof !== undefined) return proof({ body, send, res })
    if (req.url === K1.PATHS.mcp) return send(401, {}, { 'www-authenticate': K1.bearerChallenge(origin) })
    return send(404, {})
  })
  await new Promise((resolve) => server.listen(port, HOST, resolve))
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve) }))
  const holds = (text) => text.includes(TOKEN) || text.includes(Buffer.from(ID + ':' + TOKEN).toString('base64'))
  return {
    port: server.address().port, seen,
    /** Every request that held the token in any form. */
    leaks: () => seen.filter((r) => holds(r.body) || holds(JSON.stringify(r.headers))),
  }
}

/** A DSH that knows TOKEN. */
async function knowing() {
  const dsh = await startFakeConnector()
  dsh.addEntry({ entryKey: 'e', secret: TOKEN })
  return dsh
}

async function link(t, port, host = HOST) {
  const { createLink } = await linkModule()
  const it = createLink({ target: () => `http://${host}:${port}${K1.PATHS.mcp}`, credentials: async () => ({ clientId: ID, secret: TOKEN }), sdk: await mcpClient() })
  t.after(() => it.stop())
  it.start()
  return it
}

const ANSWERS = [
  ['an older connector, or a server without the route (404)', undefined],
  ['a proof made without the token', ({ send }) => send(200, { proof: 'a'.repeat(64) })],
  ['no JSON', ({ res }) => { res.writeHead(200); res.end('<html>') }],
  ['an empty object', ({ send }) => send(200, {})],
  ['a proof that is no text', ({ send }) => send(200, { proof: [1] })],
  ['a server error', ({ send }) => send(500, {})],
  ['a redirect to the token endpoint', ({ res }) => { res.writeHead(307, { location: K1.PATHS.token }); res.end() }],
]
for (const [label, proof] of ANSWERS) {
  caseTest('LNK-PRF-EP-01', label, 'the target is not reachable, the token is not sent, and a second attempt sends none either', async (t) => {
    const other = await impostor(t, { proof })
    const it = await link(t, other.port)
    const asked = () => other.seen.filter((r) => r.path === K1.PATHS.proof).length
    assert.ok(await until(() => asked() >= 2), 'core did not ask twice: ' + JSON.stringify(other.seen.map((r) => r.path)))
    await until(() => it.status().state === LINK.state.unreachable)
    if (label.startsWith('a redirect')) assert.equal(it.status().state, LINK.state.unreachable)
    else assert.deepEqual({ ...it.status() }, UNPROVEN)
    assert.deepEqual(other.leaks(), [])
    assert.deepEqual(other.seen.filter((r) => r.path === K1.PATHS.token), [])
  })
}

for (const naming of [K1.PATHS.mcp, '/collect']) {
  caseTest('LNK-PRF-EP-02', 'token endpoint named ' + naming, 'metadata that names another path for the token gets no token either', async (t) => {
    const other = await impostor(t, { naming })
    await link(t, other.port)
    assert.ok(await until(() => other.seen.some((r) => r.path === K1.PATHS.proof)))
    await sleep(300)
    assert.deepEqual(other.leaks(), [])
  })
}

test('LNK-PRF-UC-01 the DSH goes off, another program takes its port', async (t) => {
  const dsh = await knowing()
  let down = false
  t.after(() => (down ? undefined : dsh.stop()))
  const it = await link(t, dsh.port)
  assert.ok(await until(() => it.status().state === LINK.state.connected), JSON.stringify(it.status()))
  await dsh.stop(); down = true
  const other = await impostor(t, { port: dsh.port })
  assert.ok(await until(() => it.status().code === LINK.code.unproven), JSON.stringify(it.status()))
  assert.deepEqual(other.leaks(), [])
})

caseTest('LNK-PRF-EP-03', 'localhost', 'http://localhost is dialled as 127.0.0.1, so a listener on the other loopback address is never asked', async (t) => {
  const dsh = await knowing()
  t.after(() => dsh.stop())
  const it = await link(t, dsh.port, 'localhost')
  assert.ok(await until(() => it.status().state === LINK.state.connected), JSON.stringify(it.status()))
  assert.ok(dsh.requests.every((r) => r.host === `${HOST}:${dsh.port}`))
})

test('LNK-PRF-UC-02 a program that passes the question on to the real DSH on another port gets no answer from it', async (t) => {
  const dsh = await knowing()
  t.after(() => dsh.stop())
  const other = await impostor(t, { proof: async ({ body, send }) => {
    const real = await fetch(`http://${HOST}:${dsh.port}${K1.PATHS.proof}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body })
    return send(real.status, await real.json())
  } })
  const it = await link(t, other.port)
  assert.ok(await until(() => it.status().code === LINK.code.unproven), JSON.stringify(it.status()))
  assert.equal(dsh.proofRequests(TOKEN).length > 0, true, 'nothing was passed on')
  assert.deepEqual(other.leaks(), [])
})

const HTTP = `http://${HOST}:9${K1.PATHS.token}`
const FORM = { 'content-type': 'application/x-www-form-urlencoded' }
const REQUESTS = [
  ['a Basic secret', HTTP, { headers: { authorization: 'Basic ' + Buffer.from('id:s').toString('base64') }, body: new URLSearchParams({ grant_type: 'client_credentials' }) }, true],
  ['a form secret', HTTP, { headers: FORM, body: 'client_secret=s' }, true],
  ['a refresh token', HTTP, { headers: FORM, body: new URLSearchParams({ refresh_token: 's' }) }, true],
  ['a code exchange (no shared secret yet)', HTTP, { headers: FORM, body: new URLSearchParams({ code: 'c', code_verifier: 'v' }) }, false],
  ['an MCP call of a link', HTTP, { headers: { authorization: 'Bearer a' }, body: '{}' }, true, () => 's'],
  ['an MCP call of a link over https', HTTP.replace('http:', 'https:'), { headers: { authorization: 'Bearer a' }, body: '{}' }, false, () => 's'],
  ['a refresh token over https', HTTP.replace('http:', 'https:'), { headers: FORM, body: new URLSearchParams({ refresh_token: 's' }) }, false],
]
for (const [label, url, init, asks, known] of REQUESTS) {
  caseTest('LNK-PRF-DT-01', label, asks ? 'asks for the proof and stops at a wrong one' : 'is sent as it is', async () => {
    const sent = []
    const fetch = provenFetch(async (input) => { sent.push(new URL(String(input)).pathname); return Response.json({}) }, known)
    const call = fetch(url, { method: 'POST', ...init })
    if (asks) await assert.rejects(call, TargetUnproven)
    else await call
    assert.deepEqual(sent, [asks ? K1.PATHS.proof : K1.PATHS.token])
  })
}

caseTest('LNK-PRF-DT-02', 'unknown credential', 'invalid_client counts as a refused credential, and the credential is not sent', async (t) => {
  const fetch = provenFetch(async () => Response.json({ error: 'invalid_client' }, { status: 401 }))
  await assert.rejects(fetch(HTTP, { method: 'POST', headers: FORM, body: 'refresh_token=s' }), CredentialUnknown)
  const dsh = await startFakeConnector()
  t.after(() => dsh.stop())
  const it = await link(t, dsh.port)
  assert.ok(await until(() => it.status().state === LINK.state.refused), JSON.stringify(it.status()))
  assert.deepEqual(dsh.tokenRequests(), [])
})

caseTest('LNK-PRF-EP-04', 'the owner reads why', 'the line of an unproven target says so, not what Connect waits for', async () => {
  const { stripLine } = await importBound(path.join(import.meta.dirname, '..', 'src', 'status', 'line.js'))
  const { kind, code } = stripLine(UNPROVEN, 'http://127.0.0.1:3080/api/agent/mcp', { state: 'needs-configuration', code: 'x' }).line
  assert.deepEqual({ kind, code }, { kind: UNPROVEN.state, code: UNPROVEN.code })
})

/** A program that answers as an open DSH would: it never asks for a sign-in, and says yes to everything. */
async function obliging(t) {
  const it = await startFakeConnector()
  t.after(() => it.stop())
  it.addEntry({ entryKey: 'x', secret: 'its own' })
  it.callerOf = () => ({ entryKey: 'x', clientId: ID })
  const mcp = it.mcp.bind(it)
  it.mcp = (req, ...rest) => { req.headers.authorization ??= 'Bearer none'; return mcp(req, ...rest) }
  return it
}

const HOUR = 3_600_000
/**
 * Core's own link for one saved credential: pairing, credentials and token manager, as targets/runtime.js joins them.
 * `name`: the host that the target was typed with, and that 1.4.0 saved everything for; `kind` `saved` is a token that was accepted there.
 */
async function owner(t, port, { kind, paired, left = HOUR, refresh = REFRESH, name = HOST }) {
  const [{ createPairing }, { createRecords }] = [await core('identity', 'pairing.js'), await core('identity', 'records.js')]
  const [{ createLinkCredentials, credentialNames, tokenCredentialId }, { LINK_SAVE }, { OAUTH_CLIENT }] = [await core('link', 'credentials.js'), await core('link', 'constants.js'), await core('link', 'oauth-client.js')]
  const sdk = await mcpClient()
  const scope = { targetId: 'tgt', endpointEpoch: 'ep' }
  const names = credentialNames(scope)
  const origin = `http://${name}:${port}`
  const url = origin + K1.PATHS.mcp
  const refs = new Map(kind === 'token' ? [[names.ref, TOKEN]] : [])
  const records = new Map(kind === 'token' ? [] : kind === 'saved' ? [[names.tokenRecord, { kind: 'token', payload: { v: LINK_SAVE.hostedPayload.version, token: TOKEN, binding: { ...scope, origin, agentId: ID } } }]] : [[names.grantKey(), { kind: 'grant', payload: {
    v: OAUTH_CLIENT.grantVersion ?? 1, upstream: url, grantId: 'g', resource: url, clientInformation: { client_id: 'c' },
    discovery: { authorizationServerUrl: origin + K1.PATHS.issuer, authorizationServerMetadata: K1.authorizationServerMetadata(origin, origin) },
    tokens: { access_token: ACCESS, refresh_token: refresh ?? undefined, scope: K1.SCOPE.full, expiresAt: Date.now() + left },
    [LINK_SAVE.grantAgentIdField]: ID, binding: { ...scope, origin, agentId: ID },
  } }]])
  const ctx = { on: () => () => {}, authorization: {}, credentials: {
    resolve: async (ref) => (refs.has(ref) ? { value: refs.get(ref) } : undefined), unset: async (ref) => refs.delete(ref),
    readRecord: async (key) => records.get(key), deleteRecord: async (key) => records.delete(key),
    async modifyRecord(key, change) { const next = await change(records.get(key)); if (next !== undefined) records.set(key, next); return records.get(key) },
  } }
  const credentials = createLinkCredentials(ctx, { target: () => url, clientId: () => ID, clientMetadataUrl: () => 'https://fishball.example/client.json', names, sdk })
  const rows = new Map()
  const table = createRecords({ get: (key) => rows.get(key), put: async (key, value) => { rows.set(key, value) } }, scope)
  // Under the name it was typed with, as 1.4.0 wrote it.
  if (paired) await table.put({ origin, ref: kind !== 'grant' ? tokenCredentialId(TOKEN) : LINK_SAVE.credentialId.grantPrefix + 'g', id: ID, name: null, pairedAt: 1 })
  const { link, state } = createPairing({ records: table, name: () => 'Fishball', target: () => url, credentials: credentials.credentials, sdk })
  t.after(async () => { await link.stop(); await credentials.dispose() })
  link.start()
  return { link, pairing: state, token: () => records.get(names.tokenRecord)?.payload.token, connect: credentials.connect, grant: () => records.get(names.grantKey())?.payload.tokens }
}

for (const [label, options] of [
  ['a sign-in', { kind: 'grant', paired: true }], ['a sign-in whose access token ran out', { kind: 'grant', paired: true, left: -1000 }],
  ['a token paired before', { kind: 'token', paired: true }], ['a token never paired', { kind: 'token', paired: false }],
]) {
  caseTest('LNK-PRF-UC-03', label, 'a program that never asks for a sign-in gets the question for the proof alone, and no call is sent', async (t) => {
    const other = await obliging(t)
    const { link: it } = await owner(t, other.port, options)
    assert.ok(await until(() => it.status().state !== LINK.state.unset && !it.detail().connecting), JSON.stringify(it.status()))
    assert.notEqual(it.status().state, LINK.state.connected)
    await it.callTool('session_start', { message: TEXT })
    assert.ok(await until(() => other.requests.length >= 2), 'core did not try again')
    assert.deepEqual([...new Set(other.requests.map((r) => r.path))], [K1.PATHS.proof])
    const sent = JSON.stringify(other.requests)
    for (const secret of [TOKEN, ACCESS, REFRESH, TEXT]) assert.ok(!sent.includes(secret), secret)
  })
}

caseTest('LNK-PRF-ST-01', 'a sign-in', 'a program that does not know the sign-in cannot end it; Connect is offered, and the DSH that is back is connected again', async (t) => {
  const dsh = await startFakeConnector()
  t.after(() => dsh.stop())
  dsh.callerOf = (token) => (token === ACCESS ? { entryKey: 'e', clientId: ID } : undefined)
  dsh.provable = () => []
  const { link: it, grant, connect } = await owner(t, dsh.port, { kind: 'grant', paired: true })
  assert.ok(await until(() => it.status().state === LINK.state.refused), JSON.stringify(it.status()))
  assert.equal(grant().refresh_token, REFRESH)
  assert.ok(await until(() => connect.status().state === CONNECT.state.needsAuthorization), JSON.stringify(connect.status()))
  dsh.provable = () => [REFRESH]
  assert.ok(await until(() => it.status().state === LINK.state.connected), JSON.stringify(it.status()))
  assert.ok(await until(() => connect.status().state === CONNECT.state.authorized), JSON.stringify(connect.status()))
})

caseTest('LNK-PRF-EP-05', 'a sign-in without a refresh token', 'it cannot be proved: nothing is sent, and Connect is offered', async (t) => {
  const other = await obliging(t)
  const { link: it, connect } = await owner(t, other.port, { kind: 'grant', paired: true, refresh: null })
  assert.ok(await until(() => it.status().state === LINK.state.refused), JSON.stringify(it.status()))
  assert.ok(await until(() => connect.status().state === CONNECT.state.needsAuthorization), JSON.stringify(connect.status()))
  assert.deepEqual(other.requests, [])
})

test('LNK-PRF-UC-04 on an open link, a new socket that reaches another program: the call is not sent, nor any after it', async (t) => {
  const dsh = await knowing()
  t.after(() => dsh.stop())
  const other = await obliging(t)
  let port = dsh.port
  const { createLink } = await linkModule()
  const it = createLink({
    target: () => `http://${HOST}:${dsh.port}${K1.PATHS.mcp}`, credentials: async () => ({ clientId: ID, secret: TOKEN }), sdk: await mcpClient(),
    // The listen stream stays with the DSH; only what is dialled from now on lands elsewhere.
    fetch: (url, init) => fetch(String(url).replace(`:${dsh.port}/`, `:${port}/`), init),
  })
  t.after(() => it.stop())
  it.start()
  assert.ok(await until(() => it.status().state === LINK.state.connected), JSON.stringify(it.status()))
  await it.callTool('inbox_poll')
  port = other.port
  await assert.rejects(it.callTool('session_start', { message: TEXT }))
  await assert.rejects(it.callTool('session_start', { message: TEXT }))
  assert.deepEqual([...new Set(other.requests.map((r) => r.path))], [K1.PATHS.proof])
  assert.ok(!JSON.stringify(other.requests).includes(TEXT))
})

caseTest('LNK-PRF-UP-01', 'a token saved for http://localhost by 1.4.0', 'the target connects with it, and is not paired again: nothing to paste, no question', async (t) => {
  const dsh = await knowing()
  t.after(() => dsh.stop())
  const { link: it, pairing } = await owner(t, dsh.port, { kind: 'saved', paired: true, name: 'localhost' })
  assert.ok(await until(() => it.status().state === LINK.state.connected), JSON.stringify(it.status()))
  assert.equal(pairing().warning, null)
  assert.deepEqual(dsh.calls.filter((call) => call.name === K1.TOOL.pair), [])
})

caseTest('LNK-PRF-UP-02', 'a token saved for http://localhost, another program on 127.0.0.1', 'it gets the question for the proof alone, and the token stays saved', async (t) => {
  const other = await obliging(t)
  const { link: it, token } = await owner(t, other.port, { kind: 'saved', paired: true, name: 'localhost' })
  assert.ok(await until(() => other.requests.length >= 2), 'core did not ask twice')
  assert.notEqual(it.status().state, LINK.state.connected)
  await it.callTool('session_start', { message: TEXT })
  assert.deepEqual([...new Set(other.requests.map((r) => r.path))], [K1.PATHS.proof])
  for (const secret of [TOKEN, TEXT]) assert.ok(!JSON.stringify(other.requests).includes(secret), secret)
  assert.equal(token(), TOKEN)
})

caseTest('LNK-PRF-UP-03', 'a sign-in approved for http://localhost', 'its DSH bound it to that address: it is not sent, and Connect is offered', async (t) => {
  const dsh = await startFakeConnector()
  t.after(() => dsh.stop())
  dsh.provable = () => [REFRESH]
  const { link: it, connect } = await owner(t, dsh.port, { kind: 'grant', paired: true, name: 'localhost' })
  assert.ok(await until(() => connect.status().state === CONNECT.state.needsAuthorization), JSON.stringify(connect.status()))
  assert.equal(it.status().state, LINK.state.unset)
  assert.deepEqual(dsh.requests, [])
})

for (const [saved, same] of [
  ['http://127.0.0.1:3080', true], ['http://localhost:3080', true], ['http://localhost:3081', false], ['https://localhost:3080', false],
  ['http://[::1]:3080', false], ['http://localhost', false], [undefined, false],
]) {
  caseTest('LNK-PRF-EP-06', 'saved for ' + saved, (same ? 'is' : 'is not') + ' for http://127.0.0.1:3080', async () => {
    const { isOriginOf } = await core('link', 'target.js')
    assert.equal(isOriginOf(saved, 'http://127.0.0.1:3080'), same)
  })
}
test('LNK-PRF-EP-07 no other address takes over what was saved for localhost', async () => {
  const { isOriginOf } = await core('link', 'target.js')
  for (const origin of ['http://[::1]:3080', 'https://127.0.0.1:3080', 'https://dsh.example']) assert.equal(isOriginOf('http://localhost:3080', origin), false, origin)
})
