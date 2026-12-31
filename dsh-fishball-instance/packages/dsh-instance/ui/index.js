/**
 * dsh-instance-ui, host half: the embedded Fishball in the main DSH's own UI. The sidebar entry with its light, the
 * window that frames Fishball's page, and the notify prompt (browser half: src/client/client.js). It is a row of its
 * own beside dsh-instance's, so the instance keeps running with it switched off.
 *
 * - src/host/state.js holds what the browser draws; src/host/routes.js serves it with the embedded Fishball's status
 *   and one-time page address;
 * - src/host/services.js follows the instance's locator `dshInstanceChild`: Fishball's calls (a notice, the light, its
 *   look) arrive there from its own process over the instance's authenticated wire.
 *
 * `connection` is the only inject: the Fetch registry is read as a property, which Cordis refuses without it, and it
 * is a dsh-base row, so it never gates this row in practice.
 */
import { ROW } from './src/host/constants.js'
import { registerRoutes } from './src/host/routes.js'
import { followChild, reportMissing, usableChild } from './src/host/services.js'
import { createUiState } from './src/host/state.js'
import { createStreams } from './src/host/stream.js'

export const name = ROW.name
export const inject = ['connection']

export function apply(ctx) {
  const logger = ctx.logger(ROW.logger)
  const streams = createStreams(() => state.snapshot(), logger)
  const changed = () => streams.publish()
  const state = createUiState({ exposure: () => usableChild(ctx)?.exposure(), changed })
  registerRoutes(ctx, { state, streams, logger })
  ctx.effect(() => () => streams.close(), ROW.name + ': streams')
  reportMissing(ctx, logger)
  followChild(ctx, state, changed)
}
