// K3 (freeze of the host-only service contracts); see cases.mjs.
// Registered once per DSH version of the run: the current DSH day to day, the release matrix at release.
import { forEachVersion } from 'dsh-connector-test-helpers/cases'
import { registerK3Cases } from './cases.mjs'

forEachVersion((version) => registerK3Cases(version))
