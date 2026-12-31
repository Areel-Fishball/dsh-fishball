# @dsh-instance/integration-connector

The instance against the **real** `dsh-agent-connector`, as installed in `node_modules`.

## What it tests

- `tests/reinstall.test.mjs` (`REINST-INT-01`): a real host DSH (test-helpers `hostedSetup`: the connector and
  this checkout's instance linked into a throwaway home) launches a real hosted child that pairs. A session is
  handed over to the child's agent, then comes a reinstall (the instance's own `uninstall.js` with DSH down, then
  a start). The case observes, through the connector's own routes (`/api/dsh-connector/settings/state`,
  `/api/dsh-connector/ui/state`), DSH's session API and `<home>/fishball/hosted.json`, that the same entry, agent
  id, name and session stay. Two more cases: an entry the owner switched off stays off through a reinstall and
  Reconnect, and a `hosted.json` written by 1.4.0 keeps its newest entry.

- `tests/coexist.test.mjs` (`COEXIST-INT-01`): the bundle's patch and the connector's own patch, composed by DSH's
  algorithm in both orders, leave one connector row that DSH lets the owner configure.

## What it needs

- The installed connector and the Fishball sources, read only (`DSH_CONNECTOR_REPO`, a checkout of
  [the connector's repository](https://github.com/Areel-Fishball/dsh-agent-connector), and `FISHBALL_REPO` can override them). A missing source registers the cases as skipped, with the reason.
- The installed DSH SDKs (0.4.0-rc.1 and 0.4.0-rc.2; `FBTEST_DSH_VERSIONS` moves their folder).
- No network.

## Run

**Release only** — never run it during development; see [Testing](../../../TESTING.md). From the
monorepo root:

```bash
npm run test:release -- --component=dsh-fishball-instance --only=@dsh-instance/integration-connector
```

It also runs with the instance's other packages in `npm run test:release -- --component=dsh-fishball-instance`.

There is one host per SDK, and its cases run in order. Its waits have no
deadline: add `-- --test-timeout=90000` to a run by hand to bound a case.
