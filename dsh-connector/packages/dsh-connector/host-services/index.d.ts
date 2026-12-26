/**
 * Host-only service contracts of the connector (task K3; requirements R-CON-11, R-UI-10). Types only:
 * nothing here runs. The prose freeze is `README.md` beside this file.
 *
 * Every service is a Cordis service provided in-process to plugins of the same DSH. None is
 * reachable over MCP, HTTP or from a browser. Only `dshConnectorTokens.open` answers a token value,
 * and only to the plugin that asked. Each service has its own `apiVersion` (README.md lists them); a
 * consumer treats any other value as the service being absent.
 *
 * Values marked PROPOSED are product choices: frozen as they stand (decided 3 = A), and the user may
 * still change them.
 */

/** Disposes what a registration created. Idempotent: a second call does nothing. */
export type Dispose = () => void

/** A refusal returned as data (never thrown) by a host-only service. */
export interface Refusal<Code extends string> {
  readonly ok: false
  readonly code: Code
}

export type { DshConnectorHandover, HandoverPrincipal, ManagedSession, PrincipalRef, HandOverResult, TakeBackResult, HandOverRefusalCode, TakeBackRefusalCode } from './handover.js'
export type { DshConnectorTokens, OpenRequest, OpenedToken, OpenRefusalCode } from './tokens.js'

import type { DshConnectorHandover } from './handover.js'
import type { DshConnectorTokens } from './tokens.js'

/**
 * The services as DSH declares its own: members of the cordis `Context`. A consumer must load and
 * report without the provider, so it looks the service up at runtime (`ctx.get(name)`, or a
 * `ctx.inject([name], …)` sub-scope) and does not list it in its own `inject`: Cordis treats a
 * trailing `?` literally, and every listed key gates the row's activation.
 *
 * Resolving this augmentation needs `@deepseek-ai/cordis` (a DSH peer) in the consumer's types.
 */
declare module '@deepseek-ai/cordis' {
  interface Context {
    dshConnectorHandover: DshConnectorHandover
    dshConnectorTokens: DshConnectorTokens
  }
}
