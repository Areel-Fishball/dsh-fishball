import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { fail, RUNTIME, HOSTED, EXPOSURE } from './constants.js'

/** Row identities the attached profile composes; each id is also the patch target below. */
const ROW = Object.freeze({
  hmr: 'hmr',
  sandboxPolicy: 'sandbox-policy',
  approval: 'approval',
  lifecycle: 'fishball-native-child',
  webserver: 'webserver',
  webRuntime: 'web-runtime',
  child: HOSTED.childRow,
})

// No TLS of its own (Decision 2's minimal set): a tunnel or proxy terminates it. The port is the
// start's (launchOverlay `ports`), the one its `--port` names too (index.js launch).
const WEB_CONFIG = Object.freeze({ host: RUNTIME.host, tls: undefined })
/** Every row of a composed profile by id, those inside groups included. */
function rowsById(entries, rows = new Map()) {
  for (const row of entries) {
    rows.set(row.id, row)
    if (row.group && Array.isArray(row.config)) rowsById(row.config, rows)
  }
  return rows
}

/** What a patch writes for a row option the kept row does not have. */
const ABSENT = Object.freeze({ config: Object.freeze({}), disabled: false })

/**
 * The overlay operations that turn the composition `all` back into `kept` (a start without the user's
 * plugins): a row only `all` has is switched off, and an option of a kept row that differs gets its
 * kept value. A group's own rows are compared one by one, not as its config, unless the plugins
 * replaced that config and a kept row went with it: then the group gets it back whole. A row without an id
 * cannot be named by any patch; installation.js switchOffUnnamed keeps such a plugin out.
 * @returns {object[]} loader patches; one whose row is gone meanwhile only warns.
 */
export function rowsOff(all, kept) {
  const keptRows = rowsById(kept)
  const allRows = rowsById(all)
  const lost = (row) => row.group && Array.isArray(row.config) && row.config.some((inner) => !allRows.has(inner.id) || lost(inner))
  /** The rows of a group that is given back whole: gone, or back as they were. */
  const restored = new Set()
  const operations = []
  for (const [id, row] of allRows) {
    if (id === undefined || restored.has(id)) continue
    const own = keptRows.get(id)
    if (own && row.group && own.group && Array.isArray(row.config) && lost(own)) for (const inner of rowsById(row.config).keys()) restored.add(inner)
    if (own === undefined) { operations.push({ id, disabled: true }); continue }
    const changed = Object.keys({ ...row, ...own })
      .filter((key) => key !== 'name' && !(key === 'config' && row.group && own.group && !lost(own)) && !isDeepStrictEqual(row[key], own[key]))
      .map((key) => [key, own[key] ?? ABSENT[key] ?? null])
    if (changed.length > 0) operations.push({ id, ...Object.fromEntries(changed) })
  }
  return operations
}

/** An automatic launch: what a caller that names no port gets. */
const AUTOMATIC = Object.freeze({ requestedPort: null, port: RUNTIME.automaticPort, trustedHost: null })
const WEB_RUNTIME_CONFIG = Object.freeze({ openBrowser: false, printUrl: false, publicUrl: undefined })
/**
 * What the launch overlay carries (R-HOST-04; design §6.2; Q-5 and the isolation patches decided
 * 2026-11-15): HMR off by default, checkout package roots watched in opt-in dev mode, the child's own origin and port, the two instance runtime rows (the
 * lifecycle row and the child-side row `dsh-instance-child`, whose config is the target URL core
 * reads, from the instance's snapshot; I-READY removed V2's native-web adapter row, whose
 * launch-token probe the readiness gate no longer makes) and the isolation of the
 * child's instructions and skills from the user's own. No guard row: the guards are fishball-core's
 * own patch (F-GUARDS), which applies because the instance places core last (placement.js). No
 * plugin-set row: those are placed bundles, which the child's owner can switch off (R-BND-02).
 *
 * No token value and no key: the hosted import travels on the wire (credential.js), and the
 * admission key is derived from the lifecycle secret at both ends (ticket.js).
 *
 * The `connection` row is never patched: the child's `--trusted-host` (the Quick access URL's host)
 * reaches its trusted hosts through dsh-web-app's web-startup service, which a whole-row config
 * here would replace.
 *
 * Whole-row replacement preserves standard native configuration and tool declarations.
 * @param child - `{targetUrl}` for the child-side row ('' when there is no target)
 * @param ports - the start's `{requestedPort, port, trustedHost}` (index.js launch): the webserver
 *   row listens on `port`; the child-side row gets `requestedPort` and `trustedHost` to report them.
 */
