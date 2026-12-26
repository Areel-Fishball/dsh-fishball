/**
 * `dshConnectorTokens`: a token for another plugin of the same DSH that runs its own MCP client against this connector
 * (Fishball's instance row does). Look it up at runtime (index.d.ts) and check `apiVersion`. Types only.
 */
import type { Refusal } from './index.js'

/**
 * - `entry-disabled`: the owner switched the entry off on the Tokens tab. Nothing gets round that switch;
 * - `entry-deleted`: no such entry, and `create` was not set;
 * - `not-owned`: the entry exists but was made for another owner id, or by hand;
 * - `operation-failed`: storage or the settings refused the write; the entry is as it was. Try again.
 */
export type OpenRefusalCode = 'entry-disabled' | 'entry-deleted' | 'not-owned' | 'operation-failed'

export interface OpenRequest {
  /** The entry's label on the Tokens tab, used when an entry is made. */
  readonly label: string
  /** The entry this plugin was given before, if it remembers one. */
  readonly entryKey?: string
  /** Every token value the plugin's client holds now. */
  readonly values?: readonly string[]
  /** Make a new entry when there is none. Set it for a first installation, or when the user asked for it. */
  readonly create?: boolean
}

export interface OpenedToken {
  readonly ok: true
  /** Opaque and not secret: keep it for the next call. */
  readonly entryKey: string
  /** The value to connect with: one of `values`, or a new one, which the connector cannot show again. */
  readonly value: string
  /** The agent id this entry is bound to. A client that connects under another id is refused. Absent before the first connection. */
  readonly agentId?: string
}

export interface DshConnectorTokens {
  readonly apiVersion: 2
  /**
   * Makes sure the plugin named `ownerId` (its own stable, non-secret id) holds a working value for its entry. With a
   * value that matches nothing changes. Otherwise the same entry gets a new value, so the agent keeps its id, name,
   * sessions and events. Never logs a value.
   * @throws (rejects) TypeError for an empty owner id or label
   */
  open(ownerId: string, request: OpenRequest): Promise<OpenedToken | Refusal<OpenRefusalCode>>
  /** Read only: the entry's state, and whether its agent is connected now. An entry that is not `ownerId`'s reads as deleted. */
  state(ownerId: string, entryKey: string): { readonly state: 'enabled' | 'disabled' | 'deleted'; readonly online: boolean }
}
