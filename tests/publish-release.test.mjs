import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { RELEASE, checkoutVersion, compare, distTagFor, repositoryOf, state, verify } from '../scripts/publish-release.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = fileURLToPath(new URL('../scripts/publish-release.mjs', import.meta.url));
const EXIT = Object.freeze({ ok: 0, failed: 1, pending: 2, usage: 64 });
// Set in GitHub Actions, where the script takes the repository's name from it.
delete process.env.GITHUB_REPOSITORY;
const ROOT_REPOSITORY = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).repository.url;
// The 6 release packages in publish order (owner decision 2026-12-05: the amenities umbrellas are gone,
// their members are dependencies of the host packages, so the members come before their hosts).
// dsh-agent-connector is released from its own repository.
const ORDER = Object.freeze(['fishball-shared', 'fishball-heartbeat', 'fishball-taskboard', 'fishball-core',
  'dsh-instance', 'dsh-fishball-bundle']);
// Each release package's folder, for the dependency-order check against the real manifests.
const FOLDERS = Object.freeze({
  'fishball-shared': 'dsh-fishball/packages/shared',
  'fishball-heartbeat': 'amenities/heartbeat',
  'fishball-taskboard': 'amenities/taskboard',
  'fishball-core': 'dsh-fishball/packages/core',
  'dsh-instance': 'dsh-fishball-instance/packages/dsh-instance',
  'dsh-fishball-bundle': '.',
});
const C = Object.freeze({
  tempPrefix: 'publish-release-',
  version: Object.freeze({ alpha: '1.2.0-alpha.1', plain: '1.2.0', rc: '1.2.0-rc.2', other: '1.2.1' }),
  tag: Object.freeze({ latest: 'latest', alpha: 'alpha', next: 'next' }),
  repository: ROOT_REPOSITORY.slice('git+https://'.length, -'.git'.length),
  repositoryUrl: ROOT_REPOSITORY,
  wrongRepositoryUrl: ROOT_REPOSITORY.toUpperCase(),
  movedRepository: 'another-owner/dsh-fishball',
  outsider: 'left-pad',
  stray: 'stray-1.0.0.tgz',
  tgz: '.tgz',
  manifest: 'package.json',
  packageFolder: 'package',
  fakeShasum: '0'.repeat(40),
  fakeIntegrity: 'sha512-' + Buffer.alloc(64).toString('base64'),
  staged: 'npm error 409 Conflict - previously staged version cannot be republished',
  stop: 'STOP:',
  // What state and publish say of a version that would move npm's latest back.
  older: Object.freeze(['is older than', 'raise the version']),
  raise: 'raise the version',
  onlyText: 'Only text differs',
  skip: 'skip',
  host: '127.0.0.1',
  status: Object.freeze({ ok: 200, forbidden: 403, missing: 404, broken: 500 }),
  // Small timings keep the suite fast; the visibility delays sit on either side of the wait limit.
  env: Object.freeze({ RELEASE_POLL_MS: '20', RELEASE_DEPENDENCY_WAIT_MS: '500' }),
  delay: Object.freeze({ withinWait: 150, beyondWait: 3_000 }),
  npmConfig: 'fake-npm.json',
  npmLog: 'npm-log.jsonl',
  npmScript: 'npm',
  lock: 'package-lock.json',
  rerun: 'Re-run failed jobs',
  // Any time but now, so that a tarball packed again has other bytes.
  otherTime: new Date('2026-01-01T00:00:00Z'),
  eol: '\n',
  timeoutMs: 30_000,
});
// Fixture dependency graph, shaped as the real one (hosts depend on their members): every dependency
// field kind, an outside package, and a devDependency on a later package that must not count.
const DEPS = Object.freeze({
  'fishball-heartbeat': { peerDependencies: ['fishball-shared'] },
  'fishball-taskboard': { optionalDependencies: ['fishball-shared'] },
  'fishball-core': { dependencies: ['fishball-heartbeat', 'fishball-taskboard', 'fishball-shared', C.outsider] },
  'dsh-instance': { dependencies: ['fishball-core'], devDependencies: ['dsh-fishball-bundle'] },
  'dsh-fishball-bundle': { dependencies: ['dsh-instance'] },
});
const releaseDeps = (name) => Object.entries(DEPS[name] ?? {}).filter(([field]) => field !== 'devDependencies')
  .flatMap(([, names]) => names).filter((dep) => ORDER.includes(dep)).sort();

/** The names in `order` that come after a package they depend on (by deps(name)), as "dependent → dependency". */
const orderProblems = (order, deps) => order.flatMap((name, at) => deps(name)
  .filter((dep) => order.indexOf(dep) > at).map((dep) => name + ' → ' + dep));
const realReleaseDeps = (name) => {
  const manifest = JSON.parse(readFileSync(join(REPO, FOLDERS[name], C.manifest), 'utf8'));
  return [...new Set(RELEASE.dependencyFields.flatMap((field) => Object.keys(manifest[field] ?? {})))].filter((dep) => ORDER.includes(dep));
};

