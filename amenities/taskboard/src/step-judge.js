/**
 * The step judge (contract §7; the owner, 2026-12-07 and 2027-01-02): a step with auto-judge instructions that its session handed in as finished gets one
 * forced `step_transition` call of the Auto-update model, with two answers: done, or back to this step or an earlier one. Without a model, or when it
 * gives no valid answer, the step's task session judges (step-driver.js).
 */
import { LOG } from './constants/presentation.js'
import { JUDGE, UPDATE_LIMIT, WHY } from './updater-constants.js'
import { codePoints, extraKey, isRecord } from './input.js'
import { reviewAt, runOf } from './procedures.js'

/** Where `step` may send `procedure` back to, under per-request keys: the step itself and every earlier stage's step, and after the acceptance only those after it. */
const targetsOf = (procedure, step) => procedure.stages.slice(0, procedure.stage + 1).flatMap(({ steps }, stage) =>
  steps.filter((item) => item.merge !== true && (procedure.accepted !== true || stage >= reviewAt(procedure)) && (stage < procedure.stage || item.id === step.id))).map((item, index) => ({ id: JUDGE.targetKey(index), name: item.name, stepId: item.id }))

/** The one call's arguments when they pass the declared `tool`, re-checked here (the provider may not enforce it); else undefined. */
function verdictOf(call, tool) {
  let args
  try { args = JSON.parse(call.arguments) } catch { return undefined }
  const { verdict, redoStepId, note } = tool.parameters.properties
  const isValid = call.name === tool.name && isRecord(args) && extraKey(args, Object.keys(tool.parameters.properties)) === undefined
    && verdict.enum.includes(args.verdict) && (args.verdict === JUDGE.verdict.redo ? redoStepId.enum.includes(args.redoStepId) : args.redoStepId === undefined)
    && typeof args.note === 'string' && args.note.trim() !== '' && codePoints(args.note) <= note.maxLength
  return isValid ? { ...args, note: args.note.trim() } : undefined
}

/**
 * @param deps.model - the board's model port (model.js)
 * @returns `(task, step) => Promise<{verdict, note, stepId?} | undefined>`: `stepId` the step the work goes back to; undefined when no model answers
 */
export const createStepJudge = ({ store, model, logger }) => async function judge(task, step) {
  const route = store.read().updater.model
  if (route === null) return undefined
  const targets = targetsOf(task.procedure, step)
  const tool = JUDGE.schema(targets.map(({ id }) => id))
  // Only what the judge needs (Q12): the instruction, the auto-judge instructions, the run, the report and the targets by name.
  const data = { instruction: step.instruction, autoJudge: step.autoJudge, run: runOf(step), report: step.report.text, targets: targets.map(({ id, name }) => ({ id, name })) }
  try {
    const given = verdictOf(await model.call(route, { data, tools: [tool] }, AbortSignal.timeout(UPDATE_LIMIT.timeoutMs)), tool)
    if (given === undefined) { logger.warn(LOG.updateFailed, WHY.invalidOutput, LOG.noField); return undefined }
    const stepId = targets.find(({ id }) => id === given.redoStepId)?.stepId
    return { verdict: given.verdict, note: given.note, ...(stepId === undefined ? {} : { stepId }) }
  } catch (error) {
    logger.warn(LOG.updateFailed, error?.code ?? error?.message, error?.field ?? LOG.noField)
    return undefined
  }
}
