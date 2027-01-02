/**
 * What leaves the user's plugins out of one start (README "Disable Third-Party Plugins"; overlay.js rowsOff
 * JSDoc), over DSH's own composition and patch rules (dsh-app-boot composeEntries): Fishball's layers
 * and the plugin's are composed together, rowsOff's operations are applied after them as the launch
 * overlay is, and the rows that then run, with their options, must be those of the composition without
 * the plugin. The profile's own patch applies in both.
 *
 * ROWSOFF-DT: one rule per kind of change a plugin's patch can make. ROWSOFF-EP-01: a row inserted
 * without an id cannot be named by a patch and stays (README).
 */
import assert from 'node:assert/strict'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { importInstance } from '../support/instance.mjs'
import { bootOf } from './subject.mjs'

/** Fishball's own rows: with and without options, one it switches off, a group and a group in it. */
const OWN = Object.freeze([{ insert: [
  { id: 'plain', name: 'fbtest-plain' },
  { id: 'configured', name: 'fbtest-configured', config: { depth: { kept: 1 }, list: ['a', 'b'] }, required: true },
  { id: 'off', name: 'fbtest-off', disabled: true },
  { id: 'group', name: 'fbtest-group', group: true, config: [
    { id: 'inner', name: 'fbtest-inner', config: { kept: true } },
    { id: 'nested', name: 'fbtest-group', group: true, config: [{ id: 'deep', name: 'fbtest-deep' }] },
  ] },
] }])
const added = (id, more = {}) => ({ id, name: 'fbtest-added-' + id, config: { user: true }, ...more })

/** [part, the plugin's patch, the profile's own patch (default none)]. */
const RULES = Object.freeze([
  ['added row', [{ insert: [added('one')] }]],
  ['added row in an existing group', [{ id: 'group', insert: [added('one')] }]],
  ['added row in a nested group', [{ id: 'nested', insert: [added('one')] }]],
  ['added group', [{ insert: [added('mine', { group: true, config: [added('one'), added('two')] })] }]],
  ['changed config', [{ id: 'configured', config: { depth: { kept: 2 }, list: ['a'] } }]],
  ['changed config in a group', [{ id: 'inner', config: { kept: false, more: 1 } }]],
  ['config added to a row that had none', [{ id: 'plain', config: { more: 1 } }]],
  ['another option changed and one added', [{ id: 'configured', required: false }, { id: 'plain', required: true }]],
  ['disabled row', [{ id: 'configured', disabled: true }]],
  ['disabled group', [{ id: 'group', disabled: true }]],
  ['enabled row', [{ id: 'off', disabled: false }]],
  ['replaced group rows, one of Fishball\'s dropped', [{ id: 'group', config: [added('one'), { id: 'inner', name: 'fbtest-inner', config: { kept: true } }] }]],
  ['several changes', [{ insert: [added('one')] }, { id: 'off', disabled: false }, { id: 'inner', disabled: true, config: {} }]],
  ['plugin row the profile patches too', [{ insert: [added('one')] }], [{ id: 'one', disabled: false, config: { profile: true } }]],
  ['Fishball row the profile patches after the plugin', [{ id: 'configured', disabled: true, config: { more: 1 } }], [{ id: 'configured', config: { profile: true } }]],
])

/** An option as DSH reads it: an absent one is its default. */
const DEFAULTS = Object.freeze({ config: {} })
const optionsOf = ({ disabled, group, ...row }) => Object.fromEntries(Object.entries({ ...DEFAULTS, ...row })
  .filter(([key, value]) => value !== undefined && value !== null && !(group && key === 'config')))
/** The rows that run, by id with their options and group: a disabled row or group runs nothing. */
function running(entries, parent = null, rows = {}) {
  for (const row of entries) {
    if (row.disabled) continue
    rows[row.id] = { ...optionsOf(row), parent }
    if (row.group) running(row.config ?? [], row.id, rows)
  }
  return rows
}

eachSdk((sdk) => {
  /** Both compositions, rowsOff's operations, and the first composition with them applied. */
  async function leftOut(plugin, profile = []) {
    const [{ rowsOff }, { composeEntries }] = await Promise.all([importInstance(sdk, 'src/native-runtime/overlay.js'), bootOf(sdk)])
    const all = composeEntries([OWN, plugin, profile])
    const kept = composeEntries([OWN, profile])
    const operations = rowsOff(all, kept)
    const warnings = []
    return { all, kept, operations, warnings, started: composeEntries([OWN, plugin, profile, operations], (message) => warnings.push(message)) }
  }
  for (const [part, plugin, profile] of RULES) {
    caseTest(sdk, 'ROWSOFF-DT', part, `a plugin's ${part} → exactly the rows and options without the plugin run`, async () => {
      const { all, kept, warnings, started } = await leftOut(plugin, profile)
      assert.notDeepEqual(running(all), running(kept), 'precondition: the plugin changes what runs')
      assert.deepEqual(running(started), running(kept))
      assert.deepEqual(warnings, [], 'an operation DSH skips')
    })
  }
  caseTest(sdk, 'ROWSOFF-DT', 'nothing changed', 'a plugin that changes no row → no operation', async () => {
    assert.deepEqual((await leftOut([])).operations, [])
    assert.deepEqual((await leftOut([{ id: 'configured', config: { list: ['a', 'b'], depth: { kept: 1 } } }])).operations, [])
  })
  caseTest(sdk, 'ROWSOFF-EP-01', 'no id', 'a row inserted without an id stays; the plugin\'s other rows still go', async () => {
    const { kept, started } = await leftOut([{ insert: [{ name: 'fbtest-nameless' }, added('one')] }])
    const { undefined: nameless, ...rest } = running(started)
    assert.equal(nameless.name, 'fbtest-nameless')
    assert.deepEqual(rest, running(kept))
  })
})
