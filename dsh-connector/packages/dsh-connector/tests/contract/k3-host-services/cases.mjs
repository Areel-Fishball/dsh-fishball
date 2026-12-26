/**
 * K3 black-box cases: the freeze of the connector's host-only service contracts, "types only".
 *
 * Techniques: EP (HAND-EP-01/02, OWNED-K3-EP: each test names its row and partition), DT (HAND-DT-01/02: the refusal
 * vocabulary each rule needs).
 *
 * Level: unit (static reading of the frozen `.d.ts` files, declarations.mjs; no product module is loaded). The behaviour
 * behind the types is ../../routing and ../../owned. Expected values: constants.mjs. Services are found by their Cordis
 * names and members by the names the contract gives them.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'dsh-connector-test-helpers/cases'
import { API_VERSION, BANNED_PACKAGE, FOLDER, HANDOVER, PROMISE, SERVICE, TOKENS } from './constants.mjs'
import { assertIncludes, assertParams, behaviourScripts, contracts, elementType, member, needDeclarations, resultCodes, serviceMembers, vocabulary } from './contracts.mjs'
import { specifiers, syntaxErrors } from './declarations.mjs'

const host = () => contracts(FOLDER.hostServices)

/** A function type `(…) => R` as {params, returns}, through type aliases; null when it is none. */
function signatureOf(c, type) {
  const t = (type ?? '').trim()
  const direct = c.m.members(`{ h: ${t} }`).get('h')
  if (direct?.method) return direct
  for (const d of c.m.decls.get(t) ?? []) if (d.kind === 'alias') return signatureOf(c, d.raw)
  return null
}
const assertDisposer = (c, found) => assert.ok(signatureOf(c, found.returns) !== null, `${found.name} returns ${JSON.stringify(found.returns)}, not a dispose function`)
const assertMembers = (members, expected, service) => assert.deepEqual(expected.filter((n) => !members.has(n)), [], `${service} lacks members; it has ${[...members.keys()].join(', ')}`)
const sorted = (list) => [...list].sort()
/** The members of a method's resolved result (`Promise` removed); the array element when it is an array. */
const resultMembers = (c, found) => c.m.members(elementType(found.returns) ?? found.returns)

const handover = () => serviceMembers(host(), SERVICE.handover)
const tokens = () => serviceMembers(host(), SERVICE.tokens)

