// TBUI Project page: header strip and states, Default exclusions, the icon as the way to the edit form and live sync, rename, write
// failures/retry and focus. Written from the TBUI requirements and design contract, not client internals.
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { findAll, textOf } from 'fishball-test-helpers/react-shim'
import { SHARE } from './view/constants.mjs'
import { boardTab, task } from './view/page.mjs'
import { TBUI } from './view/tbui-constants.mjs'
import { callShape, callsTo, installPageView, okJson, patchedFrame, refused, tbuiFrame, tbuiProject } from './view/tbui-page.mjs'
import { PATTERN, accessibleName, activate, assertEditAvatar, assertFailureShown, assertNoPicker, assertPictureAvatar, changeIconTextButtons, emptyHeaderPlaceholders, failureRetry, findControls, glyphIdsIn, headerAvatar, headerScope, norm, overflowControl, projectStateChip, renameProject, show, stateChips, visibleText } from './view/tbui-readers.mjs'

const alpha = tbuiProject('p_alpha', 'Alpha lab', { icon: 'rocket', running: true })
const beta = tbuiProject('p_beta', 'Beta bench', { parent: alpha, icon: 'flag', running: false })
const gamma = tbuiProject('p_gamma', 'Gamma desk', { parent: alpha, icon: 'book', running: false })
const DEFAULT = tbuiProject(TBUI.defaultId, TBUI.defaultName, { isDefault: true, icon: 'folder' })
/** Archived under Alpha; in the frames of the empty line alone. */
const shelf = tbuiProject('p_shelf', 'Shelf dock', { parent: alpha, archived: true })
const PROJECTS = [DEFAULT, alpha, beta, gamma]
const frame = (projects = PROJECTS, tasks = [], revision = 1) => tbuiFrame(tasks, projects, { revision })
const patch = (tab, id, change, revision) => patchedFrame(tab, id, change, revision)
const withoutRunning = (view, id) => ({ ...view, projects: view.projects.map((p) => { if (p.id !== id) return p; const { running, ...rest } = p; return rest }) })

async function atPage(c, projectId, { frameValue = frame(), options = {}, page = {} } = {}) {
  const tab = await boardTab(c, { open: null, ...options })
  // `page: null` is a page without fishball-page's service.
  const pageView = page === null ? null : installPageView(tab, page)
  await tab.deliver(frameValue)
  await tab.openProject(projectId)
  return { tab, pageView }
}