export function launchOverlay(paths, record, childModule, limits, control, entries, child = { [HOSTED.targetField]: '' }, hmrRoots = [], ports = AUTOMATIC) {
  const rows = rowsById(entries)
  const instructionConfig = config => ({ ...config, projectRootMarkers: [] })
  // `<child home>/skills` is Fishball's private library (SK). It is deliberately NOT a root of the
  // standard provider: that stock reader follows symbolic links, so only the manager-scoped
  // confined provider of fishball-core src/manager/skills.js may read it.
  const skillConfig = config => ({
    ...config, includeDefaultRoots: false, watchFollowSymlinks: false,
    customSkillDirs: [path.join(paths.agentsHome, 'skills'), path.join(paths.workspace, '.dsh', 'skills'), path.join(paths.workspace, '.agents', 'skills')],
    dshHome: paths.home, agentsHome: paths.agentsHome,
  })
  function isolatePlugins(plugins) {
    return plugins.map(row => {
      if (row.name === '@deepseek-ai/dsh-agent-instructions') return { ...row, config: instructionConfig(row.config) }
      if (row.name === '@deepseek-ai/dsh-skill-filesystem') return { ...row, config: skillConfig(row.config) }
      if (row.group && Array.isArray(row.config)) return { ...row, config: isolatePlugins(row.config) }
      return row
    })
  }
  const overlays = []
  for (const row of rows.values()) {
    if (row.name === '@deepseek-ai/dsh-agent-preset' && Array.isArray(row.config?.plugins)) overlays.push({ id: row.id, config: { ...row.config, plugins: isolatePlugins(row.config.plugins) } })
    else if (row.name === '@deepseek-ai/dsh-agent-instructions') overlays.push({ id: row.id, config: instructionConfig(row.config) })
    else if (row.name === '@deepseek-ai/dsh-skill-filesystem') overlays.push({ id: row.id, config: skillConfig(row.config) })
  }
  // Settings and enabled native client rows are deliberately preserved, not roster-filtered. The
  // policy rows are not patched here (F-GUARDS), but a profile without them stays refused
  // (UNSUPPORTED_PROFILE): it is not the native composition this launcher was written for, and
  // core's guards target exactly these rows.
  for (const id of [ROW.hmr, ROW.sandboxPolicy, ROW.approval, ROW.webserver, ROW.webRuntime]) if (!rows.has(id)) fail('UNSUPPORTED_PROFILE')
  const config = { mainHome: paths.mainHome, hostId: record.hostId, instanceId: record.instanceId, limits, control }
  return [
    ...overlays,
    // DSH's own hot reload stays as the profile has it: without it the child's Plugins page cannot
    // uninstall a plugin (`stop-profile`, design §28). Live development adds the module roots.
    ...hmrRoots.length ? [{ id: ROW.hmr, disabled: false, config: { ...rows.get(ROW.hmr).config, root: hmrRoots } }] : [],
    { id: ROW.webserver, disabled: false, config: { ...rows.get(ROW.webserver).config, ...WEB_CONFIG, port: ports.port } },
    { id: ROW.webRuntime, disabled: false, config: { ...rows.get(ROW.webRuntime).config, ...WEB_RUNTIME_CONFIG } },
    { insert: [
      // The lifecycle row provides nativeRuntime, which the child-side row injects.
      { id: ROW.lifecycle, name: childModule, required: true, config },
      // The child-side row (child-row.js): it injects the lifecycle row's nativeRuntime, so it
      // starts after it. `required` since I-READY: the child is ready only once this row's
      // admission route is up (child.js childReadiness), so a row that cannot load fails the
      // child's boot at once. A part of it that fails later is logged by the row and leaves the
      // child `starting`, which the host reports as a failed start at its startup bound.
      { id: ROW.child, name: path.join(path.dirname(childModule), RUNTIME.snapshot.childRow), required: true, config: { ...child, [EXPOSURE.requestedPortField]: ports.requestedPort, [EXPOSURE.trustedHostField]: ports.trustedHost ?? null } },
    ] },
  ]
}
