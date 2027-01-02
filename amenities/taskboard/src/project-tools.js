/**
 * The own-Project manager tool surface shared by a Project session (trusted identity.projectId) and
 * main's Default-pinned entries (projectId p_default). Descriptions and fields only; the guard and
 * wiring live in project-entries.js, and the board rules in board.js/service.js/procedure-service.js.
 */
import { PROMPT_WATCH, WATCH_ACTION } from './constants/prompt-watch.js'
import { ACCEPTANCE } from './constants/acceptance.js'
import { TASK_ACTION } from './constants/exchanges.js'
import { BLOCK } from './blocks.js'
import { TASK_SESSIONS_SETTING } from './config.js'
import { HOST, TOOL } from './constants/host.js'
import { LIMITS } from './constants/persistence.js'
import { PROCEDURE } from './constants/procedures.js'
import { PROJECT, PROJECT_DRAWN, SAVED_ICONS } from './constants/projects.js'
import { INITIAL_STATUSES_BY_KIND, STATUS, TASK_KIND } from './constants/statuses.js'

const open = [STATUS.blocked, STATUS.awaitingReview, STATUS.done, STATUS.dropped].join(' | ')

/** Where taskboard_add may write: main's watches reach every Project (the owner, 2026-12-24), nothing else does. */
const ADD_SCOPE = 'Omit project or set it to your own Project; any other Project is refused project-not-owned, except that main may name any active Project in a call whose items are all watching tasks.'

/** The coordinator-message tool main mounts (never a Project session). */
export const PROJECT_MESSAGE_TOOL = Object.freeze({
  name: 'taskboard_project_message',
  description: `Send one coordinator message to a non-Default Project's Project session (Q4), for something its brief does not already ask, to go on with interrupted work, or when the owner wants work done again; then say so plainly. The project may be a Project ID (p_…) or an exact path. The exact text is queued once on that Project's Project session lane and wakes/resumes it if idle (queued for its next turn when busy); main never talks to a task session directly and cannot write that Project's tasks. Refusals: ${PROJECT.defaultName} -> default-project; unknown Project -> project-not-found; an archived one is not found either; no bound active Project session/legacy/starting/start-failed -> project-session-unavailable. The call commits no board change and bumps no revision. The message is coordinator input, never the owner's words.`,
  fields: Object.freeze({
    project: 'The target Project: its ID (p_…) or exact path ("Work/Fishball"). Non-Default only.',
    text: 'The coordinator message to deliver to that Project session (a nonblank string, exact text kept).',
  }),
})

