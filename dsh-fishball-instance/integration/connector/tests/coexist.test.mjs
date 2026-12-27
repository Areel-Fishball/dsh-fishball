/**
 * COEXIST-INT-01: the all-in-one bundle and a separately installed connector in one profile. Both patches insert the
 * row `dsh-connector`, and DSH's config editor accepts a settings write (a new token is one) only when the **first** row of
 * that id carries what the profile's own patch set. This composes the two shipped patches with DSH's own algorithm.
 * Techniques: DT over which bundles are installed, in both orders.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { importSdk } from '@dsh-instance/test-helpers/sdk'
import { missingSibling, siblingRepo } from '@dsh-instance/test-helpers/siblings'

const ID = 'COEXIST-INT-01'
const skip = missingSibling('connector') || missingSibling('fishball')
const PATCH = 'cordis.patch.yml'
const ROW = Object.freeze({ id: 'dsh-connector', name: 'dsh-agent-connector' })
const TOKENS = Object.freeze({ tokens: [{ label: 'mine', enabled: true, key: 'k' }] })
const flatten = (rows) => rows.flatMap((row) => [row, ...(row.group && Array.isArray(row.config) ? flatten(row.config) : [])])

eachSdk((sdk) => {
  const compose = async (order) => {
    const { applyEntryPatches, parseEntryYaml } = await importSdk(sdk, '@deepseek-ai/cordis-plugin-include')
    const layer = { connector: siblingRepo('connector'), bundle: siblingRepo('fishball') }
    const patches = order.flatMap((name) => parseEntryYaml(readFileSync(path.join(layer[name], PATCH), 'utf8')))
    return flatten(applyEntryPatches([], [...patches, { ...ROW, config: TOKENS }]).data)
  }
  for (const order of [['connector'], ['bundle'], ['connector', 'bundle'], ['bundle', 'connector']]) {
    caseTest(sdk, ID, order.join(' then '), 'exactly one connector row, and it carries the owner\'s own settings', async () => {
      const rows = (await compose(order)).filter((row) => row.id === ROW.id)
      assert.deepEqual(rows, [{ ...ROW, config: TOKENS }])
    }, { skip })
  }
})
