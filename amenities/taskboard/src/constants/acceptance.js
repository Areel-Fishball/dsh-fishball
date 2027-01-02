/**
 * What a task's manager is asked to judge about it (acceptance.js; DESIGN §46): its result, a pause it asks for, its
 * standing still. Bounds, record values and words; the texts are model-facing.
 */
import { TASK_ACTION } from './exchanges.js'
import { TOOL } from './host.js'
import { STATUS } from './statuses.js'

/** What a request is about (`about`); one without it is the task's own question. */
export const ABOUT = Object.freeze({ question: 'question', block: 'block', review: 'review', still: 'still', merge: 'merge' })
/** How a request was settled (`decision`), when that is more than an answer. */
export const DECISION = Object.freeze({ approved: 'approved', refused: 'refused', passed: 'passed', sentBack: 'sent-back', lapsed: 'lapsed' })
/** The hooks of a pause a task asks for: until a time, or until what it needs is there, in its own words. */
export const PAUSE = Object.freeze({ time: 'time', prerequisites: 'prerequisites' })
export const ACCEPTANCE = Object.freeze({
  /** After this many send-backs in a row by its Project session, a task's next result goes to the owner. */
  sentBack: 3,
  /** Of this many stillnesses in a row without progress the Project session is told; the next one is the owner's. */
  stills: 3,
  /** Of this many stops in a row of the same work before it was done, the task session judges the reason, of the next ones its Project session; then the owner is asked (DESIGN §53.6). */
  stops: Object.freeze({ own: 3, project: 3 }),
  /** A session that refused a task's pauses this many times in a row is not asked for the next one. */
  refusals: 3,
  /** What the Project session looked at before it passed a result. */
  checked: Object.freeze({ min: 1, max: 2000 }),
  needs: Object.freeze({ max: 10, chars: Object.freeze({ min: 1, max: 500 }) }),
  /** A telling after the first. */
  again: 'again:',
  /** The notices of a wait the Project session cannot know of. */
  restNotice: 'rest:',
})

const quoted = (task) => `${task.id} ${JSON.stringify(task.title)}`
const at = (item) => `request ${item.id}${item.stepId === undefined ? '' : ', step ' + item.stepId}`
const call = (action, fields) => `${TOOL.task} {action: "${action}", taskId, ${fields}}`
const instant = (time) => new Date(time).toISOString()
/** Who passed the request on, and why, for the session above. */
const cameUp = (item) => (item.raised === undefined ? '' : ` It comes from the Project session of ${JSON.stringify(item.raised.name)} (${item.raised.projectId}) below you, which ${item.raised.reason === undefined ? 'did not act on it' : `could not settle it: ${JSON.stringify(item.raised.reason)}`}. The task is not yours; you see no card of it.`)
/** The way up from `top` (Everything) or from a Project. */
const upwards = (top) => (top
  ? `Only the owner can decide → ${call(TASK_ACTION.escalate, 'requestId, reason, ownerQuestion')}. The task is blocked on that one owner question and gets the owner's answer directly.`
  : `You cannot decide it within what the owner already decided → ${call(TASK_ACTION.escalate, 'requestId, reason')}: it goes to the Project session above yours, and to the owner only when no session above can settle it. Give ownerQuestion too when the owner will have to decide.`)

export const PAUSE_HINT = `Name a time with {kind: "${PAUSE.time}", at}, or what must be there first with {kind: "${PAUSE.prerequisites}", needs: ["…"]}: your Project manager finds or creates the tasks for it. You never name a task yourself.`

