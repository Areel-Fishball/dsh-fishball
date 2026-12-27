/**
 * Test-only worker extension for the DISCOVERY-TOOLS system rows: read-only views of DSH's own
 * live model catalog and workspace registry (the requirement's sources), as oracles for
 * models_list / workspaces_list. No product module is imported and nothing is changed.
 */
import { workspaceRow } from 'dsh-connector-test-helpers/connector-world/workspace-row'
export function ops({ ctx, plain }) {
  return {
    /** DSH's modelController.catalog(), as DSH's model selector reads it. */
    async discoveryCatalog() { return plain(await ctx.modelController.catalog()) },
    /** DSH's workspace registry rows, in registry order. */
    async discoveryRegistry() { return ctx.workspaceRegistry.list().map((workspace) => workspaceRow(ctx.workspaceRegistry, workspace)) },
  }
}
