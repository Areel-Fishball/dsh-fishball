/**
 * The presets on a Project's board page (dsh-fishball/DESIGN.md §51.5): one line of how many its sessions get, which opens the panel
 * of them, and their number in the question before the Project is deleted. Written from the requirements only, on the scripted page (./view/page.mjs).
 * Techniques: BVA (no preset, own only, above only, both), DT (what core answers × the line), ST (a count that changes, another Project), EP (languages).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred, textOf } from 'fishball-test-helpers/react-shim'
import { boardTab } from './view/page.mjs'
import { TBUI } from './view/tbui-constants.mjs'
import { tbuiFrame, tbuiProject } from './view/tbui-page.mjs'

/** The requirements' own names and words. */
const PRESETS = Object.freeze({
  route: '/api/fishball/presets', query: 'projectId', line: 'data-fishball-project-presets', changed: 'fishball:presets', service: 'fishballPresets',
  count: Object.freeze({ zh: (own, above) => `本级 ${own} 个，来自上级 ${above} 个`, en: (own, above) => `${own} Here, ${above} from Above` }),
  toDelete: Object.freeze({ zh: '要删除的预设', en: 'Presets to delete' }),
})
const DEFAULT = tbuiProject(TBUI.defaultId, TBUI.defaultName, { isDefault: true })
const alpha = tbuiProject('p_alpha', 'Alpha lab')
const beta = tbuiProject('p_beta', 'Beta bench', { parent: alpha })
const FRAME = tbuiFrame([], [DEFAULT, alpha, beta])
const LANGS = ['zh', 'en']

const json = (body, status = 200) => ({ status, json: body })
let made = 0
const presetsOf = (projectId, count) => Array.from({ length: count }, () => ({ projectId, reader: 'work', name: 'fbtest-preset-' + ++made, title: 'fbtest title', when: 'fbtest occasion', body: 'fbtest body' }))
/** What the route answers for Alpha with so many presets of its own and of Everything's. */
const answerOf = (own, above) => json({ ok: true, projects: [], presets: [...presetsOf(alpha.id, own), ...presetsOf(DEFAULT.id, above)] })

/** The page of `project`, where `answer(projectId)` is what core's route says. */
async function pageOf(c, { project = alpha, lang = 'en', answer = () => answerOf(1, 2) } = {}) {
  const tab = await boardTab(c, { open: null, lang })
  const asked = []
  tab.answer(PRESETS.route, (call) => { const id = new URL(call.url).searchParams.get(PRESETS.query); asked.push([call.method, id]); return answer(id) })
  const opened = []
  tab.world.root.provide(PRESETS.service, { open: (args) => opened.push({ ...args }) })
  await tab.deliver(FRAME)
  await tab.openProject(project.id)
  return { tab, asked, opened, line: () => tab.byAttr(PRESETS.line)[0], text: () => { const line = tab.byAttr(PRESETS.line)[0]; return line && textOf(line) } }
}

for (const lang of LANGS) for (const [own, above] of [[0, 0], [1, 0], [0, 1], [12, 3]]) {
  caseTest('PRP-BVA-01', lang + ' ' + own + ' + ' + above, 'the line says how many presets are this Project\'s and how many come from above', async (c) => {
    const p = await pageOf(c, { lang, answer: () => answerOf(own, above) })
    assert.ok(p.text()?.includes(PRESETS.count[lang](own, above)), p.text())
    assert.deepEqual([p.line().props[PRESETS.line], p.asked], [alpha.id, [['GET', alpha.id]]])
  })
}

const held = new Promise(() => {})
for (const [what, answer] of [
  ['a core without the route', () => ({ status: 404, text: '' })], ['a refusal', () => json({ ok: false, code: 'fbtest-refused' }, 409)],
  ['no connection', () => 'reject'], ['no answer yet', () => held],
]) {
  caseTest('PRP-DT-01', what, 'without an answer that is ok the page shows no line, and the rest of it as before', async (c) => {
    const p = await pageOf(c, { answer })
    assert.equal(p.line(), undefined)
    assert.ok(p.tab.text().includes(alpha.name))
  })
}

caseTest('PRP-EP-01', 'Everything', 'its page has no line and asks for none: its presets are in the settings', async (c) => {
  const p = await pageOf(c, { project: DEFAULT })
  assert.deepEqual([p.line(), p.asked], [undefined, []])
})

caseTest('PRP-UC-01', 'a press', 'opens the panel of this Project\'s presets', async (c) => {
  const p = await pageOf(c, { project: beta })
  assert.equal(p.line().tag, 'button')
  await p.tab.press(p.line())
  assert.deepEqual(p.opened, [{ projectId: beta.id }])
})

caseTest('PRP-ST-01', 'a preset was deleted', 'the line counts again on the window event, and goes when core does not answer any more; a page that was closed asks nothing', async (c) => {
  let answer = answerOf(2, 1)
  const p = await pageOf(c, { answer: () => answer })
  const changed = async () => { p.tab.world.dispatchWindow(PRESETS.changed); await p.tab.settle() }
  answer = answerOf(1, 1)
  assert.ok(p.text().includes(PRESETS.count.en(2, 1)), 'not before it is told')
  await changed()
  assert.ok(p.text().includes(PRESETS.count.en(1, 1)), p.text())
  answer = json({ ok: false }, 409)
  await changed()
  assert.equal(p.line(), undefined)
  const asked = p.asked.length
  await p.tab.unmount()
  await changed()
  assert.equal(p.asked.length, asked)
})