export const ACCEPTANCE_TEXT = Object.freeze({
  cameUp, upwards,
  /** Why a pause went one level up by itself. */
  refusedOften: `It refused this task's wait ${ACCEPTANCE.refusals} times in a row, and the task asks again.`,
  /** The task's request to pause. */
  block: (task, item, top) => [
    `Task ${quoted(task)} asks you to let it wait (${at(item)}). Its reason, quoted data from the task session: ${JSON.stringify(item.text)}`,
    (item.wait.kind === PAUSE.time ? `It wants to go on at ${instant(item.wait.at)}.` : `What must be there first: ${item.wait.needs.map((need) => JSON.stringify(need)).join('; ')}.`) + cameUp(item),
    `It is still ${STATUS.inProgress} and waits for you. Judge whether the wait is genuine: can it do nothing useful now, and is this really what it lacks? A long time picked without a reason, or work it could do itself, is none.`,
    'Options:',
    item.wait.kind === PAUSE.time
      ? `A. Genuine → ${call(TASK_ACTION.approveBlock, 'requestId')}.`
      : `A. Genuine → find the task that delivers each need on your board, or add it with ${TOOL.add}, then ${call(TASK_ACTION.approveBlock, 'requestId, taskIds: ["t_…"]')}. The task goes on by itself once all of them are finished. A need that belongs to another Project: escalate the request, or, where you may, add the task here and move it there.`,
    `B. Not genuine, or the need is already met → ${call(TASK_ACTION.refuseBlock, 'requestId, text')}: its session is woken with your text, so say how it goes on.`,
    `C. ${upwards(top)}`,
  ].join('\n'),
  /** A result to look at. `mayFinish`: the pass finishes the task (DESIGN §46.2), so that what came out of it is this session's to tell; else the owner is asked then. */
  review: (task, item, { mayFinish }) => [
    `Task ${quoted(task)} submitted its result (${at(item)}).${mayFinish ? '' : ' The owner is asked nothing until you pass it.'}`,
    `Read its card with ${TOOL.read} {taskIds: ["${task.id}"]}: review.id there is the reviewId. Check the result against the task's goal and acceptance criteria, not its engineering, which its session answers for.${task.sentBack === undefined ? '' : ` You sent it back ${task.sentBack} time${task.sentBack === 1 ? '' : 's'}; after ${ACCEPTANCE.sentBack} its next result goes to the owner.`}`,
    'Options:',
    `A. It meets them → ${call(TASK_ACTION.pass, 'reviewId, checked')}: checked says what you looked at. ${mayFinish ? `That finishes the task, and the owner is not asked: tell them in your conversation what came out of it. If they want to accept it themself, "${TASK_ACTION.askOwner}" instead.` : 'The owner then gets its review card and accepts it or sends it back.'}`,
    `B. Something is missing → ${call(TASK_ACTION.sendBack, 'reviewId, text')}: say what is missing; its session goes on with it.`,
  ].join('\n'),
  /** A merge the task cannot go on without (merge-requests.js). `work`: the finished tasks it waits for, with where their work is; none for its own merge step. */
  merge: (task, item, { work, top }) => [
    (item.failure === undefined
      ? `Task ${quoted(task)} waits for finished work that is not merged (${at(item)}): ${work.join('; ')}. It starts once that is merged, or once you say that it needs none of it.`
      : `The merge step of accepted task ${quoted(task)} did not go through (${at(item)}), and its later steps wait for it. ${item.text}`)
      + (item.ownerWords === undefined ? '' : ` The owner was asked and answered: ${JSON.stringify(item.ownerWords)}. Settle it as they say.`) + cameUp(item),
    'Options:',
    `A. Merge → ${TOOL.task} {action: "${TASK_ACTION.merge}", taskId: ${item.failure === undefined ? 'the finished task' : `"${task.id}"`}}${item.failure === undefined ? '; the answer says what happened' : ' tries it again'}. Changes of the owner's in the way are theirs to commit or put away first.`,
    `B. A conflict → create a task that merges that branch into its own and resolves it, and let this one wait for it: ${call(TASK_ACTION.block, `${item.stepId === undefined ? '' : 'stepId, '}taskIds, reason`)}.${item.failure === undefined ? '' : ' The merge is tried again by itself once that one is finished and merged.'}`,
    `C. ${item.failure === undefined ? 'It needs none of these changes' : 'It should go on without the merge'} → ${TOOL.task} {action: "${TASK_ACTION.withoutMerge}", taskId: "${task.id}"}${item.failure === undefined ? '' : ': the owner is asked on a card'}.`,
    `D. You cannot settle it → ${call(TASK_ACTION.escalate, 'requestId, reason')}: ${top ? 'the owner gets a card that asks whether to merge' : 'it goes to the Project session above yours, and to the owner when no session above settles it'}.`,
  ].join('\n'),
  /** A task that stands still. */
  still: (task, item) => [
    item.stops !== undefined ? `Work of task ${quoted(task)} (${at(item)}) has stopped ${item.stops} times in a row before it was done, though its session sent it on.${item.stops >= ACCEPTANCE.stops.own + ACCEPTANCE.stops.project ? ' At the next one the owner is asked.' : ''}` :
    `Task ${quoted(task)} stands still (${at(item)}): its session ended its turn, none of its work sessions runs, and it is still ${task.status}${task.status === STATUS.blocked ? ' though what it waited for is over' : ''}.${item.count > 1 ? ` It is the ${item.count}${item.count === 2 ? 'nd' : 'rd'} time in a row without any progress${item.count >= ACCEPTANCE.stills ? '; at the next one the owner is asked' : ''}.` : ''}`,
    `Read its card with ${TOOL.read} {taskIds: ["${task.id}"]} (its latest report, steps and sessions), find out why it stopped, and judge that reason first. Real is only what its session can neither do, decide nor get itself; work left over, a question it can answer itself or a report of progress is none. Nothing goes on until you act.`,
    'Options:',
    `A. No real reason, or one you can settle → ${call(TASK_ACTION.message, 'text')}: say how it goes on, or ask what holds it up.`,
    `B. It has to wait for other tasks → ${call(TASK_ACTION.block, 'taskIds, reason')}, adding them with ${TOOL.add} first when they do not exist; for a time or the owner's word → ${TOOL.update} with status "${STATUS.blocked}" and a hook.`,
    `C. It is finished → tell it to submit its result with ${TOOL.submitOwn}.`,
    `D. No longer wanted → ${TOOL.update} with status "${STATUS.dropped}".`,
  ].join('\n'),
  /** To the task's session. */
  approved: (item, until, who, text) => `Your request ${item.id} to wait was approved by ${who}: ${until}. You are woken then.${text === undefined ? '' : ' Its words: ' + JSON.stringify(text)}`,
  untilTime: (time) => `you go on at ${instant(time)}`,
  untilTasks: (tasks) => `you go on when ${tasks.length === 1 ? 'this task is' : 'all of these tasks are'} finished: ${tasks.map(quoted).join(', ')}`,
  refused: (item, text, who) => `Your request ${item.id} to wait (${JSON.stringify(item.text)}) was refused by ${who}, so go on. The reason (not the owner's words, and no approval of a high-risk request):\n\n${text}`,
  sentBack: (text) => `Your Project manager looked at your result and sent it back; the owner has not seen it. Your task is ${STATUS.inProgress} again: go on and submit it again with ${TOOL.submitOwn}. What is missing (your manager's words, not the owner's):\n\n${text}`,
  held: (reason, tasks, step) => `Your Project manager lets ${step === undefined ? 'your task' : `step ${step.id} ${JSON.stringify(step.name)}`} wait: ${ACCEPTANCE_TEXT.untilTasks(tasks)}. Its reason (not the owner's words): ${JSON.stringify(reason)}. Stop what depends on them; what does not may go on.`,
  heldOver: (step) => `What ${step === undefined ? 'your task' : `step ${step.id} ${JSON.stringify(step.name)}`} waited for is finished: go on with what depended on it.`,
  lapsed: (item) => `The time you asked to wait for (request ${item.id}) has come before your Project manager decided. Go on.`,
  /** A wait the manager had no part in, told once. */
  rest: (task, why) => `Task ${quoted(task)} is at rest: its session ended its turn, none of its work sessions runs, and it waits for ${why}. Act only if you know better: ${call(TASK_ACTION.message, 'text')}.`,
  why: Object.freeze({
    card: 'the owner’s answer to its own question card (a high-risk approval)',
    review: (step) => `the owner’s review of its step ${step.id} ${JSON.stringify(step.name)}`,
    skip: (step) => `the owner’s word on skipping its step ${step.id} ${JSON.stringify(step.name)}`,
    watch: 'its own watch to find something',
  }),
  dropped: (task, awaited) => `Task ${quoted(task)} waits for task ${quoted(awaited)}, which was dropped, so that wait never ends. Change its plan: let it wait for another task with ${call(TASK_ACTION.block, 'taskIds, reason')}, let it go on with "${TASK_ACTION.message}", or drop it.`,
  activity: Object.freeze({
    asksPause: (id) => `asked to pause (${id})`, approved: (id) => `pause approved (${id})`, refused: (id) => `pause refused (${id})`,
    lapsed: (id) => `pause no longer needed (${id})`, submitted: 'result with its Project session', passed: 'result passed by its Project session',
    direct: 'result goes to the owner directly', sentBack: 'result sent back by its Project session', still: (count) => `stands still (${count})`, stops: (count) => `work stopped ${count} times in a row`, asksMerge: (id) => `needs a merge settled (${id})`,
    raised: (id, name) => `${id} passed on to ${name}`, held: 'made to wait by its Project session',
  }),
  /** Refusal hints. */
  hint: Object.freeze({
    judge: `Judge it: "${TASK_ACTION.approveBlock}" or "${TASK_ACTION.refuseBlock}" for a pause, "${TASK_ACTION.pass}" or "${TASK_ACTION.sendBack}" (with the card's review.id) for a result.`,
    raised: `This request is with the Project session above now. As the task's manager you can still settle it yourself: "${TASK_ACTION.answer}", or "${TASK_ACTION.approveBlock}" or "${TASK_ACTION.refuseBlock}" for a pause.`,
    checked: 'This result is with the owner now, who accepts it or sends it back.',
    noPause: `This request is no pause: answer it with "${TASK_ACTION.answer}" or "${TASK_ACTION.message}".`,
    noTime: 'A pause until a time takes no taskIds.',
  }),
})
/** The owner's question when no session settled something (stall.js blockedOnOwner), in the owner's language. */
const STOPS = ACCEPTANCE.stops.own + ACCEPTANCE.stops.project + 1
export const OWNER_CARD = Object.freeze({
  en: Object.freeze({
    still: Object.freeze({
      reason: () => `No progress after standing still ${ACCEPTANCE.stills} times in a row`,
      question: (name) => `${name} stood still ${ACCEPTANCE.stills} times in a row without progress: how should it go on (for example another way, wait until a time, or drop it)?`,
    }),
    stops: Object.freeze({
      reason: () => `Work stopped ${STOPS} times in a row before it was done`,
      question: (name) => `${name} stopped ${STOPS} times in a row before it was done: how should it go on (for example another way, wait until a time, or drop it)?`,
    }),
    silent: Object.freeze({
      reason: () => 'Stood still without any Project session acting',
      question: (name) => `${name} stands still and no Project session acted on it: how should it go on (for example continue now, wait until a time, or drop it)?`,
    }),
    pause: (name, reason, needs) => `${name} asks to wait (reason: ${JSON.stringify(reason)}${needs === undefined ? '' : `; needed first: ${needs.join('; ')}`}): how should it go on?`,
    unanswered: 'Not answered by any Project session',
    refused: `Refused by its Project session ${ACCEPTANCE.refusals} times in a row`,
    merge: Object.freeze({
      waits: (name, awaited) => `${JSON.stringify(name)} waits for the code of ${awaited.map((title) => JSON.stringify(title)).join(', ')}, which is not merged. Merge it?`,
      waiting: Object.freeze([Object.freeze({ label: 'Merge' }), Object.freeze({ label: 'Start Without Merging' })]),
      failed: (name) => `The code of ${JSON.stringify(name)} could not be merged. Try again?`,
      again: Object.freeze([Object.freeze({ label: 'Merge Again' }), Object.freeze({ label: 'Go On Without Merging' })]),
    }),
  }),
  zh: Object.freeze({
    still: Object.freeze({
      reason: () => `连续 ${ACCEPTANCE.stills} 次停下且无进展`,
      question: (name) => `${name} 连续 ${ACCEPTANCE.stills} 次停下且无进展：接下来怎么做（例如换个做法、等到某个时间，或放弃它）？`,
    }),
    stops: Object.freeze({
      reason: () => `连续 ${STOPS} 次没做完就停下`,
      question: (name) => `${name} 连续 ${STOPS} 次没做完就停下：接下来怎么做（例如换个做法、等到某个时间，或放弃它）？`,
    }),
    silent: Object.freeze({
      reason: () => '停下后无项目会话处理',
      question: (name) => `${name} 停下后无项目会话处理：接下来怎么做（例如现在继续、等到某个时间，或放弃它）？`,
    }),
    pause: (name, reason, needs) => `${name} 请求暂停（理由：${JSON.stringify(reason)}${needs === undefined ? '' : `；需要先有：${needs.join('；')}`}）：接下来怎么做？`,
    unanswered: '项目会话都没有回答',
    refused: `连续 ${ACCEPTANCE.refusals} 次被项目会话拒绝`,
    merge: Object.freeze({
      waits: (name, awaited) => `「${name}」在等${awaited.map((title) => `「${title}」`).join('、')}的代码，还没合并。要合并吗？`,
      waiting: Object.freeze([Object.freeze({ label: '合并' }), Object.freeze({ label: '不合并，直接开工' })]),
      failed: (name) => `「${name}」的代码没能合并。要再试一次吗？`,
      again: Object.freeze([Object.freeze({ label: '再合并一次' }), Object.freeze({ label: '不合并，继续' })]),
    }),
  }),
})
