/**
 * A Project session opens a sub-Project under its own and takes one back (DESIGN §49; the owner, 2027-01-01).
 *
 * It may open one at once in a turn in which the owner spoke to it. By itself it needs PROJECT.opening.tasks unfinished tasks of
 * its own that go along, and its own first turn behind it. A task that went along in such an opening is marked (`takenAlong`) and
 * never counts for another one, wherever it goes: so every Project opened this way uses up that many tasks, and a session that only
 * repeats the request its brief quotes, or hands the same tasks down level by level, opens none.
 * Pure: project-service.js writes, starts the new session and archives.
 */
import { PROJECT } from './constants/projects.js'
import { isClosed } from './constants/statuses.js'
import { CODE } from './constants/transitions.js'
import { taskInScope, withTaskMoved } from './board.js'
import { checkFields, invalid, nonblank, refusal } from './input.js'
import { openTasksOf } from './project-reclaim.js'
import { isOnlyWatch } from './watch/classification.js'

/** What a Project session's create takes: its parent is always the caller's own Project. */
const OPEN_ARGS = Object.freeze(['action', 'name', 'icon', 'preset', ...PROJECT.brief.fields, 'taskIds'])

/** The checked arguments of a Project session's create: `{create, taskIds}`. */
export function openingArgs(args, scope) {
  checkFields(args, OPEN_ARGS)
  const { taskIds = [], ...create } = args
  if (!Array.isArray(taskIds) || !taskIds.every(nonblank) || new Set(taskIds).size !== taskIds.length) invalid('taskIds')
  return { create: { ...create, parent_project_id: scope.projectId }, taskIds }
}

const counts = (task) => task.takenAlong !== true && !isOnlyWatch(task)

/** Refuses an opening `project`'s session may not make now. `asked`: the owner spoke to it in this turn. */
export function requireOpening(doc, project, taskIds, { scope, asked }) {
  const tasks = taskIds.map((id) => taskInScope(doc, id, 'taskIds', scope))
  if (tasks.some(isClosed)) throw refusal(CODE.taskClosed, 'taskIds')
  if (asked) return
  const count = tasks.filter(counts).length
  const firstTurn = project.firstTurn !== undefined
  if (!firstTurn && count >= PROJECT.opening.tasks) return
  throw refusal(CODE.projectNeedsTasks, 'taskIds', undefined, { needed: PROJECT.opening.tasks, count, ...(firstTurn ? { firstTurn } : {}), hint: PROJECT.opening.hint })
}

/** `doc` with the tasks `taskIds` in Project `projectId`; `mark`: a session took them along by itself. */
export const withTasksAlong = (doc, taskIds, projectId, at, { mark = false } = {}) => taskIds.reduce((next, id) => (
  withTaskMoved(next, next.tasks.find((task) => task.id === id), projectId, at, mark ? { takenAlong: true } : {}).doc), doc)

/** `doc` with every open task of `projects` back in Project `parentId`, where they go on. */
export const withTasksBack = (doc, projects, parentId, at) => withTasksAlong(doc, openTasksOf(doc, projects).map(({ id }) => id), parentId, at)
