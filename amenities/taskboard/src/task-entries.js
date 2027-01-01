/**
 * The task role's board entries (DESIGN §41.1, split task B01): what a task Session may do on the board, and the
 * one guard every such entry passes. Main keeps the whole management surface (tools.js, mounted only on the main
 * identity); a task gets only the operations listed in TASK_OPERATIONS, never Project or whole-board writes, any
 * attach or detach, or an owner decision (approve, send back, drop, reopen: the owner's routes alone).
 *
 * The guard runs inside each entry's own `execute`, so a model step, `ctx.tools.execute` and a direct call of the
 * definition all pass it, and it runs before the operation's work starts: a refused call reaches no close, managed
 * session query, board write or wake, so nothing has to be undone afterwards. Core's guarded registration (S02,
 * `taskTools.register`) first proves the call's `taskId` is the calling Session's persisted binding; this guard then
 * re-checks the caller against the setup it was registered for and narrows the arguments the operation receives.
 */
import { HOST, TOOL } from './constants/host.js'
import { PROMPT_WATCH } from './constants/prompt-watch.js'
import { CLOSED_STATUSES } from './constants/statuses.js'
import { LIMITS } from './constants/persistence.js'
import { PROCEDURE } from './constants/procedures.js'
import { ACCEPTANCE, PAUSE } from './constants/acceptance.js'
import { BLOCK } from './blocks.js'
import { CODE } from './constants/transitions.js'
import { extraKey, isRecord, refusal } from './input.js'
import { REVIEW } from './reviews.js'
import { boardTool, fieldsOf } from './tools.js'

/** Field descriptions more than one own operation declares. */
const OWN_FIELD = Object.freeze({
  expectedVersion: 'Optional: your task version as you read it; a changed task is refused stale.',
  block: `Required with ${PROCEDURE.stepAction.block}: {reason, hook}. reason: what blocks you and the condition that clears it (nonblank, up to ${BLOCK.reasonChars.max} characters). hook: exactly one {kind: "${PAUSE.time}", at}, {kind: "${PAUSE.prerequisites}", needs: ["…"]} (what must be there first, in words: 1–${ACCEPTANCE.needs.max} needs of up to ${ACCEPTANCE.needs.chars.max} characters each) or {kind: "userFeedback", cardId, questionId} (an unanswered question of your own ask_user card).`,
})

/**
 * The task role's operations: `{name, description, fields: {[field]: description}, run(service, args, exec)}`. Empty in
 * B01 (the owner, 2026-12-18): each own operation (reading its card, blocking itself, submitting for review, arming
 * its watch, appending to its note) is added by its own split task, with that task's rules and negative checks.
 * B02 added the read of its card.
 * B03 added its block: a wait for a time or for what it needs is a request its manager judges (DESIGN §46.4), never another card's status.
 * C04 let that block wait for the owner's decision: a link to a question its own Session filed with ask_user.
 * L02 added its submission: its manager looks at it, then the owner is asked (DESIGN §46.1); accepting it stays the owner's.
 * A02 added a watching task's arm of its own watch with a definition it submits; docs/design/simple-watch the watch with a prompt.
 * B07 added a restricted taskboard_step for the task's own step: done/skip/block on the current stage, redo on the current or an earlier stage (no revise or procedure library edit).
 * B06 added appending one ordered requirement addition to its own card.
 * U12 added publishing the latest report on its own card.
 * PS1-WORKER added asking its Project manager (exchanges.js), the task's first address for a business decision.
 * Declare flat fields: the guard checks top-level arguments only, so an operation must not pass caller data on to
 * `service.update` (or any write) unfiltered; its `run` keeps the board's own rules for what it changes. `exec` is
 * the call's execution, already proven to be the setup's own Agent: who is calling is read from it, never from args.
 */
