/**
 * A kind of work for Project sessions as a preset of DSH's own registry, in a booted DSH with core (DESIGN §50.6).
 * Technique: ST (there at the start, changed by hand, removed by hand, started again).
 */
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { newHome, removeHome } from 'fishball-test-helpers/dsh-world'
import { nativeIdOf } from '../src/presets/native.js'
import { bootCore } from './support/core-world.mjs'

const LABEL = 'presets-dsh'
const ID = nativeIdOf({ projectId: 'p_default', name: 'research' })

test('PRE-DSH-ST DSH composes a session with the preset, keeps its first text over a change and a restart, and gives the new one to a new session', { timeout: 120_000 }, async (t) => {
  const home = newHome(LABEL)
  t.after(() => removeHome(home, LABEL))
  const write = async (root, body) => {
    const folder = path.join(root, 'fishball', 'presets', 'p_default', 'project', 'research')
    await mkdir(folder, { recursive: true })
    await writeFile(path.join(folder, 'PRESET.md'), `---\nname: research\ndescription: For research.\nmetadata:\n  title: Research\n---\n\n${body}\n`)
  }
  const boot = () => bootCore(home, { extension: path.join(import.meta.dirname, 'presets', 'dsh-world.mjs') })
  await write(home, 'TEXT-ONE {{as it is}}.')
  let h = await boot()
  t.after(() => h.stop())
  const [declared] = await h.call('declared')
  assert.deepEqual(declared, { id: ID, name: 'Research', description: 'For research.' })
  const first = await h.call('turn', { sessionId: 'fbtest-first', preset: ID })
  assert.ok(first.system.endsWith('TEXT-ONE {{as it is}}.'), 'the preset is the last of the prompt')
  assert.equal(first.logged.join('').split('TEXT-ONE').length, 2, 'DSH logged it once')
  assert.ok(first.tools.includes('read') && !first.tools.some((name) => ['write', 'edit', 'bash', 'ask_user_question'].includes(name)), JSON.stringify(first.tools))

  await write(home, 'TEXT-TWO.')
  await h.stop()
  h = await boot()
  const again = await h.call('turn', { sessionId: 'fbtest-first' })
  assert.ok(again.system.includes('TEXT-ONE') && !again.system.includes('TEXT-TWO'))
  const second = await h.call('turn', { sessionId: 'fbtest-second', preset: ID })
  assert.ok(second.system.includes('TEXT-TWO.') && !second.system.includes('TEXT-ONE'))
})
