/**
 * Core sends no credential to a plain http target before the target proved that it knows it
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
import { LINK } from 'fishball-core/contracts'
import { SEAM_STATUS, SEAM_TARGETS } from 'fishball-shared/ui-seam'
import { startFakeConnector } from './link/fake-connector.mjs'
import { linkModule, mcpClient } from './link/link-driver.mjs'

const { provenFetch, TargetUnproven, CredentialUnknown } = await importBound(path.join(import.meta.dirname, '..', 'src', 'link', 'proof.js'))
const TOKEN = 'dsht_' + 'T'.repeat(43)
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
  ['an MCP call', HTTP, { headers: { authorization: 'Bearer a' }, body: '{"client_secret":"s"}' }, false],
  ['a refresh token over https', HTTP.replace('http:', 'https:'), { headers: FORM, body: new URLSearchParams({ refresh_token: 's' }) }, false],
]
for (const [label, url, init, asks] of REQUESTS) {
  caseTest('LNK-PRF-DT-01', label, asks ? 'asks for the proof and stops at a wrong one' : 'is sent as it is', async () => {
    const sent = []
    const fetch = provenFetch(async (input) => { sent.push(new URL(String(input)).pathname); return Response.json({}) })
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

caseTest('LNK-PRF-EP-04', 'the owner reads why', 'an unproven target has a sentence of its own in the sidebar, en and zh, that says to update the connector', async () => {
  const { targetsView } = await import('../ui/src/status/index.js')
  const target = { targetId: 't', name: 'Office', url: 'http://127.0.0.1:3080/api/agent/mcp', state: 'failed', line: { kind: UNPROVEN.state, code: UNPROVEN.code }, control: null, identity: 'pending', contributedTools: null }
  const { stripLine } = await importBound(path.join(import.meta.dirname, '..', 'src', 'status', 'line.js'))
  assert.deepEqual({ ...stripLine(UNPROVEN, target.url, { state: 'needs-configuration', code: 'x' }).line }, { kind: UNPROVEN.state, code: UNPROVEN.code }, 'Connect hid the reason')
  const snapshot = { fishball: SEAM_STATUS.fishball.on, [SEAM_TARGETS.member]: { version: SEAM_TARGETS.snapshotVersion, targets: [target] } }
  for (const [lang, words] of [['en', /did not send the token\. Update the connector/], ['zh', /没有发送令牌。请把那边的 connector 更新/]]) {
    assert.match(JSON.stringify(targetsView(snapshot, lang)), words)
  }
})
