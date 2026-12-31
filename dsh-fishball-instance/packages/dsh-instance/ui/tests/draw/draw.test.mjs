// The sidebar row's rows (USE-CASES.md): the window, its hint and Retry link, the fish and its light, the notify prompt, Fishball's name and page URL, a restart under an open window.
// Registered once per DSH version of the run.
import { eachSdk } from '@dsh-instance/test-helpers/cases'
import { registerFrameReadyCases } from './frame-ready-cases.mjs'
import { registerUDrawCases } from './cases.mjs'
import { registerUDrawPolishCases } from './polish-cases.mjs'
import { registerIconDrawCases } from './icon-cases.mjs'
import { registerCuiDrawCases } from './cui-cases.mjs'
import { registerCheckingCases } from './checking-cases.mjs'
import { registerStreamCases } from './stream-cases.mjs'
import { registerVisibilityCases } from './visibility-cases.mjs'
import { registerHostedPageCases } from './hosted-page-cases.mjs'
import { registerHostedNameCases } from './hosted-name-cases.mjs'
import { registerOpenWindowCases } from './open-window-cases.mjs'
import { registerRestartCases } from './restart-cases.mjs'
import { registerRestartRecoveryCases } from './restart-recovery-cases.mjs'

eachSdk((version) => {
  registerStreamCases(version)
  registerCheckingCases(version)
  registerUDrawCases(version)
  registerFrameReadyCases(version)
  registerUDrawPolishCases(version)
  registerIconDrawCases(version)
  registerCuiDrawCases(version)
  registerVisibilityCases(version)
  registerHostedPageCases(version)
  registerHostedNameCases(version)
  registerOpenWindowCases(version)
  registerRestartCases(version)
  registerRestartRecoveryCases(version)
})