export const TASK_OPERATIONS = Object.freeze([
  /**
   * B02: the caller's own card, nothing else. It declares no field, so the guard refuses main's selectors (`taskIds`,
   * `project`, `id`) by name: the read cannot be widened to another card, a mix of cards, a Project or the board.
   */
  Object.freeze({
    name: TOOL.readOwn,
    description: 'Read your own task card: its goal, acceptance criteria, background, the owner\'s words, note, status, version, procedure steps, review, block, attached work sessions, wake state, allowed status changes and recent activity. It reads only the task this session is bound to; no other task and no board-wide data.',
    fields: Object.freeze({}),
    run: (service, { taskId }) => service.readOwn({ taskId }),
  }),
  /**
   * B03: the caller asks to wait, or blocks its own card on its own question card. It declares no `status` or `id`, so it can
   * neither move another card nor set any status but blocked; the card written is always the guard's `taskId`, and it names
   * no other task.
   */
  Object.freeze({
    name: TOOL.blockOwn,
    description: `Ask to let your own task wait when there is nothing useful it can do now: say what blocks you and what lets you go on. Your Project manager judges whether the wait is genuine, so ask only for one that is; first do all the work that does not depend on it. Exactly one hook: {kind: "${PAUSE.time}", at: a future instant (ISO with time zone, or epoch milliseconds)}, or {kind: "${PAUSE.prerequisites}", needs: ["…"]}: what must be there first, each need in your own words. You name no other task: your manager finds the one that delivers it or creates it. It answers your requestId; then end your turn. When it is approved your task is blocked and you are woken once the wait is over; when it is refused you are woken with the reason and go on. Asking again replaces the earlier request. Refused while an attached work session is running or waiting. Only {kind: "userFeedback", cardId, questionId} blocks at once, for a high-risk approval only the owner can give: first file the question with ask_user, then name that card and question here (it must still be unanswered; one card per decision, never a second one); only the owner’s answer unlocks it, and while it waits you cannot ask for another wait or submit. You cannot drop or approve your own task. It changes only your own task; a refusal changes nothing.`,
    fields: Object.freeze({ block: OWN_FIELD.block, expectedVersion: OWN_FIELD.expectedVersion }),
    run: (service, { taskId, block, expectedVersion }) => service.blockOwn({ taskId, block, expectedVersion }),
  }),
  /**
   * L02: the caller submits its own card's result: to its manager first, then to the owner. It declares no `status` or `id`, so it can
   * only move its own card to awaiting_review; approving or sending it back is the owner's alone (their routes).
   */
  Object.freeze({
    name: TOOL.submitOwn,
    description: 'Submit your own task\'s result when its work is finished and you checked it yourself. Your task becomes awaiting_review with your review: your Project manager looks at it against the goal and acceptance criteria first, then the owner is asked to accept it. A send-back of either reaches you with what is missing, after which you continue and submit again. Submitting again while it awaits review replaces your pending review, and a decision on the earlier one is then refused. Refused, changing nothing, while a procedure step is unfinished, while an attached work session is running, waiting or in an unknown state, or on a closed task. It changes only your own task.',
    fields: Object.freeze({
      review: `Required: {whatToReview, howToVerify}. whatToReview: what your manager and the owner are accepting; howToVerify: the steps or evidence they can use to check it (each nonblank, up to ${REVIEW.text.max} characters).`,
      expectedVersion: OWN_FIELD.expectedVersion,
    }),
    run: (service, { taskId, review, expectedVersion }) => service.submitOwn({ taskId, review, expectedVersion }),
  }),
  /**
   * The caller's own watch (prompt-watch.js): what it waits for outside is checked for it, and it is not reminded while it waits for nothing else.
   * `hook` is the trigger of an old watching card (A02): the definition is submitted whole and saved with the arm in one write.
   * The author is the calling Session (`exec.agent.id`), re-checked against the card's binding in that write.
   */
  Object.freeze({
    name: TOOL.watchOwn,
    description: `The watch of your own task, for when it waits for something outside: each time the countdown ends, a new session that knows only your prompt checks once. Exactly one of two uses. watch {prompt, everyMinutes?}: set it, or change what you name of it; null ends it. Each check is one model turn (every minute: up to 1,440 a day). While a watch you set runs the task may stand still, so end your turn; what else needs you (a hook that resolved, a step that is due, words of the owner or your manager, a work session that stopped without a report) still wakes you, and setting the watch again ({} keeps it) says that you only wait for the watch; when it has found something it stops, watch.found on your card says what, and you are woken to go on; found in an answer of this tool is what the watch had found before this call. hook: only for an old watching task with a timer or time trigger, to arm it again after it fired and you carried out the reaction in your note. You cannot drop your own watching task. A refusal changes nothing. It changes only your own task.`,
    fields: Object.freeze({
      watch: `{prompt, everyMinutes?}. prompt: what to check, where and how, and what counts as found; the check knows nothing else, 1–${PROMPT_WATCH.promptChars.max} characters. everyMinutes: a whole number from 1 (default ${PROMPT_WATCH.defaultMinutes}).`,
      hook: `Old watching tasks only: {title, kind: "timer", delayMs} (fires delayMs milliseconds from now, a whole number above 0) or {title, kind: "time", at} (fires at a future instant: ISO with time zone, or epoch milliseconds). title: what it waits for, 1–${LIMITS.titleChars.max} characters.`,
      expectedVersion: OWN_FIELD.expectedVersion,
    }),
    run: (service, args, exec) => service.watchOwn(args, exec.agent.id),
  }),
  /**
   * B06: the caller appends one ordered requirement addition to its own card without replacing the original brief,
   * owner's words or note. It declares no `id`, `status`, `title` or `note`, so it can only append here; the guard
   * (S02 plus this entry) refuses another task's id before any write or queue record.
   */
  Object.freeze({
    name: TOOL.appendOwn,
    description: 'Append one supplementary requirement to your own task card without replacing its original brief (goal, criteria, background), the owner\'s words or its note. Additions stay in commit order with stable ids and are listed after the original requirements. It changes only your own task; a refusal changes nothing.',
    fields: Object.freeze({
      text: 'Required: the requirement addition to append (a nonblank string, exact text kept).',
      expectedVersion: OWN_FIELD.expectedVersion,
    }),
    run: (service, { taskId, text, expectedVersion }) => service.appendOwn({ taskId, text, expectedVersion }),
  }),
  /**
   * PS1-WORKER: the caller asks the manager of its own card. It names no Project or recipient: the board addresses the
   * task's manager as committed, so a request can reach nobody else and creates no owner question by itself.
   */
  Object.freeze({
    name: TOOL.askProject,
    description: 'Ask your Project manager for a business decision, a scope or priority change, an extra authorization, or coordination with another task. Ask here first, before any owner card: your manager answers within what the owner already decided, or passes it on to the Project session above, and only what no Project can decide goes to the owner; your task is then blocked until they answer. Engineering choices are yours; do not ask for them. The answer reaches you as a message that says who decided it; a manager\'s answer never approves a high-risk permission request. While a request is open your task may stand still: stop only what depends on it, stop anything unsafe at once, and end your turn when nothing else is left. It is recorded on your own card; a refusal changes nothing.',
    fields: Object.freeze({
      question: 'Required: what you need decided, with the facts, the options, their effects and your recommendation.',
      stepId: 'Optional: the id (ps_…) of the one current step that waits for the answer; required for your manager to escalate it while your task runs a procedure.',
    }),
    run: (service, { taskId, question, stepId }) => service.askProject({ taskId, question, stepId }),
  }),
  /**
   * U12: the caller publishes the latest report on its own card. It declares no id/status/note/review, so only its own
   * verified task can receive it; the board stores just this latest report and ordinary updates never replace it.
   */
  Object.freeze({
    name: TOOL.reportOwn,
    description: 'Publish the latest report on your own task card: your plan, how far the work is, a result, anything your manager or the owner should see. A final chat text does not reach your manager. The text replaces your card\'s previous latest report, so say where the task stands as a whole, not only what is new. Only your own task can receive it; a refusal changes nothing.',
    fields: Object.freeze({
      text: 'Required: the report text to show on your card (a nonblank string, exact text kept).',
      expectedVersion: OWN_FIELD.expectedVersion,
    }),
    run: (service, { taskId, text, expectedVersion }) => service.reportOwn({ taskId, text, expectedVersion }),
  }),
  /**
   * The caller gives up its own task (owner, 2026-12-23). It declares only why and how far it got: no status, id or Project,
   * so it can neither close the task nor choose who is told; the caller is `exec.agent`.
   */
  Object.freeze({
    name: TOOL.giveUpOwn,
    description: `Give up your own task, as the last resort. The order: first ask your Project manager with ${TOOL.askProject} (a missing requirement, scope, resources, another way), and act on the answer; if a condition could still let you go on, ask to wait for it instead; give up only when neither solves it. Your manager is told at once, with your reason and progress, and decides what happens. It does not close, drop or block your task and stops no work session (stop yours first when they should not run on). Then end your turn and wait for your manager. Name no path, password or token in the text. A refusal changes nothing.`,
    fields: Object.freeze({
      reason: 'Required: why the task cannot be completed, and what your Project manager could not solve.',
      progress: 'Required: what is done and what is left.',
    }),
    run: (service, { taskId, reason, progress }, exec) => service.giveUpOwn({ taskId, reason, progress }, exec.agent.id),
  }),
  /**
   * B07: the task's own procedure step, under the same name as main's step tool but only in a task Session's scope and with
   * the guard's taskId. It keeps the existing step rules and close, but never accepts `stages`/`revise` (no procedure editing).
   */
  Object.freeze({
    name: TOOL.step,
    description: 'Advance your own task\'s procedure step: done, skip and block act on a step of your own task\'s current stage; redo may target a step of the current or an earlier stage. action "done" ends an open step: its work session is stopped and stays with your task, on no step; a step flagged for the owner\'s review instead needs review {whatToReview, howToVerify} and waits for the owner, and done of the last step may carry your task\'s final review, which your Project manager looks at first. "skip" ends an unfinished non-review current step. "redo" reopens a non-review step as a new run that needs a work session, only when no current step awaits the owner\'s review and it rewinds no owner-approved step; its own and any later unfinished steps\' sessions are stopped and stay with your task; optional note says what to fix. To put a session of your task that is on no step to work on a step, send it session_message with that stepId; or start a new one. "block" asks to let the step wait, with exactly one hook as in taskboard_block_own: your Project manager judges it and the answer carries your requestId; only for "userFeedback" it blocks at once: first file the question with ask_user and name its cardId and questionId here. A task can never skip or redo past the owner\'s review (OWNER_REVIEW_REQUIRED), give up a step waiting on its own pending owner question (OWNER_QUESTION_PENDING), and editing later stages is not available to a task. It changes only your own task; a refusal changes nothing.',
    fields: Object.freeze({
      action: `Required: ${PROCEDURE.stepAction.done} | ${PROCEDURE.stepAction.skip} | ${PROCEDURE.stepAction.redo} | ${PROCEDURE.stepAction.block}.`,
      stepId: 'Required: the id (ps_…) of a step of your own task: a current-stage step for done, skip or block; redo may name a step of the current or an earlier stage.',
      expectedVersion: OWN_FIELD.expectedVersion,
      review: `Required with ${PROCEDURE.stepAction.done} on a review step: {whatToReview, howToVerify} (each nonblank, up to ${REVIEW.text.max} characters); the step waits for the owner, never self-approved. On the last step it may carry your task\'s final review.`,
      note: `Optional with ${PROCEDURE.stepAction.redo}: why the step is redone, up to ${PROCEDURE.noteChars.max} characters; kept on the step for its next work session.`,
      block: OWN_FIELD.block,
    }),
    run: (service, args, exec) => service.stepOwn(args, exec?.signal),
  }),
])