function scratch(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), C.tempPrefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Writes files, given as { path: content }, below root; an undefined content writes none. */
function put(root, files) {
  for (const [path, content] of Object.entries(files).filter(([, content]) => content !== undefined)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

const json = (value) => JSON.stringify(value) + C.eol;
const tarballName = (name, version) => name + '-' + version + C.tgz;
const asRanges = (names, version) => Object.fromEntries(names.map((dep) => [dep, version]));

function manifestOf(name, version) {
  const fields = Object.fromEntries(Object.entries(DEPS[name] ?? {}).map(([field, names]) => [field, asRanges(names, version)]));
  return { name, version, license: 'MIT', repository: { type: 'git', url: C.repositoryUrl }, ...fields };
}

/** Packs manifest, and files as { path: content }, as npm pack would (package/ in a gzip tar) into dir/file; mtime is the manifest's. */
function packInto(t, dir, file, manifest, { files = {}, mtime } = {}) {
  const stage = scratch(t);
  put(join(stage, C.packageFolder), { [C.manifest]: json(manifest), ...files });
  if (mtime) utimesSync(join(stage, C.packageFolder, C.manifest), mtime, mtime);
  execFileSync('tar', ['-czf', join(dir, file), '-C', stage, C.packageFolder], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
}

/** A release folder; patch(name) gives manifest overrides, files(name) more files, omit/extra change the tarball set. */
function releaseDir(t, { version = C.version.alpha, patch = () => ({}), files = () => ({}), mtime, omit = [], extra = {} } = {}) {
  const dir = scratch(t);
  for (const name of ORDER.filter((name) => !omit.includes(name))) {
    packInto(t, dir, tarballName(name, version), { ...manifestOf(name, version), ...patch(name) }, { files: files(name), mtime });
  }
  for (const [file, manifest] of Object.entries(extra)) packInto(t, dir, file, manifest);
  return dir;
}

function digestsOf(file) {
  const bytes = readFileSync(file);
  return { shasum: createHash('sha1').update(bytes).digest('hex'),
    integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64') };
}

// ---- the release set and its order ---------------------------------------------------------

test('RELEASE.order is the 6 release packages in publish order', () => {
  assert.deepEqual(RELEASE.order, ORDER);
});

test('the real manifests: each release package is published after every release package it depends on', () => {
  assert.deepEqual(realReleaseDeps('dsh-fishball-bundle').sort(), ['dsh-instance'], 'fixture: the bundle\'s release dependencies');
  assert.deepEqual(orderProblems(RELEASE.order, realReleaseDeps), []);
});

test('the fixture graph keeps dependencies before dependents too', () => {
  assert.deepEqual(orderProblems(ORDER, releaseDeps), []);
});

// ---- distTagFor: equivalence partitions and boundaries --------------------------------------

const DIST_TAGS = [
  [C.version.plain, C.tag.latest], ['1.2.0-alpha', C.tag.alpha], [C.version.rc, C.tag.next],
  // The first identifier must be exactly alpha.
  ['1.2.0-alphabet.1', C.tag.next], ['1.2.0-pre.alpha', C.tag.next],
];
for (const [version, tag] of DIST_TAGS) {
  test('distTagFor(' + JSON.stringify(version) + ') is ' + tag, () => assert.equal(distTagFor(version), tag));
}
for (const version of ['v1.0.0', '1.0', '1.0.0-', '1.0.0-alpha.1+build']) {
  test('distTagFor(' + JSON.stringify(version) + ') throws', () => assert.throws(() => distTagFor(version)));
}

// ---- repositoryOf ---------------------------------------------------------------------------

const REPOSITORIES = [
  ['git+ssh://git@ url', { repository: { url: 'git+ssh://git@' + C.repository + '.git' } }, C.repository],
  ['string repository', { repository: 'https://' + C.repository + '.git' }, C.repository],
  ['case preserved', { repository: { url: 'git+https://github.com/areel-Fishball/DSH-Fishball.git' } }, 'github.com/areel-Fishball/DSH-Fishball'],
  ['missing repository', {}, undefined],
];
for (const [name, manifest, expected] of REPOSITORIES) {
  test('repositoryOf: ' + name, () => assert.equal(repositoryOf(manifest), expected));
}

// ---- verify (imported) ----------------------------------------------------------------------

test('verify: a valid folder gives the tag and the packages in order with digests and release dependencies', (t) => {
  const dir = releaseDir(t);
  const { tag, packages } = verify(dir, C.version.alpha);
  assert.equal(tag, C.tag.alpha);
  assert.deepEqual(packages.map(({ name }) => name), ORDER);
  for (const pkg of packages) {
    const { shasum, integrity } = digestsOf(join(dir, tarballName(pkg.name, C.version.alpha)));
    assert.equal(pkg.shasum, shasum, pkg.name);
    assert.equal(pkg.integrity, integrity, pkg.name);
    assert.deepEqual([...pkg.dependsOn].sort(), releaseDeps(pkg.name), pkg.name);
  }
});

const TARGET = 'fishball-core';
const only = (fields) => (name) => (name === TARGET ? fields : {});
test('verify: reports tarball-set and manifest problems together', (t) => {
  const [privateOne, versionOne, missingOne, nameOne, provenanceOne, noRepoOne] = ORDER;
  const patches = {
    [privateOne]: { private: true },
    [versionOne]: { version: C.version.other },
    [nameOne]: { name: C.outsider },
    [provenanceOne]: { repository: { url: C.wrongRepositoryUrl } },
    [noRepoOne]: { repository: undefined },
  };
  const dir = releaseDir(t, {
    omit: [missingOne],
    extra: { [C.stray]: manifestOf(C.outsider, C.version.alpha) },
    patch: (name) => patches[name],
  });
  assert.throws(() => verify(dir, C.version.alpha), (error) => {
    const expected = [
      'missing ' + tarballName(missingOne, C.version.alpha), 'unexpected ' + C.stray,
      privateOne + ' is private', versionOne + ' is version ' + C.version.other,
      tarballName(nameOne, C.version.alpha) + ' holds ' + C.outsider,
      ...[provenanceOne, noRepoOne].map((name) => name + ' repository.url does not name ' + C.repository),
    ];
    for (const diagnostic of expected) assert.ok(error.message.includes(diagnostic), error.message);
    return true;
  });
});

// ---- the CLI against a fake registry and a fake npm -----------------------------------------

/** A fake registry: GET serves stored files and entries (404 otherwise or before visibleAt), PUT stores {dist, delayMs}. */
async function fakeRegistry(t) {
  const files = new Map();
  const entries = new Map();
  const failures = new Map();
  const server = createServer(async (request, response) => {
    const key = decodeURIComponent(new URL(request.url, 'http://' + C.host).pathname.slice(1));
    const send = (status, body) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(body)); };
    if (request.method === 'PUT') {
      let body = '';
      for await (const chunk of request) body += chunk;
      const { dist, delayMs = 0 } = JSON.parse(body);
      entries.set(key, { dist, visibleAt: Date.now() + delayMs });
      return send(C.status.ok, {});
    }
    if (failures.has(key)) return send(failures.get(key), {});
    if (files.has(key)) return response.end(files.get(key));
    const entry = entries.get(key);
    if (!entry || entry.visibleAt > Date.now()) return send(C.status.missing, {});
    const [name, version] = key.split('/');
    return send(C.status.ok, { name, version, dist: entry.dist });
  });
  await new Promise((resolve) => server.listen(0, C.host, resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = 'http://' + C.host + ':' + server.address().port;
  const key = (name, version) => name + '/' + version;
  const tagsKey = (name) => '-/package/' + name + '/dist-tags';
  return {
    url,
    /** Offers a file for download and gives its address. */
    offer: (file) => { const path = 'files/' + files.size + C.tgz; files.set(path, readFileSync(file)); return url + '/' + path; },
    // Without tags the package is one that npm does not know.
    tags: (name, tags) => files.set(tagsKey(name), json(tags)),
    failTags: (name, status) => failures.set(tagsKey(name), status),
    live: (name, version, dist) => entries.set(key(name, version), { dist, visibleAt: 0 }),
    fail: (name, version, status) => failures.set(key(name, version), status),
    has: (name, version) => entries.has(key(name, version)),
  };
}

// The fake npm reads its behaviour from a JSON file beside it, so it does not depend on the script forwarding env.
const fakeNpmSource = (config, log) => [
  '#!/usr/bin/env node',
  "import { appendFileSync, readFileSync } from 'node:fs';",
  "import { createHash } from 'node:crypto';",
  "import { execFileSync } from 'node:child_process';",
  'const args = process.argv.slice(2);',
  'appendFileSync(' + JSON.stringify(log) + ', JSON.stringify(args) + "\\n");',
  'const config = JSON.parse(readFileSync(' + JSON.stringify(config) + ', "utf8"));',
  'const file = args[1];',
  "const registry = args[args.indexOf('--registry') + 1];",
  "const { name, version } = JSON.parse(execFileSync('tar', ['-xzOf', file, 'package/package.json'], { encoding: 'utf8' }));",
  "if ((config.fail ?? []).includes(name)) { console.error('npm error 500 boom'); process.exit(1); }",
  'if ((config.staged ?? []).includes(name)) { console.error(config.stagedMessage); process.exit(1); }',
  'const bytes = readFileSync(file);',
  "let dist = { shasum: createHash('sha1').update(bytes).digest('hex'), integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64') };",
  'if ((config.wrong ?? []).includes(name)) dist = { shasum: config.fakeShasum };',
  "const response = await fetch(registry.replace(/\\/$/, '') + '/' + encodeURIComponent(name) + '/' + version, { method: 'PUT',",
  '  body: JSON.stringify({ dist, delayMs: (config.delayMs ?? {})[name] ?? 0 }) });',
  'process.exit(response.ok ? 0 : 1);',
].join(C.eol) + C.eol;

function fakeNpm(t, behaviour = {}) {
  const dir = scratch(t);
  const [config, log, script] = [C.npmConfig, C.npmLog, C.npmScript].map((file) => join(dir, file));
  const configure = (next) => writeFileSync(config, json({ stagedMessage: C.staged, fakeShasum: C.fakeShasum, ...next }));
  configure(behaviour);
  writeFileSync(script, fakeNpmSource(config, log));
  chmodSync(script, 0o755);
  const calls = () => (existsSync(log) ? readFileSync(log, 'utf8').split(C.eol).filter(Boolean).map((line) => JSON.parse(line)) : []);
  return { script, configure, calls };
}

function runCli(args, more = {}) {
  const { NODE_TEST_CONTEXT, GITHUB_OUTPUT, RELEASE_REGISTRY, ...own } = process.env;
  const env = { ...own, ...C.env, ...more };
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], { cwd: REPO, env });
    const out = { stdout: '', stderr: '' };
    child.stdout.on('data', (chunk) => { out.stdout += chunk; });
    child.stderr.on('data', (chunk) => { out.stderr += chunk; });
    const timer = setTimeout(() => child.kill(), C.timeoutMs);
    child.on('error', reject);
    child.on('close', (status, signal) => {
      clearTimeout(timer);
      resolve({ status, signal, ...out, output: out.stderr + out.stdout });
    });
  });
}