caseTest('PRP-ST-02', 'another Project', 'shows its own count; an answer for the Project that was shown before is dropped', async (c) => {
  const slow = deferred()
  const p = await pageOf(c, { answer: (id) => (id === alpha.id ? slow.promise : json({ ok: true, projects: [], presets: [...presetsOf(beta.id, 4), ...presetsOf(alpha.id, 5)] })) })
  await p.tab.openProject(beta.id)
  slow.resolve(answerOf(1, 2))
  await p.tab.settle()
  assert.equal(p.line().props[PRESETS.line], beta.id)
  assert.ok(p.text().includes(PRESETS.count.en(4, 5)), p.text())
})

for (const lang of LANGS) for (const [presets, shown] of [[undefined, false], [0, false], [1, true], [7, true]]) {
  caseTest('PRP-BVA-02', lang + ' ' + presets, 'the question before a deletion names the presets that go with it only when there are any', async (c) => {
    const { tab } = await pageOf(c, { lang })
    tab.answer(TBUI.route.delete, () => json({ ok: true, preview: {
      id: alpha.id, project_path: alpha.name, project_ids: [alpha.id], projects: 2, procedures: 0, tasks: 3, sessions: 0, ...(presets === undefined ? {} : { presets }),
      destination: { id: DEFAULT.id, project_path: DEFAULT.name }, confirm_token: 'fbtest-token',
    } }))
    await tab.press(tab.action('more-project')[0])
    await tab.press(tab.action('delete-project')[0])
    const [dialog] = tab.byAttr('data-fishball-delete-dialog')
    assert.ok(dialog, 'the question is shown')
    const text = textOf(dialog)
    assert.equal(text.includes(PRESETS.toDelete[lang]), shown, text)
    if (shown) assert.match(text, new RegExp(PRESETS.toDelete[lang] + '\\D*' + presets + '(\\D|$)'))
  })
}

// ---------------------------------------------------------------- what the Project is for, and the button to its edit form

const GOAL = Object.freeze({ route: '/api/fishball-taskboard/project/goal', line: 'data-fishball-project-goal', service: 'fishballPageView', edit: 'edit-project' })

/** pageOf with the board's answer of what the Project is for, and the page's edit form (`form`: whether the page has one). */
async function purposePage(c, { goal = 'Ship the new site.', form = true, ...given } = {}) {
  const tab = await boardTab(c, { open: null, lang: given.lang ?? 'en' })
  const edited = []
  let text = goal
  tab.answer(PRESETS.route, given.answer ?? (() => answerOf(1, 2)))
  tab.answer(GOAL.route, () => json({ ok: true, projectId: alpha.id, goal: text }))
  tab.world.root.provide(GOAL.service, { openProjectSession() {}, ...(form ? { editProject: (id) => edited.push(id) } : {}) })
  await tab.deliver(FRAME)
  await tab.openProject((given.project ?? alpha).id)
  return {
    tab, edited, say: (next) => { text = next }, line: () => tab.byAttr(GOAL.line)[0], presets: () => tab.byAttr(PRESETS.line)[0],
    button: () => tab.byAttr('data-fishball-action', GOAL.edit).filter((node) => /^(Edit|编辑)$/.test(textOf(node)))[0],
  }
}

for (const [lang, label] of [['en', 'Purpose'], ['zh', '用途']]) {
  caseTest('PRP-UC-02', lang, 'what the Project is for stands above its presets, and the button beside the heading opens its edit form', async (c) => {
    const p = await purposePage(c, { lang })
    assert.ok(textOf(p.line()).includes(label) && textOf(p.line()).includes('Ship the new site.'))
    assert.ok(p.presets() !== undefined)
    await p.tab.press(p.button())
    assert.deepEqual(p.edited, [alpha.id])
  })
}

caseTest('PRP-DT-02', 'no text, no form, no presets', 'each part stands there only when there is something to it', async (c) => {
  const none = await purposePage(c, { goal: '' })
  assert.deepEqual([none.line(), none.presets() !== undefined], [undefined, true])
  const old = await purposePage(c, { form: false })
  assert.deepEqual([old.button(), old.line() !== undefined], [undefined, true])
  const alone = await purposePage(c, { answer: () => ({ status: 404, text: '' }) })
  assert.deepEqual([alone.presets(), alone.line() !== undefined], [undefined, true])
})

caseTest('PRP-ST-04', 'the text was edited', 'the next board frame shows the new one', async (c) => {
  const p = await purposePage(c)
  p.say('Keep the site fast.')
  await p.tab.deliver({ ...FRAME, revision: FRAME.revision + 1 })
  assert.ok(textOf(p.line()).includes('Keep the site fast.'))
})