/** Descriptions of the own-Project manager tools (same names in a Project session and main's Default surface). */
export const OWN_PROJECT_TEXT = Object.freeze({
  read: `Read the index of your Project board: every task as id, title, status and project_id (with leadFailure when its own session stopped or did not start). For a task’s details, pass its id in taskIds: brief, note, version, attached sessions, wake state, allowed status changes, latest report and recent activity. A Project session sees only its own Project: its direct tasks, a read-only subtree summary, the procedures available to it and connected targets; it never sees another Project's tasks, main-only memos or unassigned sessions. taskIds takes only your own direct tasks; pass project with your own Project ID or exact path (any other Project is refused project-not-owned). A closed task record keeps its brief, note, latest report, activity and approved review, never the task session transcript.`,
  taskIds: 'Optional: a JSON array of task ids (t_…) to read in full, direct tasks of your own Project (any other is refused task-not-in-project); omit for the index.',
  project: 'Optional: your own Project ID (p_…) or exact path; any other Project is refused project-not-owned.',
  add: `Add work tasks and watching tasks to your own Project only (main: ${PROJECT.defaultName}; a Project session: its own Project). ${ADD_SCOPE} First check that no task there, open or finished, already covers the request, unless the owner wants it done again; then say so plainly in the task. Check too whether the task’s theme now needs its own child Project. Every task needs a status: ${STATUS.inProgress} for work that should start now, ${STATUS.blocked} with block {reason, hook} for work that waits, or ${STATUS.watching} (kind "watching") for a watching task, which is only {kind, watch, title?}. Work items require nonblank goal, acceptance criteria and background. Each new work task gets its own task session at once, briefed with its goal, acceptance criteria, background and the owner's words; a watching task has none. One invalid item refuses the whole call. ${PROMPT_WATCH.rule}`,
  addProject: `Optional: the Project ID or exact path for every task in this call; omit for your own Project. ${ADD_SCOPE}`,
  tasks: `A JSON array of 1 or more items {title, goal, criteria, background, note?, status, kind?, block?, procedure?, watch?}: title 1–${LIMITS.titleChars.max} characters, note optional. Work items require nonblank goal, criteria, background. status: ${INITIAL_STATUSES_BY_KIND[TASK_KIND.work].join(' | ')} for work, ${INITIAL_STATUSES_BY_KIND[TASK_KIND.watching].join(' | ')} for a watching item. kind: "${TASK_KIND.work}" (default) or "${TASK_KIND.watching}". A watching item takes only kind, watch, title (else the prompt's first line) and status. block: required with blocked, refused otherwise; same shape as ${TOOL.update}. procedure: a procedure ID available to your Project, or a temporary {name, stages, after?}. The host records the owner's own words from this turn by itself.`,
  update: `Update one direct task of your own Project, or move it out to another active Project (send only id, project_id and optionally expectedVersion). Foreign tasks are refused task-not-in-project before any change. Marking a task dropped (or done: only a submitted result, and refused OWNER_ACCEPTS_TASKS while the owner accepts the task themself) closes it and stops/releases/detaches its attached sessions. {id, watch} sets or changes a task's watch. Main may do that, and drop a watching task with {id, status: "dropped"}, in every Project; any other change of another Project's task is refused. Status rules are enforced by the host: in_progress is host-driven; blocked needs a hook; awaiting_review needs a review, which is with the owner at once, as you looked at the result when you wrote it. A move changes only project_id and pauses a running watch (the task session, brief, generation and bindings stay unchanged); the destination must be active/not deleting/unarchived (an archived one is not found; legacy/starting/start-failed -> project-session-unavailable). You cannot decide as the owner or reopen a closed task; those stay owner routes. To judge a result or a pause of a task’s own session use ${TOOL.task}.`,
  id: 'The task id (t_…) of a direct task of your own Project.',
  append: `Append one supplementary requirement to an open direct task of your own Project without replacing its brief, the owner's words or its note. Additions keep commit order and stable ids and are delivered to that task's own session only; a foreign task is refused task-not-in-project. Memos stay main-only.`,
  text: 'The requirement addition to append (a nonblank string, exact text kept).',
  procedure: `Optional, only on a task that never had a session: a procedure ID available to your Project, a temporary {name, stages, after?}, or null to remove it (else PROCEDURE_STARTED; use ${TOOL.step} revise). One that takes away or changes steps the task has is asked of the owner on a card first.`,
  title: `1–${LIMITS.titleChars.max} characters.`,
  note: 'Replaces the note (no length limit).',
  status: open + '.',
  expectedVersion: 'Optional: the task version you read; a changed task is refused stale.',
  watch: `{prompt, everyMinutes?}. prompt: what to check, where and how, and what counts as found, 1–${PROMPT_WATCH.promptChars.max} characters. everyMinutes: a whole number from 1 (default ${PROMPT_WATCH.defaultMinutes}). On ${TOOL.add}: required for a watching item. On ${TOOL.update}: what you leave out stays, a change starts a full interval, and a paused watch stays paused; null ends the watch of a work task. Old watching tasks take none.`,
  watchTool: `Pause or resume a watch (main: in every Project). action "${WATCH_ACTION.pause}" {id} stops the countdown and a check that runs now; "${WATCH_ACTION.resume}" {id} starts a paused or found one again with a full interval, and its checks still know what was reported before. Create or change a watch with ${TOOL.add} or ${TOOL.update}; end it by dropping the watching task. Refused watch-state-conflict when the watch is not in that state.`,
  watchAction: Object.values(WATCH_ACTION).join(' | ') + '.',
  watchId: 'The task id (t_…) that carries the watch.',
  review: 'Required with status awaiting_review: {whatToReview, howToVerify}. Say what the owner is accepting and the steps or evidence to verify it; look at the result yourself first.',
  block: `Required with status blocked: {reason, hook}. Give exactly one hook: {kind: "time", at: future timestamp}, {kind: "dependency", taskId: unfinished task} (or taskIds, a JSON array of up to ${BLOCK.awaited}: all of them must finish), or {kind: "userFeedback", question: {question, header?, options?: [{label, description?}], multi_select?}}. A resolved hook unlocks the task without changing its status.`,
  taskId: 'The task id (t_…) of a direct task of your own Project.',
  stepId: `The procedure step id (ps_…).`,
  procedureTool: `Your procedure library: reusable ordered stages, each of 1–${PROCEDURE.steps.max} parallel steps {name, instruction?, review?, autoJudge?}. The board runs them: one work session per step, which gets the instruction, the task and the reports of the steps before, so write each instruction for a session that knows nothing else. review true: the owner decides the step. autoJudge: what decides whether the step is done or a step has to be done again; without it the step ends when its session says so. action "list" {project?} lists procedures available to your own Project (its own, its ancestors', the global ones); a foreign project selector is refused project-not-owned. "create" {name, stages, after?, project_id?} creates a procedure owned by your own Project only (project_id omitted or your own id; global/other refused project-not-owned). "update" {id, expectedVersion, name?, stages?, after?} and "delete" {id} may change only your own Project's procedures; global/ancestor/other procedures are refused project-not-owned. Tasks keep their own copies. At most ${PROCEDURE.perBoard} procedures.`,
  procedureAction: 'list | create | update | delete.',
  procedureName: `The procedure name: 1–${LIMITS.titleChars.max} characters, no "/".`,
  procedureScope: 'Create only: your own Project ID (p_…), or omit to pin it to your own Project; any other scope is refused project-not-owned.',
  procedureId: 'The procedure id (pr_…).',
  procedureProject: 'List only: your own Project ID or exact path; omit to list the procedures available to your own Project.',
  stages: 'A JSON array of stages [{steps: [{name, instruction?, review?, autoJudge?}]}], up to the final review. It may be empty when after has a stage.',
  after: 'Optional: stages of the same form for after the final review is accepted; the task is done once the last one is. A stage may be [{steps: [{merge: true}]}] here, alone in its stage: the board then merges the task’s work into the branch it was started from, on that computer. Add one only when the owner asked for it.',
  stepTool: `What you may change about the steps of a direct own-Project task. The board runs them itself: it opens a work session for each step of the current stage, ends the step when that session hands it in, and opens the next stage; the task status follows its steps. action "skip" {stepId, note}: asks the owner on a card whether the step may be left out; it is done unless they say so. "redo" {stepId, note?, newSession?}: have a step of the current or an earlier stage done again by the session that did it, or by a new one. "block" {stepId, block}. "revise" {stages?, after?}: the later stages of this task's own copy, after only once the result is accepted; what only adds steps applies at once, what takes one away or changes it is asked of the owner on a card. A failed merge step: "redo" tries again, "skip" asks the owner to go on without it. Foreign tasks are refused task-not-in-project. Codes: NO_PROCEDURE, STEP_NOT_FOUND, STEP_NOT_OPEN, OWNER_REVIEW_REQUIRED, OWNER_QUESTION_PENDING, PROCEDURE_COMPLETE, STATUS_TRANSITION_NOT_ALLOWED, stale.`,
  stepAction: 'skip | redo | block | revise.',
  stepNote: `Required with skip, optional with redo: why, up to ${PROCEDURE.noteChars.max} characters. The owner reads it on the card, or the step\'s next work session gets it.`,
  newSession: 'Optional with redo: true for a new work session.',
  taskTool: `Manage one direct task of your own Project, an open one except for "merge", through its task session, the engineering lead of that task: it plans the implementation and starts, briefs and checks the work sessions; you never do that for it. action "start" {taskId}: give the task its own task session, briefed from its card (do this before any engineering work; it changes nothing when the task already has one, and retries a failed start). "message" {taskId, text}: send it business clarifications, or ask for its plan, risks, a progress report or a reassessment; it sees your words as yours, not the owner's. "answer" {taskId, requestId, text}: answer a question it sent you, only within what the owner already decided, also one you handed up when you have the answer meanwhile. "escalate" {taskId, requestId, reason, ownerQuestion?}: you cannot decide it: a Project session hands it to the Project session above; main asks the owner (ownerQuestion required), and the task is blocked on that one owner question and receives the owner's answer directly. "pass" {taskId, reviewId, checked}: its result meets the goal and acceptance criteria, so the task is done, or goes on with the steps its procedure has for after that; while the owner accepts tasks themself they are asked for it instead. "ask_owner" {taskId, reviewId, checked}: it does, and the owner wants to accept it themself. "send_back" {taskId, reviewId, text}: something is missing; its session goes on with your words. "approve_block" {taskId, requestId, taskIds?, text?}: the wait it asks for is genuine; taskIds, required when it named prerequisites, are the tasks that deliver them, and all of them must finish. "refuse_block" {taskId, requestId, text}: it is not; its session is woken with your reason (after ${ACCEPTANCE.refusals} refusals in a row its next request goes past you). "block" {taskId, taskIds, reason, stepId?}: make it wait for other tasks by yourself, also while it works. A request raised to you from a Project below is judged with the same actions and its taskId. "merge" {taskId}: bring a finished task's work into the branch it was started from, on the computer that holds it, never pushed; the answer says for each repository what happened. For an accepted task whose merge step did not go through, it is tried again. "go_without_merge" {taskId}: a waiting task needs none of the changes of the finished tasks it waits for, so it starts without their merge; or the owner is asked whether that failed merge step may be left out. "stop" {taskId}: emergency stop of its task session and every attached work session; bindings and open requests are kept. While the owner's own Stop of the task stands, message, answer, resume, send_back, a pass that would finish it, approve_block, refuse_block, block and ${TOOL.append} are refused TASK_STOPPED_BY_OWNER and nothing is queued; send them after the owner continues it. "resume" {taskId, text?}: lift your stop. To drop a task use ${TOOL.update}. A foreign task is refused task-not-in-project; a task without a task session TASK_SESSION_UNAVAILABLE.`,
  taskAction: Object.values(TASK_ACTION).join(' | ') + '.',
  taskText: 'Required with message, answer, send_back and refuse_block, optional with resume and approve_block: your exact words to the task session.',
  requestId: 'Required with answer, escalate, approve_block and refuse_block: the id (ex_…) of the open request.',
  taskReason: 'Required with escalate (why you cannot decide it) and block (why the task waits).',
  taskReviewId: 'Required with pass, ask_owner and send_back: review.id from the task’s card (taskboard_read with its id).',
  checked: `Required with pass and ask_owner: what you looked at and how it meets the goal, up to ${ACCEPTANCE.checked.max} characters; it stays on the card.`,
  awaited: `Required with block, and with approve_block for prerequisites: a JSON array of 1–${BLOCK.awaited} task ids (t_…) that must finish first.`,
  taskStep: 'Optional with block: the id (ps_…) of the step that waits; required while the task runs a procedure.',
  ownerQuestion: 'With escalate, required for main, optional else: one owner question {question, header?, options?: [{label, description?}], multi_select?}. Give the background, the effect of each option and your recommendation.',
  project_id: 'Move only: the destination active Project ID (p_…) that is not archived; it may be Default Project. Not a path.',
})

