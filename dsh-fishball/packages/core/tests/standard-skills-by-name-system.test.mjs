/**
 * The owner sends a shipped skill by its name (DESIGN "Standard skills", "Delivery by name", and "Drawn icons", 2026-12-31),
 * through a booted DSH with the real core and the real fishball-taskboard: the words go in as DSH's own page sends them, and
 * what the scripted model is asked is read message by message. Written from those paragraphs, core's contracts README ("Main
 * identity") and the board's docs/project-icon.md. Which texts count as naming a skill is DSH's own rule: its table is in
 * standard-skills.test.mjs (STD-NAME-*), in process.
 *
 * | id | technique | input | expected |
 * |---|---|---|---|
 * | SKN-UC-01 | UC, once per shipped skill | the owner sends `/<name> <words>` in main | the request has the words as they were and the skill's whole text once beside them; no catalog, no `skill` tool; a second message brings no second text |
 * | SKN-DT-01 | DT over whose skill it is | a private skill, one of the whole DSH, each named so in main | known in main's scope, but its text is in no request |
 * | SKN-ST-01 | ST | the name is sent while main is in a turn | its text comes with it once that message is taken in |
 * | SKN-EP-01 | EP over the other sessions | the name sent in a Project session and in a task session | the words alone |
 * | SKN-EP-02 | EP | main's model calls `skill` by itself | an error, no text |
 * | SKN-ICON-UC-01 | UC | main does what the delivered `fishball-icon` text says, its example drawing first | every call is taken: for a Project, for itself, again under the same id, and back |
 * | SKN-ICON-DT-01 | DT over the text's drawing rules | what it allows, at 1 and 6 shapes; each thing it rules out | taken; `invalid_svg` |
 * | SKN-ICON-ST-01 | ST | Rocket · Leaf saved; main draws for itself, then `svg: null` | worn at once in one saved choice, the colour kept and `before` rocket; then Rocket · Leaf again |
 * | SKN-ICON-ST-02 | ST | the same with two drawings, then `svg: null` twice | the first drawing, then the preset in `before` |
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { boot, call, createProject, createTask, history, idle, next, when } from './project/owner-answer/harness.mjs'
import { CORE } from './settings/constants.mjs'
import { CORE as PACKAGE } from './skills/combined.mjs'
import { CONTRACT, SAMPLE } from './skills/constants.mjs'
import { skillDocument } from './skills/fixtures.mjs'
import { nativeSkill } from './skills/native-oracle.mjs'
import { SHIPPED } from './skills/shipped.mjs'

const OPTIONS = Object.freeze({ timeout: 300_000 })
const SOURCE = Object.freeze({ user: 'user', skill: 'skill-invocation', catalog: 'skill-catalog' })
const LOADER = 'skill'
const ICON_TOOL = 'set_project_icon'
const PRIVATE = Object.freeze({ ...SAMPLE, name: 'fbtest-private-skill', body: 'fbtest-private-body-77aa' })
const WIDE = Object.freeze({ name: 'fbtest-wide-skill', description: 'fbtest a skill of the whole DSH', body: 'fbtest-wide-body-51c0' })
const json = (value) => JSON.stringify(value)
const times = (text, part) => text.split(part).length - 1

let h
let main
const bodies = {}
before(async () => {
  for (const name of SHIPPED.names) {
    bodies[name] = (await nativeSkill(path.join(PACKAGE.abs, SHIPPED.root), name)).content
    assert.ok(bodies[name].trim(), 'harness: ' + name + ' has a text')
  }
  ({ h, main } = await boot({ taskSessions: true }, { extension: path.join(import.meta.dirname, 'skills', 'by-name-world.mjs') }))
}, OPTIONS)
after(() => h?.stop())

const requestsOf = (sessionId, from) => h.call('nameRequests', { sessionId, from })
/** The owner's words in a session, sent as DSH's page does; answers the model requests of the turn they start. */
async function says(sessionId, text) {
  await idle(sessionId)
  const [from, { started }] = [await h.call('nameMark'), await history(sessionId)]
  await h.call('oaOwnerSays', { sessionId, text })
  await when(async () => (await history(sessionId)).started > started, 'the message starts a turn')
  await idle(sessionId)
  const requests = await requestsOf(sessionId, from)
  assert.ok(requests.length > 0, 'the model is asked')
  return requests
}
/** The messages of a request from the owner's words on: they are there once and as they were, in the request and in the session's log. */
async function fromWords(sessionId, request, text) {
  const at = request.messages.flatMap((message, index) => (message.source === SOURCE.user && message.text === text ? [index] : []))
  assert.equal(at.length, 1, 'the words, once and unchanged: ' + json(request.messages.slice(-4)))
  const logged = (await h.call('nameLogged', { sessionId })).filter(({ source, content }) => source === SOURCE.user && content.some((block) => block.text === text))
  assert.deepEqual(logged.map(({ content }) => content), [[{ type: 'text', text }]], 'the log')
  return request.messages.slice(at[0])
}
/** Nothing of DSH's own way to skills is there: no catalog and no loader. */
function noLoader(request) {
  assert.deepEqual(request.messages.filter(({ source }) => source === SOURCE.catalog), [])
  assert.ok(!request.tools.includes(LOADER), json(request.tools))
}
const skillTexts = (messages) => messages.filter(({ source }) => source === SOURCE.skill).map(({ name }) => name)

