// fishball-core's persona rules, registered once on the current DSH: the bold-text rule (R-B4), with
// DSH's own chat markdown parser cut from the current DSH's web frontend, and the required task start
// rule (PTS-*) in the persona and the fishball-task-dispatch skill, and who accepts a result, approves a wait and answers
// a question in the three role texts (ACC-*, DESIGN §46), and who runs a procedure and judges a stop (STEP-PERS-*, DESIGN §53),
// how what others have to know is passed on and kept (PASS-PERS-*, DESIGN §54), and that research is a task (RESEARCH-PERS-*).
// See persona/README.md.
import { registerAcceptanceCases } from './persona/acceptance-cases.mjs'
import { registerPersonaBoldCases } from './persona/cases.mjs'
import { registerPassOnCases } from './persona/pass-on-cases.mjs'
import { registerResearchCases } from './persona/research-cases.mjs'
import { registerStepCases } from './persona/step-cases.mjs'
import { registerTaskStartCases } from './persona/task-start-cases.mjs'

registerPersonaBoldCases()
registerTaskStartCases()
registerAcceptanceCases()
registerStepCases()
registerPassOnCases()
registerResearchCases()
