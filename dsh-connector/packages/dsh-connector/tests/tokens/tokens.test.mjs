// C-TOKENS-REVEAL, M3 phone entries (phone-cases.mjs), renames (rename-cases.mjs) and new values (renew-cases.mjs) (token registry: create reveals once, digest-only records, token-duplicate, revocation signal); see cases.mjs.
// Registered once per DSH version of the run: the current DSH day to day, the release matrix at release.
import { forEachVersion } from 'dsh-connector-test-helpers/cases'
import { registerTokenCases } from './cases.mjs'
import { registerPhoneTokenCases } from './phone-cases.mjs'
import { registerRenameTokenCases } from './rename-cases.mjs'
import { registerRenewTokenCases } from './renew-cases.mjs'

forEachVersion((version) => {
  registerTokenCases(version)
  registerPhoneTokenCases(version)
  registerRenameTokenCases(version)
  registerRenewTokenCases(version)
})
