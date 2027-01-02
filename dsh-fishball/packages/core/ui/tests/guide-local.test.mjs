// The desktop app's local DSH in fishball-ui's first-run guide: its row on the second page with the choice of its default model, over a scripted `api/fishball-local-dsh`, in the
// scripted page (guide/page.mjs) on a virtual clock, and the same page inside the owner's DSH (embedded), and the external agents of a connected DSH. The rest of that page is guide.test.mjs and guide-model.test.mjs.
import { registerAgentCases, registerEmbeddedCases, registerLocalCases, registerLocalModelCases } from './guide/local.mjs'

registerLocalCases()
registerLocalModelCases()
registerEmbeddedCases()
registerAgentCases()
