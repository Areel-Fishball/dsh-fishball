/** Claude Code as a coding agent of this computer, on a fake that speaks its stream-json protocol. */
import { registerClaudeCases } from './engines/claude-cases.mjs'
import { CLAUDE } from './engines/engines.mjs'
import { registerSessionCases } from './engines/session-cases.mjs'

registerSessionCases(CLAUDE)
registerClaudeCases()
