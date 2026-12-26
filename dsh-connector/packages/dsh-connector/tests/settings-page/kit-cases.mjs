/**
 * The settings kit's words (client.settings-kit.js COPY), read as data from its source: the two languages have the
 * same keys, and the page uses every one of them. Technique: EP over the kind of key (a word is named in `word('…')`,
 * a rule's phrase by the rule, the rest by the copy key of the thing they describe).
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { caseTest } from 'dsh-connector-test-helpers/cases'

const KIT = Object.freeze({
  file: new URL('../../client.settings-kit.js', import.meta.url), page: new URL('../../client.js', import.meta.url),
  table: Object.freeze({ en: '      en: {', zh: '      zh: {', end: '    const SHEET' }),
  key: /^\s+"([lptwv])\.([^"]+)":/gm,
})
const keysIn = (text) => [...text.matchAll(KIT.key)].map(([, kind, key]) => ({ kind, key }))
const between = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to))
const escaped = (key) => key.replaceAll('.', '\\.')
/** The code that uses a key: `word('key'` (also as either branch of a choice), `key: 'key'` of a rule, or the key itself. */
const USE = Object.freeze({
  w: (key) => new RegExp(`word\\([^)]*'${escaped(key)}'`),
  v: (key) => new RegExp(`key: '${escaped(key)}'`),
})

export function registerKitCases(sdk) {
  caseTest(sdk, 'SET-KIT-EP-01', 'words', 'English and Chinese hold the same keys, and the page or the kit uses every key', async () => {
    const [kit, page] = await Promise.all([readFile(KIT.file, 'utf8'), readFile(KIT.page, 'utf8')])
    const en = keysIn(between(kit, KIT.table.en, KIT.table.zh))
    const code = kit.slice(kit.indexOf(KIT.table.end)) + page
    assert.ok(en.length > 0)
    assert.deepEqual(keysIn(between(kit, KIT.table.zh, KIT.table.end)), en)
    assert.deepEqual(en.filter(({ kind, key }) => !(USE[kind]?.(key) ?? new RegExp(`'${escaped(key)}'`)).test(code)), [])
  })
}