/** A complete publish setup: fixture folder, registry and npm; publish() runs the CLI once. */
async function setup(t, { version = C.version.alpha, npm: behaviour, fixture } = {}) {
  const dir = releaseDir(t, { version, ...fixture });
  const registry = await fakeRegistry(t);
  const npm = fakeNpm(t, behaviour);
  const tgz = (name) => join(dir, tarballName(name, version));
  return {
    version, registry, npm, tgz,
    publish: (from = dir) => runCli(['publish', '--dir', from, '--version', version, '--registry', registry.url, '--npm', npm.script]),
    // Package names npm was asked to publish, in call order, from the given call index.
    published: (from = 0) => npm.calls().slice(from).map((args) => ORDER.find((name) => args[1] === tgz(name)) ?? args[1]),
  };
}

function assertExit(result, code) {
  assert.equal(result.signal, null, result.output);
  assert.equal(result.status, code, result.output);
}

/** Stopped, with all of `expected` in the message after STOP. */
function assertStopped(result, expected = []) {
  assertExit(result, EXIT.failed);
  assert.ok(result.stderr.includes(C.stop), result.output);
  const message = result.stderr.slice(result.stderr.indexOf(C.stop));
  for (const text of expected) assert.ok(message.includes(text), text + ' is missing in: ' + result.output);
}

async function assertUsage(args) {
  const result = await runCli(args);
  assertExit(result, EXIT.usage);
  assert.match(result.stderr, /^Usage:/, result.output);
}

test('CLI: an unknown command prints usage on stderr and exits 64', async () => {
  await assertUsage(['deploy', '--dir', '.', '--version', C.version.alpha]);
});

test('CLI: verify requires both --dir and --version', async () => {
  await assertUsage(['verify', '--version', C.version.alpha]);
  await assertUsage(['verify', '--dir', '.']);
});

