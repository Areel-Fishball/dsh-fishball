# @dsh-instance/integration-release

The packed instance release, built by the tests themselves.

## What it tests

Each test file builds its own release into a scratch folder:
`node scripts/pack.mjs --out <scratch> --fishball-release <dsh-fishball>/.runtime/release/<version>`.
It runs with dead proxies and registry and no user npm config, because the pack stages with
`npm pack` only and needs no network.

- `tests/pack.test.mjs`: the release layout (the one `dsh-instance` tarball, `SHA256SUMS`,
  `INSTALL.md`, `PUBLISH.md`, `offline-store.mjs`, `pnpm-store/`, `pnpm-cache/`). It covers the
  tarball manifest and contents: no links, no junk, `node_modules/fishball-core` holding exactly the
  files of the released `fishball-core` tarball byte for byte, and npm's own file list for the rest. It
  covers `--check` state transitions on a copy, a pack without a Fishball release (refused),
  `PLAT-EP-07 row 5` (the libraries and amenity packages core bundles, real copies inside it), and an
  offline `dsh plugin add` of the tarball with each SDK's CLI, which brings the core along.
- `tests/pack-checksum.test.mjs`: `--check` of a small made-up release: an altered byte, and an instance
  tarball without its core. It needs no SDK and no Fishball release.
- `tests/packed-start.test.mjs` (`PINST-*`, `RFI-F02`): the packed instance, unpacked, puts the core it
  carries into the child's profile (`composedProfile`, export `./native-runtime`) while the registry is
  dead: copied once per content under the runtime folder and linked, with no package manager called on a
  fresh profile. An off switch survives, a missing or foreign `node_modules/fishball-core` becomes the
  link again, and another core of the same version gets its own copy. A profile 1.4.0 left (made here with
  pnpm: an installed core, `vendor/`, `fishball-amenities`) becomes the link with the owner's plugins,
  switches, patch and data kept, also when pnpm fails. `PINST-SYS-01` starts a real host DSH with the
  packed instance and waits for its child.

## What it needs

- The Fishball release folder `../dsh-fishball/.runtime/release/<instance version>`
  (or the directory set by `FISHBALL_RELEASE_DIR`), with `fishball-core-<version>.tgz` (run `npm run pack:v3` at the monorepo root first). The tests read but do not modify the folder, and those that need the tarball skip if it is missing.
- The installed DSH SDKs, plus `npm`, `pnpm` (used by DSH's plugin manager) and `tar` on PATH.

## Run

**Release only** — never run it during development; see [Testing](../../../TESTING.md). From the
monorepo root:

```bash
npm run test:release -- --component=dsh-fishball-instance --only=@dsh-instance/integration-release
```

It also runs with the instance's other packages in `npm run test:release -- --component=dsh-fishball-instance`.