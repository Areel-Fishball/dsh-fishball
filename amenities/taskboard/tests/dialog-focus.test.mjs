/**
 * Where the keyboard is while a confirmation of the Task board is open and after it ends, from the requirements alone: it begins at Cancel;
 * every way out but the confirming button sends nothing; the focus is then on the control that opened it, or on the screen's heading
 * where that one is gone or disabled. DSH's own Modal and Menu run over the page's elements (view/dsh-layers.mjs, view/page.mjs `dom`);
 * the browser's own word on the same: dialog-focus-hosted.test.mjs.
 * Techniques: decision table (which dialog x which way out), ST (archived elsewhere; the write runs; the write is refused).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { findAll } from 'fishball-test-helpers/react-shim'
import { deferred } from 'fishball-test-helpers/wait'
import { clickBubbling } from './view/board-readers.mjs'
import { DIR, FIXTURE, V3 } from './view/constants.mjs'
import { previewAnswer } from './view/project-cases.mjs'
import { ALL, LIBRARY, frameOf, openLibrary, release, scene, shelf } from './view/project-sessions.mjs'
import { TBUI } from './view/tbui-constants.mjs'
import { cancelIn, dialogs, maskOf, menuRows } from './view/tbui-readers.mjs'

const ACTION = Object.freeze({ archive: 'archive-project', confirmArchive: 'confirm-archive-project', procedure: 'delete-procedure', confirmProcedure: 'confirm-delete-procedure' })
const WRITES = 'POST'
/** A press as the owner makes it: the control has the focus, and the click goes up the page. */
async function click(tab, node) { tab.elementOf(node).focus(); await clickBubbling(tab, node) }
const clickAction = (tab, name) => click(tab, tab.action(name)[0])
/** What has the focus: a control's action, else its tag. */
const focused = (tab) => { const at = tab.activeElement(); return at.getAttribute('data-fishball-action') ?? at.localName }
const sent = (tab) => tab.fetches().filter(({ method }) => method === WRITES).length

/** The confirmations: [label, the session, the presses that open it, the control that opened it]. */
const DIALOGS = Object.freeze({
  'Archive project': [release.projectSessionId, (tab) => clickAction(tab, ACTION.archive), ACTION.archive],
  'Delete project, from its menu': [release.projectSessionId, async (tab) => { await clickAction(tab, V3.action.moreProject); await click(tab, menuRows(tab)[0]) }, V3.action.moreProject],
  'Delete project, archived': [FIXTURE.manager, async (tab) => { await tab.openProject(shelf.id); await clickAction(tab, V3.action.deleteProject) }, V3.action.deleteProject],
  'Delete procedure': [FIXTURE.manager, async (tab) => { await openLibrary({ tab }); await tab.press(tab.byAttr(DIR.procedure, LIBRARY.id)[0], 'the procedure'); await clickAction(tab, ACTION.procedure) }, ACTION.procedure],
})
async function opened(c, label) {
  const [onScreen, open] = DIALOGS[label]
  const { tab } = await scene(c, { onScreen, dom: true, frame: frameOf(1, { procedures: [LIBRARY] }) })
  tab.answer(TBUI.route.delete, (call) => previewAnswer(ALL.find((p) => p.id === call.json().id)))
  await open(tab)
  const [dialog, ...more] = dialogs(tab)
  assert.deepEqual([more.length, String(dialog?.props['aria-modal']), focused(tab)], [0, 'true', V3.action.cancel], 'open, at Cancel')
  return { tab, dialog }
}

/** The ways out that confirm nothing. */
const WAYS = Object.freeze({
  Cancel: (tab, dialog) => click(tab, cancelIn(tab, dialog)),
  'the ×': (tab, dialog) => click(tab, findAll([dialog], (n) => n.tag === 'button' && n.props['aria-label'] === TBUI.label.cancel)[0]),
  Escape: (tab) => tab.dispatchDocument('keydown', { key: DIR.key.escape, code: DIR.key.escape, target: tab.activeElement() }),
  'a press beside it': (tab, dialog) => tab.press(maskOf(tab, dialog), 'the mask'),
})
for (const [label, [, , trigger]] of Object.entries(DIALOGS)) {
  for (const [way, leave] of Object.entries(WAYS)) {
    caseTest('DLF-DT-01', label + ', ' + way, label + ' asks with the focus on Cancel x ' + way + ' → the question is gone, nothing is sent and the focus is on ' + trigger, async (c) => {
      const { tab, dialog } = await opened(c, label)
      const before = sent(tab)
      await leave(tab, dialog)
      assert.deepEqual({ dialogs: dialogs(tab).length, sent: sent(tab) - before, focus: focused(tab) }, { dialogs: 0, sent: 0, focus: trigger })
    })
  }
}
caseTest('DLF-ST-01', 'archived elsewhere', 'the Archive question is open and the Project is archived in another tab, so its button goes; Escape → the focus is on the screen\'s heading', async (c) => {
  const { tab } = await opened(c, 'Archive project')
  const frame = frameOf(2, { procedures: [LIBRARY] })
  await tab.deliver({ ...frame, projects: frame.projects.map((p) => (p.id === release.id ? { ...p, archived: true } : p)) })
  await WAYS.Escape(tab)
  assert.deepEqual([dialogs(tab).length, tab.action(ACTION.archive).length, focused(tab)], [0, 0, 'h2'])
})
/** The confirmations whose own button the write disables: [label, the confirming button, the write's route]. */
const WRITTEN = Object.freeze([['Archive project', ACTION.confirmArchive, TBUI.route.archive], ['Delete procedure', ACTION.confirmProcedure, '/api/fishball-taskboard/procedure']])
for (const [label, confirm, route] of WRITTEN) {
  caseTest('DLF-ST-02', label, label + ' confirmed, then Cancel while it runs: the button that opened the question is disabled → the focus is on the screen\'s heading', async (c) => {
    const { tab, dialog } = await opened(c, label)
    const held = deferred()
    tab.answer(route, () => held.promise)
    await click(tab, tab.action(confirm)[0])
    assert.equal(tab.action(DIALOGS[label][2])[0].props.disabled, true, 'precondition: the write runs')
    await WAYS.Cancel(tab, dialog)
    assert.deepEqual([dialogs(tab).length, focused(tab)], [0, 'h2'])
  })
}
for (const [label, confirm, route] of WRITTEN) {
  caseTest('DLF-ST-03', label, label + ' confirmed and refused: the button that opened the question can be pressed again → the focus is on it, not on the heading', async (c) => {
    const { tab } = await opened(c, label)
    const trigger = DIALOGS[label][2]
    const held = deferred()
    tab.answer(route, () => held.promise)
    await click(tab, tab.action(confirm)[0])
    assert.equal(tab.action(trigger)[0].props.disabled, true, 'precondition: the write runs')
    held.resolve({ status: 409, json: { ok: false, code: 'fbtest-refused' } })
    await tab.settle()
    assert.deepEqual([dialogs(tab).length, Boolean(tab.action(trigger)[0].props.disabled), focused(tab)], [0, false, trigger])
  })
}