test('CLI: --dir without a value prints usage on stderr and exits 64', async () => {
  await assertUsage(['verify', '--version', C.version.alpha, '--dir']);
});

test('CLI verify: exit 0 for a valid folder, 1 with STOP naming the problems otherwise', async (t) => {
  assertExit(await runCli(['verify', '--dir', releaseDir(t), '--version', C.version.alpha]), EXIT.ok);
  const bad = releaseDir(t, { omit: [ORDER[0]], patch: only({ private: true }) });
  const result = await runCli(['verify', '--dir', bad, '--version', C.version.alpha]);
  assertExit(result, EXIT.failed);
  for (const expected of [C.stop, ORDER[0], TARGET]) assert.ok(result.stderr.includes(expected), result.output);
});

test('CLI verify: in GitHub Actions the manifests have to name the repository that runs', async (t) => {
  const args = (dir) => ['verify', '--dir', dir, '--version', C.version.alpha];
  const moved = { GITHUB_REPOSITORY: C.movedRepository };
  const url = 'git+https://github.com/' + C.movedRepository + '.git';
  const result = await runCli(args(releaseDir(t)), moved);
  assertExit(result, EXIT.failed);
  assert.ok(result.stderr.includes('repository.url does not name github.com/' + C.movedRepository), result.output);
  assertExit(await runCli(args(releaseDir(t, { patch: () => ({ repository: { type: 'git', url } }) })), moved), EXIT.ok);
});

test('publish: an invalid folder exits 1 without calling npm', async (t) => {
  const s = await setup(t, { fixture: { patch: only({ private: true }) } });
  assertExit(await s.publish(), EXIT.failed);
  assert.deepEqual(s.npm.calls(), []);
});

test('publish: exact ordered npm commands; replay of the same release is a no-op', async (t) => {
  const s = await setup(t);
  assertExit(await s.publish(), EXIT.ok);
  assert.deepEqual(s.npm.calls(), ORDER.map((name) => [
    'publish', s.tgz(name), '--tag', C.tag.alpha, '--access', 'public', '--registry', s.registry.url, '--ignore-scripts',
  ]));

  const before = s.npm.calls().length;
  const again = await s.publish();
  assertExit(again, EXIT.ok);
  assert.equal(s.npm.calls().length, before);
  assert.ok(again.output.includes(C.skip), again.output);
});

// Decision table for a version already live: shasum × integrity.
const LIVE_MISMATCH = [
  { name: 'a different shasum', dist: (d) => ({ ...d, shasum: C.fakeShasum }) },
  { name: 'the same shasum but a different integrity', dist: (d) => ({ ...d, integrity: C.fakeIntegrity }) },
  { name: 'a different shasum and no integrity', dist: () => ({ shasum: C.fakeShasum }) },
];
for (const { name, dist } of LIVE_MISMATCH) {
  test('publish: a version live with ' + name + ' fails and publishes nothing from there on', async (t) => {
    const s = await setup(t);
    s.registry.live(TARGET, s.version, dist(digestsOf(s.tgz(TARGET))));
    assertExit(await s.publish(), EXIT.failed);
    assert.deepEqual(s.published(), ORDER.slice(0, ORDER.indexOf(TARGET)));
  });
}

test('publish: a version live with the same shasum and no integrity is skipped', async (t) => {
  const s = await setup(t);
  s.registry.live(TARGET, s.version, { shasum: digestsOf(s.tgz(TARGET)).shasum });
  assertExit(await s.publish(), EXIT.ok);
  assert.deepEqual(s.published(), ORDER.filter((name) => name !== TARGET));
});

test('publish: a non-404 registry error fails without publishing that package', async (t) => {
  const s = await setup(t);
  s.registry.fail(TARGET, s.version, C.status.broken);
  assertExit(await s.publish(), EXIT.failed);
  assert.ok(!s.published().includes(TARGET));
});

test('publish: a failing npm publish exits 1', async (t) => {
  const s = await setup(t, { npm: { fail: [TARGET] } });
  assertExit(await s.publish(), EXIT.failed);
  assert.ok(s.published().includes(TARGET));
  assert.ok(!s.registry.has(TARGET, s.version));
});

// Dependency waits: the visibility delay inside and beyond RELEASE_DEPENDENCY_WAIT_MS.
test('publish: waits for a dependency that becomes visible within the wait limit', async (t) => {
  const s = await setup(t, { npm: { delayMs: { 'fishball-shared': C.delay.withinWait } } });
  assertExit(await s.publish(), EXIT.ok);
  assert.deepEqual(s.published(), ORDER);
});

test('publish: a dependency not visible within the wait limit fails before its dependent is published', async (t) => {
  const s = await setup(t, { npm: { delayMs: { 'fishball-shared': C.delay.beyondWait } } });
  assertExit(await s.publish(), EXIT.failed);
  assert.ok(s.published().includes('fishball-shared'));
  assert.ok(!s.published().includes('fishball-core'), s.published().join(' '));
});

test('publish: a dependency that goes live with different bytes fails before its dependent is published', async (t) => {
  const s = await setup(t, { npm: { wrong: ['fishball-shared'] } });
  assertExit(await s.publish(), EXIT.failed);
  assert.ok(!s.published().includes('fishball-core'));
});

test('state: staged → pending with its dependents held (exit 2) → a later run publishes them all (exit 0)', async (t) => {
  // The heartbeat's dependent is core, whose dependent is the instance, whose dependent is the bundle: all are held.
  const [stagedOne, ...heldOnes] = ['fishball-heartbeat', 'fishball-core', 'dsh-instance', 'dsh-fishball-bundle'];
  const s = await setup(t, { npm: { staged: [stagedOne] } });
  assertExit(await s.publish(), EXIT.pending);
  const firstRun = s.published();
  assert.ok(firstRun.includes(stagedOne));
  assert.deepEqual(firstRun.filter((name) => name !== stagedOne), ORDER.filter((name) => ![stagedOne, ...heldOnes].includes(name)),
    'the run continues past the pending package and holds only its dependents');

  s.npm.configure({});
  const before = s.npm.calls().length;
  assertExit(await s.publish(), EXIT.ok);
  assert.deepEqual(s.published(before), [stagedOne, ...heldOnes]);
});

