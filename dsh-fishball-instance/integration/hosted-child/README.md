# @dsh-instance/integration-hosted-child

Integration tests of `dsh-instance` with a **real host DSH and a real hosted child**: the instance
linked into a throwaway DSH home's profile, beside the real connector, linking the real Fishball
into a child it launches. **Release only** — never run it during development; see
[Testing](../../../TESTING.md).

## What it tests

| File | Behaviour |
| --- | --- |
| `tests/placement.test.mjs` | How Fishball gets into the child (README "Placement"): fishball-core and its own packages linked to this checkout, core alone a bundle and recorded; on/off rules PLAT-DT-01 1–9, copies an earlier start left turned into the links (PLAT-ST-04), the incompatible-member block, the launch overlay's shape and removal, what the child page serves (HOST-UC-08 A3: the Recommended tab, and nothing that hides DSH's installs), HOST-ST-01 rows 1–3, HOST-UC-01 E2. |
| `tests/lifecycle.test.mjs` | The settings card's routes (README "Settings card"): who may call them (CP-R9), where Open leads, and that it takes no view (OPEN-EP-01), Restart while ready, twice at once, after a failed start (CP-R8) and switched off (CP-R7). |
| `tests/without-plugins.test.mjs` | Disable third-party plugins (README "Disable third-party plugins", WP-ST-01): a plugin that ends the process and switches off the child's web server is installed beside a good one; the start fails, the one without plugins is ready with the profile unchanged, and once the bad one is uninstalled there the good one runs again. Then one that ends the process from a row without an id (WP-ST-07): the start without plugins is ready with it installed but off and the good one on, and so is the next ordinary restart. |
| `tests/folder-plugin.test.mjs` | A plugin installed from the owner's folder (plain and scoped name) on Fishball's own Plugins page: used, edited, folder moved and back, uninstalled (its leftover link goes at the next start), reinstalled, then replaced by the published package of the same name from a loopback registry; the folder stays unchanged. |
| `tests/child-installs.test.mjs` | Installs on Fishball's own Plugins page (dsh-fishball DESIGN §28): a tarball, a registry package (update included) and a local folder installed and uninstalled through the child's own plugin manager, beside the linked core; the main DSH's profile is untouched; the registry is named only in the owner's `.npmrc`; no restart of the child, and kept across one; an ordinary plugin switched off and on. Fishball's own bundles are protected there: listed as management-required, fishball-core not updated, uninstalled or switched off (nothing changes, also after a restart), but switched on again when it is off; the main DSH's own plugin manager does not protect them. |
| `tests/install-to-fishball.test.mjs` | Install to Fishball (README "Plugins for Fishball"): the main DSH's `plugins/look`, `check`, `install` and `cancel` routes. A registry plugin and a folder plugin the main DSH's own manager installed go into Fishball and run there at once (IF-DT-02), then read as present, enabled or not (IF-ST-01); a bundle DSH ships is turned on (IF-ST-02); a package the registry no longer has fails with a code and a reason and changes nothing (IF-DT-01); Fishball's own bundles and unknown names are not offered (IF-DT-03); a stopped Fishball is not ready (IF-ST-03); no owner session, no answer (IF-EP-01). After every row the main DSH's `package.json` and lockfile are byte-identical and its plugins still run. |
| `tests/private-sdk-copy.test.mjs` | A compatible private SDK copy remains in place across child restarts (R4-EP-01, R4-ST-01). |
| `tests/hosted-token.test.mjs` | The hosted token and lifecycle (README "The hosted token", "Ready", "Model sync", "Uninstall"): the first start's one entry and the child's pairing, restart and Reconnect, where the value may appear, the one automatic model copy of a new child, ready/stop/fatal start, a reinstall that keeps the same entry and agent, the uninstall command, the child stopping with its host. |

Every case is registered once per supported SDK (`eachSdk`). One host per SDK per file; the cases
of a file run in order and later ones build on the earlier ones' state (restarts of the same home).

## What it needs

- The installed DSH SDK (0.4.0-rc.1; `FBTEST_DSH_VERSIONS` moves their folder).
- Sources, **read only**: the installed connector (`node_modules/dsh-agent-connector`) is linked into the host
  profile; the in-tree Fishball core and its own packages (the amenities among them) are linked into the child's
  profile under the throwaway home. `DSH_CONNECTOR_REPO` (a checkout of the connector's repository) and `FISHBALL_REPO` can override these sources. If either
  source is absent, cases are registered as skipped with the reason.
- `npm` on the PATH, for `npm pack --offline` of the tests' own plugins (written into a temp folder), and `pnpm`.
  Nothing is downloaded: the registry the tests use is a loopback one that serves those plugins.

`support/child-page.mjs` calls the child's own plugin manager as its Plugins page does (DSH's remote envelope over
HTTP with the admitted cookie).

The incompatible-member cases boot once with `FISHBALL_REPO` pointing at a scratch copy of the
Fishball core (its `engines.dsh` made impossible) under the OS temp folder, removed afterwards.

## How to run

Release only. From the monorepo root:

```sh
npm run test:release -- --component=dsh-fishball-instance --only=@dsh-instance/integration-hosted-child
```

Each run gets its own HOME, TMPDIR and test-homes folder. Each case has 180 s, with a separate
20 s cleanup budget for its SDK world. Deadline failures name the
SDK, case and active stage without logging admissions or credentials. If a timed-out case needs
its shared world torn down, the remaining cases in that world report the missing prerequisite.
A full run takes minutes.

These deadlines are the one exception to the "no time limits" rule in
[writing-tests.md](<../../docs/testing/writing-tests.md>). A hosted child can hang on the DSH SDK's
credential writer lock (see below, now fixed), and each restart could spend 30 s on it; without a bound one stuck
case stalled the whole release run (`support/deadline.mjs`, 9ab17207).

## Known gaps (registered `todo`)

- `CP-R8 stopped`, `IREADY-SYSTEM operations`, `IREADY-SYSTEM publish-dispose`, `HOST-DT-01 row 7`: not observable from outside (each case says why).
- Hosted-entry restart and Reconnect regressions are tracked as BUG-2, BUG-3 and BUG-4
  ([docs/testing/bugs.md](<../../docs/testing/bugs.md>)); their dedicated cases are active.

## Ownerless credential lock (found and fixed 2026-12-01)

`CP-R8 failed` and `CP-R8 queued` used to end `failed` / `NATIVE_CHILD_EXITED`, with a zero-byte
`.credentials.yaml.lock` in the child's home and a writer-lock timeout in `child-stderr.log`.
Traces of the child (2026-12-01, `0.2.2-rc.3`) showed the cause was in the instance: every child stop
closed the lifetime pipe first, which starts DSH's graceful `appExit` in the child, and then sent
SIGTERM. DSH's launcher treats a SIGTERM during a pending shutdown as an interrupt and calls
`process.exit` at once. When that landed between the credential writer's exclusive create of the
lock and its PID record, which happens right after a child became ready, the lock was left empty.
DSH reclaims only a lock whose recorded PID is gone, so every later start waited 30 s and exited.
`0.2.1-rc.5` to `0.2.2-rc.5` behave the same; the defect was timing-dependent, not SDK-specific.

`stopOwned` (`src/native-runtime/index.js`) no longer sends SIGTERM once the pipe is closed; the
force signal remains the escalation. A child whose graceful exit overruns it can still leave an empty
lock, and DSH still cannot reclaim one. That needs an SDK change, which the fixture leaves to DSH.
The fixture still reports a settled `failed` recovery instead of polling forever, and never deletes
the lock.