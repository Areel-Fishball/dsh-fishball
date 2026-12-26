# C-UI-BACKEND: use cases and derived tables

The host half of the owner's Hand over controls. Written from the requirements (R-UI-05 / Q-G5, R-UI-10, R-ROUTE-05 /
K3) and the surface the dev session relayed. `cases.mjs` registers one test per row below, named
`<id> <row> [SDK …] <title>`. Rows marked *Q-UIB-n* follow the dev session's answers (constants.mjs `DECIDED`).

Actors: the **owner** (through the marks part's drawing, which calls the owner-only routes) and the **hand-over
service** (K3, the source of marks and targets).

## Use cases

### UIB-UC-01 Hand over an unmanaged session
- Preconditions: the backend is provided on the connector row; at least one enabled, paired principal.
- Main: the owner reads `state` → `targets` lists the enabled, paired principals in `principals()`
  order; the owner POSTs `handover {sessionId, principalKey}` → the service's `handOver(sessionId,
  principalKey)` is called with the note omitted → 200 `{ok: true, principal, state}`; the session
  appears in `marks`.
- A1: a `note` is given → it is passed as the third argument.
- E1: the service refuses (`unknown-session`, `conflict`, `no-agent`) → 409 `{ok: false, code,
  state}`, nothing changes.
- E2: the body is not JSON or not the closed shape → 400 `invalid-request`; the service is not called.
- E3: the service throws or rejects → 500 `operation-failed`.
- Postcondition: marks = `managed()`; every JSON answer is `application/json; charset=utf-8`, `no-store`.

### UIB-UC-02 Take back a managed session
- Main: POST `takeback {sessionId}` → `takeBack(sessionId)` → 200 `{ok: true, state}`; the mark goes.
- A1: with `note`. E1: refusal `unknown-session` / `not-managed` → 409. E2: bad body → 400. E3: throw → 500.

### UIB-UC-05 The live view
- Main: GET `events` → `text/event-stream`, a first frame at once, then one frame per change
  (hand-over `onChange`); each frame is
  `data: <JSON Snapshot>\n\n`.
- E1: the request is aborted → its stream ends. E2: the row unloads → every stream ends.

## Equivalence partitions

| Id | Rows |
| --- | --- |
| UIB-EP-01 targets filter | 1 enabled+paired+online → listed online; 2 enabled+paired offline → listed offline; 3 disabled → absent; 4 unpaired → absent; 5 disabled+unpaired → absent; 6 nameless → name null; 7 designated → listed like any; 8 order = `principals()` order |
| UIB-EP-02 handOver body | 1 valid without note; 2 valid with note; 3 not JSON; 4 JSON but not an object; 5 sessionId missing; 6 principalKey missing; 7 sessionId not a string; 8 principalKey not a string; 9 note not a string; 10 an extra key; 11 empty body; 12 empty-string sessionId / 12b principalKey → passed unchanged, the service's refusal → 409 *Q-UIB-4* |
| UIB-EP-03 takeBack body | 1 valid; 2 with note; 3 not JSON; 4 not an object; 5 sessionId missing; 6 sessionId not a string; 7 note not a string; 8 extra key (incl. principalKey); 9 empty-string sessionId → passed unchanged *Q-UIB-4* |
| UIB-EP-06 surface | 1 UI_ROUTE frozen, four absolute paths; 2 the four routes, each inside an effect, `requestBody: 'buffered'`, and no service; 4 the snapshot holds marks and targets only; 5 snapshot shape; 6 marks = `managed()` in its order |

## Boundary values

| Id | Values |
| --- | --- |
| UIB-BVA-02 request body UTF-8 bytes | 65536 ASCII → accepted; 65537 ASCII → 400; 65536 with multi-byte characters → accepted; over 65536 bytes but under 65536 UTF-16 units → 400; 5 a takeBack body one byte over → 400 |
| UIB-BVA-03 target count | 0, 1, 2 |
| UIB-BVA-05 note UTF-8 bytes (the live `maxMessageBytes`), both routes | the bound, one over → 400 `limit-exceeded`, the same two with three-byte characters; the bound raised → accepted at the next request |

## Decision tables

**UIB-DT-03 the handOver / takeBack route** (body valid?, service outcome → status, body, called?)

| Rule | body | service | status | answer |
| --- | --- | --- | --- | --- |
| 1 | valid | ok | 200 | handOver `{ok, principal, state}`; takeBack `{ok, state}` exactly |
| 2 | valid | each K3 refusal code | 409 | `{ok: false, code, state}`, state unchanged |
| 3 | invalid | – (not called) | 400 | `{ok: false, code: 'invalid-request'}` exactly |
| 4 | valid | throws | 500 | `{ok: false, code: 'operation-failed'}` exactly |
| 5 | valid | rejects | 500 | as rule 4 |

## State transitions

**UIB-ST-03 backend lifecycle**

| # | from | event | to |
| --- | --- | --- | --- |
| 1 | provided | the row's context is disposed | every route disposed |
| 6 | provided, streaming | end | streams end, no onChange listener left |
| 7 | ended | end | no throw |
| 9 | not provided | provide, a route path is held by another row | the error rethrown, nothing left registered |

**UIB-ST-04 stream** — #1 open → first frame = snapshot, then quiet; #2a an onChange, #2n a hand over and #2o a take back through the routes → exactly one frame = the new snapshot; #2m an onChange with nothing changed → one frame *Q-UIB-7*; #3 abort → that stream ends, others go on; #5 two streams each get every change.

## Live view over the real hand-over service (UIB-UC-07, integration with C-ROUTE)
Rows 1–5: a principal connects (light green), disconnects (red), is renamed (name in targets and
marks), is disabled (leaves targets), a new one pairs (joins targets), a hand over through the route
marks the session and a take back clears it.

## R-FIX-CUI (cui-cases.mjs)

From the requirements relayed for R-FIX-CUI (2026-11-18; UI-01, UI-02) and the dev session's port answer (routing `sessions.rootOf(id) → Promise<root | undefined>`;
a read failure → 500 `operation-failed`). The routing world's FakeSessions holds R, its child C and C's child G.

| Id | Technique | Rows |
|---|---|---|
| RFC-UI01 | DT (route × given id × root state), EP | POST handover of C, R unmanaged → 200, marks [R: B], no mark for C; of G with R managed by A → 409 `conflict`, marks unchanged; POST takeback of C, R managed → 200, no mark; R unmanaged → 409 `not-managed`; the session store unreadable → 500 `operation-failed` for both, marks unchanged |
| RFC-UI02 | BVA (N = 1, 2, 2000), ST | a stream nobody reads; N changes → a reader that starts then gets ≤ 3 frames, the last the current snapshot (N marks); stalled 2000 → draining → each later change one frame = snapshot; a draining reader sees each change in order; stalled 2000 then cancel / abort / close → the stream ends with ≤ 3 frames left; later changes do not throw; read → changes 1, 2 → read → change 3 → drain: the last frame read is the latest snapshot (3) and no frame older than one already read follows it |