test('publish: a staged package without dependents still ends with exit 2', async (t) => {
  const s = await setup(t, { npm: { staged: [ORDER.at(-1)] } });
  assertExit(await s.publish(), EXIT.pending);
  assert.deepEqual(s.published(), ORDER);
});

// What npm shows of the last package, which nothing depends on: within the wait × beyond it × other bytes.
const LAST = ORDER.at(-1);
const LAST_SHOWN = [
  ['is visible within the wait limit', { delayMs: { [LAST]: C.delay.withinWait } }, EXIT.ok],
  ['is not visible within the wait limit', { delayMs: { [LAST]: C.delay.beyondWait } }, EXIT.failed],
  ['goes live with different bytes', { wrong: [LAST] }, EXIT.failed],
];
for (const [name, npm, code] of LAST_SHOWN) {
  test('publish: exits ' + code + ' when the last package ' + name, async (t) => {
    const s = await setup(t, { npm });
    assertExit(await s.publish(), code);
    assert.deepEqual(s.published(), ORDER);
  });
}

test('state: half published → the same tarballs publish only what is missing (exit 0)', async (t) => {
  const s = await setup(t, { npm: { fail: [TARGET] } });
  assertExit(await s.publish(), EXIT.failed);
  s.npm.configure({});
  const before = s.npm.calls().length;
  assertExit(await s.publish(), EXIT.ok);
  assert.deepEqual(s.published(before), ORDER.slice(ORDER.indexOf(TARGET)));
});

test('state: half published → tarballs packed again publish nothing (exit 1) and the message says which jobs to run again', async (t) => {
  const s = await setup(t, { npm: { fail: [TARGET] } });
  assertExit(await s.publish(), EXIT.failed);
  s.npm.configure({});
  const before = s.npm.calls().length;
  const again = await s.publish(releaseDir(t, { version: s.version, mtime: C.otherTime }));
  assertExit(again, EXIT.failed);
  assert.equal(s.npm.calls().length, before);
  assert.ok(again.stderr.includes(C.rerun), again.output);
});

// What is live × whose latest is where: a failed run of 1.2.0 that is run again. An undefined `published` is a stop.
const HALF = ORDER.filter((name, at) => at % 2 === 1);
const REST = ORDER.filter((name) => !HALF.includes(name));
const [OLD, SAME, AHEAD] = ['1.1.10', C.version.plain, C.version.other];
for (const [name, live, latest, published] of [
  ['none is live, latest is lower or equal', [], (pkg) => (HALF.includes(pkg) ? OLD : SAME), ORDER],
  ['none is live, latest is a patch ahead for the last package only', [], (pkg) => (pkg === LAST ? AHEAD : SAME)],
  ['half is live, latest is ahead for all', HALF, () => AHEAD],
  ['half is live, latest is ahead for that half only', HALF, (pkg) => (HALF.includes(pkg) ? AHEAD : SAME), REST],
  ['all are live, latest is ahead for all', ORDER, () => AHEAD, []],
]) {
  test('publish: ' + name + ' → ' + (published ? 'publishes ' + published.length : 'stops before npm is called'), async (t) => {
    const s = await setup(t, { version: C.version.plain });
    for (const pkg of live) s.registry.live(pkg, s.version, digestsOf(s.tgz(pkg)));
    for (const pkg of ORDER) s.registry.tags(pkg, { latest: latest(pkg) });
    const result = await s.publish();
    if (published) assertExit(result, EXIT.ok);
    else assertStopped(result, [...C.older, ...live]);
    assert.deepEqual(s.published(), published ?? []);
  });
}

test('publish: dist-tags that cannot be read stop it before npm is called', async (t) => {
  const s = await setup(t);
  s.registry.failTags(LAST, C.status.broken);
  assertStopped(await s.publish());
  assert.deepEqual(s.npm.calls(), []);
});

test('RELEASE_REGISTRY is the default registry, and --registry wins over it', async (t) => {
  const [used, broken] = [await fakeRegistry(t), await fakeRegistry(t)];
  broken.fail(ORDER[0], C.version.alpha, C.status.broken);
  const npm = fakeNpm(t);
  const args = ['publish', '--dir', releaseDir(t), '--version', C.version.alpha, '--npm', npm.script];
  assertExit(await runCli(args, { RELEASE_REGISTRY: used.url }), EXIT.ok);
  assert.deepEqual(npm.calls().map((call) => call[call.indexOf('--registry') + 1]), ORDER.map(() => used.url));
  assertExit(await runCli([...args, '--registry', used.url], { RELEASE_REGISTRY: broken.url }), EXIT.ok);
  assertExit(await runCli([...args, '--registry', broken.url], { RELEASE_REGISTRY: used.url }), EXIT.failed);
});

// ---- checkoutVersion --------------------------------------------------------------------------

/**
 * A checkout with the workspace forms of this repository (a folder, a star, a prefix with a star), private packages
 * outside the release, a manifest outside the workspaces and installed packages. change(manifests, locked) edits both by folder.
 */
function checkout(t, version, change = () => {}) {
  const root = scratch(t);
  const manifests = {
    '': { name: 'whole', version, workspaces: ['tools', 'packages/*', 'more/integration-*'] },
    tools: { name: 'tools', version },
    'packages/one': { name: 'one', version },
    'packages/zero': { name: 'zero', version: '0.0.0', private: true },
    'more/integration-two': { name: 'integration-two', version },
    'more/integration-none': { name: 'integration-none', private: true },
    'more/outside': { name: 'outside', version: '0.0.1' },
  };
  const { 'more/outside': _, ...locked } = structuredClone(manifests);
  Object.assign(locked, {
    'node_modules/one': { resolved: 'packages/one', link: true },
    ['node_modules/' + C.outsider]: { version: '1.3.0' },
    ['packages/one/node_modules/' + C.outsider]: { version: '1.2.9' },
  });
  change(manifests, locked);
  put(root, Object.fromEntries(Object.entries(manifests).map(([folder, manifest]) => [join(folder, C.manifest), json(manifest)])));
  put(root, { [C.lock]: json({ name: 'whole', version: locked[''].version, lockfileVersion: 3, packages: locked }) });
  return root;
}

