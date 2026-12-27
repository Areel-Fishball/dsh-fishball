/**
 * Rebuilds the two vendor schema files beside this one, cut to what the fake programs speak. By hand, never in a test run:
 *
 *   codex app-server generate-json-schema --out <stable>
 *   codex app-server generate-json-schema --experimental --out <experimental>
 *   node build.mjs codex <version> <stable> <experimental>
 *   node build.mjs acp <version> <the SDK package's folder>
 *
 * Each file is {source, license, methods, definitions}: `methods[side][method]` names the definitions of a method's params and
 * result. Descriptions are left out. README.md says where the two come from.
 */
import fs from 'node:fs'
import path from 'node:path'

const REF = '#/definitions/'
const read = (...parts) => JSON.parse(fs.readFileSync(path.join(...parts), 'utf8'))
const LICENSE = 'Apache-2.0'

/** Without prose: a schema's `description`, never a property that is called so. */
function bare(node, isProperties = false) {
  if (Array.isArray(node)) return node.map((item) => bare(item))
  if (node === null || typeof node !== 'object') return node
  return Object.fromEntries(Object.entries(node).filter(([key]) => isProperties || !['description', 'title', '$schema'].includes(key))
    .map(([key, value]) => [key, bare(value, !isProperties && ['properties', 'definitions', '$defs'].includes(key))]))
}
/** Every reference in `node`, renamed by `rename`; the names go to `seen`. */
function relink(node, rename, seen) {
  if (Array.isArray(node)) return node.map((item) => relink(item, rename, seen))
  if (node === null || typeof node !== 'object') return node
  return Object.fromEntries(Object.entries(node).map(([key, value]) => {
    if (key !== '$ref' || typeof value !== 'string') return [key, relink(value, rename, seen)]
    const name = rename(value)
    seen.add(name)
    return [key, REF + name]
  }))
}
/** `names` and all they refer to, out of `lookup(name)`. */
function closure(names, lookup, rename) {
  const out = {}
  const open = new Set(names)
  for (const name of open) {
    const found = lookup(name)
    if (found === undefined) throw new Error('no definition ' + name)
    out[name] = relink(bare(found), rename, open)
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)))
}
const write = (name, value) => fs.writeFileSync(path.join(import.meta.dirname, name), JSON.stringify(value, null, 1) + '\n')

const CODEX = Object.freeze({
  client: {
    initialize: ['InitializeParams', 'InitializeResponse'], 'account/read': ['v2.GetAccountParams', 'v2.GetAccountResponse'],
    'config/read': ['v2.ConfigReadParams', 'v2.ConfigReadResponse'], 'model/list': ['v2.ModelListParams', 'v2.ModelListResponse'],
    'thread/start': ['v2.ThreadStartParams', 'v2.ThreadStartResponse'], 'thread/resume': ['v2.ThreadResumeParams', 'v2.ThreadResumeResponse'],
    'turn/start': ['v2.TurnStartParams', 'v2.TurnStartResponse'], 'turn/steer': ['v2.TurnSteerParams', 'v2.TurnSteerResponse'],
    'turn/interrupt': ['v2.TurnInterruptParams', 'v2.TurnInterruptResponse'],
  },
  server: {
    'item/commandExecution/requestApproval': ['CommandExecutionRequestApprovalParams', 'CommandExecutionRequestApprovalResponse'],
    'item/fileChange/requestApproval': ['FileChangeRequestApprovalParams', 'FileChangeRequestApprovalResponse'],
    'item/permissions/requestApproval': ['PermissionsRequestApprovalParams', 'PermissionsRequestApprovalResponse'],
    'item/tool/requestUserInput': ['ToolRequestUserInputParams', 'ToolRequestUserInputResponse'],
    'item/tool/call': ['DynamicToolCallParams', 'DynamicToolCallResponse'],
    'mcpServer/elicitation/request': ['McpServerElicitationRequestParams', 'McpServerElicitationRequestResponse'],
    execCommandApproval: ['ExecCommandApprovalParams', 'ExecCommandApprovalResponse'],
    applyPatchApproval: ['ApplyPatchApprovalParams', 'ApplyPatchApprovalResponse'],
  },
  told: {
    'thread/started': 'v2.ThreadStartedNotification', 'turn/started': 'v2.TurnStartedNotification', 'turn/completed': 'v2.TurnCompletedNotification',
    'item/started': 'v2.ItemStartedNotification', 'item/completed': 'v2.ItemCompletedNotification', 'item/fileChange/patchUpdated': 'v2.FileChangePatchUpdatedNotification', 'item/agentMessage/delta': 'v2.AgentMessageDeltaNotification',
    'turn/plan/updated': 'v2.TurnPlanUpdatedNotification', error: 'v2.ErrorNotification', warning: 'v2.WarningNotification',
    configWarning: 'v2.ConfigWarningNotification', 'serverRequest/resolved': 'v2.ServerRequestResolvedNotification',
  },
})

function codex(version, stableDir, experimentalDir) {
  const FILE = 'codex_app_server_protocol.schemas.json'
  const [stable, full] = [read(stableDir, FILE).definitions, read(experimentalDir, FILE).definitions]
  const lookupIn = (root) => (name) => (name.startsWith('v2.') ? root.v2[name.slice(3)] : root[name])
  const rename = (ref) => ref.replace(REF, '').replace(/^v2\//, 'v2.')
  const names = [...Object.values(CODEX.client).flat(), ...Object.values(CODEX.server).flat(), ...Object.values(CODEX.told)]
  const definitions = closure(names, lookupIn(full), rename)
  // A field of the experimental schema only: Codex refuses it unless `initialize` asked for the experimental API.
  const experimental = Object.fromEntries(Object.values(CODEX.client).flatMap(([params]) => {
    const known = lookupIn(stable)(params)?.properties ?? {}
    const only = Object.keys(definitions[params].properties ?? {}).filter((field) => !Object.hasOwn(known, field))
    return only.length === 0 ? [] : [[params, only]]
  }))
  const allMethods = full.ClientRequest.oneOf.map((one) => one.properties.method.enum[0])
  write('codex-app-server.schema.json', { source: `@openai/codex ${version}, codex app-server generate-json-schema --experimental`, license: LICENSE, dialect: 'draft-07', methods: CODEX, allMethods, experimental, definitions })
}

function acp(version, packageDir) {
  const schema = read(packageDir, 'schema', 'v1', 'schema.json')
  const rename = (ref) => ref.replace('#/$defs/', '')
  const methods = { client: {}, server: {}, told: {}, sent: {} }
  for (const [name, def] of Object.entries(schema.$defs)) {
    const [side, method] = [def['x-side'], def['x-method']]
    if (method === undefined) continue
    const group = side === 'agent' ? 'client' : 'server'
    if (name.endsWith('Notification')) methods[side === 'agent' ? 'sent' : 'told'][method] = name
    else (methods[group][method] ??= [])[name.endsWith('Request') ? 0 : 1] = name
  }
  const names = Object.values(methods).flatMap((group) => Object.values(group)).flat().filter(Boolean)
  write('acp.schema.json', { source: `@agentclientprotocol/sdk ${version}, schema/v1/schema.json`, license: LICENSE, dialect: '2020-12', methods, definitions: closure(names, (name) => schema.$defs[name], rename) })
}

const [kind, ...given] = process.argv.slice(2)
if (kind === 'codex') codex(...given)
else if (kind === 'acp') acp(...given)
else throw new Error('build.mjs codex <version> <stable> <experimental> | acp <version> <package folder>')