/** What the tool's drawings are held to, for main and a Project session alike. */
const DRAWING_RULES = `Send one complete monochrome outline SVG: a single <svg> root with a square viewBox (side ${PROJECT_DRAWN.side.min}–${PROJECT_DRAWN.side.max}), at most ${PROJECT_DRAWN.maxShapes} flat path/circle/rect/line/polyline/polygon children and ${PROJECT_DRAWN.maxSegments} path segments and polyline/polygon points in total, at most ${PROJECT_DRAWN.maxBytes} bytes (and no attribute longer than ${PROJECT_DRAWN.maxValueChars} characters once its numbers are written out in full); fill/stroke only currentColor or none, and something of it painted; no style, class, transform, script, event attributes, links, href, url(), data: or foreignObject.`
const SAVED_RULES = `Every drawing is also saved with the owner's icons, at most ${SAVED_ICONS.max}, for picking again; the answer's id names it, and redraw with that id replaces it instead of saving another.`
const REFUSALS = "Refusals: invalid_svg, too_large, invalid_color, icons_full, forbidden, write_failed, and the board's invalid-input for any other argument; a refusal changes nothing."
const COLOR_RULE = `Optional color picks the tile colour: ${PROJECT_DRAWN.colors.join(' | ')}; omitted, the existing colour stays (none on the first drawing).`
const ICON_FIELDS = Object.freeze({
  svg: 'The whole SVG text (a string), or null to take the drawing off.',
  color: `Optional: ${PROJECT_DRAWN.colors.join(' | ')}. Not with svg null.`,
  name: `A few words in the owner's language that name the drawing, at most ${SAVED_ICONS.nameChars} characters; shown with it where the owner picks an icon.`,
  redraw: 'Optional: the id (ic_…) of the saved icon this drawing replaces.',
})
const SET_ICON_TEXT = Object.freeze({
  main: Object.freeze({
    description: `Draw an icon when the owner asks for one: for: "${PROJECT_DRAWN.for.fishball}" (the default) is your own identity icon in Fishball and in connected DSHs, shown at once; for: "${PROJECT_DRAWN.for.project}" is one for a Project, which waits in the owner's form until they save it there. ${DRAWING_RULES} ${SAVED_RULES} ${COLOR_RULE} To go back to the icon you had before, send svg null without color. ${REFUSALS}`,
    fields: Object.freeze({ ...ICON_FIELDS, color: `${ICON_FIELDS.color} Not with for: "${PROJECT_DRAWN.for.project}".`, for: `Optional: ${Object.values(PROJECT_DRAWN.for).join(' | ')}. Whom the icon is for.` }),
  }),
  project: Object.freeze({
    description: `Draw, replace or clear your own Project's icon, only when the owner asks you to: they choose it themselves on the page. ${DRAWING_RULES} Each call replaces the previous drawing. ${SAVED_RULES} ${COLOR_RULE} To go back to the built-in icon, send svg null without color: the drawing and its colour are removed. ${REFUSALS}`,
    fields: ICON_FIELDS,
  }),
})
/** The self-drawn icon tool (docs/project-icon.md): main draws its own identity icon, or one for a Project's form; a Project session its own Project's. */
export const setIconText = (role) => (role === HOST.role.main ? SET_ICON_TEXT.main : SET_ICON_TEXT.project)

