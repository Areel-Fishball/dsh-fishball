// SESSION-RECORD: a managed session's record (mcp-schema README "Session record").
// Registered once per DSH version of the run: the current DSH day to day, the release matrix at release.
import { forEachVersion } from 'dsh-connector-test-helpers/cases'
import { registerEntriesCases } from './entries-cases.mjs'
import { registerMaskCases } from './mask-cases.mjs'
import { registerResourceCases } from './resource-cases.mjs'

forEachVersion((version) => {
  registerEntriesCases(version)
  registerMaskCases(version)
  registerResourceCases(version)
})
