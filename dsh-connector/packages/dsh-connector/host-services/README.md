# `host-services`: the K3 freeze of the connector's host-only services

Types only (`*.d.ts`); nothing here runs. Requirements R-CON-11 and R-UI-10. Changing a name or a code here is a
K3 amendment.

| Service | `apiVersion` | Consumer | Declared in |
| --- | --- | --- | --- |
| `dshConnectorHandover` | 1 | the connector's own UI backend (`src/ui/`), for Hand over and Take back | [handover.d.ts](<handover.d.ts>) |
| `dshConnectorTokens` | 2 | any plugin of this DSH that runs its own MCP client against this connector ([Fishball](https://github.com/Arrosam/DSH-Fishball)'s instance row does) | [tokens.d.ts](<tokens.d.ts>) |

- Each is a Cordis service of the same process, provided by the connector's row. A consumer looks it up at
  runtime (`ctx.get`); a trailing `?` in `inject` is not optional injection in Cordis. A consumer checks
  `apiVersion` and treats any other value as the service being absent.
- None is reachable over MCP, HTTP or from a browser. None carries a token's digest or uses an entry label as a
  key. Only `dshConnectorTokens.open` answers a token value, and only to the plugin that asked.

## A token for another plugin (`dshConnectorTokens`)

`open(ownerId, {label, entryKey?, values?, create?})` makes sure the plugin holds a working value for its entry:

| The plugin's entry | Answer |
| --- | --- |
| on, and one of `values` matches it | that value; nothing changes |
| on, and no value matches | a new value for the **same** entry: the agent keeps its id, name, sessions and events; the old value stops matching, and access tokens already issued run out by themselves |
| switched off by the owner | `entry-disabled`; nothing gets round that switch |
| deleted, or never made | a new entry with `create: true`; otherwise `entry-deleted` |
| exists, but was made for another owner id or by hand | `not-owned` |
| storage or the settings refused the write | `operation-failed`; try again |

- The answer is `{ok: true, entryKey, value, agentId?}`. Keep `entryKey` (not secret) for the next call. `agentId` is
  the agent id the entry is bound to: a client that connects under another id is refused.
- `state(ownerId, entryKey)` answers `{state, online}` with `enabled`, `disabled` or `deleted`. An entry of another
  owner reads as `deleted`. There is no change event: read it when you need it.
- An empty owner id or label rejects with `TypeError`. Calls run one after another. No value is ever logged.
- The entry shows on the Access tokens page with the **Plugin** tag; the owner can switch it off or delete it there.

Version 1 of this service (`createHosted`, `entryState`, `retire`, `onChange` and the optional hosted members) is gone.
Entries it made stay valid: their owner id is the instance id they were made for.

## Frozen choices of `dshConnectorHandover`

Rows marked PROPOSED are **product choices**, frozen as they stand; the user may still change them. Rows marked
DECIDED (#n) are ones the user kept at the value review; #n is its row in
[the decisions table](<../mcp-schema/README.md#user-decisions>).

| Point | Frozen as | Source |
| --- | --- | --- |
| `handOver` refusals | `unknown-session`, `conflict`, `no-agent`; checked in that order (PROPOSED) | HAND-DT-01 |
| Unknown or deleted principal key, disabled or unpaired entry | `no-agent`, indistinguishable from a deleted entry (DECIDED #11) | HAND-DT-01 rows 7a, 8 |
| `takeBack` on an unmanaged session | `not-managed`, separate from `unknown-session`; no other refusal (DECIDED #12) | the user (K3) |
| Root sessions | both act on the root of the session they name | review UI-01 |
| `note` | optional; the event carries `''` when omitted | HAND |
| `principals()` order | the order of the entries in the connector's settings list (PROPOSED) | R-UI-10 "stable order" |
| online | an open `agent-events` listen stream, as K1's `CONNECTED` | HAND-ST-02 |
| Principal `key` stability | "stable for the life of the token entry" holds from pairing onward; an unpaired entry's key changes once, when it pairs (DECIDED #W3-3) | K3 note at the W3 merge |

## Removed

- `dshConnectorSessions` and `dshConnectorToolOverrides` in 1.4.0.
- `dshConnectorUi` and `dshConnectorTools`, and the types of the instance's `dshInstanceChild`, in 1.5.0. The sidebar
  entry and the instance belong to [Fishball](https://github.com/Arrosam/DSH-Fishball), which declares its own types.
