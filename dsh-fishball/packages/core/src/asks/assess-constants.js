/** The words assess.js takes from the connector (its mcp-schema and src/domain/constants.js), restated, because core imports no connector code. */
import { APPROVAL } from '../../contracts/constants.js'

export const ARGUMENTS_STATUS = Object.freeze({ complete: 'complete' })
export const ASSESSMENT = Object.freeze({
  risk: Object.freeze({ ...APPROVAL.risk, unknown: 'unknown' }),
  label: Object.freeze({
    fullAccess: 'full-access', recursiveDelete: 'recursive-delete', delete: 'delete', overwrite: 'overwrite', publish: 'publish',
    upload: 'upload', system: 'system', credential: 'credential', unknown: 'unknown',
  }),
  mark: Object.freeze({ danger: 'danger', masked: 'masked' }),
  blocked: Object.freeze({ incomplete: 'incomplete', hidden: 'hidden' }),
})
export const GRANT = Object.freeze({
  commandArgument: Object.freeze({ bash: 'command', pwsh: 'command', terminal_send: 'text' }), fullAccess: Object.freeze({ mode: 'danger-full-access' }),
})
