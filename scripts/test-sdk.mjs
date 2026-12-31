import { SDK } from '../dsh-fishball-instance/packages/test-helpers/src/constants.mjs'

export function family(pkg, release = false) {
  if (pkg.dir.startsWith('dsh-fishball-instance/')) return 'instance'
  if (pkg.dir.startsWith('dsh-fishball/') || pkg.name.startsWith('fishball-')) return 'fishball'
  return 'plain'
}

export async function profiles(pkg, release) {
  switch (family(pkg, release !== undefined)) {
    case 'instance':
      // Instance cases register their own SDK rows; pass the selected row into isolated homes.
      return [{ label: SDK.versions.join(','), env: { FBTEST_DSH_VERSIONS: SDK.versionsDir, ...(SDK.versions.length === 1 ? { FBTEST_DSH_VERSION: SDK.versions[0] } : {}) } }]
    case 'fishball': {
      const { DSH_ENV, DSH_VERSION, RELEASE_MATRIX, VERSIONS_DIR, isInstalled, runtimeOf } = await import('../dsh-fishball/packages/test-helpers/dsh.mjs')
      const versions = Array.isArray(release) ? release : release ? RELEASE_MATRIX : [DSH_VERSION]
      return versions.map((version) => {
        if (!isInstalled(version)) throw new Error('DSH ' + version + ' is not installed under ' + VERSIONS_DIR)
        return { label: version, env: { [DSH_ENV.version]: version, [DSH_ENV.versions]: VERSIONS_DIR, [DSH_ENV.runtime]: runtimeOf(version) } }
      })
    }
    default: return [{ label: '', env: {} }]
  }
}
