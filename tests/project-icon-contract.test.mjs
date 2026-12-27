/**
 * Drift check for the PROJECT-ICON transfer contract samples (amenities/taskboard/docs/project-icon.md "Transfer
 * bounds"). The taskboard and dsh-instance may not import each other, so each holds a copy of the same samples
 * module: amenities/taskboard/tests/project-icon-contract/samples.mjs and
 * dsh-fishball-instance/packages/dsh-instance/ui/tests/host/project-icon-contract/samples.mjs. The taskboard's half proves each raw
 * SVG parses to a sample's canonical drawing, the instance's half proves validIcon accepts that drawing; the guarantee
 * holds only while both read the same samples, so the copies must be byte-equal. It lives in the root package because
 * only the root may read both sides.
 * Techniques: EP over the two copies (presence, equality), BVA on a single differing byte (the comparison is exact).
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SAMPLES = 'samples.mjs'
const COPIES = Object.freeze({
  taskboard: join(ROOT, 'amenities', 'taskboard', 'tests', 'project-icon-contract', SAMPLES),
  instance: join(ROOT, 'dsh-fishball-instance', 'packages', 'dsh-instance', 'ui', 'tests', 'host', 'project-icon-contract', SAMPLES),
})
const TESTS = Object.freeze({
  taskboard: join(ROOT, 'amenities', 'taskboard', 'tests', 'project-icon-contract.test.mjs'),
  instance: join(ROOT, 'dsh-fishball-instance', 'packages', 'dsh-instance', 'ui', 'tests', 'host', 'project-icon-contract.test.mjs'),
})
const bytes = (file) => readFileSync(file)

test('PIC-CONTRACT-DRIFT-01 both sides hold the samples module and a test consuming it', () => {
  for (const [side, file] of Object.entries(COPIES)) assert.ok(existsSync(file), side + ' samples missing: ' + file)
  for (const [side, file] of Object.entries(TESTS)) {
    assert.ok(existsSync(file), side + ' contract test missing: ' + file)
    assert.match(readFileSync(file, 'utf8'), /from '\.\/project-icon-contract\/samples\.mjs'/, side + ' test does not import its own copy')
  }
})

test('PIC-CONTRACT-DRIFT-02 the two samples copies are byte-equal', () => {
  const a = bytes(COPIES.taskboard)
  const b = bytes(COPIES.instance)
  assert.ok(a.equals(b), 'project-icon-contract/samples.mjs drifted between the taskboard and dsh-instance: copy one over the other (first difference at byte ' +
    [...a].findIndex((x, i) => x !== b[i]) + ')')
})

test('PIC-CONTRACT-DRIFT-03 the comparison is exact: one changed byte is a difference', () => {
  const a = bytes(COPIES.taskboard)
  const changed = Buffer.from(a)
  changed[changed.length - 1] ^= 1
  assert.equal(a.equals(changed), false)
  assert.equal(a.equals(Buffer.from(a)), true)
})
