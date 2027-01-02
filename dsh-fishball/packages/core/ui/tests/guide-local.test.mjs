// The third page of fishball-ui's first-run guide (guide/local.mjs), in the scripted page (guide/page.mjs) on a virtual clock: the desktop app's local DSH over a scripted
// `api/fishball-local-dsh`, with the choice of its default model, the form that connects a DSH that is there already, and the same page inside the owner's DSH (embedded). The rest of the guide is guide.test.mjs and guide-model.test.mjs.
import { registerEmbeddedCases, registerFormCases, registerLocalCases, registerLocalModelCases } from './guide/local.mjs'

registerLocalCases()
registerLocalModelCases()
registerFormCases()
registerEmbeddedCases()
