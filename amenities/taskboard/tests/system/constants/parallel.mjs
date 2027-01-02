/**
 * Procedure steps as task-like units (the owner, m06828: "一个 procedure 如果需要平行执行任务，这两个 step 要被视作两个task 来处理，
 * 分别唤醒 fishball，分别管理，区别只是两个都完成了才推进到下一步"; m06860–m06870), docs/design/taskboard-procedure §0 and the
 * lead's wake texts of 2026-12-06: each due step of the current stage is its own wake entry. The wake prompt optimization
 * (the lead, 2026-12-08; design docs/design/wake-prompt-optimization §8.3) replaced each step's fixed instruction with a
 * "Why:" line and lettered options by the step's state.
 */
const LEAD = 'taskboard_task {action: "start"'
const STEP = 'taskboard_step'
const act = (action) => STEP + ' {taskId, action: "' + action + '"'
const AGAIN = Object.freeze(['session_message', act('redo')])
/**
 * DESIGN §53.3: the tools a due step's options name. The manager of a task without its own session has that one started, or has the step done
 * again; the task's own session, by why the step is handed over to it (or `blocked`: its wait is over): it says where
 * the step runs, sends the session back to work, has it done again, and passes it only where it is asked to judge it or the line alone was missing.
 */
const OPTION_TOOLS = Object.freeze([LEAD, act('redo')])
const OWN_OPTION_TOOLS = Object.freeze({
  place: Object.freeze([act('place')]), 'not-done': AGAIN, cut: AGAIN, stopped: AGAIN, line: Object.freeze([...AGAIN, act('done')]),
  gone: Object.freeze([act('redo')]), failed: Object.freeze([act('redo')]), judge: Object.freeze([act('done'), act('redo')]), backs: Object.freeze([act('done'), act('redo')]),
  blocked: AGAIN,
})
/** R8: the owner's sidebar status notice of one step edge (the task status names of the board). */
const SIDEBAR = Object.freeze({
  op: 'embed-ui.notify',
  label: Object.freeze({ blocked: 'Blocked' }),
  line: (label, title, step) => label + ': ' + title + ' · ' + step,
})
export const PARALLEL = Object.freeze({
  sidebar: SIDEBAR,
  optionTools: OPTION_TOOLS, ownOptionTools: OWN_OPTION_TOOLS,
  /** A work session's start, which is nobody's for a step but the board's. */
  workStart: 'session_start',
  /** Each task's follow-up has its own heading even with multiple due steps. */
  heading: 'Task board: 1 task needs your follow-up.',
  /** An entry's session and step lines start with this (two-space indent); `stepPrefix` finds a step's line. */
  bullet: '· ',
  stepPrefix: (stepId) => '· step ' + stepId + ' ',
  /** A session line's fixed start (the line goes on with its state and, when known, the last report and its age). */
  sessionStart: (sessionId, targetId) => '· session ' + sessionId + ' on ' + targetId + ':',
  /** A step line's head and its sessions part (before the judge suffixes, JUDGE.suffix). */
  stepHead: (stepId, name, status) => '· step ' + stepId + ' ' + JSON.stringify(name) + ' (' + status + ')',
  stepSessions: (sessionIds) => (sessionIds.length ? sessionIds.map((s) => 'session ' + s).join(', ') : 'no session'),
})