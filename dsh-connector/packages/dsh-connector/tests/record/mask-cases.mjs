/**
 * RECORD-SECRETS: no key leaves with a record (requirement 6). Decision table: each secret shape ×
 * each place a session's text can stand × each kind of read; boundary values at the cut.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'dsh-connector-test-helpers/cases'
import { RECORD } from '../../mcp-schema/index.js'
import { KIB, Log, SECRETS, SOURCE, leaked, recordModules, text, thought, words } from './fixtures.mjs'
import { recordWorld } from './world.mjs'

const ID = 'RECORD-SECRETS'
const CUT = RECORD.limits.textBytes
/** Where a secret can stand; each writes one text into a log. */
const PLACES = Object.freeze({
  'user message': (log, s) => log.user(s, SOURCE.user),
  'context message': (log, s) => log.user(`<system-reminder>\n${s}\n</system-reminder>`, SOURCE.context),
  'assistant text': (log, s) => log.says(text(s)),
  thought: (log, s) => log.says(thought(s)),
  command: (log, s) => log.call('bash', { command: `echo start; ${s}`, description: s }),
  output: (log, s) => log.ran('bash', { command: 'env' }, `${s}\n[exit code: 1]`),
  'error output': (log, s) => log.ran('bash', { command: 'env' }, s, { isError: true }),
  'file read': (log, s) => log.ran('read', { file_path: '.env' }, s, { meta: { lines: s.split('\n').map((line, i) => ({ number: i + 1, text: line })) } }),
  'diff, old side': (log, s) => log.ran('edit', { file_path: 'a', old_string: s }, 'ok', { meta: { diffs: [{ path: 'a', oldText: s, newText: 'b' }] } }),
  'diff, new side': (log, s) => log.ran('edit', { file_path: 'a', new_string: s }, 'ok', { meta: { diffs: [{ path: 'a', oldText: null, newText: s }] } }),
  'error reason': (log, s) => log.end({ kind: 'error', error: { code: 'X', message: s } }),
  'approval reason': (log, s) => log.asked('ap-1', 'bash', { reason: s }),
  question: (log, s) => log.call('ask_user_question', { questions: [{ question: s }] }),
  answer: (log, s) => log.ran('ask_user_question', { questions: [{ question: 'q' }] }, s),
  'plan step': (log, s) => log.call('todo_write', { todos: [{ content: s, status: 'pending' }] }),
  'compaction summary': (log, s) => log.compacted(s),
  'unlisted tool': (log, s) => log.call('mcp__x__y', { nested: { value: s } }),
  'nested call': (log, s) => { const p = log.call('run_code', { code: s }); log.nestedResult(log.nested(p, 'bash', { command: s }, 'n1'), s) },
})

