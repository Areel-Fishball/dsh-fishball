/** Codex as a coding agent of this computer, on a fake that speaks its app-server protocol. */
import { registerCodexCases } from './engines/codex-cases.mjs'
import { CODEX } from './engines/engines.mjs'
import { registerSessionCases } from './engines/session-cases.mjs'

registerSessionCases(CODEX)
registerCodexCases()
