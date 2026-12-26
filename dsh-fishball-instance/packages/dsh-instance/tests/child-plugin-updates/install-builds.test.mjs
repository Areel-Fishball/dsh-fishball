/**
 * The build scripts an install in the child is stopped for: the refusal offers for approval only the
 * ones this very run was stopped for. DSH's `pendingBuilds` holds every build of the profile nobody
 * decided on, also those left by another plugin (dsh-plugin-manager recordPendingBuilds). The SDK's
 * real plugin manager reads what the fake pnpm prints, which is what pnpm 11 prints, and keeps the
 * undecided builds in the child's own pnpm-workspace.yaml.
 *
 * | Case | Technique | Input | Expected |
 * |---|---|---|---|
 * | CPI-DT-BUILDS | decision table: form of the names × left undecided by another plugin | a run stopped for build scripts | build-blocked; pendingBuilds = the names this run printed, all of them, no other |
 * | CPI-ST-BUILDS | state transition | the offered builds are approved and the install runs again | installed; another plugin's build is still undecided |
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { caseTest } from '@dsh-instance/test-helpers/cases'
import { show } from '@dsh-instance/test-helpers/json'
import { APPLIED, FIX, SDKS } from './constants.mjs'
import { published, updateWorld } from './world.mjs'

const [NEW, NEW_VERSION] = FIX.newSpec.split('@')
const BLOCKED = 'build-blocked'
/** pnpm's policy file of a profile, and the value of a build nobody decided on (DSH's UNDECIDED_BUILD). */
const POLICY = Object.freeze({ file: 'pnpm-workspace.yaml', undecided: 'set this to true or false', allowed: 'true' })
/** A build the owner refused earlier: decided, so it is never asked for. */
const REFUSED = 'fbtest-refused@1.0.0'
const GIT = Object.freeze({ key: 'guide-git@git+file:///tmp/gitplug#1d543c7a369a03e7b9c864d3645ca70dc65e2724', earlier: 'guide-git@git+file:///tmp/gitplug#0123456789abcdef0123456789abcdef01234567' })

/** What pnpm 11 prints when a run ends at packages whose build scripts nobody allowed. */
const ignored = (names) => 'Progress: resolved 3, reused 3, downloaded 0, added 3, done\n[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: ' + names.join(', ')
  + '\n\nRun "pnpm approve-builds" to pick which dependencies should be allowed to run scripts.'
/** The same for a Git-hosted package: it is named alone, as the line to add to the policy file. */
const gitRefused = ([key]) => '[ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED] The git-hosted package "guide-git@1.0.0" needs to execute build scripts but is not in the "allowBuilds" allowlist.\n\n'
  + 'Add the package to "allowBuilds" in your project\'s pnpm-workspace.yaml to allow it to run scripts. For example:\nallowBuilds:\n  ' + key + ': true'

/** [part, how the run ends, the builds it was stopped for, the ones another plugin left undecided]. */
const ROWS = Object.freeze([
  ['npm', ignored, ['guide-native2@1.0.0'], ['guide-build@1.0.0']],
  ['several', ignored, ['guide-native2@1.0.0', '@fbtest/addon@2.0.0'], ['guide-build@1.0.0', '@fbtest/other@2.0.0']],
  ['part of an undecided name', ignored, ['fbtest-builds@1.0.0'], ['builds@1.0.0', 'fbtest-builds@1.0.0-rc.1']],
  ['an undecided name is longer', ignored, ['builds@1.0.0'], ['fbtest-builds@1.0.0', '@fbtest/builds@1.0.0']],
  ['git', gitRefused, [GIT.key], [GIT.earlier, 'guide-git@1.0.0']],
  ['git, a folder with a space', gitRefused, [GIT.key + '&path:/my plugin'], [GIT.key]],
])

const policyFile = (w) => path.join(w.profile, POLICY.file)
/** The child after one build was refused and the `earlier` ones were left undecided, with a pnpm that stops the install of FIX.newSpec for `names`. */
async function stoppedWorld(t, sdk, { output, names, earlier }) {
  const w = await updateWorld(t, sdk, { registry: { [NEW]: published({ [NEW_VERSION]: {} }) }, state: { addMode: { [NEW]: 'blocked' }, blockedOutput: output(names) } })
  fs.writeFileSync(policyFile(w), 'allowBuilds:\n  ' + REFUSED + ': false\n' + earlier.map((name) => `  ${JSON.stringify(name)}: ${POLICY.undecided}\n`).join(''))
  return { ...w, install: (extra) => w.plugins.install({ spec: FIX.newSpec, requestId: FIX.requestId, ...extra }) }
}
/** The lines of the child's policy file that give a build `value`. */
const buildsWith = (w, value) => fs.readFileSync(policyFile(w), 'utf8').split('\n').filter((line) => line.endsWith(': ' + value)).map((line) => line.trim().slice(0, -(': ' + value).length).replace(/^"(.*)"$/, '$1'))

for (const sdk of SDKS.updates) {
  for (const [part, output, names, others] of ROWS) for (const [left, earlier] of [['others undecided', others], ['only its own', []]]) {
    caseTest(sdk, 'CPI-DT-BUILDS', part + ', ' + left, `a run stopped for ${names.join(' and ')}, left undecided before: ${earlier.join(' and ') || 'none'} → build-blocked with this run's builds and no other`, async (t) => {
      const w = await stoppedWorld(t, sdk, { output, names, earlier })
      const answer = await w.install()
      assert.deepEqual([answer.ok, answer.code], [false, BLOCKED], show(w.warnings))
      assert.deepEqual(buildsWith(w, POLICY.undecided).sort(), [...earlier, ...names].sort(), 'what DSH itself keeps as undecided')
      assert.deepEqual([...answer.pendingBuilds].sort(), [...names].sort())
    })
  }

  caseTest(sdk, 'CPI-ST-BUILDS', 'approved', 'approving what the refusal offers installs the plugin and leaves another plugin\'s build undecided', async (t) => {
    const [, output, names, earlier] = ROWS[0]
    const w = await stoppedWorld(t, sdk, { output, names, earlier })
    const { pendingBuilds } = await w.install()
    w.setState({ addMode: {} })
    assert.deepEqual(await w.install({ approvedBuilds: pendingBuilds }), { ok: true, name: NEW, version: NEW_VERSION, applied: APPLIED.nextStart })
    assert.deepEqual([buildsWith(w, POLICY.allowed), buildsWith(w, POLICY.undecided)], [names, earlier])
  })
}
