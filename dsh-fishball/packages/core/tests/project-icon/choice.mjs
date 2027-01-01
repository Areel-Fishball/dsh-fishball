/**
 * MAIN-CHOICE rows: `fishballInstance.mainIcon.choice()` and `.choose({icon, color, before?})`, with which the board follows and
 * moves the owner's saved choice of main's icon (core contracts README "Main identity", its last paragraph, and `index.d.ts`
 * `MainIconChoice`, 2026-12-31).
 *
 * `choice()` is the choice in force, saved or not: `icon` a preset or `drawing`, `color` a preset's key or the Custom hex, `before`
 * the icon worn until the drawing took its place, when that is known. What is in force without a save, and that a value which is
 * none reads as unset, is DESIGN "Fishball appearance" and core's README. `choose` saves the whole choice in one write, answers
 * whether it was saved and never throws.
 *
 * Techniques: DT (saved or not x main's drawing x the parts of the choice; how a save fails), EP (`before` known / unknown / none),
 * ST (choose → the owner's own save → choose without `before`; a failed save → a good one).
 * System level: one standalone Fishball DSH with core (world.mjs) shared by the rows of this file.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { CORE } from '../settings/constants.mjs'
import { DEEPSEEK, HARNESS, ICON, LOOK, MAIN_ICON, stored } from './constants.mjs'
import { iconWorld } from './world.mjs'

const T = { timeout: HARNESS.boot + HARNESS.connectMs }
const show = (v) => JSON.stringify(v)
let shared
const world = () => (shared ??= iconWorld())
/** A choice; its colour as told, or as `#rrggbb` in lower case. */
const choice = (icon, color, before) => stored(icon, color, before).appearance
const lowerHex = (answer) => ({ ...answer, ...(typeof answer.color === 'string' && answer.color.startsWith('#') ? { color: answer.color.toLowerCase() } : {}) })

/** [row, the look settings, main's drawing, the choice in force] */
const IN_FORCE = Object.freeze([
  ['nothing saved, no drawing', {}, null, choice('fishball', 'magenta')],
  ['nothing saved, a drawing with a colour', {}, ICON.a, choice(LOOK.drawing, 'mint')],
  ['nothing saved, a drawing without one', {}, ICON.b, choice(LOOK.drawing, 'magenta')],
  ['the retired Logo setting, no drawing', DEEPSEEK, null, choice('fishball', LOOK.legacy.hex)],
  ['a preset saved, a drawing there', stored('rocket', 'leaf'), ICON.a, choice('rocket', 'leaf')],
  ['the drawing saved, before unknown', stored(LOOK.drawing, 'slate'), ICON.a, choice(LOOK.drawing, 'slate')],
  ['the drawing saved, the first preset before', stored(LOOK.drawing, 'leaf', LOOK.icons.at(0)), ICON.a, choice(LOOK.drawing, 'leaf', LOOK.icons.at(0))],
  ['the drawing saved, the last preset before', stored(LOOK.drawing, 'leaf', LOOK.icons.at(-1)), ICON.b, choice(LOOK.drawing, 'leaf', LOOK.icons.at(-1))],
  ['a custom colour of six digits', stored(LOOK.drawing, '#12ab9f', 'flag'), ICON.a, choice(LOOK.drawing, '#12ab9f', 'flag')],
  ['a custom colour of three digits', stored('book', '#0AF'), null, choice('book', '#0af')],
  ['an icon and a colour that are none', stored('whale', 'teal'), null, choice('fishball', 'magenta')],
])
/** Values of `before` that name no preset: it is not known then. */
const NO_ICON = Object.freeze([LOOK.drawing, 'whale', 'Rocket', 'constructor', '', 5])

export function registerChoiceCases() {
  for (const [row, settings, drawing, expected] of IN_FORCE) {
    caseTest('MAIN-CHOICE-DT-01', row, 'saved ' + show(settings) + ', ' + (drawing === null ? 'no drawing' : 'a drawing coloured ' + drawing.iconColor) + ' → choice() ' + show(expected), T, async () => {
      const w = await world()
      await w.saveOnly(settings)
      await w.set(drawing)
      assert.deepEqual(lowerHex(await w.choice()), expected)
    })
  }

  caseTest('MAIN-CHOICE-EP-01', undefined, 'a saved `before` that names no preset (' + NO_ICON.map(show).join(', ') + ') is not known: choice() has none', T, async () => {
    const w = await world()
    await w.set(ICON.a)
    for (const before of NO_ICON) {
      await w.saveOnly(stored(LOOK.drawing, 'leaf', before))
      assert.deepEqual(await w.choice(), choice(LOOK.drawing, 'leaf'), show(before))
    }
  })

  caseTest('MAIN-CHOICE-ST-01', undefined, 'choose(drawing, mint, before fishball) answers true, is one write and is saved whole; the owner\'s own save is followed; choose(flag, slate) without `before` leaves none of the old', T, async () => {
    const w = await world()
    await w.saveOnly({})
    await w.set(ICON.a)
    const steps = [choice(LOOK.drawing, 'mint', 'fishball'), choice('flag', 'slate')]
    for (const next of steps) {
      const from = (await w.writes()).length
      assert.deepEqual(await w.chooses(next), { answer: true }, show(next))
      const writes = (await w.writes()).slice(from)
      assert.deepEqual(writes.map(({ ns }) => ns), [CORE.namespace], show(next) + ': one write: ' + show(writes))
      assert.deepEqual((await w.saved()).appearance, next, 'saved whole')
      assert.deepEqual(await w.choice(), next, 'in force')
      if (next === steps[0]) {
        await w.choose('rocket', 'leaf')
        const { icon, color } = await w.choice()
        assert.deepEqual({ icon, color }, choice('rocket', 'leaf'), 'the owner\'s own save')
      }
    }
  })

  for (const [how, fault] of Object.entries(MAIN_ICON.fault).filter(([, value]) => value !== null)) {
    caseTest('MAIN-CHOICE-DT-02', 'the save ' + how, 'choose answers false and does not throw, the choice stays; once DSH saves again it answers true', T, async () => {
      const w = await world()
      const [old, next] = [choice('book', 'coral'), choice(LOOK.drawing, 'coral', 'book')]
      await w.saveOnly({ appearance: old })
      await w.set(ICON.a)
      await w.failing(fault)
      try {
        const from = (await w.writes()).length
        assert.deepEqual(await w.chooses(next), { answer: false })
        assert.ok((await w.writes()).length > from, 'harness: the save was tried')
      } finally { await w.failing(MAIN_ICON.fault.none) }
      assert.deepEqual((await w.saved()).appearance, old)
      assert.deepEqual(await w.choice(), old)
      assert.deepEqual(await w.chooses(next), { answer: true })
      assert.deepEqual(await w.choice(), next)
    })
  }
}