for (const name of SHIPPED.names) {
  test('SKN-UC-01 [UC] the owner sends /' + name + ' and words in main: the model gets the words as they were and the skill\'s whole text beside them, once; no catalog and no skill tool; the next message brings no second text', OPTIONS, async () => {
    const words = `/${name} ${next('words')}, 画一只猫`
    const [first] = await says(main, words)
    const turn = await fromWords(main, first, words)
    assert.deepEqual(skillTexts(turn), [name])
    assert.equal(times(turn.map(({ text }) => text).join('\n'), bodies[name]), 1, 'the whole text, once')
    noLoader(first)
    const after = next('nothing more')
    const [later] = await says(main, after)
    assert.deepEqual(skillTexts(await fromWords(main, later, after)), [], 'the next message')
    assert.deepEqual(skillTexts(later.messages.slice(later.messages.findIndex(({ text }) => text === words))), [name], 'what was given stays in the conversation, once')
    noLoader(later)
  })
}

test('SKN-DT-01 [DT] a private skill and one of the whole DSH, named so in main, are not delivered', OPTIONS, async () => {
  await h.call('nameRegister', { name: WIDE.name, description: WIDE.description, content: WIDE.body })
  await call(main, CONTRACT.tool.create, { name: PRIVATE.name, document: skillDocument(PRIVATE) })
  for (const { name, body } of [PRIVATE, WIDE]) {
    assert.equal(await h.call('nameKnown', { sessionId: main, name }), true, 'harness: main\'s scope knows ' + name)
    const words = `/${name} ${next('words')}`
    const [first] = await says(main, words)
    assert.deepEqual(skillTexts(await fromWords(main, first, words)), [], name)
    assert.equal(times(first.messages.map(({ text }) => text).join('\n'), body), 0, name)
    noLoader(first)
  }
})

test('SKN-ST-01 [ST] sent while main is in a turn, the skill\'s text comes with the message when main takes it in', OPTIONS, async () => {
  await idle(main)
  await h.call('oaHoldNext', { sessionId: main })
  await h.call('oaOwnerSays', { sessionId: main, text: next('a long turn') })
  await when(() => h.call('oaHeld', { sessionId: main }), 'the turn is held')
  const words = `/${SHIPPED.icon} ${next('words')}`
  const from = await h.call('nameMark')
  try { await h.call('oaOwnerSays', { sessionId: main, text: words }) } finally { await h.call('oaRelease', { sessionId: main }) }
  const holding = ({ messages }) => messages.some(({ text }) => text === words)
  const taken = await when(async () => (await requestsOf(main, from)).find(holding), 'main takes the message in')
  assert.deepEqual(skillTexts(await fromWords(main, taken, words)), [SHIPPED.icon])
  await idle(main)
})