const CHECKOUT = JSON.parse(readFileSync(join(REPO, C.manifest), 'utf8')).version;
test('checkoutVersion: this repository carries one version', () => {
  assert.equal(checkoutVersion(REPO), CHECKOUT);
});

for (const version of [C.version.plain, C.version.alpha]) {
  test('checkoutVersion: ' + version + ' everywhere; 0.0.0, no version, installed packages and other manifests do not count', (t) => {
    assert.equal(checkoutVersion(checkout(t, version)), version);
  });
}

test('checkoutVersion: names every manifest and every lock entry with another version', (t) => {
  // [manifest, lock entry] by folder; a prerelease of the version is another version.
  const other = { tools: ['1.1.1', '1.1.2'], 'packages/one': [C.version.alpha, '1.1.4'], 'more/integration-two': ['1.1.5', '1.1.6'] };
  const root = checkout(t, C.version.plain, (manifests, locked) => {
    for (const [folder, [manifest, entry]] of Object.entries(other)) [manifests[folder].version, locked[folder].version] = [manifest, entry];
    locked[''].version = '1.1.7';
  });
  assert.throws(() => checkoutVersion(root), (error) => {
    for (const expected of ['tools', 'one', 'integration-two', C.lock, ...Object.values(other).flat(), '1.1.7']) {
      assert.ok(error.message.includes(expected), expected + ' is missing in: ' + error.message);
    }
    return true;
  });
});

for (const [name, change] of [
  ['manifest', (manifests) => { manifests['packages/one'].version = C.version.other; }],
  ['lock entry', (manifests, locked) => { locked['packages/one'].version = C.version.other; }],
  ['lock entry of the root', (manifests, locked) => { locked[''].version = C.version.other; }],
]) {
  test('checkoutVersion: one ' + name + ' with another version is enough to throw', (t) => {
    assert.throws(() => checkoutVersion(checkout(t, C.version.plain, change)), (error) => error.message.includes(C.version.other));
  });
}

for (const version of ['v1.2.0', '1.2', '1.2.0-', '1.2.0+build', undefined]) {
  test('checkoutVersion: ' + version + ' is not plain semver and throws', (t) => {
    assert.throws(() => checkoutVersion(checkout(t, version)));
  });
}

// ---- state ------------------------------------------------------------------------------------

/** A registry that has the given release packages at a version. */
async function registryWith(t, names, version) {
  const registry = await fakeRegistry(t);
  for (const name of names) registry.live(name, version, { shasum: C.fakeShasum });
  return registry;
}

for (const [name, version, tag, live, missing] of [
  ['none is live', C.version.alpha, C.tag.alpha, [], ORDER],
  ['some are live', C.version.rc, C.tag.next, HALF, REST],
  ['all are live', C.version.plain, C.tag.latest, ORDER, []],
]) {
  test('state: ' + name + ', in publish order', async (t) => {
    const registry = await registryWith(t, live, version);
    assert.deepEqual(await state({ root: checkout(t, version), registry: registry.url }), { version, tag, live, missing });
  });
}

// The latest version on npm of a package that is missing at the checkout's version. major.minor.patch counts, as numbers.
const LATEST = [
  ['1.10.0', '1.9.0', true], ['1.9.0', '1.10.0', false], ['2.0.0', '1.99.99', true], ['1.99.99', '2.0.0', false],
  ['1.5.10', '1.5.9', true], ['1.5.9', '1.5.10', false], ['1.5.0', '1.5.0', true],
  ['1.6.0-alpha.1', '1.5.0', true], ['1.6.0-alpha.1', '1.6.0', true], ['1.6.0-alpha.1', '1.6.1', false], ['1.5.0', '1.6.0-alpha.1', false],
];
for (const [version, latest, allowed] of LATEST) {
  test('state: ' + version + ' is ' + (allowed ? 'fine' : 'refused') + ' while the latest on npm is ' + latest, async (t) => {
    const registry = await registryWith(t, HALF, version);
    registry.tags(REST.at(-1), { latest });
    const asked = state({ root: checkout(t, version), registry: registry.url });
    if (allowed) assert.deepEqual((await asked).missing, REST);
    else await assert.rejects(asked);
  });
}

test('state: only the latest tag counts, and only of a package that is missing', async (t) => {
  const registry = await registryWith(t, HALF, C.version.plain);
  registry.tags(HALF[0], { latest: '9.0.0' });
  registry.tags(REST[0], { latest: C.version.plain, next: '9.0.0-rc.1' });
  assert.deepEqual((await state({ root: checkout(t, C.version.plain), registry: registry.url })).live, HALF);
});

for (const status of [C.status.forbidden, C.status.broken]) {
  test('state: a registry answer of ' + status + ' fails, for a version and for the dist-tags', async (t) => {
    const root = checkout(t, C.version.plain);
    const [version, tags] = [await fakeRegistry(t), await fakeRegistry(t)];
    version.fail(TARGET, C.version.plain, status);
    tags.failTags(TARGET, status);
    await assert.rejects(state({ root, registry: version.url }));
    await assert.rejects(state({ root, registry: tags.url }));
  });
}

/** Runs the CLI's state with a GITHUB_OUTPUT that has a line already; written is what it adds. */
async function runState(t, registry) {
  const file = join(scratch(t), 'output');
  writeFileSync(file, 'before=1' + C.eol);
  const result = await runCli(['state', '--registry', registry.url], { GITHUB_OUTPUT: file });
  const [first, ...written] = readFileSync(file, 'utf8').split(C.eol).filter(Boolean);
  assert.equal(first, 'before=1');
  return { ...result, written };
}