/** The own-Project tools' copy while automatic task sessions are switched off. */
const TASK_SESSIONS_OFF_TEXT = Object.freeze({
  add: `Add work tasks and watching tasks to your own Project only (main: ${PROJECT.defaultName}; a Project session: its own Project). ${ADD_SCOPE} First check that no task there, open or finished, already covers the request, unless the owner wants it done again; then say so plainly in the task. Check too whether the task’s theme now needs its own child Project. Every task needs a status: ${STATUS.inProgress} for work that should start now, ${STATUS.blocked} with block {reason, hook} for work that waits, or ${STATUS.watching} (kind "watching") for a watching task, which is only {kind, watch, title?}. Work items require nonblank goal, acceptance criteria and background. A new task is a board card without a task session; start one with ${TOOL.task} when its engineering work should begin. Watching tasks need none. One invalid item refuses the whole call. ${PROMPT_WATCH.rule}`,
  append: `Append one supplementary requirement to an open direct task of your own Project without replacing its brief, the owner's words or its note. Additions keep commit order and stable ids and stay on the card; a task session receives them there at once, and one started later is briefed from the card. A foreign task is refused task-not-in-project. Memos stay main-only.`,
})

/** The own-Project tool copy for the current taskSessions switch. */
export function ownProjectText(taskSessions = TASK_SESSIONS_SETTING.defaultValue) {
  return taskSessions === true ? OWN_PROJECT_TEXT : Object.freeze({ ...OWN_PROJECT_TEXT, ...TASK_SESSIONS_OFF_TEXT })
}

