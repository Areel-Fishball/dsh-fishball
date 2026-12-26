// dshConnectorTokens, version 2 (a token for another plugin of this DSH: open, state); see cases.mjs.
// Registered once per DSH version of the run: the current DSH day to day, the release matrix at release.
import { forEachVersion } from 'dsh-connector-test-helpers/cases'
import { registerOwnedCases } from './cases.mjs'

forEachVersion((version) => registerOwnedCases(version))
