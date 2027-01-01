// rules.js (C §3.1, the user's status table of 2026-11-30 as Task Board v4 rewrote it; WAIT W1-W6): the full manual
// status-transition decision table per kind (work: 5 sources, watching: 2 sources; × every status target × every session
// mix, waiting included), allowedTargets and forcedInProgress; see USE-CASES.md (RL-*). Updated, DESIGN §46.2: a work
// task's table in both states of the owner's setting (who may set done; off by default). Oracle derived from the
// requirements only (unit/oracle.mjs).
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { CODE, KIND, KIND_STATUSES, MAY_FINISH, SESSION_MIXES, STATUS, STATUSES, kindTaskOf, sessionsOf } from './unit/constants.mjs'
import { assertTransition, expectedAllowed, expectedCode, expectedForced, sorted } from './unit/oracle.mjs'
import { rules } from './unit/subject.mjs'

const json = (v) => JSON.stringify(v)
const outcome = (from, to, states, kind, mayFinish) => expectedCode(from, to, states, kind, mayFinish) ?? (to === from ? 'no-op (allowed)' : 'allowed')

for (const kind of Object.values(KIND)) {
  for (const from of KIND_STATUSES[kind]) {
    for (const [mix, states] of Object.entries(SESSION_MIXES)) {
      const cell = kind + ' ' + from
      for (const [setting, mayFinish] of MAY_FINISH) {
        for (const to of STATUSES) {
          caseTest('RL-DT-01', cell + ' → ' + to + ' / ' + mix + ' / ' + setting, 'a ' + cell + ' task → ' + to + ' with sessions ' + mix + ', ' + setting + ': ' + outcome(from, to, states, kind, mayFinish), () => {
            assertTransition(rules, from, to, states, kind, mayFinish)
          })
        }
        caseTest('RL-DT-02', cell + ' / ' + mix + ' / ' + setting, 'allowedTargets of a ' + cell + ' task with sessions ' + mix + ', ' + setting + ' = ' + json(expectedAllowed(from, states, kind, mayFinish)), () => {
          assert.deepEqual(sorted(rules.allowedTargets(kindTaskOf(kind, from), sessionsOf(states), mayFinish)), sorted(expectedAllowed(from, states, kind, mayFinish)))
        })
      }
      caseTest('RL-DT-03', cell + ' / ' + mix, 'forcedInProgress of a ' + cell + ' task with sessions ' + mix + ' = ' + expectedForced(from, states, kind), () => {
        assert.equal(rules.forcedInProgress(kindTaskOf(kind, from), sessionsOf(states)), expectedForced(from, states, kind))
      })
    }
  }
}
// A caller that names no setting: the default is off (§46.2), in the refusal and in the allowed list alike.
for (const from of KIND_STATUSES[KIND.work]) {
  caseTest('RL-EP-01', 'work ' + from + ' / setting not given', 'without the setting a work ' + from + ' task has no manual done', () => {
    assert.ok(!rules.allowedTargets(kindTaskOf(KIND.work, from), []).includes(STATUS.done))
    if (from !== STATUS.done) assert.equal(rules.transitionRefusal({ task: kindTaskOf(KIND.work, from), to: STATUS.done, sessions: [] })?.code, CODE.ownerAccepts)
  })
}