/** The reclaim in the words main's tool and a Project session's share. */
export const RECLAIM_TEXT = 'reclaim one of your direct child Projects, with its sub-Projects. Their sessions are archived and the short final status comes to you; nothing may be open in them, watching tasks too. Refused project-open-work with the open tasks (reason open-tasks), or while one of these sessions is still working (reason running). With takeTasks true its unfinished tasks, and those of the Projects below it, first come to your own Project and go on there: this is how you undo a sub-Project the owner does not want. Only the owner can unarchive it.'
export const TAKE_TASKS_TEXT = 'Optional with archive: true first takes the unfinished tasks in it and below it into your own Project.'

export const PRESET_TEXT = 'Optional with create: the name of the preset for this kind of work, from your list of presets for Project sessions. Its session starts with the preset\'s text, so do not repeat it in the brief. It cannot be changed later.'

/** A Project session's taskboard_project: it opens sub-Projects under its own and takes its children back (sub-projects.js); nothing else. */
export const SUB_PROJECT_TOOL = Object.freeze({
  name: TOOL.project,
  description: `action "create" {name, icon?, preset?, goal, criteria, background, taskIds?}: open a sub-Project directly under your own, with its own Project session, which starts on the brief at once. ${PROJECT.opening.rule} The tasks in taskIds move there in the same step and their sessions go on; a watch on one is paused. Put the whole request in the brief, new tasks included, and add no task for it. Then tell the owner in one sentence what you opened and how many tasks went along. Refused project-needs-tasks when you may not open one by yourself, project-name-taken, project-depth-limit. action "archive" {id, takeTasks?}: ${RECLAIM_TEXT}`,
  fields: Object.freeze({
    action: 'create | archive.',
    name: `With create: a few words that say the theme, 1–${LIMITS.titleChars.max} characters, no "/", unique among its siblings.`,
    icon: `Optional with create: one of ${PROJECT.icons.join(', ')}; default ${PROJECT.defaultIcon}.`,
    preset: PRESET_TEXT,
    goal: 'Required with create: what the sub-Project is for.',
    criteria: 'Required with create: checkable acceptance criteria.',
    background: 'Required with create: what its session has to know and cannot see from here. A Project has no folder of its own: name the folder the work is in.',
    taskIds: `With create: a JSON array of your own open direct tasks (t_…) that go along; at least ${PROJECT.opening.tasks} unfinished ones unless the owner asked you for the sub-Project.`,
    id: 'With archive: the direct child Project ID (p_…).',
    takeTasks: TAKE_TASKS_TEXT,
  }),
})