export function registerMaskCases(sdk) {
  for (const [shape, secret] of Object.entries(SECRETS)) {
    caseTest(sdk, ID, `DT ${shape}`, 'is masked in every place, on every kind of read', async (t) => {
      const leaks = []
      for (const [place, write] of Object.entries(PLACES)) {
        const log = new Log()
        log.turn()
        write(log, `before ${secret.full}\nafter`)
        const w = await recordWorld(t, sdk, { log })
        const page = await w.read()
        assert.ok(page.entries.length > 1, `${place}: no entry`)
        const reads = { newest: page, before: await w.read('?before=999999999'), after: await w.read('?after=0') }
        for (const { id } of page.entries) reads[`entry ${id}`] = await w.read(`?entry=${encodeURIComponent(id)}`)
        for (const [kind, answer] of Object.entries(reads)) {
          assert.ok(answer.entries.length > 0, `${place}, ${kind}: no entry`)
          // The answer's own strings, not their JSON escapes.
          const shown = stringsOf(answer).join('\u0000')
          if (leaked(shown, secret) !== undefined) leaks.push(`${place}, ${kind}`)
          if (kind === 'newest' && !shown.includes('before')) leaks.push(`${place}: the words before the key are gone too`)
        }
      }
      assert.deepEqual(leaks, [])
    })
    caseTest(sdk, ID, `BVA cut ${shape}`, 'no part shows when the 16 KB cut falls before, inside or after it', async (t) => {
      const part = secret.full.length
      for (const inside of [0, 1, 4, Math.floor(part / 2), part - 1, part]) {
        const log = new Log()
        log.user(`${words(CUT - inside)}${secret.full}\n${words(2 * KIB)}`)
        const [entry] = (await (await recordWorld(t, sdk, { log })).read()).entries
        // A key block without its end is masked to the text's end, so nothing may be left to cut.
        if (shape !== 'private key without its end') assert.equal(entry.truncated, true)
        assert.ok(Buffer.byteLength(entry.text) <= CUT)
        assert.equal(leaked(entry.text, secret), undefined, `${inside} characters stood before the cut`)
        // The text may keep a name or a scheme, never the start of the value.
        if (secret.parts[0] === secret.full) assert.ok(!entry.text.includes(secret.full.slice(0, 5)), `its start shows with ${inside} characters before the cut`)
      }
    })
    caseTest(sdk, ID, `EP twice ${shape}`, 'masking twice changes nothing', async () => {
      const { maskSecrets } = await recordModules(sdk)
      for (const given of [secret.full, `a ${secret.full} b`, JSON.stringify({ command: secret.full }), `${secret.full}\n${secret.full}`]) {
        const once = maskSecrets(given)
        assert.equal(maskSecrets(once), once)
        assert.equal(leaked(once, secret), undefined)
      }
    })
  }
  for (const [read, query, blocks, step] of [['newest', '', 60, 23], ['entry', '?entry=0', 560, 400]]) {
    caseTest(sdk, ID, `BVA masked runs, ${read}`, 'long masked runs shorten a text; no key past them shows in part', async (t) => {
      // Whatever stretch of a text is masked before the cut, one of these keys lies across its end at some shift.
      const start = 'AK' + 'IA'
      const keys = Array.from({ length: 30 }, (_, i) => start + String(i).padStart(16, '7')).join('\n')
      const block = `${'x9Y'.repeat(500)}\n${keys}`
      const body = Array(blocks).fill(block).join('\n')
      const leaks = []
      for (let shift = 0; shift < block.length; shift += step) {
        const log = new Log()
        log.user(`${words(shift + 1)}\n${body}`)
        const [entry] = (await (await recordWorld(t, sdk, { log })).read(query)).entries
        const found = /AKIA\d*|x9Y[x9Y]*/.exec(entry.text)
        if (found) leaks.push([shift, found[0]])
      }
      assert.deepEqual(leaks, [])
    })
  }
  caseTest(sdk, ID, 'BVA cut uncut read', 'no part shows across the 1 MB cut of an entry read', async (t) => {
    for (const shape of ['AWS access key id', 'NAME=value', 'private key block']) {
      const secret = SECRETS[shape]
      const log = new Log()
      log.user(`${words(RECORD.limits.entryBytes - Math.floor(secret.full.length / 2))}${secret.full}\n${words(KIB)}`)
      const [entry] = (await (await recordWorld(t, sdk, { log })).read('?entry=0')).entries
      assert.equal(entry.truncated, true)
      assert.equal(leaked(entry.text, secret), undefined, shape)
    }
  })
  for (const ordinary of [
    '/home/dev/shop/src/components/checkout-summary.test.mjs', 'src/mcp/http/endpoint.js:42:7', 'https://example.com/docs/guide?page=2#top',
    'The total was off by a cent, so I round each price first.', '购物车总价在小数时会差一点点。', 'npm run build && node test.mjs --watch', 'password="" and passwd = \'\' are empty', 'http://localhost:3000 isn\'t up, ask me@example.com', 'tokenizer.js and monkey.png were not touched',
    // A name of 32 or more key characters is masked by the shared rule, by its design; one below it stays.
    'tests/interactions/auto-reject-arguments-cases.mjs',
  ]) {
    caseTest(sdk, ID, `EP ordinary ${ordinary.slice(-40)}`, 'stays readable', async () => {
      const { maskSecrets } = await recordModules(sdk)
      assert.equal(maskSecrets(ordinary), ordinary)
    })
  }
}

function stringsOf(value) {
  if (typeof value === 'string') return [value]
  return value !== null && typeof value === 'object' ? Object.values(value).flatMap(stringsOf) : []
}