export function registerK3Cases(sdk) {
  // ================================================================ the freeze itself: types only
  caseTest(sdk, 'K3', 'types', 'host-services: the folder holds .d.ts declarations that parse', () => {
    needDeclarations(host())
    assert.deepEqual(syntaxErrors(host().texts), [], 'declaration syntax')
  })
  caseTest(sdk, 'K3', 'types', 'host-services: types only, no behaviour code', () => {
    needDeclarations(host())
    assert.deepEqual(behaviourScripts(host()), [], 'script files with code')
  })
  caseTest(sdk, 'K3', 'types', 'host-services declarations reference no package of the Fishball set or the instance', () => {
    needDeclarations(host())
    const hits = [...host().texts].flatMap(([f, t]) => specifiers(t).filter((s) => BANNED_PACKAGE.test(s)).map((s) => f + ': ' + s))
    assert.deepEqual(hits, [])
  })
  caseTest(sdk, 'UIM-EP-01', 5, 'every host-only service carries its own literal apiVersion (hand over 1, tokens 2), so another version is told apart', () => {
    for (const [service, value] of Object.entries(API_VERSION.value)) {
      const version = member(serviceMembers(host(), service), API_VERSION.member, { method: false })
      assert.equal(version.type.trim(), value, `${service}.apiVersion is typed ${JSON.stringify(version.type)}`)
    }
  })

  // ================================================================ HAND: dshConnectorHandover (D§3.6, K)
  caseTest(sdk, 'HAND-EP-01', 1, `the service ${SERVICE.handover} is declared with ${HANDOVER.members.join(', ')}`, () => {
    assertMembers(handover(), HANDOVER.members, SERVICE.handover)
  })
  caseTest(sdk, 'HAND-EP-01', 1, 'handOver(sessionId, principalKey, note?) and takeBack(sessionId, note?): the note is optional', () => {
    assertParams(member(handover(), 'handOver'), HANDOVER.handOver)
    assertParams(member(handover(), 'takeBack'), HANDOVER.takeBack)
  })
  caseTest(sdk, 'HAND-EP-01', 1, 'onChange(fn) takes one listener and returns a dispose function', () => {
    const found = member(handover(), 'onChange')
    assertParams(found, HANDOVER.onChange)
    assertDisposer(host(), found)
  })
  caseTest(sdk, 'HAND-EP-01', 5, 'the service has no session read, approval, question, prompt or answer member', () => {
    assert.deepEqual([...handover().keys()].filter((n) => HANDOVER.forbiddenMember.test(n) && !HANDOVER.members.includes(n)), [])
  })
  // Re-baselined by C-WIRE-2 (the user's q5, "Remove agentToken entirely"): no `designated` field.
  caseTest(sdk, 'HAND-EP-01', 5, 'principals() entries carry key, name, id, online, enabled, paired (no designated, C-WIRE-2 q5) and no token or entry label', () => {
    const entry = resultMembers(host(), member(handover(), 'principals'))
    assertMembers(entry, HANDOVER.principalFields, 'a principals() entry')
    assert.equal(entry.has(HANDOVER.withdrawnField), false, 'principals() still carries designated')
    assert.deepEqual([...entry.keys()].filter((n) => HANDOVER.secretField.test(n)), [], 'secret-looking fields')
  })
  caseTest(sdk, 'HAND-EP-01', 5, 'managed() entries carry sessionId and principal {key, name, id}, and no secret field', () => {
    const entry = resultMembers(host(), member(handover(), 'managed'))
    assertMembers(entry, HANDOVER.managedFields, 'a managed() entry')
    const principal = host().m.members(entry.get('principal').type)
    assertMembers(principal, ['key', 'name', 'id'], 'managed().principal')
    assert.deepEqual([...principal.keys()].filter((n) => HANDOVER.secretField.test(n)), [], 'secret-looking fields')
  })
  caseTest(sdk, 'HAND-EP-01', 5, 'a nameless principal is allowed: principal name may be null (requirements 1.20, R-NAME-08)', () => {
    const name = resultMembers(host(), member(handover(), 'principals')).get('name')
    assert.ok(/\bnull\b/.test(name.type) || name.optional, 'principals().name is typed ' + name.type)
  })

  caseTest(sdk, 'HAND-EP-02', 5, 'the freeze states the stable order of principals() (R-UI-10, K)', () => {
    const found = member(handover(), 'principals')
    const docs = [found.doc, ...(host().m.decls.get(elementType(found.returns) ?? '') ?? []).map((d) => d.doc)].join(' ')
    assert.match(docs, HANDOVER.orderWords, 'principals() documents no order')
  })

  caseTest(sdk, 'HAND-DT-01', '1, 2, 6, 7, 7a', 'handOver refusal codes are a frozen vocabulary holding no-agent, conflict, unknown-session', () => {
    assertIncludes(resultCodes(host(), member(handover(), 'handOver')), HANDOVER.handOverCodes, 'handOver codes')
  })
  caseTest(sdk, 'HAND-DT-01', '3–5', 'handOver success returns {ok: true, principal}', () => {
    const result = host().m.members(member(handover(), 'handOver').returns)
    assertMembers(result, ['ok', 'principal'], 'handOver result')
  })
  caseTest(sdk, 'HAND-DT-02', '3, 4', 'takeBack refusals: unknown-session, and a separate code for an unmanaged session (K)', () => {
    const codes = resultCodes(host(), member(handover(), 'takeBack'))
    assertIncludes(codes, HANDOVER.takeBackCodes, 'takeBack codes')
    assert.ok([...codes].some((code) => !HANDOVER.takeBackCodes.includes(code)), 'no code for "session not managed": ' + JSON.stringify([...codes]))
  })

  // ================================================================ dshConnectorTokens, version 2
  const same = (part, title, fn) => caseTest(sdk, 'OWNED-K3-EP-01', part, title, fn)
  same('members', `the service ${SERVICE.tokens} is exactly ${TOKENS.members.join(', ')}`, () => {
    assert.deepEqual(sorted(tokens().keys()), sorted(TOKENS.members))
  })
  same('open request', `open(ownerId, request) takes {${Object.keys(TOKENS.request).join(', ')}}, only ${TOKENS.required.join(', ')} required`, () => {
    const [owner, request] = assertParams(member(tokens(), 'open'), TOKENS.open)
    assert.equal(owner.type.trim(), 'string')
    const fields = host().m.members(request.type)
    assert.deepEqual(Object.fromEntries([...fields].map(([name, f]) => [name, f.type.trim()])), { ...TOKENS.request })
    assert.deepEqual([...fields.values()].filter((f) => !f.optional).map((f) => f.name), [...TOKENS.required])
  })
  same('open answer', `open resolves {${TOKENS.opened.join(', ')}} (only ${TOKENS.optional.join(', ')} optional) or refuses with exactly ${TOKENS.refusals.join(', ')}`, () => {
    const found = member(tokens(), 'open')
    assert.match(found.returns, PROMISE, 'open is asynchronous')
    const opened = host().m.members(TOKENS.openedType)
    for (const type of [TOKENS.openedType, TOKENS.refusalType]) assert.match(found.returns, new RegExp(String.raw`\b${type}\b`))
    assert.deepEqual(sorted(opened.keys()), sorted(TOKENS.opened))
    assert.deepEqual([...opened.values()].filter((f) => f.optional).map((f) => f.name), [...TOKENS.optional])
    assert.deepEqual(sorted(vocabulary(host(), TOKENS.refusalType).literals), sorted(TOKENS.refusals))
  })
  same('state', `state(ownerId, entryKey) is synchronous and answers {${TOKENS.stateFields.join(', ')}}, state exactly ${TOKENS.states.join(', ')}`, () => {
    const found = member(tokens(), 'state')
    assertParams(found, TOKENS.state)
    assert.doesNotMatch(found.returns, PROMISE)
    const answer = host().m.members(found.returns)
    assert.deepEqual(sorted(answer.keys()), sorted(TOKENS.stateFields))
    assert.equal(answer.get('online').type.trim(), 'boolean')
    assert.deepEqual(sorted(vocabulary(host(), answer.get('state').type).literals), sorted(TOKENS.states))
  })
  for (const [name, points] of [['open', TOKENS.openDoc], ['state', TOKENS.stateDoc]]) for (const [what, pattern] of points) {
    same(`${name} documents`, `${name} documents: ${what}`, () => assert.match(member(tokens(), name).doc.replace(/\s*\n\s*\*\s*/g, ' '), pattern))
  }
}
