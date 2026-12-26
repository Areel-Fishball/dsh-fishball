import { releaseDocuments } from './document-tools.mjs'
import { COMMAND, DIST_TAG, INSTALL_SETS, LAYOUT, OFFLINE, PACKAGES, PROFILE, REGISTRY, SDKS } from './constants.mjs'

const { fence, add, remove, offlineAdd, write } = releaseDocuments({ COMMAND, LAYOUT, OFFLINE, PROFILE })

function installBlocks(set, packages) {
  const manifests = INSTALL_SETS[set].map((key) => packages[key].manifest)
  return [
    fence([add(manifests.map(({ name, version }) => name + '@' + version))]),
    'Offline, from this folder:',
    fence(offlineAdd(manifests.map(LAYOUT.tarball))),
  ].join('\n\n')
}

function installMarkdown(packages) {
  return `# DSH Connector ${packages.connector.manifest.version}: install and uninstall

Supported: DeepSeek Harness (DSH) ${SDKS.join(' and ')}.

## Install

${installBlocks('managed', packages)}

## Uninstall

${fence([remove(packages.connector.manifest.name)])}
`
}

function publishMarkdown(packages) {
  const lines = PACKAGES.map((entry) => 'npm publish ' + LAYOUT.tarball(packages[entry.key].manifest) + ' --tag ' + DIST_TAG + ' --access public --registry ' + REGISTRY)
  return `# DSH Connector ${packages.connector.manifest.version}: publish

Run from this release folder:

${fence(lines)}
`
}

export function writeDocuments(out, packages) {
  write(out, () => installMarkdown(packages), () => publishMarkdown(packages))
}