test('SKN-EP-01 [EP] sent in a Project session and in a task session, the name brings no text and no catalog', OPTIONS, async () => {
  const project = await createProject()
  const task = await createTask(project.session)
  for (const [kind, sessionId] of Object.entries({ project: project.session, task: task.session })) for (const name of SHIPPED.names) {
    const words = `/${name} ${next('words')}`
    const [first] = await says(sessionId, words)
    assert.deepEqual(skillTexts(await fromWords(sessionId, first, words)), [], kind + ': ' + name)
    assert.equal(times(first.messages.map(({ text }) => text).join('\n'), bodies[name]), 0, kind + ': ' + name)
    noLoader(first)
  }
})

test('SKN-EP-02 [EP] main\'s model cannot load a skill by itself: calling `skill` is an error that carries no text', OPTIONS, async () => {
  for (const name of SHIPPED.names) {
    const { isError, value, ...rest } = await h.call('call', { sessionId: main, name: LOADER, via: 'native', args: { name } })
    assert.equal(isError, true, json({ value, ...rest }))
    assert.equal(times(json({ value, ...rest }), json(bodies[name]).slice(1, -1)), 0)
  }
})

// ---- the icon skill's text, followed (it names set_project_icon; the board's docs/project-icon.md is that tool's contract)

/** One call of the icon tool by main; its value, taken or refused. */
const draw = async (args) => (await h.call('call', { sessionId: main, name: ICON_TOOL, via: 'native', args })).value
async function drawn(args, label) {
  const value = await draw(args)
  assert.equal(value?.ok, true, label + ': ' + json(value))
  return value
}
const svg = (children, root = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"${root}>${children}</svg>`
/** The example drawing in the text the owner's message brought. */
function exampleOf(text) {
  const examples = text.match(/<svg xmlns=[\s\S]*?<\/svg>/g) ?? []
  assert.equal(examples.length, 1, 'one example drawing')
  return examples[0]
}

test('SKN-ICON-UC-01 [UC] what the delivered text tells main to call is taken: its example for a Project and for Fishball, again under the last answer\'s id, and svg null to go back', OPTIONS, async () => {
  const words = `/${SHIPPED.icon} For a new Project: ${next('a cat')}`
  const [first] = await says(main, words)
  assert.ok(first.tools.includes(ICON_TOOL), 'main has the tool')
  const given = (await fromWords(main, first, words)).find(({ source }) => source === SOURCE.skill).text
  for (const named of [ICON_TOOL, 'invalid_svg', 'too_large', 'icons_full', 'redraw']) assert.ok(given.includes(named), named)
  const example = exampleOf(given)
  // The example keeps the text's own rules: on the 24 grid, 1 to 6 shapes, everything between 2 and 22, holes by fill-rule evenodd.
  assert.match(example, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 24 24">/)
  const shapes = example.match(/<(?!\/|svg\b)[a-z]+\b/g)
  assert.ok(shapes.length >= 1 && shapes.length <= 6, json(shapes))
  assert.match(example, /fill-rule="evenodd"/)
  const [, d] = /\sd="([^"]+)"/.exec(example)
  assert.match(d, /^[MLHVCSQTAZ\d\s.,-]+$/, 'absolute commands, so each number is a place on the grid')
  for (const number of d.match(/-?\d+(?:\.\d+)?/g).map(Number)) assert.ok(number >= 2 && number <= 22, String(number))

  const forProject = await drawn({ svg: example, name: 'fbtest 猫', for: 'project' }, 'for a Project')
  assert.equal(typeof forProject.id, 'string')
  const own = await drawn({ svg: svg('<circle cx="12" cy="12" r="9"/>'), name: 'fbtest 圆', for: 'fishball' }, 'for Fishball')
  assert.equal(typeof own.id, 'string')
  const again = await drawn({ svg: svg('<circle cx="12" cy="12" r="8"/>'), redraw: own.id }, 'drawn again')
  assert.equal(again.id, own.id)
  assert.equal((await h.call('nameChoice')).icon, 'drawing', 'worn at once')
  await drawn({ svg: null }, 'the old icon back')
})

