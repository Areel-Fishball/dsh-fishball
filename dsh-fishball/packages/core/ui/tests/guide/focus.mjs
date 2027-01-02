/**
 * What has the keyboard's focus on the guide's pages, and what the guide hides of DSH's Models page, by computed style in a real headless Chromium: the drawn pages with DSH's styles, a rule
 * for the page's own ring, the sheet that all pages share and the guide's. Techniques: EP (a control of DSH's Models page; the guide's buttons, a square, a model that swims; its heading; its fields,
 * the two choices, the connect page's text field and the message field, in both themes), DT (a class of DSH's Models page × in the guide or not; each page × reduced motion or not). One case reads the guide's sheet alone, without a browser.
 */
import assert from 'node:assert/strict'
import { after } from 'node:test'
import { caseTest } from 'fishball-test-helpers/cases'
import { attachTab, sharedBrowser } from 'fishball-test-helpers/browser'
import { BROWSER, THEME, chromeBinary, measure, stopBrowser, themedDocument } from '../support/contrast.mjs'
import { CHOICE, HOOK, MODEL, SETTING, STYLE, TARGET, TASK, TIME } from './constants.mjs'
import { guidePage } from './page.mjs'

/** The page's own ring, and an embedded field that draws its focus itself. Nothing moves, so a focused style is there at once. */
const BLUE = 'rgb(0, 0, 255)'
const RING = ':focus-visible{outline:2px solid blue}*,*::before,*::after{transition:none!important;animation:none!important}'
const EMBEDDED = '.fbtest-field{border:1px solid rgb(1, 2, 3);outline:none}'

/** The way to each page from the models, both of which are asked for there. */
const WAY = Object.freeze({
  model: async () => {}, form: (guide) => guide.pressHook(HOOK.side),
  dsh: async (guide) => { await guide.pressHook(HOOK.next); await guide.pass(TIME.laterMs) },
  say: async (guide) => { await guide.pressHook(HOOK.skip); await guide.page.edit(guide.one(HOOK.say), 'FBTEST') },
})
/** The guide's page `name` as drawn, and its style sheets. */
async function drawn(t, name) {
  const sheets = []
  const guide = await guidePage(t, { saved: { [SETTING.done]: false }, model: { provider: MODEL.provider, model: MODEL.id }, virtual: true, prepare(world) {
    world.onDocument = (document) => sheets.push(document)
    world.route(TARGET.route.list, () => ({ status: TARGET.http.ok, json: { version: 1, targets: [] } }), { method: 'GET' })
  } })
  await guide.open()
  await guide.pass(TIME.laterMs)
  await WAY[name](guide)
  await guide.settle()
  const [shared, own] = [STYLE.shared, STYLE.id].map((id) => { const sheet = sheets[0].getElementById(id); assert.ok(sheet, 'no style sheet ' + id); return sheet.textContent })
  // The browser needs the real clock.
  t.mock.timers.reset()
  return { guide, tree: guide.tree(), css: own, sheets: [shared, own] }
}
/** Runs in Chromium: puts `html` into `into`, focuses `target` and answers its outline and border before and with the focus; `colour` as resolved there. */
const FOCUS = String(function focus({ into, html, target, colour }) {
  if (into) document.querySelector(into).innerHTML = html
  const element = document.querySelector(target)
  if (!element) return { missing: target }
  const read = () => { const style = getComputedStyle(element); return { outline: style.outlineStyle === 'none' ? 'none' : style.outlineColor, border: style.borderTopColor, width: style.borderWidth } }
  const before = read()
  element.focus()
  const probe = document.createElement('i')
  probe.style.color = colour
  element.parentElement.append(probe)
  return { before, now: read(), ringed: document.activeElement === element && element.matches(':focus-visible'), colour: getComputedStyle(probe).color }
})
async function focused({ tree, sheets }, arg, theme = THEME.light) {
  const seen = await measure(themedDocument({ tree, sheets: [RING, EMBEDDED, ...sheets], theme }), FOCUS, { colour: STYLE.focus, ...arg })
  assert.equal(seen.missing, undefined, 'not drawn: ' + seen.missing)
  assert.equal(seen.ringed, true, 'it has no visible focus')
  return seen
}
/** `measure` with prefers-reduced-motion set to `value` before the document is there. */
async function underMotion(html, value, expression, arg) {
  const { devtools } = await sharedBrowser()
  const tab = await attachTab(devtools)
  try {
    await devtools.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] }, tab.sessionId)
    await devtools.send('Page.enable', {}, tab.sessionId)
    const { frameTree } = await devtools.send('Page.getFrameTree', {}, tab.sessionId)
    await devtools.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html }, tab.sessionId)
    return await tab.call(expression, arg)
  } finally {
    await tab.close()
  }
}
const browserCase = (id, row, title, run) => caseTest(id, row, title, async (t) => (chromeBinary() ? run(t) : t.skip(BROWSER.skipNoChrome)))