for (const [live, says, publish] of [[ORDER, ['already on npm'], false], [[], ['not on npm yet'], true], [HALF, ['half published', ...REST], true]]) {
  test('CLI state: one line says ' + says[0] + ', and GITHUB_OUTPUT gets publish=' + publish, async (t) => {
    const result = await runState(t, await registryWith(t, live, CHECKOUT));
    assertExit(result, EXIT.ok);
    assert.match(result.stdout, /^[^\n]+\n$/);
    for (const expected of says) assert.ok(result.stdout.includes(expected), result.output);
    assert.deepEqual(result.written.sort(), ['publish=' + publish, 'version=' + CHECKOUT]);
  });
}

test('CLI state: a newer latest and a broken registry stop it, and GITHUB_OUTPUT gets nothing', async (t) => {
  const [newer, broken] = [await fakeRegistry(t), await fakeRegistry(t)];
  const [major, ...rest] = CHECKOUT.split(/[.-]/).slice(0, 3).map(Number);
  newer.tags(TARGET, { latest: [major + 1, ...rest].join('.') });
  broken.fail(LAST, CHECKOUT, C.status.broken);
  for (const [registry, says] of [[newer, C.older], [broken, []]]) {
    const result = await runState(t, registry);
    assertStopped(result, says);
    assert.deepEqual(result.written, []);
  }
});

test('CLI state: works without GITHUB_OUTPUT; --dir and --version are usage errors', async (t) => {
  const registry = await registryWith(t, ORDER, CHECKOUT);
  assertExit(await runCli(['state'], { RELEASE_REGISTRY: registry.url }), EXIT.ok);
  await assertUsage(['state', '--registry', registry.url, '--dir', '.']);
  await assertUsage(['state', '--registry', registry.url, '--version', CHECKOUT]);
});

// ---- compare ----------------------------------------------------------------------------------

const LONG = 'assets/' + 'long-'.repeat(24) + 'name with spaces.js';
const ON_NPM = Object.freeze({
  'index.js': 'export default 1', 'lib/old.js': '', [LONG]: '1', 'icon.png': Buffer.from([0xff]), 'README.md': 'one', LICENSE: '',
  'old/package.json': '{}', 'node_modules/dep/index.js': '1', 'lib/node_modules/dep/index.js': '1',
});
/** A registry with TARGET as it has these files, and a release folder with TARGET packed again: those files with the changes. */
async function packedAgain(t, changes = {}, files = ON_NPM) {
  const version = C.version.plain;
  const registry = await fakeRegistry(t);
  const before = join(releaseDir(t, { version, files: only(files) }), tarballName(TARGET, version));
  registry.live(TARGET, version, { ...digestsOf(before), tarball: registry.offer(before) });
  return { version, registry: registry.url, dir: releaseDir(t, { version, files: only({ ...files, ...changes }), mtime: C.otherTime }) };
}
/** What compare gives, sorted, and what it should give for these files of TARGET. */
const found = async (args) => { const { code, text, ...rest } = await compare(args); return { code: code.toSorted(), text: text.toSorted(), ...rest }; };
const listed = (code, text) => ({ code: code.map((file) => TARGET + ': ' + file).sort(), text: text.map((file) => TARGET + ': ' + file).sort() });

const rootManifest = (change) => ({ [C.manifest]: json({ ...manifestOf(TARGET, C.version.plain), ...change }) });
for (const [name, changes, code, text] of [
  ['only its times', {}, [], []],
  ['a changed file', { 'index.js': 'export default 2' }, ['index.js'], []],
  ['a changed manifest', rootManifest({ type: 'module' }), [C.manifest], []],
  ['only text in the manifest', rootManifest({ description: 'new' }), [], [C.manifest]],
  ['manifests that are new or gone', { 'new/package.json': '{}', 'old/package.json': undefined }, ['new/package.json', 'old/package.json'], []],
  ['a changed binary file', { 'icon.png': Buffer.from([0xfe]) }, ['icon.png'], []],
  ['a changed file with a long name', { [LONG]: '2' }, [LONG], []],
  ['new files, though empty', { 'lib/new.js': '', 'lib/README.md': '' }, ['lib/new.js'], ['lib/README.md']],
  ['files that are gone, though empty', { 'lib/old.js': undefined, LICENSE: undefined }, ['lib/old.js'], ['LICENSE']],
  ['node_modules changed, new and gone', { 'node_modules/dep/index.js': '2', 'node_modules/new/index.js': '', 'node_modules/new/README.md': '',
    'node_modules/new/package.json': '{}', 'lib/node_modules/dep/index.js': undefined }, [], []],
  ['files whose names only resemble that', { 'node_modules.js': '', 'lib/my_node_modules/a.js': '' }, ['lib/my_node_modules/a.js', 'node_modules.js'], []],
]) {
  test('compare: ' + name + ' → ' + code.length + ' code, ' + text.length + ' text', async (t) => {
    assert.deepEqual(await found(await packedAgain(t, changes)), listed(code, text));
  });
}