const TASK_ENTRY = Object.freeze({
  /**
   * Fields an operation may not declare: the task id is the guard's (core declares it, this guard pins it), and
   * `id` is how the main tools select any card, so an entry taking it could be pointed at another task.
   */
  reserved: Object.freeze([HOST.taskIdArgument, 'id']),
  /** The argument whose closing values (done: the owner's approval; dropped: main's or the owner's discard) a task never sets. */
  statusField: 'status',
  reservedField: 'fishball-taskboard taskEntries: an operation needs a fields record without a taskId or id field',
})

/**
 * The task role's tool definitions for one task Session's setup (index.js, `manager.registerTaskSetup`).
 * @param {{service: object, agent: object, identity: {taskId: string}}} setup - the board service, and the Agent and
 *   identity core's task setup received.
 * @param {ReadonlyArray<object>} [operations] - the operations to expose (TASK_OPERATIONS).
 * @returns {object[]} one DSH ToolDefinition per operation. Its `execute` answers, without calling `run`:
 *   `task-not-owned` for another Agent than `agent` or a `taskId` that is not exactly `identity.taskId`;
 *   `invalid-input` naming the first argument that is neither `taskId` nor a declared field; `SELF_CLOSE_NOT_ALLOWED`
 *   for a `status` of done or dropped. Otherwise it calls `run` once with `{taskId: identity.taskId}` and the
 *   declared fields passed, and the execution, and answers its value (a refusal it throws is answered as the refusal
 *   value).
 * @throws {TypeError} for an operation without a `fields` record or declaring a `taskId` or `id` field, before any
 *   definition is made.
 */
