/** Antigravity as a coding agent of this computer, on a fake that speaks the Agent Client Protocol as `agy acp` does. */
import { registerAntigravityCases } from './engines/antigravity-cases.mjs'
import { ANTIGRAVITY } from './engines/engines.mjs'
import { registerSessionCases } from './engines/session-cases.mjs'

registerSessionCases(ANTIGRAVITY)
registerAntigravityCases()