export function registerTbuiProjectPage() {
  caseTest('TBUI-PAGE-DT-01', 'state chip decision table and strip', 'A non-Default Project strip shows its icon avatar trigger, live Project name, a text state chip and Open Project session; the header renders no separate Change icon text button and no empty actions placeholder; the avatar is the native button named Edit Project (2026-12-31; before, it toggled an icon picker); the chip derives: archived wins over everything, starting -> Starting, start-failed -> Start failed, active+running -> Running, active+not-running -> Idle, active with running missing may show Active; state changes follow live frames', async (c) => {
    const { tab } = await atPage(c, alpha.id)
    const strip = () => headerScope(tab, alpha.name)
    const chip = () => projectStateChip(tab, alpha.name).map((n) => norm(textOf(n)))
    assert.ok(strip(), 'the Project header strip')
    const text = visibleText(tab, strip())
    assert.ok(text.includes(alpha.name), 'live Project name in the strip: ' + show(text))
    assert.deepEqual(chip(), [TBUI.state.running], 'active + running')
    const open = findControls(tab, PATTERN.openSession, { enabledOnly: true }).filter((n) => n.tag === 'button')
    assert.equal(open.length, 1, 'one native Open Project session button')
    const avatar = assertEditAvatar(tab, alpha.id, 'the strip')
    assert.equal(changeIconTextButtons(tab, strip()).length, 0, 'no separate Change icon text button in the Project header')
    assert.deepEqual(emptyHeaderPlaceholders(tab, strip()), [], 'no empty actions placeholder in the Project header')
    assert.deepEqual(glyphIdsIn(avatar), [alpha.icon], 'the strip avatar renders the Project icon')
    assertNoPicker(tab, 'the strip')
    await tab.deliver(patch(tab, alpha.id, { running: false }, 2))
    assert.deepEqual(chip(), [TBUI.state.idle], 'active + not running')
    await tab.deliver(withoutRunning(patch(tab, alpha.id, { running: false }, 3), alpha.id))
    assert.ok([TBUI.state.active, TBUI.state.idle].includes(chip()[0]), 'active with running missing may show Active: ' + show(chip()))
    await tab.deliver(patch(tab, alpha.id, { projectSessionStatus: 'starting', running: true }, 4))
    assert.deepEqual(chip(), [TBUI.state.starting], 'starting')
    await tab.deliver(patch(tab, alpha.id, { projectSessionStatus: 'start-failed', running: true }, 5))
    assert.deepEqual(chip(), [TBUI.state.startFailed], 'start-failed')
    await tab.deliver(patch(tab, alpha.id, { projectSessionStatus: 'active', running: true, archived: true }, 6))
    assert.deepEqual(chip(), [TBUI.state.archived], 'archived wins over active+running')
    await tab.deliver(patch(tab, alpha.id, { projectSessionStatus: 'start-failed', running: false, archived: true }, 7))
    assert.deepEqual(chip(), [TBUI.state.archived], 'archived wins over start-failed')
    await tab.deliver(patch(tab, alpha.id, { projectSessionStatus: 'active', running: false, archived: false }, 8))
    assert.deepEqual(chip(), [TBUI.state.idle], 'back to Idle live')
  })

  caseTest('TBUI-PAGE-EMPTY-DT-01', 'the empty line and sub-Project tasks', 'A Project whose tasks are all in its sub-Projects, open or all closed, does not show "' + SHARE.empty.en + '"; a Project with no task in its subtree shows it, also with tasks in another Project or in an archived one below it (that counts as not there, 2027-01-02)', async (c) => {
    const rows = [
      ['an open and a done task in a sub-Project', [task(1, { project: beta }), task(2, { project: beta, status: 'done' })], false],
      ['only closed tasks in sub-Projects', [task(1, { project: beta, status: 'done' }), task(2, { project: gamma, status: 'dropped' })], false],
      ['no task', [], true],
      ['a task in Default only', [task(1)], true],
      ['an open task in an archived sub-Project only', [task(1, { project: shelf })], true],
    ]
    // The page as opened from main's board, and as the Project's own session shows it.
    for (const [where, sessionId] of [['from main', undefined], ['own session', alpha.projectSessionId]]) for (const [what, tasks, empty] of rows) {
      const { tab } = await atPage(c, alpha.id, { frameValue: frame([...PROJECTS, shelf], tasks), options: sessionId === undefined ? {} : { sessionId } })
      assert.ok(headerScope(tab, alpha.name), where + ', ' + what + ': the Project page')
      assert.equal(visibleText(tab).includes(SHARE.empty.en), empty, where + ', ' + what + ': the empty line')
    }
  })

  caseTest('TBUI-PAGE-EP-DEFAULT', 'Default Project page', 'Default Project has no session strip/state chip, no Open Project session, no Archive/Unarchive/Delete, no Start with brief, no separate Change icon text button and no empty actions placeholder; its icon is a plain picture (2026-12-31; before, the trigger of a picker), following frames; its name is editable, updating live from frames and syncing fishballPageView.syncProjects(board.projects)', async (c) => {
    const { tab, pageView } = await atPage(c, DEFAULT.id, { frameValue: frame(PROJECTS, []) })
    assert.equal(findControls(tab, PATTERN.openSession).length, 0, 'no Open Project session')
    for (const group of [PATTERN.archive, PATTERN.unarchive, PATTERN.startWithBrief, PATTERN.retryStart]) assert.equal(findControls(tab, group).length, 0, 'no Default action ' + show(group))
    const scope = headerScope(tab, DEFAULT.name)
    assert.ok(scope, 'Default header meta scope')
    assert.deepEqual(stateChips(tab, scope).map((n) => norm(textOf(n))), [], 'no state chip on Default')
    assert.ok(!visibleText(tab).includes(TBUI.state.unavailable), 'Default is not Unavailable')
    assert.equal(findControls(tab, PATTERN.delete).length, 0, 'no Delete directly')
    assert.equal(changeIconTextButtons(tab, scope).length, 0, 'no separate Change icon text button in the Default header')
    assert.deepEqual(emptyHeaderPlaceholders(tab, scope), [], 'Default header leaves no empty actions placeholder')
    assertPictureAvatar(tab, DEFAULT.id, 'Default')
    const more = overflowControl(tab)
    if (more) {
      await activate(tab, more, 'Default overflow')
      assert.equal(findControls(tab, PATTERN.delete).length, 0, 'no Delete in any Default menu')
    }
    assertNoPicker(tab, 'Default')
    const afterIcon = patch(tab, DEFAULT.id, { icon: 'flag' }, 2)
    await tab.deliver(afterIcon)
    assert.deepEqual(glyphIdsIn(assertPictureAvatar(tab, DEFAULT.id, 'Default after its icon changed')), ['flag'], 'Default header shows flag')
    assert.deepEqual(pageView.syncCalls.at(-1), afterIcon.projects, 'syncProjects receives the live board.projects after icon change')
    const newName = 'fbtest default renamed'
    const renameCallsBefore = callsTo(tab, TBUI.route.rename).length
    tab.answer(TBUI.route.rename, () => okJson({ project: { ...DEFAULT, name: newName, icon: 'flag' } }))
    await renameProject(tab, DEFAULT, newName, () => callsTo(tab, TBUI.route.rename).length > renameCallsBefore)
    const renameCalls = callsTo(tab, TBUI.route.rename, 0)
    assert.deepEqual(renameCalls.map(callShape), [{ method: 'POST', path: TBUI.route.rename, body: { projectId: TBUI.defaultId, name: newName } }], 'Default rename POST')
    const afterRename = patch(tab, DEFAULT.id, { name: newName, project_path: newName }, 3)
    await tab.deliver(afterRename)
    assert.ok(visibleText(tab).includes(newName), 'Default live name updates from the frame')
    assert.deepEqual(pageView.syncCalls.at(-1), afterRename.projects, 'syncProjects receives the renamed Default')
    assert.equal(findControls(tab, PATTERN.openSession).length, 0, 'still no Open session after rename')
    assert.deepEqual(pageView.editCalls, [], 'nothing on Default asks for the edit form')
  })

  // TBUI-PAGE-ICON-* (rewritten 2026-12-31): were the six-icon picker under the avatar and its POST project-icon; the avatar now
  // opens the sidebar's edit form (DESIGN 42.10 "Menu and edit"), the one place where a Project's look is chosen.
  caseTest('TBUI-PAGE-ICON-EP-01', 'the icon opens the edit form, and follows frames', 'Pressing the avatar calls fishballPageView.editProject(<projectId>) once, with nothing else sent or folded out, whatever it answers; each of the six built-in icons from a frame is drawn by its own shape and names the button anew, in English and Chinese; syncProjects receives board.projects', async (c) => {
    for (const edit of [true, false]) {
      const { tab, pageView } = await atPage(c, alpha.id, { page: { edit } })
      const before = tab.fetches().length
      await tab.press(headerAvatar(tab), 'the avatar')
      assert.deepEqual(pageView.editCalls, [[alpha.id]], 'one editProject call with the id alone, answered ' + edit)
      assert.equal(tab.fetches().length, before, 'the page sends nothing itself')
      assertEditAvatar(tab, alpha.id, 'after the press, answered ' + edit)
      assertNoPicker(tab, 'after the press')
      assert.deepEqual([pageView.openCalls, pageView.backCalls], [[], 0], 'no session is opened and main is not shown')
    }
    for (const lang of Object.keys(TBUI.editName)) {
      const { tab, pageView } = await atPage(c, alpha.id, { options: { lang } })
      const [names, shapes] = [new Set(), new Set()]
      for (const [i, icon] of TBUI.icons.entries()) {
        const changed = patch(tab, alpha.id, { icon }, 2 + i)
        await tab.deliver(changed)
        const node = assertEditAvatar(tab, alpha.id, lang + ' ' + icon, lang)
        assert.deepEqual(glyphIdsIn(node), [icon], lang + ': the avatar shows ' + icon)
        names.add(accessibleName(tab, node))
        shapes.add(JSON.stringify(findAll([node], (n) => n.tag !== 'svg' && n !== node).map((n) => [n.tag, n.props?.d ?? n.props])))
        assert.deepEqual(pageView.syncCalls.at(-1), changed.projects, 'syncProjects gets the new board.projects')
      }
      assert.deepEqual([names.size, shapes.size], [TBUI.icons.length, TBUI.icons.length], lang + ': six names, six shapes: ' + show([...names]))
    }
  })

  caseTest('TBUI-PAGE-ICON-DT-01', 'button or plain picture', 'DT (lifecycle state x the page\'s service): active, starting, start-failed and legacy Projects have the edit button; an archived one and Default have a plain picture; so has every one on a page without that member or without the service', async (c) => {
    const states = [
      [tbuiProject('p_state_active', 'State active', { icon: 'folder' }), true],
      [tbuiProject('p_state_starting', 'State starting', { icon: 'flag', status: 'starting' }), true],
      [tbuiProject('p_state_failed', 'State failed', { icon: 'rocket', status: 'start-failed' }), true],
      [tbuiProject('p_state_legacy', 'State legacy', { icon: 'wrench', legacy: true }), true],
      [tbuiProject('p_state_archived', 'State archived', { icon: 'book', archived: true }), false],
      [tbuiProject(TBUI.defaultId, TBUI.defaultName, { isDefault: true, icon: 'flask' }), false],
    ]
    for (const [where, page, offered] of [['with editProject', {}, true], ['without the member', { edit: null }, false], ['without the service', null, false]]) for (const [project, editable] of states) {
      const label = project.id + ' ' + where
      const { tab, pageView } = await atPage(c, project.id, { frameValue: frame([DEFAULT, project].filter((p) => p === project || p.id !== project.id)), page })
      const node = offered && editable ? assertEditAvatar(tab, project.id, label) : assertPictureAvatar(tab, project.id, label)
      assert.deepEqual(glyphIdsIn(node), [project.icon], label + ': its icon')
      assertNoPicker(tab, label)
      if (!offered || !editable) continue
      await tab.press(node, label)
      assert.deepEqual(pageView.editCalls, [[project.id]], label + ': asks for its own form')
    }
  })

  caseTest('TBUI-PAGE-ICON-ST-01', 'archived and restored live', 'ST: the edit button turns into a plain picture on the frame that archives the Project and is the button again once it is restored', async (c) => {
    const { tab, pageView } = await atPage(c, alpha.id)
    assertEditAvatar(tab, alpha.id, 'active')
    await tab.deliver(patch(tab, alpha.id, { archived: true, running: false }, 2))
    assertPictureAvatar(tab, alpha.id, 'archived')
    await tab.deliver(patch(tab, alpha.id, { archived: false }, 3))
    await tab.press(assertEditAvatar(tab, alpha.id, 'restored'), 'the avatar')
    assert.deepEqual(pageView.editCalls, [[alpha.id]], 'the restored Project\'s form')
  })

  caseTest('TBUI-PAGE-RENAME-ST-01', 'rename live and failure', 'Editing a Project name POSTs project/rename {projectId, name} with the canonical id, updates the page live from the frame and calls fishballPageView.syncProjects(board.projects); a project-name-taken refusal shows its lowercase code and Retry re-sends the same body with no partial update', async (c) => {
    const { tab, pageView } = await atPage(c, alpha.id, { frameValue: frame(PROJECTS, [], 1) })
    const newName = 'fbtest alpha renamed'
    tab.answer(TBUI.route.rename, () => okJson({ project: { ...alpha, name: newName } }))
    const before = tab.fetches().length
    await renameProject(tab, alpha, newName, () => callsTo(tab, TBUI.route.rename, before).length > 0)
    assert.deepEqual(callsTo(tab, TBUI.route.rename, before).map(callShape), [{ method: 'POST', path: TBUI.route.rename, body: { projectId: alpha.id, name: newName } }], 'rename POST')
    const renamed = patch(tab, alpha.id, { name: newName, project_path: newName }, 2)
    await tab.deliver(renamed)
    assert.ok(visibleText(tab).includes(newName), 'page shows the live name')
    assert.ok(!visibleText(tab).includes(alpha.name), 'old name gone from the page')
    assert.deepEqual(pageView.syncCalls.at(-1), renamed.projects, 'syncProjects gets renamed board.projects for the conversation header')
    // Failure and Retry on a fresh page.
    const second = await atPage(c, alpha.id, { frameValue: frame(PROJECTS, [], 1) })
    const rejected = 'fbtest taken name'
    const responses = [refused(TBUI.code.nameTaken), okJson({ project: { ...alpha, name: rejected } })]
    second.tab.answer(TBUI.route.rename, () => responses.shift() ?? okJson({ project: { ...alpha, name: rejected } }))
    const from = second.tab.fetches().length
    await renameProject(second.tab, alpha, rejected, () => callsTo(second.tab, TBUI.route.rename, from).length > 0)
    assertFailureShown(second.tab, { code: TBUI.code.nameTaken, label: 'rename refusal' })
    assert.ok(visibleText(second.tab).includes(alpha.name), 'name unchanged before a frame')
    const retry = failureRetry(second.tab)
    await activate(second.tab, retry, 'Retry rename')
    const calls = callsTo(second.tab, TBUI.route.rename, from)
    assert.equal(calls.length, 2, 'Retry re-sends rename')
    assert.deepEqual(calls.map(callShape), [{ method: 'POST', path: TBUI.route.rename, body: { projectId: alpha.id, name: rejected } }, { method: 'POST', path: TBUI.route.rename, body: { projectId: alpha.id, name: rejected } }], 'same rename body on retry')
    const renamed2 = patch(second.tab, alpha.id, { name: rejected, project_path: rejected }, 2)
    await second.tab.deliver(renamed2)
    assert.ok(visibleText(second.tab).includes(rejected), 'recovered rename from the next frame')
  })
}

registerTbuiProjectPage()