export function taskEntries({ service, agent, identity }, operations = TASK_OPERATIONS) {
  const malformed = ({ fields }) => !isRecord(fields) || TASK_ENTRY.reserved.some((name) => Object.hasOwn(fields, name))
  if (operations.some(malformed)) throw new TypeError(TASK_ENTRY.reservedField)
  return operations.map(({ name, description, fields, run }) => {
    const declared = Object.keys(fields)
    /** The arguments the operation may see, or a thrown refusal. */
    function admitted(args, exec) {
      if (exec?.agent !== agent || args[HOST.taskIdArgument] !== identity.taskId) throw refusal(CODE.taskNotOwned)
      const extra = extraKey(args, [HOST.taskIdArgument, ...declared])
      if (extra !== undefined) throw refusal(CODE.invalidInput, extra)
      if (CLOSED_STATUSES.includes(args[TASK_ENTRY.statusField])) throw refusal(CODE.selfCloseNotAllowed, TASK_ENTRY.statusField)
      const passed = declared.filter((field) => Object.hasOwn(args, field)).map((field) => [field, args[field]])
      return { [HOST.taskIdArgument]: identity.taskId, ...Object.fromEntries(passed) }
    }
    return boardTool(name, description, fieldsOf(fields), async (args, exec) => run(service, admitted(args, exec), exec))
  })
}
