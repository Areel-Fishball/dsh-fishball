#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CLI, CORE, DIST_TAG, FISHBALL_RELEASE_DIR, ISOLATION, LAYOUT, MANIFEST, PACKAGES, RELEASE_DIR, REPO, SCRATCH, VERSION } from './release/constants.mjs'
import { isolate } from './release/tools.mjs'
import { stagePackage } from './release/stage.mjs'
import { writeDocuments } from './release/documents.mjs'
import { packTools, readJson, readPackArgs, reportPack } from '../../dsh-connector/scripts/release/pack-tools.mjs'

const { sha256, tar, tarballsIn, pack, replaceable, writeSums, missingArtifacts } = packTools({ LAYOUT, ISOLATION })

function catalogue() {
  return Object.fromEntries(PACKAGES.map((entry) => [entry.key, { ...entry, root: path.join(REPO, entry.folder), manifest: readJson(path.join(REPO, entry.folder, SCRATCH.manifest)) }]))
}

function releaseManifest(entry) {
  const manifest = entry.manifest
  const problems = []
  if (manifest.version !== VERSION) problems.push('version ' + manifest.version)
  if (manifest.private) problems.push('private')
  if (!manifest.description) problems.push('description')
  if (manifest.license !== MANIFEST.license) problems.push('license')
  if (manifest.repository?.url !== MANIFEST.repository.url || manifest.repository?.directory !== MANIFEST.repository.directory) problems.push('repository')
  if (manifest.publishConfig?.tag !== DIST_TAG) problems.push('publishConfig.tag')
  if (manifest.engines?.node !== MANIFEST.engines.node) problems.push('engines.node')
  if (manifest.engines?.dsh !== MANIFEST.engines.dsh) problems.push('engines.dsh')
  if (manifest.dependencies?.[CORE] !== VERSION || !manifest[MANIFEST.bundled]?.includes(CORE)) problems.push('bundled ' + CORE + '@' + VERSION)
  if (problems.length) throw new Error(entry.folder + '/package.json is not release-ready: ' + problems.join(', '))
  return manifest
}

function resolveFishballRelease(flagValue) {
  if (flagValue) return path.resolve(flagValue)
  if (process.env.FISHBALL_RELEASE_DIR) return path.resolve(process.env.FISHBALL_RELEASE_DIR)
  return FISHBALL_RELEASE_DIR
}

/** The released core's tarball. Asked for first, so a pack that cannot succeed leaves the last release in place. */
function coreTarball(fishballRelease) {
  const tarball = path.join(fishballRelease, LAYOUT.tarball(CORE, VERSION))
  if (!fs.existsSync(tarball)) throw new Error(CLI.missingCore(tarball))
  return tarball
}

/** Unpack the released core into the stage's node_modules, where npm pack takes a bundled dependency from. */
function bundleCore(stage, tarball, scratch) {
  const unpacked = path.join(scratch, SCRATCH.core)
  fs.mkdirSync(unpacked)
  tar(['-xzf', tarball, '-C', unpacked])
  fs.mkdirSync(path.join(stage, SCRATCH.modules), { recursive: true })
  fs.renameSync(path.join(unpacked, LAYOUT.packageRoot), path.join(stage, SCRATCH.modules, CORE))
}

function build(out, fishballRelease) {
  const core = coreTarball(fishballRelease)
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), SCRATCH.prefix))
  try {
    const env = isolate(scratch)
    const packages = catalogue()
    fs.rmSync(out, { recursive: true, force: true })
    fs.mkdirSync(out, { recursive: true })
    fs.mkdirSync(path.join(out, LAYOUT.store), { recursive: true })
    fs.mkdirSync(path.join(out, LAYOUT.cache), { recursive: true })
    const entry = packages.instance
    const manifest = releaseManifest(entry)
    const stage = path.join(scratch, SCRATCH.stage, entry.key)
    stagePackage(entry.root, stage, manifest, env)
    bundleCore(stage, core, scratch)
    const tarball = pack(stage, out, env)
    writeSums(out)
    writeDocuments(out, packages)
    return [path.basename(tarball)]
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}

/** Read the digests the release was built with; never resolve paths from the manifest. */
function readChecksums(file, problems) {
  const checksums = new Map()
  for (const line of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    const match = LAYOUT.sumPattern.exec(line)
    if (!match) problems.push('bad ' + LAYOUT.sums + ' line: ' + line)
    else {
      const [, digest, name] = match
      if (checksums.has(name)) problems.push('duplicate ' + LAYOUT.sums + ' entry for ' + name)
      checksums.set(name, digest)
    }
  }
  return checksums
}

function check(out) {
  if (!fs.existsSync(out)) return ['no release at ' + out]
  const expected = [LAYOUT.tarball('dsh-instance', VERSION)]
  const present = tarballsIn(out)
  const problems = missingArtifacts(out, expected, present)
  const sumFile = path.join(out, LAYOUT.sums)
  const checksums = fs.existsSync(sumFile) ? readChecksums(sumFile, problems) : undefined
  for (const name of checksums?.keys() ?? []) {
    if (!present.includes(name)) problems.push(LAYOUT.sums + ' names a missing ' + name)
  }
  for (const name of present) {
    const file = path.join(out, name)
    let listing
    try {
      if (checksums && checksums.get(name) !== sha256(file)) problems.push('checksum mismatch ' + name)
      listing = tar(['-tvzf', file]).toString('utf8')
    } catch { problems.push('unreadable ' + name); continue }
    for (const line of listing.split('\n').filter((row) => LAYOUT.linkEntry.test(row))) problems.push('link in ' + name + ': ' + line)
    const core = path.posix.join(LAYOUT.packageRoot, SCRATCH.modules, CORE, SCRATCH.manifest)
    if (expected.includes(name) && !listing.split('\n').some((row) => row.endsWith(' ' + core))) problems.push('no ' + CORE + ' in ' + name)
  }
  return problems
}

function main(argv) {
  const values = readPackArgs(argv, CLI, { [CLI.fishballRelease]: { type: 'string' } })
  if (values === undefined) return CLI.exit.usage
  const out = path.resolve(values[CLI.out] ?? RELEASE_DIR)
  if (values[CLI.check]) return reportPack(out, check(out), CLI.exit)
  if (!replaceable(out)) {
    process.stderr.write(CLI.refuseOut(out))
    return CLI.exit.usage
  }
  const files = build(out, resolveFishballRelease(values[CLI.fishballRelease]))
  return reportPack(out, check(out), CLI.exit, files)
}

process.exitCode = main(process.argv.slice(2))
