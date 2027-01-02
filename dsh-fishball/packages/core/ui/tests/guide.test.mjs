// fishball-ui's first-run guide as DSH draws it: a step of DSH's onboarding (R2) and the line over the main session's composer
// (guide/step.mjs), its first page, of Fishball's own external agents (guide/connect.mjs), its last page (guide/last.mjs), its two models (guide/choice.mjs the default one, guide/tasks.mjs the task sessions'), the test message to them (guide/test-message.mjs), its focus rings and what it hides
// of DSH's Models page (guide/focus.mjs, in a real Chromium), and the guide under the desktop app's own page (guide/cover.mjs), in the scripted page (guide/page.mjs). What its steps do is guide-model.test.mjs.
import { registerChoiceCases } from './guide/choice.mjs'
import { registerConnectCases } from './guide/connect.mjs'
import { registerCoverCases } from './guide/cover.mjs'
import { registerFocusCases } from './guide/focus.mjs'
import { registerLastCases } from './guide/last.mjs'
import { registerStepCases } from './guide/step.mjs'
import { registerTaskCases } from './guide/tasks.mjs'
import { registerTestMessageCases } from './guide/test-message.mjs'

registerStepCases()
registerConnectCases()
registerLastCases()
registerChoiceCases()
registerTaskCases()
registerTestMessageCases()
registerFocusCases()
registerCoverCases()
