/**
 * What has the keyboard's focus on the guide's pages, and what the guide hides of DSH's Models page, by computed style in a real headless Chromium: the drawn pages with DSH's styles, a rule
 * for the page's own ring, and the guide's sheet. Techniques: EP (a control of DSH's Models page, the guide's buttons, its heading, the connect
 * page's text field by its border and the message field by the box around it, in both themes; a class of DSH's Models page × in the guide or not; the last page's texts with and without reduced motion). One case reads the guide's sheet alone, without a browser.
 */
import assert from 'node:assert/strict'
import { after } from 'node:test'
import { caseTest } from 'fishball-test-helpers/cases'
import { attachTab, sharedBrowser } from 'fishball-test-helpers/browser'
import { BROWSER, THEME, chromeBinary, measure, stopBrowser, themedDocument } from '../support/contrast.mjs'
import { CHOICE, HOOK, LAST, MODEL, PAGES, SETTING, STYLE, TARGET, TASK } from './constants.mjs'
import { guidePage } from './page.mjs'

/** The page's own ring, and an embedded field that draws its focus itself. Nothing moves, so a focused style is there at once. */
const BLUE = 'rgb(0, 0, 255)'
const PAGE = ':focus-visible{outline:2px solid blue}*,*::before,*::after{transition:none!important;animation:none!important}'
const EMBEDDED = '.fbtest-field{border:1px solid rgb(1, 2, 3);outline:none}'

