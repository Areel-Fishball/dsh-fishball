/**
 * The sessions of this computer's coding agents start in their task's Git worktree (DESIGN §47): the engines' tools over real
 * repositories in a folder of this test. The folder a program gets is read where the real hosted session hands it to its driver
 * (hosted-world.mjs); the three vendors differ behind that, so the table of engines runs on a fake port.
 * The module that talks to Git is the connector's, byte for byte; its own cases are in the connector's repository.
 * Techniques: EP (a repository, a folder in it, none, one where Git cannot), DT (engine x folder; merge x work), ST (made -> shared -> closed -> gone).
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { after } from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import { TEST_HOMES } from 'fishball-test-helpers/dsh-world'
import { LOGGER, hosted } from './engines/hosted-world.mjs'

const ID = 'ENG-WORKTREE'
/** A file of the connector as this repository installs it (as assess-copy.test.mjs reads one). */
const from = (file) => new URL('../../../../node_modules/dsh-agent-connector/src/' + file, import.meta.url)
const { createEngineTools } = await importBound(path.join(import.meta.dirname, '..', 'src', 'engines', 'tools.js'))
const ENGINES = Object.freeze(['codex', 'claude', 'antigravity'])

fs.mkdirSync(TEST_HOMES, { recursive: true })
const base = fs.realpathSync(fs.mkdtempSync(path.join(TEST_HOMES, 'fbtest-worktree-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } }).trim()
let count = 0
/** A repository on branch main with one commit: `a.txt` and `app/b.txt`. */
function repository() {
  const repo = path.join(base, 'repo-' + ++count)
  fs.mkdirSync(path.join(repo, 'app'), { recursive: true })
  git(repo, 'init', '--quiet', '--initial-branch=main')
  git(repo, 'config', 'user.name', 'fbtest')
  git(repo, 'config', 'user.email', 'fbtest@example.com')
  for (const file of ['a.txt', 'app/b.txt']) fs.writeFileSync(path.join(repo, file), 'fbtest\n')
  git(repo, 'add', '--all')
  git(repo, 'commit', '--quiet', '-m', 'fbtest: first')
  return repo
}
const treeOf = (repo, name) => path.join(repo, '.agents', 'worktrees', name)
const PROGRAMS = Object.freeze({ home: () => path.join(base, 'owner'), environment: () => ({}) })
const toolsOver = (deps) => createEngineTools({ programs: PROGRAMS, dshHome: () => path.join(base, 'dsh'), logger: LOGGER, ...deps })
const startArgs = (folder, more = {}) => ({ folder, title: 'fbtest title', message: 'fbtest: go', attachments: [], ...more })

/** The tools over the real hosted session with a driver of hosted-world.mjs. */
function world(t) {
  const x = hosted(t)
  const call = toolsOver({ engine: x.engine, store: x.store, requests: x.requests })
  /** A start's answer and the folder its program got. */
  const start = async (folder, more) => {
    const answer = await call('session_start', startArgs(folder, { worktree: 't_1', ...more }))
    assert.equal(answer.ok, true, JSON.stringify(answer))
    return { answer, cwd: x.program.given.cwd }
  }
  return { ...x, x, call, start, folders: async () => (await call('workspaces_list', {})).folders }
}

caseTest(ID, 'EP copy', 'src/engines/worktree.js is the connector\'s src/domain/worktree.js, byte for byte', () => {
  const own = fs.readFileSync(new URL('../src/engines/worktree.js', import.meta.url))
  const original = from('domain/worktree.js')
  // The connector has the file since 1.6.0. While an older one is installed, the digest of its file stands in (src/domain/worktree.js of its branch feat/worktrees).
  if (fs.existsSync(original)) assert.ok(own.equals(fs.readFileSync(original)), 'src/engines/worktree.js differs from the connector\'s src/domain/worktree.js')
  else assert.equal(createHash('sha256').update(own).digest('hex'), '5a1f80055826c4a80d2cfbdf3bd4dee73cadf99a1bc85f9bc95ff8a00df05e81', 'src/engines/worktree.js was changed here alone: change the connector\'s file, copy it, and take its digest')
})

caseTest(ID, 'DT engines', 'each coding agent is started in the worktree, a folder of the repository in the same folder there, and every later start of the name in the same one', async () => {
  const repo = repository()
  const started = []
  const port = { async start(given) { started.push(given); return { sessionId: 'fbtest-' + started.length, running: true } } }
  const call = toolsOver({ engine: { port, ids: ENGINES, enabled: () => [...ENGINES] }, store: { all: () => [] }, requests: {} })
  for (const engine of ENGINES) for (const inside of ['', 'app']) {
    const answer = await call('session_start', startArgs(path.join(repo, inside), { engine, worktree: 't_1' }))
    assert.equal(answer.ok, true, JSON.stringify(answer))
    assert.deepEqual([started.at(-1).engine, started.at(-1).cwd], [engine, path.join(treeOf(repo, 't_1'), inside)])
    const { created, ...worktree } = answer.worktree
    assert.equal(created, started.length === 1)
    assert.deepEqual(worktree, { repository: repo, path: treeOf(repo, 't_1'), folder: started.at(-1).cwd, branch: 'fishball/t_1', from: 'main', uncommitted: 0 })
  }
  assert.equal(git(repo, 'status', '--porcelain'), '', 'the owner\'s checkout shows nothing of it')
  assert.equal((await call('session_start', startArgs(repo, { engine: 'codex', worktree: 't_2' }))).worktree.path, treeOf(repo, 't_2'), 'another task, another worktree')
})

caseTest(ID, 'EP folders', 'the program works in the worktree while the list of folders shows the project\'s; a folder without a repository, or whose repository has no commit, is worked in itself', async (t) => {
  const w = world(t)
  const repo = repository()
  const first = await w.start(path.join(repo, 'app'))
  assert.equal(first.cwd, path.join(treeOf(repo, 't_1'), 'app'))
  assert.deepEqual(await w.folders(), [path.join(repo, 'app')])
  const plain = path.join(base, 'plain')
  const empty = path.join(base, 'empty')
  for (const folder of [plain, empty]) fs.mkdirSync(folder)
  git(empty, 'init', '--quiet')
  for (const folder of [plain, empty]) {
    const { answer, cwd } = await w.start(folder)
    assert.equal(cwd, folder)
    assert.equal(Object.hasOwn(answer, 'worktree'), false)
    assert.ok((await w.folders()).includes(folder))
  }
})

caseTest(ID, 'EP uncommitted', 'the owner\'s open changes stay in their checkout and are counted in the answer', async (t) => {
  const w = world(t)
  const repo = repository()
  fs.writeFileSync(path.join(repo, 'a.txt'), 'fbtest: the owner\'s\n')
  fs.writeFileSync(path.join(repo, 'new.txt'), 'fbtest\n')
  const { answer, cwd } = await w.start(repo)
  assert.equal(answer.worktree.uncommitted, 2)
  assert.equal(fs.readFileSync(path.join(cwd, 'a.txt'), 'utf8'), 'fbtest\n')
  assert.equal(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'fbtest: the owner\'s\n')
})

caseTest(ID, 'EP refused', 'where Git cannot make one, or the name is none, the start is refused with a reason and starts nothing, not in the folder itself either', async (t) => {
  const w = world(t)
  const linked = repository()
  fs.mkdirSync(path.join(base, 'elsewhere'))
  fs.symlinkSync(path.join(base, 'elsewhere'), path.join(linked, '.agents'))
  const broken = path.join(base, 'broken')
  fs.mkdirSync(broken)
  fs.writeFileSync(path.join(broken, '.git'), 'gitdir: /fbtest/nowhere\n')
  for (const folder of [linked, broken]) {
    const answer = await w.call('session_start', startArgs(folder, { worktree: 't_1' }))
    assert.deepEqual([answer.ok, answer.code], [false, 'conflict'], folder)
    assert.ok(answer.message.length > 20, answer.message)
  }
  const repo = repository()
  for (const worktree of ['', '../t', 't 1', 'a'.repeat(81)]) assert.deepEqual((({ ok, code }) => [ok, code])(await w.call('session_start', startArgs(repo, { worktree }))), [false, 'invalid-arguments'], worktree)
  assert.equal(fs.existsSync(path.join(repo, '.agents')), false)
  assert.deepEqual([w.programs.length, w.store.all().length, fs.readdirSync(path.join(base, 'elsewhere'))], [0, 0, []])
})

caseTest(ID, 'ST close', 'worktree_close commits what is left with the message, brings it into the branch it came from with merge, and keeps it on its own branch without; the folder goes; a second call finds none', async (t) => {
  const w = world(t)
  for (const merge of [true, false]) {
    const repo = repository()
    const { answer, cwd } = await w.start(repo)
    fs.writeFileSync(path.join(cwd, 'work.txt'), 'fbtest: work\n')
    const close = () => w.call('worktree_close', { repository: answer.worktree.repository, worktree: 't_1', merge, message: 'fbtest: the title' })
    const closed = await close()
    assert.deepEqual([closed.ok, closed.state, closed.into], [true, merge ? 'merged' : 'kept', 'main'], JSON.stringify(closed))
    assert.equal(fs.existsSync(cwd), false)
    assert.equal(fs.existsSync(path.join(repo, 'work.txt')), merge, 'in the owner\'s checkout')
    const branch = merge ? 'main' : 'fishball/t_1'
    assert.match(git(repo, 'log', '--format=%s', branch), /fbtest: the title/)
    assert.equal(git(repo, 'show', branch + ':work.txt'), 'fbtest: work')
    assert.equal(git(repo, 'branch', '--list', 'fishball/*') === '', merge)
    assert.equal((await close()).state, merge ? 'gone' : 'kept')
  }
  const wrong = await w.call('worktree_close', { repository: path.join(base, 'plain-none'), worktree: 't_1', merge: true, message: 'x' })
  assert.deepEqual([wrong.ok, wrong.code], [false, 'conflict'], JSON.stringify(wrong))
})

caseTest(ID, 'DT conflict', 'work that conflicts stays on its branch with the reason, and the owner\'s checkout is as it was', async (t) => {
  const w = world(t)
  const repo = repository()
  const { cwd } = await w.start(repo)
  fs.writeFileSync(path.join(cwd, 'a.txt'), 'fbtest: the task\'s\n')
  fs.writeFileSync(path.join(repo, 'a.txt'), 'fbtest: the owner\'s\n')
  git(repo, 'commit', '--quiet', '-a', '-m', 'fbtest: the owner')
  const before = git(repo, 'rev-parse', 'HEAD')
  const closed = await w.call('worktree_close', { repository: repo, worktree: 't_1', merge: true, message: 'fbtest' })
  assert.deepEqual([closed.state, closed.reason, closed.branch], ['kept', 'conflict', 'fishball/t_1'], JSON.stringify(closed))
  assert.deepEqual([git(repo, 'rev-parse', 'HEAD'), git(repo, 'status', '--porcelain')], [before, ''])
  assert.equal(git(repo, 'show', 'fishball/t_1:a.txt'), 'fbtest: the task\'s')
})