test('SKN-ICON-DT-01 [DT] the board takes what the text allows and refuses each thing it rules out', OPTIONS, async () => {
  const one = '<path d="M4 4H20V20H4Z"/>'
  const each = '<path d="M3 3H9V9H3Z"/><circle cx="17" cy="6" r="3"/><rect x="3" y="14" width="6" height="6"/>'
    + '<line x1="12" y1="3" x2="12" y2="9" stroke="currentColor" stroke-width="2"/><polyline points="13,13 17,17 21,13" fill="none" stroke="currentColor" stroke-width="2"/><polygon points="12,19 15,22 18,19"/>'
  const taken = { 'one shape': one, 'six shapes, one of each kind': each, 'holes with evenodd': '<path fill-rule="evenodd" d="M3 3H21V21H3Z M9 9V15H15V9Z"/>' }
  for (const [label, children] of Object.entries(taken)) await drawn({ svg: svg(children), for: 'project' }, label)
  const ruledOut = {
    'a group': svg(`<g>${one}</g>`), text: svg('<text x="4" y="12">fbtest</text>'), 'a colour': svg('<path d="M4 4H20V20H4Z" fill="#ff0000"/>'),
    'a colour\'s name': svg('<path d="M4 4H20V20H4Z" stroke="red" stroke-width="2"/>'), 'a gradient': svg(`<linearGradient id="g"/>${one}`), 'a gradient\'s use': svg('<path d="M4 4H20V20H4Z" fill="url(#g)"/>'),
    'a style': svg('<path d="M4 4H20V20H4Z" style="opacity:.5"/>'), 'an id': svg('<path id="a" d="M4 4H20V20H4Z"/>'), 'a transform': svg('<path d="M4 4H20V20H4Z" transform="scale(2)"/>'),
    'a link': svg(`<a href="https://x.example/">${one}</a>`), 'a picture': svg('<image href="data:image/png;base64,AA==" width="8" height="8"/>'),
  }
  for (const [label, drawing] of Object.entries(ruledOut)) assert.equal((await draw({ svg: drawing, for: 'project' }))?.code, 'invalid_svg', label)
})

const ROCKET = Object.freeze({ icon: 'rocket', color: 'leaf' })
const DRAWN = Object.freeze({ icon: 'drawing', color: 'leaf' })
const square = (width) => svg(`<rect x="4" y="4" width="${width}" height="${width}"/>`)
/** What main wears: the icon and colour in force, and the side of the square its drawing shows (null without one). */
async function wears() {
  const { icon, color } = await h.call('nameChoice')
  return [{ icon, color }, icon === DRAWN.icon ? (await h.call('snapshot')).mainIcon?.drawnIcon?.shapes[0].attrs.width : null]
}
async function saveRocket() {
  await h.call('mutate', { ns: CORE.namespace, ops: [{ op: 'set', path: ['appearance'], value: ROCKET }] })
  assert.deepEqual(await h.call('nameChoice'), ROCKET)
}

test('SKN-ICON-ST-01 [ST] with Rocket · Leaf saved, what main draws for itself is worn at once, its colour kept and `before` rocket, in one saved choice; svg null gives Rocket · Leaf back', OPTIONS, async () => {
  await saveRocket()
  await drawn({ svg: square(16) }, 'drawn')
  assert.deepEqual(await h.call('nameChoice'), { ...DRAWN, before: ROCKET.icon })
  assert.deepEqual((await h.call('settings', { ns: CORE.namespace })).value.appearance, { ...DRAWN, before: ROCKET.icon })
  assert.deepEqual(await wears(), [DRAWN, '16'])
  await drawn({ svg: null }, 'back')
  assert.deepEqual(await wears(), [ROCKET, null])
})

test('SKN-ICON-ST-02 [ST] with Rocket · Leaf saved and two drawings after it, svg null returns to the first drawing, and once more to the preset worn before the drawings', OPTIONS, async () => {
  await saveRocket()
  await drawn({ svg: square(14) }, 'the first')
  await drawn({ svg: square(12) }, 'another')
  assert.deepEqual(await wears(), [DRAWN, '12'])
  await drawn({ svg: null }, 'one step back')
  assert.deepEqual(await wears(), [DRAWN, '14'])
  await drawn({ svg: null }, 'and another')
  assert.deepEqual(await wears(), [ROCKET, null])
})
