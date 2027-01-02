// The form of the page's own texts (the owner's UI wording, 2027-01-02): none ends with a full stop but the few that are whole
// sentences, and no Chinese one says 请 (please; 请求, a request, is another word). Read from the dictionaries the client registers. EP (each text of each language).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/** Whole sentences: another owner's board, a refusal with the server's own hint, what Drop does. */
const SENTENCES = Object.freeze(['foreign', 'refused', 'dropConfirm'])
const LANGS = Object.freeze(['en', 'zh'])

/** The dictionaries of client.resources.js, whose part needs no page (a browser chunk: its loader call hands over the factory). */
function dictionaries() {
  let chunk
  const window = { __ModuleLoader__: { load: (module) => { chunk = module } } }
  new Function('window', readFileSync(new URL('../client.resources.js', import.meta.url), 'utf8'))(window)
  return chunk.factory().part({ entry: { name: 'fbtest' } })
}

test('TBUI-TEXT-EP-01 no text ends with a full stop but ' + SENTENCES.join(', ') + ', and no Chinese text says 请', () => {
  const copy = dictionaries()
  assert.deepEqual(Object.keys(copy.en).sort(), Object.keys(copy.zh).sort(), 'the same texts in both languages')
  const texts = LANGS.flatMap((lang) => Object.entries(copy[lang]).map(([key, text]) => ({ lang, key, text })))
  assert.ok(texts.length > SENTENCES.length * LANGS.length, 'the texts were read')
  const shown = (found) => found.map(({ lang, key, text }) => lang + ' ' + key + ': ' + text)
  assert.deepEqual(shown(texts.filter(({ key, text }) => /[.。]\s*$/.test(text) && !SENTENCES.includes(key))), [], 'a full stop at the end')
  assert.deepEqual(shown(texts.filter(({ lang, text }) => lang === 'zh' && /请(?!求)/.test(text))), [], '请')
})
