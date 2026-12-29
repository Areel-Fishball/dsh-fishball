/**
 * Which requests of a coding agent are told as low risk (the owner, 2026-12-27): reads, tests, builds and local commits in the session's
 * folder; anything else stays high. Unit level, over what an offer says of a call (engines/requests.js describeCall) and a real folder with links.
 * Techniques: EP (each kind of call), DT (command x place), error guessing (links, wrappers, names nobody can follow).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after } from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'

const { describeCall } = await importBound(path.join(import.meta.dirname, '..', 'src', 'engines', 'requests.js'))
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fbtest-own-folder-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const folder = path.join(base, 'work')
const at = (...names) => path.join(folder, ...names)
fs.mkdirSync(at('src'), { recursive: true })
fs.mkdirSync(path.join(base, 'other', 'deep'), { recursive: true })
for (const file of [at('a.txt'), at('src', 'b.js'), at('x.txt'), at('.env'), path.join(base, 'other', 'x.txt')]) fs.writeFileSync(file, 'fbtest\n')
fs.symlinkSync(path.join(base, 'other'), at('out'))
fs.symlinkSync(path.join(base, 'other', 'x.txt'), at('src', 'x.txt'))
fs.symlinkSync('a.txt', at('same.txt'))
fs.symlinkSync('.env', at('notes.txt'))
fs.symlinkSync(path.join(base, 'nowhere'), at('dangling'))
fs.symlinkSync(folder, path.join(base, 'alias'))
// The system follows `deep` before the `..` after it, so both lead to other/x.txt, although as text they read as the folder's own x.txt.
fs.symlinkSync(path.join(base, 'other', 'deep'), at('deep'))
fs.symlinkSync('deep/../x.txt', at('nested.txt'))

const MODE = 'danger-full-access'
const told = (plain, more = {}) => describeCall({ toolName: plain?.toolName ?? 'bash', args: plain?.args ?? { command: 'npm test' }, reason: '', summary: 'fbtest', mode: MODE, folder, plain, ...more }).assessment
const bash = (command, more) => told({ toolName: 'bash', args: { command } }, { workdir: folder, ...more })
const read = (file_path, more) => told({ toolName: 'read', args: { file_path, ...more } })

const LOW = ['npm test', 'pnpm run build', 'node --test src/b.js', 'tsc --noEmit', 'pytest -q src', 'make', 'cargo test', 'go build ./...', 'git add a.txt src/b.js', 'git commit -m "fix: a/b, see notes"', `git commit -m "${'long words '.repeat(40)}"`,
  'cat a.txt', 'cat same.txt', `cat ${at('a.txt')}`, 'ls src', 'head -n 5 a.txt | grep fbtest', 'cat a.txt 2>/dev/null', 'echo hi']
const HIGH = {
  'outside, as written': 'cat ../other/x.txt', 'outside, whole path': 'cat /etc/hostname', 'a link to a folder outside': 'ls out', 'a file behind such a link': 'cat out/x.txt', 'a link to a file outside': 'cat src/x.txt',
  'a link through a link to a folder outside': 'cat nested.txt', 'a test file behind such a link': 'node --test nested.txt', 'adding such a link': 'git add nested.txt', 'the same way, written out': 'cat deep/../x.txt', 'a test file, written out': 'node --test deep/../x.txt', 'adding, written out': 'git add deep/../x.txt',
  'a link to nowhere': 'cat dangling', 'a credential file': 'cat .env', 'a link to a credential file': 'cat notes.txt', 'a test file behind a link': 'node --test out/x.txt', 'adding a file behind a link': 'git add out/x.txt',
  'the network': 'curl http://127.0.0.1:1', 'an install': 'npm install left-pad', 'a push': 'git push', 'a delete': 'rm a.txt', 'a write': 'echo hi > a.txt', 'two, one of them not low': 'npm test && curl http://127.0.0.1:1', 'two everyday ones': 'npm test && git add a.txt',
  'a variable': 'cat $HOME/x', 'a command inside': 'npm test $(id)', 'a pattern': 'cat *', 'a variable before it': 'NODE_OPTIONS=--import=/tmp/x npm test', 'another folder of npm': 'npm test --prefix ../other', 'a shell around it': 'bash -c "npm test"', 'in the background': 'npm test &', 'all files of the repository': 'git add -A', 'nothing': '',
}
for (const command of LOW) caseTest('ENG-OWN-FOLDER', command.slice(0, 60), 'low, and the true mode stays', () => {
  const assessment = bash(command)
  assert.deepEqual([assessment.risk, assessment.mode, assessment.labels], ['low', MODE, ['full-access']], JSON.stringify(assessment))
})
for (const [what, command] of Object.entries(HIGH)) caseTest('ENG-OWN-FOLDER', what, `${command} → not low`, () => assert.notEqual(bash(command).risk, 'low'))
caseTest('ENG-OWN-FOLDER', 'where it runs', 'the folder itself, one inside, and the folder by another name → low; one outside, or behind a link → high', () => {
  for (const [workdir, low] of [[folder, true], [at('src'), true], [path.join(base, 'alias'), false], [path.join(base, 'other'), false], [at('out'), false], ['/', false]]) assert.equal(bash('npm test', { workdir }).risk === 'low', low, workdir)
  // The session's own folder may be named by a link: what counts is where it leads.
  assert.equal(bash('cat a.txt', { folder: path.join(base, 'alias'), workdir: path.join(base, 'alias') }).risk, 'low')
})
caseTest('ENG-OWN-FOLDER', 'a read', 'a file of the folder → low; outside, behind a link, a credential, a name that is no whole path → high', () => {
  assert.equal(read(at('a.txt')).risk, 'low')
  assert.equal(read(at('a.txt'), { offset: 1, limit: 5 }).risk, 'low')
  for (const file of ['/etc/hostname', at('out', 'x.txt'), at('src', 'x.txt'), at('nested.txt'), at('deep') + '/../x.txt', at('.env'), at('notes.txt'), at('dangling'), at('..', 'other', 'x.txt'), 'a.txt', 'file:///etc/hostname']) assert.notEqual(read(file).risk, 'low', file)
})
caseTest('ENG-OWN-FOLDER', 'not known to be plain', 'the same command without the driver\'s word for it, one that hides something, and one with a credential → high', () => {
  assert.equal(told(undefined, { workdir: folder }).risk, 'high')
  const hidden = 'git commit -m ' + ['ghp', 'fbtestcanary0123456789abcdefghijkl'].join('_')
  assert.notEqual(told({ toolName: 'bash', args: { command: hidden } }, { args: { command: hidden }, workdir: folder }).risk, 'low')
})
