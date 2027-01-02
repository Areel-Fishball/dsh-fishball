/**
 * The card's settings with one Save, and Restart Needed (README "Settings card", "Fishball port and
 * public URL"; the status route's `launch` {requestedPort, port, busy, configuredPort}):
 * - "Restart Needed" while the child runs (ready) and configuredPort differs from requestedPort;
 * - the form holds Enabled and a "Fishball Port" text field (placeholder "Automatic", invalid text
 *   "1–65535", empty = unset), both written by the same Save.
 *
 * | Case | Technique | Input | Expected |
 * |---|---|---|---|
 * | PORT-RESTART-DT ×6 | DT state × (configuredPort vs requestedPort) | ready: null→p / p→null / p→r / p=p; stopped, failed: differ | Restart Needed ×3 / none ×3 |
 * | PORT-FORM-EP ×2 | EP over the stored value | childPort unset / p | Enabled switch and a "Fishball Port" text field, placeholder Automatic, text '' / 'p' |
 * | PORT-FORM-DT ×3 | BVA + EP (valid) | '1' / '65535' on unset; '' on p | Save writes one [set 1] / [set 65535] / [unset] |
 * | PORT-FORM-BVA ×4 | BVA + EP (invalid) | '0' / '65536' / '8080.5' / 'abc' | "1–65535" under the field; Save writes nothing |
 * | PORT-FORM-ST | ST | Enabled off and port typed, then Save | one write holding both fields |
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { STAND_IN } from '@dsh-instance/test-helpers/primitives'
import { findAll, textOf } from '@dsh-instance/test-helpers/react-shim'
import { NO_PORT } from '../support/constants.mjs'
import { HOOK, LABEL, PORTS, PORT_FORM, STATE } from './constants.mjs'
import { hooked, scriptedInstance, statusOf } from './fakes.mjs'
import { openSettings } from './open.mjs'

const { requested: p, actual: q, other: r } = PORTS
const launch = (requestedPort, port, configuredPort) => ({ ...NO_PORT, requestedPort, port, configuredPort })
/** [part, state, launch, Restart Needed shown]. */
const RESTART_NEEDED = Object.freeze([
  ['ready, automatic → p', STATE.ready, launch(null, q, p), true],
  ['ready, p → automatic', STATE.ready, launch(p, p, null), true],
  ['ready, p → r', STATE.ready, launch(p, p, r), true],
  ['ready, p unchanged', STATE.ready, launch(p, p, p), false],
  ['stopped, differs', STATE.stopped, launch(null, null, p), false],
  ['failed, differs', STATE.failed, launch(p, null, r), false],
])

/** A node's own text, without attribute values. */
const said = (n) => textOf(n).trim()

/** The Fishball port field in `tree`: its input, and its own words (label and the texts under it). */
function portField(tree) {
  const field = () => hooked(tree(), HOOK.childPort)[0]
  return { input: () => findAll([field()], (n) => n.tag === 'input')[0], fieldWords: () => said(field()) }
}

/** The staged form's controls on a card whose stored childPort is `stored` (undefined: unset). */
async function launchForm(t, sdk, stored) {
  const opened = await openSettings(t, sdk, { config: stored === undefined ? {} : { [PORT_FORM.field]: stored } })
  const { page, tree } = opened
  const save = () => findAll(tree(), (n) => n.props[STAND_IN.save] !== undefined)[0]
  const field = portField(tree)
  const { input } = field
  return {
    ...opened, ...field,
    switches: () => findAll(tree(), (n) => n.props[STAND_IN.primitive] === 'Switch'),
    async type(text) { input().props.onChange({ target: { value: text }, currentTarget: { value: text } }); await page.settle() },
    save: () => page.press(save()),
  }
}
const byPath = (ops) => [...ops].sort((a, b) => a.path.join('.').localeCompare(b.path.join('.')))

eachSdk((sdk) => {
  for (const [part, state, value, shown] of RESTART_NEEDED) {
    caseTest(sdk, 'PORT-RESTART-DT', part, `${state} with launch ${JSON.stringify(value)} → ${shown ? '"' + LABEL.restartNeeded + '"' : 'no ' + LABEL.restartNeeded}`, async (t) => {
      const { tree } = await openSettings(t, sdk, { world: scriptedInstance({ status: statusOf(state, { launch: value }) }) })
      assert.deepEqual(hooked(tree(), HOOK.restartNeeded).map(said), shown ? [LABEL.restartNeeded] : [])
    })
  }

  for (const [part, stored, text] of [['unset', undefined, ''], ['stored p', p, String(p)]]) {
    caseTest(sdk, 'PORT-FORM-EP', part, `childPort ${part} → the form has Enabled and a "${LABEL.port}" text field, placeholder "${PORT_FORM.placeholder}", text ${JSON.stringify(text)}`, async (t) => {
      const form = await launchForm(t, sdk, stored)
      assert.equal(form.switches().length, 1, 'the Enabled switch')
      assert.ok(form.fieldWords().includes(LABEL.port), form.fieldWords())
      assert.equal(form.input().props.type, 'text')
      assert.equal(form.input().props.placeholder, PORT_FORM.placeholder)
      assert.equal(form.input().props.value, text)
      assert.deepEqual(form.page.writes, [])
    })
  }

  for (const [part, stored, typed, op] of [
    ['min', undefined, String(PORT_FORM.min), PORT_FORM.set(PORT_FORM.field, PORT_FORM.min)],
    ['max', undefined, String(PORT_FORM.max), PORT_FORM.set(PORT_FORM.field, PORT_FORM.max)],
    ['empty clears', p, '', PORT_FORM.unset(PORT_FORM.field)],
  ]) {
    caseTest(sdk, 'PORT-FORM-DT', part, `typed ${JSON.stringify(typed)} then Save → one write ${JSON.stringify([op])}`, async (t) => {
      const form = await launchForm(t, sdk, stored)
      await form.type(typed)
      await form.save()
      assert.deepEqual(form.page.writes, [[op]])
    })
  }

  for (const typed of [String(PORT_FORM.min - 1), String(PORT_FORM.max + 1), '8080.5', 'abc']) {
    caseTest(sdk, 'PORT-FORM-BVA', typed, `typed ${JSON.stringify(typed)} → "${PORT_FORM.invalid}" under the field; Save writes nothing`, async (t) => {
      const form = await launchForm(t, sdk)
      await form.type(typed)
      assert.ok(form.fieldWords().includes(PORT_FORM.invalid), 'the field says ' + form.fieldWords())
      await form.save()
      assert.deepEqual(form.page.writes, [])
    })
  }

  caseTest(sdk, 'PORT-FORM-ST', 'one Save', 'Enabled switched off and a port typed, then Save → one write holding both fields', async (t) => {
    const form = await launchForm(t, sdk)
    const [enabled] = form.switches()
    enabled.props.onChange(false)
    await form.page.settle()
    await form.type(String(r))
    await form.save()
    assert.equal(form.page.writes.length, 1, 'writes ' + JSON.stringify(form.page.writes))
    assert.deepEqual(byPath(form.page.writes[0]), byPath([PORT_FORM.set(PORT_FORM.enabled, false), PORT_FORM.set(PORT_FORM.field, r)]))
  })
})
