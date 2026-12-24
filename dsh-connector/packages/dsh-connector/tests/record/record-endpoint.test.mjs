// SESSION-RECORD over a real DSH and the stock MCP client; its own file, as it boots a DSH process.
import { forEachVersion } from 'dsh-connector-test-helpers/cases'
import { registerEndpointCases } from './endpoint-cases.mjs'

forEachVersion(registerEndpointCases)
