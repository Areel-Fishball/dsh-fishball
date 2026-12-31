/**
 * The owner's edit of a Project on the page (docs/project-icon.md "Editing"): name, icon, colour and what it is for, in one
 * write, and what its session is told of it. Pure: project-service.js writes.
 *
 * On the Project record: `goal`, the edited text, beside the brief, which stays as it was handed over because an unfinished
 * start sends it again word for word.
 */
import { randomUUID } from 'node:crypto'
import { PROJECT } from './constants/projects.js'
import { FACT_RECIPIENT } from './constants/scheduling.js'
import { invalid, nonblank } from './input.js'
import { isLegacyProject, projectIconId, projectIconOf } from './project-handoff.js'
import { withDrawnIcon, withoutDrawnIcon } from './project-icon.js'
import { sameDrawing, savedIconsOf } from './saved-icons.js'
import { withNotice } from './tasks.js'

const { edited: EDITED } = PROJECT

/** What `project` is for now: the owner's edited text, else its brief's; undefined for one that never had either. */
export const goalOf = (project) => project.goal ?? project.brief?.goal

/** `project` with `goal` as what it is for; the brief's own text needs no copy beside it. */
export function withGoal(project, goal) {
  if (!nonblank(goal)) invalid('goal')
  if (goal === goalOf(project)) return project
  const { goal: _edited, ...rest } = project
  return goal === project.brief?.goal ? rest : { ...rest, goal }
}

/** `project` with a built-in icon or a copy of a saved one (`icon`: its id) and one of PROJECT.colors or none (`color`: null); an absent one stays. */
export function withProjectLook(project, { icon, color }, icons) {
  if (color !== undefined && color !== null && !PROJECT.colors.includes(color)) invalid('color')
  let next = project
  if (icon !== undefined) {
    const saved = icons.find(({ id }) => id === icon)
    const { iconColor } = project
    if (saved !== undefined) next = sameDrawing(saved.drawnIcon, project.drawnIcon) ? project : withDrawnIcon(project, saved.drawnIcon)
    else if (projectIconId(icon, 'icon') !== projectIconOf(project) || project.drawnIcon != null) {
      next = { ...withoutDrawnIcon(project), icon, ...(iconColor == null ? {} : { iconColor }) }
    }
  }
  if (color === undefined || color === (next.iconColor ?? null)) return next
  const { iconColor: _before, ...rest } = next
  return color === null ? rest : { ...rest, iconColor: color }
}

/** An icon in the words of the notice: the built-in one's id, or a drawn one's name while it is saved. */
const iconWords = (project, icons) => (project.drawnIcon == null ? projectIconOf(project)
  : EDITED.drawn(icons.find(({ drawnIcon }) => sameDrawing(drawnIcon, project.drawnIcon))?.name))

/**
 * `doc` with the session of `after`, which was `before`, told what the owner changed. A new name or look only joins the next
 * message it gets; what the Project is for wakes it, since its running work follows the old text. One that never had a session
 * is told by the brief it is started with.
 */
export function withEditTold(doc, before, after) {
  if (isLegacyProject(after)) return doc
  const icons = savedIconsOf(doc)
  const changes = [
    [EDITED.name, JSON.stringify(before.name), JSON.stringify(after.name)],
    [EDITED.icon, iconWords(before, icons), iconWords(after, icons), !sameDrawing(before.drawnIcon, after.drawnIcon)],
    [EDITED.color, before.iconColor ?? EDITED.noColor, after.iconColor ?? EDITED.noColor],
  ].filter(([, was, now, redrawn]) => was !== now || redrawn).map(([what, was, now]) => EDITED.change(what, was, now))
  const goal = goalOf(after)
  const wake = goal !== goalOf(before)
  return withNotice(doc, {
    noticeId: EDITED.notice + randomUUID(), taskIds: [], wake,
    text: [EDITED.head, ...changes, ...(wake ? [EDITED.goal(goalOf(before), goal)] : [])].join(' '),
    recipient: FACT_RECIPIENT.project, projectId: after.id,
  })
}