export function registerFocusCases() {
  after(stopBrowser)
  caseTest('GUIDE-FOCUS-EP-01', 'sheet', 'no rule of the guide\'s sheet for :focus-visible draws an outline', async (t) => {
    const { css } = await drawn(t, 'model')
    const rules = [...css.matchAll(/([^{}]*:focus-visible[^{}]*)\{([^{}]*)\}/g)].filter(([, , body]) => /outline(?!-offset)[\w-]*\s*:\s*(?!none|0)/.test(body))
    assert.deepEqual(rules.map(([rule]) => rule), [])
  })
  for (const [part, html, outline] of [['a field with a focus of its own', '<input class="fbtest-field">', 'none'], ['a button', '<button>x</button>', BLUE]]) {
    browserCase('GUIDE-FOCUS-EP-02', part, `${part} of DSH's Models page inside the guide has the focus → it looks as on DSH's own page`, async (t) => {
      const seen = await focused(await drawn(t, 'form'), { into: '.' + STYLE.models, html, target: `.${STYLE.models} > *` })
      assert.deepEqual([seen.now.outline, seen.now.border], [outline, seen.before.border])
    })
  }
  for (const [name, part, target] of [
    ['model', 'Next', `[${HOOK.next}]`], ['model', 'Back', `[${HOOK.back}]`], ['model', 'Skip guide', `[${HOOK.skip}]`], ['model', 'Manage Providers', `[${HOOK.side}]`],
    ['model', 'a square of the effort', `[${CHOICE.effort}]`], ['model', 'a model that swims', `[${CHOICE.swims}]:enabled`], ['form', 'Back to Models', `[${HOOK.next}]`], ['dsh', 'Connect', `[${HOOK.next}]`],
    ['say', 'Send', `[${HOOK.next}]`], ['say', 'Open Fishball', `[${HOOK.skip}]`], ['say', 'Back', `[${HOOK.back}]`],
  ]) {
    browserCase('GUIDE-FOCUS-EP-03', `${name}, ${part}`, `on the page ${name} ${part} has the focus → the page's ring and no other`, async (t) => {
      assert.equal((await focused(await drawn(t, name), { target })).now.outline, BLUE)
    })
  }
  browserCase('GUIDE-FOCUS-EP-04', 'heading', 'the heading that a script focuses shows no outline', async (t) => {
    assert.equal((await focused(await drawn(t, 'model'), { target: 'h2' })).now.outline, 'none')
  })
  for (const theme of THEME.all()) for (const [name, part, target] of [
    ['model', 'the default model', `[${CHOICE.hook}]`], ['model', 'the task sessions\' model', `[${TASK.hook}]`], ['dsh', 'the token', STYLE.join], ['say', 'the message', STYLE.say],
  ]) {
    browserCase('GUIDE-FOCUS-EP-05', `${part}, ${theme.id}`, `the field of ${part} has the focus → DSH's ring in its own colour, as at every field; it has no border, before and with it`, async (t) => {
      const seen = await focused(await drawn(t, name), { target }, theme)
      assert.ok(seen.colour, 'DSH\'s colour is not known')
      assert.deepEqual([seen.before.outline, seen.now.outline], ['none', seen.colour])
      assert.deepEqual([seen.before.width, seen.now.width], ['0px', '0px'])
    })
  }
  for (const name of Object.keys(WAY)) for (const [value, moves] of [['reduce', false], ['no-preference', true]]) {
    browserCase('GUIDE-FOCUS-DT-08', `${name}, ${value}`, `the page ${name} under prefers-reduced-motion: ${value} → ${moves ? 'parts of it change with a transition' : 'nothing of the guide has a transition or an animation'}`, async (t) => {
      const { tree, sheets } = await drawn(t, name)
      const moving = await underMotion(themedDocument({ tree, sheets, theme: THEME.light }), value, String(function moving(root) {
        const own = [root, `${root} [class*=fb-guide]`].flatMap((selector) => [...document.querySelectorAll(selector)])
        return own.filter((element) => { const style = getComputedStyle(element); return style.animationName !== 'none' || style.transitionDuration.split(', ').some((time) => parseFloat(time) > 0) }).map(({ className }) => className)
      }), STYLE.root)
      if (moves) assert.ok(moving.length > 0, 'nothing to stop')
      else assert.deepEqual(moving, [])
    })
  }
  /** Class names as DSH's Models page has them (dsh-client-ui-settings-models 0.4.0-rc.1). */
  const [AUXILIARY, OTHERS] = [['zGbnIq_auxiliary', 'zGbnIq_auxiliaryRow'], ['zGbnIq_section', 'zGbnIq_rows', 'zGbnIq_rowCard', 'zGbnIq_addBlock', 'zGbnIq_addPanel', 'zGbnIq_editor', 'zGbnIq_modelList', 'zGbnIq_notice', 'zGbnIq_error']]
  for (const [part, inside, classes, hidden] of [['its card', true, AUXILIARY, AUXILIARY], ['the rest of the page', true, OTHERS, []], ['outside the guide', false, AUXILIARY, []]]) {
    browserCase('GUIDE-FOCUS-DT-06', part, `DSH's auxiliary model, ${part} → ${hidden.length ? 'not shown' : 'shown as ever'}`, async (t) => {
      const { tree, sheets } = await drawn(t, 'form')
      const seen = await measure(themedDocument({ tree, sheets, theme: THEME.light }), String(function shown({ into, classes }) {
        const box = into ? document.querySelector(into) : document.body.appendChild(document.createElement('div'))
        box.innerHTML = classes.map((name) => `<div class="${name}">x</div>`).join('')
        return classes.filter((name) => box.querySelector('.' + name).getClientRects().length === 0)
      }), { into: inside ? '.' + STYLE.models : '', classes })
      assert.deepEqual(seen, hidden)
    })
  }
}
