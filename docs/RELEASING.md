# Releasing to npm

**A push to `main` publishes.** [publish.yml](../.github/workflows/publish.yml) looks at the version in the
manifests: when npm does not have it yet, it packs, checks and publishes all packages and sets the tag
`v<version>`. Nobody is asked in between: merging to `main` is the decision to publish.

When npm has the version, nothing is published, and the run compares this commit with what npm has:

- **Only text differs**: green, with a note. It goes out with the next version, so a corrected README can go to `main` at any time. Text is the READMEs, licences and
  third-party notices, and in a `package.json` what only describes the package.
- **Code differs**: red, "raise the version", because the change would reach nobody. Everything else is code, also a `SKILL.md`, a translation or a comment in a script.

It publishes with npm **trusted publishing**: npm trusts that one workflow through GitHub's OIDC identity, so no npm
login or token is used on your machine or stored in GitHub. Each publish also gets a signed
provenance statement linking it to this public repository and its commit.

Packages, in publish order: `fishball-shared`, `fishball-heartbeat`, `fishball-taskboard`,
`fishball-core`, `dsh-instance`, `dsh-fishball-bundle`. `fishball-core` depends on and bundles the
heartbeat and task board, so installing it brings both
([packaging-bundle](design/packaging-bundle/README.md)).