const TEXT_FILES = ['README.md', 'README.zh-CN.md', 'README.a.b.txt', 'LICENSE', 'LICENCE', 'LICENSE.md', 'LICENCE.txt', 'LICENSE.MIT.txt', 'LICENSES.txt',
  'LICENSES.md', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.txt', 'docs/README.md', 'lib/deep/LICENSE'];
const CODE_FILES = ['SKILL.md', 'docs.md', 'docs/guide.txt', 'README', 'LICENSES', 'THIRD_PARTY_NOTICES', 'LICENSE.js', 'LICENSE.md.js', 'README.mdx', 'READMES.md',
  'README-old.md', 'OLD_README.md', 'NOTICES.md', 'readme-loader.js', 'notices.js', 'folder/README.md/index.js', 'folder/LICENSE/index.js'];
const filled = (content) => Object.fromEntries([...TEXT_FILES, ...CODE_FILES].map((file) => [file, content]));
for (const [name, before, after] of [['changed', '1', '2'], ['new', undefined, '1'], ['gone', '1', undefined]]) {
  test('compare: files that are ' + name + ' are text or code by their names', async (t) => {
    assert.deepEqual(await found(await packedAgain(t, filled(after), filled(before))), listed(CODE_FILES, TEXT_FILES));
  });
}

// Manifests that are on both sides, as { what changes: [before, after] }. What is in one field only is changed, new and gone.
const inField = (field, one = { a: '1' }, two = { a: '2' }) => Object.entries({ changed: [one, two], new: [undefined, one], gone: [one, undefined] })
  .map(([how, sides]) => [field + ' ' + how, sides.map((value) => ({ [field]: value }))]);
const TEXT_MANIFESTS = Object.fromEntries([
  ...['//', '//build', 'description', 'keywords', 'author', 'contributors', 'license', 'repository', 'homepage', 'bugs', 'funding',
    'devDependencies', 'workspaces', 'scripts'].flatMap((field) => inField(field)),
  ['a script beside install', [{ scripts: { install: '1', test: '1' } }, { scripts: { install: '1', test: '2' } }]],
  ['scripts like install', [{ scripts: { prepare: '1' } }, { scripts: { prepare: '2', 'postinstall:web': '1' } }]],
  ['the order', [{ main: '1', type: '1' }, { type: '1', main: '1' }]],
  ['the order and text', [{ main: '1', type: '1', license: '1' }, { license: '2', type: '1', main: '1' }]],
]);
const CODE_MANIFESTS = Object.fromEntries([
  ...['name', 'version', 'private', 'type', 'main', 'exports', 'bin', 'files', 'engines', 'os', 'dependencies', 'peerDependencies', 'optionalDependencies',
    'bundleDependencies', 'unknown', '/', 'Description'].flatMap((field) => inField(field)),
  ...['preinstall', 'install', 'postinstall'].flatMap((script) => inField('scripts', { [script]: '1', test: '1' }, { [script]: '2', test: '1' })
    .map(([how, sides]) => [script + ' in ' + how, sides])),
  ['postinstall beside a script', [{ scripts: { test: '1' } }, { scripts: { test: '1', postinstall: '1' } }]],
  ['text and code', [{ description: '1', main: '1' }, { description: '2', main: '2' }]],
  // Node takes the first condition that fits.
  ['the order of conditions', [{ exports: { import: '1', default: '2' } }, { exports: { default: '2', import: '1' } }]],
]);
const manifestFile = (name) => 'm/' + name.replaceAll('/', '~') + '/' + C.manifest;
const manifestFiles = (side) => Object.fromEntries(Object.entries({ ...TEXT_MANIFESTS, ...CODE_MANIFESTS })
  .map(([name, sides]) => [manifestFile(name), json({ kept: true, ...sides[side] })]));
test('compare: a manifest is text or code by the fields that differ', async (t) => {
  const [before, after] = [0, 1].map(manifestFiles);
  // The name decides whether a file is a manifest.
  const [other, ...sides] = ['lib/my-package.json', ...['1', '2'].map((description) => json({ description }))];
  assert.deepEqual(await found(await packedAgain(t, { ...after, [other]: sides[1] }, { ...before, [other]: sides[0] })),
    listed([...Object.keys(CODE_MANIFESTS).map(manifestFile), other], Object.keys(TEXT_MANIFESTS).map(manifestFile)));
});

test('compare: looks at every package; one that is not live or has the same bytes lists nothing', async (t) => {
  const version = C.version.plain;
  const registry = await fakeRegistry(t);
  const [before, dir] = ['1', '2'].map((content) => releaseDir(t, { version, files: () => ({ 'index.js': content, 'README.md': content }) }));
  const [first, notLive, sameBytes, ...others] = ORDER;
  for (const name of [first, ...others]) {
    const file = join(before, tarballName(name, version));
    registry.live(name, version, { ...digestsOf(file), tarball: registry.offer(file) });
  }
  // No file is offered for this one: the same bytes need no download.
  registry.live(sameBytes, version, { ...digestsOf(join(dir, tarballName(sameBytes, version))), tarball: registry.url + '/none' + C.tgz });
  const [code, text] = ['index.js', 'README.md'].map((file) => [first, ...others].map((name) => name + ': ' + file).sort());
  assert.deepEqual(await found({ dir, version, registry: registry.url }), { code, text }, notLive + ' is not live');
});

test('compare: fails when the registry or its tarball cannot be read', async (t) => {
  const { version, dir } = await packedAgain(t);
  const [broken, noFile] = [await fakeRegistry(t), await fakeRegistry(t)];
  broken.fail(TARGET, version, C.status.broken);
  noFile.live(TARGET, version, { shasum: C.fakeShasum, integrity: C.fakeIntegrity, tarball: noFile.url + '/none' + C.tgz });
  for (const registry of [broken, noFile]) await assert.rejects(compare({ dir, version, registry: registry.url }));
});

test('CLI compare: exit 1 with STOP and the code, exit 0 with a note of the text or without one; npm is never called', async (t) => {
  const npm = fakeNpm(t);
  const run = ({ dir, version, registry }) => runCli(['compare', '--dir', dir, '--version', version, '--registry', registry],
    { PATH: dirname(npm.script) + delimiter + process.env.PATH });
  const notLive = { dir: releaseDir(t), version: C.version.alpha, registry: (await fakeRegistry(t)).url };
  for (const [args, code, expected] of [
    [await packedAgain(t, { 'README.md': '2', 'index.js': '2', 'lib/old.js': undefined }), EXIT.failed, [C.raise, TARGET + ': index.js', TARGET + ': lib/old.js']],
    [await packedAgain(t, { 'README.md': '2', LICENSE: undefined }), EXIT.ok, [C.onlyText, TARGET + ': README.md', TARGET + ': LICENSE']],
    [await packedAgain(t), EXIT.ok, []],
    [notLive, EXIT.ok, []],
  ]) {
    const result = await run(args);
    if (code === EXIT.failed) assertStopped(result, expected);
    else {
      assertExit(result, code);
      for (const text of expected) assert.ok(result.stdout.includes(text), result.output);
    }
    assert.equal(result.output.includes(C.onlyText), expected.includes(C.onlyText), result.output);
  }
  assert.deepEqual(npm.calls(), []);
});

test('CLI: compare requires both --dir and --version', async () => {
  await assertUsage(['compare', '--version', C.version.alpha]);
  await assertUsage(['compare', '--dir', '.']);
});
