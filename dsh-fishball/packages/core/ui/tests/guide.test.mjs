// fishball-ui's first-run guide as DSH draws it: a step of DSH's onboarding (R2) and the line over the main session's composer
// (guide/step.mjs), and the guide under the desktop app's own page (guide/cover.mjs), in the scripted page (guide/page.mjs). What its
// steps do is guide-model.test.mjs.
import { registerCoverCases } from './guide/cover.mjs'
import { registerStepCases } from './guide/step.mjs'

registerStepCases()
registerCoverCases()