`dsh-agent-connector`, which the bundle also depends on, is released from
[its own repository](https://github.com/Areel-Fishball/dsh-agent-connector) and must be on npm first ([below](#the-connector-comes-first)).

No longer released, their published versions stay on npm: `fishball-consultant` and
`dsh-connector-watchdog` (the owner, 2026-12-22, PS1-ADVISOR), `dsh-connector-adapter` and
`dsh-connector-shared` (2026-12-26), and the umbrella `fishball-amenities` ([below](#the-old-umbrella-package);
the owner, 2026-12-06).

## A release

1. **Work on a branch**, and merge what is ready into `staging`. Every push there runs the same checks and the same pack as
   `main` and publishes nothing. The run keeps the tarballs for 30 days (artifact `npm-tarballs`) and lists their SHA-256.
2. **Test on `staging`.** The desktop app takes a new `fishball-core` from npm by itself, so its tests come first too
   ([fishball-desktop, docs/UPGRADE.md](https://github.com/Areel-Fishball/fishball-desktop/blob/main/docs/UPGRADE.md)).
3. **Before the merge**, on `staging`:
   - the version is raised everywhere ([below](#raising-the-version)), and the release notes are in `docs/releases/<version>.md`;
   - the connector that the bundle asks for is on npm ([below](#the-connector-comes-first));
   - the connector's table of DSH-NTR versions names every DSH that this release supports, so each pair was tested before that connector went out
     ([its docs/releasing.md](https://github.com/Areel-Fishball/dsh-agent-connector/blob/main/docs/releasing.md), "dsh-ntr"). A DSH that is missing there is offered no external agents.
     Core's own copy for Fishball's own DSH (`dsh-fishball/packages/core/src/own-agents/constants.js`, `PLUGIN.tested`) says the same: the root tests compare them once the new connector is installed;
   - the last run on `staging` is green and does not say "raise the version". There that is only a note, on a pull request to `main` and on `main` it is red.
4. **Merge `staging` into `main` once**, with everything in it, and push. That publishes, in the order above, under a dist-tag taken from the
   version: `X.Y.Z` → `latest`, `X.Y.Z-alpha.N` → `alpha`, any other prerelease (`beta`, `rc`, …) → `next`. A package waits,
   reading the registry directly, until the release packages it depends on are live. The run is green once all of them are live
   and `v<version>` is on the published commit.

The run stops before anything is out when the manifests or `package-lock.json` name different versions, when the version is older than
npm's `latest`, when a tarball does not name this repository, or when the connector is missing.

A push to any other branch does nothing. **Actions → npm packages → Run workflow** starts it by hand: on `main` like a push, on another branch
without publishing.

### Raising the version

The owner decides the number and the date. A version that is already out must
not be used again: the version is how
users and the Plugins page tell releases apart, and npm refuses new content under a published version.

Raise all of these together, to the same version:

- `version` in the 6 published manifests: `package.json` (`dsh-fishball-bundle`),
  `dsh-fishball-instance/packages/dsh-instance`, `dsh-fishball/packages/core`, `dsh-fishball/packages/shared`,
  `amenities/heartbeat` and `amenities/taskboard`;
- `version` in the private manifests that carry the release version: `test-support`,
  `dsh-fishball-instance/packages/dsh-instance/ui`, `dsh-fishball/packages/core/ui` and its `fishball-page`,
  and `integration-core-ui`, `integration-page-stream`,
  `integration-page-ui`, `integration-release` and `test-helpers` in `dsh-fishball/packages/`;
- every exact pin of one of these packages in any manifest's dependency fields, also in
  `dsh-fishball-instance/integration/release` and `dsh-fishball-instance/packages/test-helpers`, which have no such version
  themselves;
- `VERSION` in `dsh-fishball/scripts/release/constants.mjs` and `dsh-fishball-instance/scripts/release/constants.mjs`,
  and in the tests' `dsh-fishball/packages/core/tests/support/members.mjs` and
  `dsh-fishball/packages/integration-release/tests/constants.mjs`;
- `package-lock.json`, written again by npm;
- the install commands and version notes in the READMEs, and `docs/releases/unreleased.md` moved to `<version>.md`.

Then search for the old version: only history, release notes and tests about upgrading from it may still name it
(`git grep -nF "<old version>" -- ':!docs/releases' ':!*/docs/history/*'`).

## When a run stops halfway

Nothing has to be undone. What is on npm stays, and a package that is there with the same bytes is skipped.

- **Open the run and choose "Re-run failed jobs".** It goes on with that run's own tarballs, publishes what is missing and sets the tag.
  Do this within 30 days, as long as GitHub keeps them.
- **A new push or "Re-run all jobs" packs again.** That finishes the release only when the new tarballs equal those that are out. Otherwise it
  stops with "different bytes": the code or a README has changed since, or bundled third-party code, which every pack resolves
  anew. Then use the first way, or raise the version.
- **A newer version is out by now**: leave the old run alone. Run again, it publishes nothing more and says so, because that would make the older version `latest`.
  What npm has of it can stay.
- **"Pending"**: npm holds a version as *staged* instead of publishing it. Approve it on
  npmjs.com (**Account → Staged Packages**) or with `npm stage approve`, then re-run the failed jobs.
- **Only the tag job is red**: everything is published. The message says whether the tag is on another commit. If GitHub refuses the tag, because `main`
  has moved on and the published commit changes a workflow file, set it by hand: `git push origin <commit>:refs/tags/v<version>`.

A bad release cannot be taken back: raise the version and release again.

`node scripts/publish-release.mjs` does the work and also runs here: `state` says what a push to `main` would do now, `verify` checks a folder of tarballs
offline, and `compare` lists what differs from npm.

## The developer channel

Developers can run `staging` before it is released ([README](../README.md#developer-channel)). Every push to `staging` starts
[staging.yml](../.github/workflows/staging.yml): it packs this repository and the connector's `staging` into one file and puts it in the
prerelease `staging-build`, in place of the last one. Beside it are `fishball-core` for the [desktop app](https://github.com/Areel-Fishball/fishball-desktop) and
`staging.json`, which names the files with their hashes. Every Fishball repository has such a test release, made by the same `scripts/staging-release.mjs`. Nothing goes to npm. Standard runners are free in a public repository, so this uses no paid minutes.

- **Push the connector's `staging` first** when both change. A push there alone packs nothing: start **Actions → Test release → Run workflow** on
  `staging`, which GitHub offers once the workflow file is on `main`.
- **One file, because** the bundle takes `dsh-instance` and the connector from npm by version. Installed from this repository's own address, it would
  bring the released ones. Developers could not build it on install either: pnpm asks for a new approval at every commit.
- **The same file from any checkout**: `node scripts/pack-staging.mjs --connector <checkout of dsh-agent-connector>`, then `dsh plugin --profile <profile> add <file>`.
- **Its version** is a prerelease of the one in the manifests, such as `1.6.0-staging.<time>.<commit>-<connector's commit>`, so it is never taken for the release.
- **Every install has an address of its own**: the README puts `?` and the time at its end, which GitHub ignores. pnpm 10 may take an address that
  it has had from its store, and would bring back the old build without a word.
- **Remove comes before every add**: pnpm keeps the `node_modules` of a package that it replaces. Where somebody adds the release without removing the preview, Fishball does not start and says so, instead of running the old preview.

## The connector comes first

The bundle depends on `dsh-agent-connector`, and the publish job stops, before it publishes anything, when npm has no version in the
range that the root `package.json` names. So merge the connector's release to its `main` first. If both ran at the same time and this one stopped, re-run its failed jobs.

To work here with a connector that is not on npm yet, let `package-lock.json` take it from a file. Git ignores `vendor/*.tgz`, so make the file once in each checkout:

1. In the connector's repository, run `npm run pack`.
2. Copy `.runtime/release/<version>/dsh-agent-connector-<version>.tgz` from there into `vendor/` here.
3. Run `npm install ./vendor/dsh-agent-connector-<version>.tgz --package-lock-only --legacy-peer-deps` and put the range back into
   `package.json`. Then `npm ci --ignore-scripts --legacy-peer-deps` works.

Once it is on npm, and before the merge to `main`, make the lock point there and commit it:

```bash
npm install dsh-agent-connector@^<version> --package-lock-only --legacy-peer-deps
```

## One-time setup

### 1. GitHub environment `npm-publish`

On GitHub: **Settings → Environments → New environment**, name `npm-publish` (exact spelling).

- **Deployment branches and tags → Selected branches and tags**: the branch `main`, and no other rule. npm checks the file name and the environment but not the
  branch, so this is what keeps a changed `publish.yml` on some other branch from publishing.
- **Required reviewers**: off, or every release waits for a click.
- Add no secrets: the workflow needs none.

### 2. A trusted publisher on every package

A package must already exist on npm before it can get a trusted publisher. All 6 already
do.

A new trusted publisher must complete a successful publish **within 2 days**, or it expires and must
be deleted and recreated. So add them shortly before the first release that uses this workflow.

On npmjs.com, for each package: **package page → Settings → Trusted publishing → GitHub Actions**:

| Field | Value |
| --- | --- |
| Organization or user | `Areel-Fishball` |
| Repository | `dsh-fishball` |
| Workflow filename | `publish.yml` (the filename only) |
| Environment name | `npm-publish` |
| Allowed actions | tick **Allow npm publish** (`npm stage publish` is always allowed) |

Every field is case-sensitive and npm does not check it when you save. A saved entry cannot be
edited; delete it and add a new one.

Instead of one form per package you can use the npm CLI (npm 11.15.0 or newer, account 2FA on, logged in with
`npm login`). The first command asks for 2FA; on the npm web page choose to skip 2FA for the next
5 minutes and the rest go through:

```bash
for p in fishball-shared fishball-heartbeat fishball-taskboard \
  fishball-core dsh-instance dsh-fishball-bundle; do
  npm trust github "$p" --repo Areel-Fishball/dsh-fishball --file publish.yml --env npm-publish --allow-publish --yes
  sleep 2
done
npm trust list fishball-core   # check one
```

### 3. Optional, after the first workflow release succeeds: disallow tokens

For each package: **Settings → Publishing access → "Require two-factor authentication and disallow
tokens" → Update Package Settings**. Trusted publishing keeps working; tokens (and with them any
leaked token) can no longer publish. Publishing from your terminal then needs your login and 2FA.

**Who can push to `main` can publish** to everyone who uses these packages: people with write access, and every app or token that has it. Keep
that list short, and never push to `main` from a script or an agent without the owner's yes to that push.

## The old umbrella package

Still open (the owner, 2026-12-06): deprecate `fishball-amenities` from your terminal (the workflow
does not; a deprecation needs your npm login and 2FA, and keeps every published version installable).
Give the range every published version, so whichever one a user holds shows the message:

```bash
npm deprecate fishball-amenities@"*" "Included in fishball-core since <version>. Before upgrading: dsh plugin --profile <profile> remove fishball-amenities, then dsh plugin --profile <profile> add fishball-core@<version>."
npm view fishball-amenities deprecated   # check
```

`<version>` is the first release without it. Upgrade steps for users, as the README's upgrade note
gives them:

- **Embedded** (`dsh-fishball-bundle`): nothing to do. The parent never had an umbrella, and
  `dsh-instance` removes `fishball-amenities` from the Fishball child at its next start.
- **Standalone Fishball DSH**: quit DSH, run `dsh plugin --profile <profile> remove fishball-amenities`,
  then upgrade `fishball-core`. Heartbeat and task board keep their saved settings.
- Skipping the removal leaves two bundles inserting the same rows, and DSH does not start; removing the
  umbrella then fixes it with nothing lost.

## Sources

- npm, [Trusted publishing for npm packages](https://docs.npmjs.com/trusted-publishers)
- npm, [npm trust](https://docs.npmjs.com/cli/v11/commands/npm-trust)
- npm, [Generating provenance statements](https://docs.npmjs.com/generating-provenance-statements)
- GitHub, [Managing environments for deployment](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