/** The guide's page number `at`, the model page or a later one, as drawn, and its style sheet. */
async function drawn(t, at, enter = async () => {}) {
  const sheets = []
  const guide = await guidePage(t, { saved: { [SETTING.done]: false }, model: { provider: MODEL.provider, model: MODEL.id }, virtual: true, prepare(world) {
    world.onDocument = (document) => sheets.push(document)
    world.route(TARGET.route.list, () => ({ status: TARGET.http.ok, json: { version: 1, targets: [] } }), { method: 'GET' })
  } })
  await guide.open()
  for (let page = PAGES.model; page < at; page += 1) await guide.pressHook(HOOK.next)
  await enter(guide)
  await guide.settle()
  const sheet = sheets[0].getElementById(STYLE.id)
  assert.ok(sheet, 'the guide has no style sheet')
  // The browser needs the real clock.
  t.mock.timers.reset()
  return { tree: guide.tree(), css: sheet.textContent }
}
/** Runs in Chromium: puts `html` into `into`, focuses `target` and answers its outline and border before and with the focus; `colour` as resolved there. */
const FOCUS = String(function focus({ into, html, target, box, edge, colour }) {
  if (into) document.querySelector(into).innerHTML = html
  const element = document.querySelector(target)
  if (!element) return { missing: target }
  const read = () => { const style = getComputedStyle(element); return { outline: style.outlineStyle === 'none' ? 'none' : style.outlineColor, border: style.borderTopColor, width: style.borderWidth, edge: ask && getComputedStyle(ask).getPropertyValue(edge) } }
  const ask = box && element.closest(box)
  if (box && !ask) return { missing: box }
  const before = read()
  element.focus()
  const probe = document.createElement('i')
  probe.style.color = colour
  if (edge) probe.style.setProperty(edge, colour)
  element.parentElement.append(probe)
  return { before, now: read(), ringed: document.activeElement === element && element.matches(':focus-visible'), colour: getComputedStyle(probe).color, edge: edge && getComputedStyle(probe).getPropertyValue(edge) }
})
async function focused({ tree, css }, arg, theme = THEME.light) {
  const seen = await measure(themedDocument({ tree, sheets: [PAGE, EMBEDDED, css], theme }), FOCUS, { colour: STYLE.focus, ...arg })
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
    const { css } = await drawn(t, PAGES.model)
    const rules = [...css.matchAll(/([^{}]*:focus-visible[^{}]*)\{([^{}]*)\}/g)].filter(([, , body]) => /outline(?!-offset)[\w-]*\s*:\s*(?!none|0)/.test(body))
    assert.deepEqual(rules.map(([rule]) => rule), [])
  })
  for (const [part, html, outline] of [['a field with a focus of its own', '<input class="fbtest-field">', 'none'], ['a button', '<button>x</button>', BLUE]]) {
    browserCase('GUIDE-FOCUS-EP-02', part, `${part} of DSH's Models page inside the guide has the focus → it looks as on DSH's own page`, async (t) => {
      const page = await drawn(t, PAGES.model)
      const seen = await focused(page, { into: '.' + STYLE.models, html, target: `.${STYLE.models} > *` })
      assert.deepEqual([seen.now.outline, seen.now.border], [outline, seen.before.border])
    })
  }
  for (const [part, target] of [['Next', `[${HOOK.next}]`], ['Skip', `[${HOOK.skip}]`], ['the default model', `[${CHOICE.hook}]`], ['the task sessions\' model', `[${TASK.hook}]`]]) {
    browserCase('GUIDE-FOCUS-EP-03', part, `the guide's button ${part} has the focus → the page's ring and no other`, async (t) => {
      assert.equal((await focused(await drawn(t, PAGES.model), { target })).now.outline, BLUE)
    })
  }
  for (const [part, hook] of [['Send', HOOK.next], ['Open Fishball', HOOK.skip], ['Back', HOOK.back]]) {
    browserCase('GUIDE-FOCUS-EP-03', 'last page, ' + part, `the last page's button ${part} has the focus → the page's ring and no other`, async (t) => {
      const page = await drawn(t, PAGES.say, (guide) => guide.page.edit(guide.one(HOOK.say), 'FBTEST'))
      assert.equal((await focused(page, { target: `[${hook}]` })).now.outline, BLUE)
    })
  }
  browserCase('GUIDE-FOCUS-EP-04', 'heading', 'the heading that a script focuses shows no outline', async (t) => {
    assert.equal((await focused(await drawn(t, PAGES.model), { target: 'h2' })).now.outline, 'none')
  })
  for (const theme of THEME.all()) {
    browserCase('GUIDE-FOCUS-EP-05', `join, ${theme.id}`, `the connect page's text field ${STYLE.join} has the focus → its border has DSH's business colour, and there is no outline`, async (t) => {
      const seen = await focused(await drawn(t, PAGES.agents, (guide) => guide.pressHook(HOOK.join)), { target: STYLE.join }, theme)
      assert.deepEqual([seen.now.outline, seen.now.border], ['none', seen.colour])
      assert.notEqual(seen.before.border, seen.colour, 'the border does not change')
    })
    browserCase('GUIDE-FOCUS-EP-07', theme.id, `the message field has the focus → it has no border and no outline, before and with it; the edge of the box around it (${STYLE.edge}) takes DSH's business colour`, async (t) => {
      const seen = await focused(await drawn(t, PAGES.say), { target: STYLE.say, box: STYLE.ask, edge: STYLE.edge }, theme)
      for (const { outline, width } of [seen.before, seen.now]) assert.deepEqual([outline, width], ['none', '0px'])
      assert.ok(seen.edge, 'the business colour is not known')
      assert.equal(seen.now.edge, seen.edge)
      assert.notEqual(seen.before.edge, seen.edge, 'the edge does not change')
    })
  }
  for (const [part, value, moves] of [['reduced motion', 'reduce', false], ['no preference', 'no-preference', true]]) {
    browserCase('GUIDE-FOCUS-EP-08', part, `the last page under ${part} → ${moves ? 'its texts come in with an animation' : 'no text has an animation and each is there at once'}`, async (t) => {
      const { tree, css } = await drawn(t, PAGES.say)
      const { title, line, field, tips, enter } = LAST.en
      const seen = await underMotion(themedDocument({ tree, sheets: [css], theme: THEME.light }), value, String(function texts(names) {
        return names.map((name) => {
          const element = [...document.querySelectorAll('h2, p, button, textarea')].find((one) => (one.getAttribute('aria-label') ?? one.textContent) === name)
          if (!element) return [name, 'not drawn']
          // An animation of a box around a text moves the text too.
          const names = []
          for (let at = element; at.tagName !== 'SECTION'; at = at.parentElement) names.push(getComputedStyle(at).animationName)
          return [name, names.some((one) => one !== 'none'), getComputedStyle(element).opacity]
        })
      }), [title, line, field, ...tips, enter])
      if (moves) assert.ok(seen.some(([, moving]) => moving === true), 'nothing to stop: ' + JSON.stringify(seen))
      else assert.deepEqual(seen, seen.map(([name]) => [name, false, '1']))
    })
  }
  /** Class names as DSH's Models page has them (dsh-client-ui-settings-models 0.4.0-rc.1). */
  const [AUXILIARY, OTHERS] = [['zGbnIq_auxiliary', 'zGbnIq_auxiliaryRow'], ['zGbnIq_section', 'zGbnIq_rows', 'zGbnIq_rowCard', 'zGbnIq_addBlock', 'zGbnIq_addPanel', 'zGbnIq_editor', 'zGbnIq_modelList', 'zGbnIq_notice', 'zGbnIq_error']]
  for (const [part, inside, classes, hidden] of [['its card', true, AUXILIARY, AUXILIARY], ['the rest of the page', true, OTHERS, []], ['outside the guide', false, AUXILIARY, []]]) {
    browserCase('GUIDE-FOCUS-DT-06', part, `DSH's auxiliary model, ${part} → ${hidden.length ? 'not shown' : 'shown as ever'}`, async (t) => {
      const { tree, css } = await drawn(t, PAGES.model)
      const seen = await measure(themedDocument({ tree, sheets: [css], theme: THEME.light }), String(function shown({ into, classes }) {
        const box = into ? document.querySelector(into) : document.body.appendChild(document.createElement('div'))
        box.innerHTML = classes.map((name) => `<div class="${name}">x</div>`).join('')
        return classes.filter((name) => box.querySelector('.' + name).getClientRects().length === 0)
      }), { into: inside ? '.' + STYLE.models : '', classes })
      assert.deepEqual(seen, hidden)
    })
  }
}
