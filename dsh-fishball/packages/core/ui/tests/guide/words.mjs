/**
 * R4: the guide's words, in both languages, and that the guide says each of them. What a page says with them is the page's own file; every code of
 * connecting a DSH is made by the cases of ./join.mjs and has its words asserted there.
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { caseTest } from 'fishball-test-helpers/cases'
import { UI } from '../support/ui-page.mjs'
import { LANGS, LOCAL, TARGET } from './constants.mjs'
import { guideWords } from './world.mjs'

/** Sample arguments for the words that are made of a name or a number. */
const SAMPLE = Object.freeze({ 'guide.stepOf': [2, 3, 'FBTEST'] })
/** Every text by its dotted key, a made one with its sample. */
export function textsOf(words, at = '') {
  return Object.entries(words).flatMap(([key, value]) => {
    const name = at + key
    if (typeof value === 'function') return [[name, value(...(SAMPLE[name] ?? SAMPLE['guide.' + name]))]]
    return typeof value === 'object' ? textsOf(value, name + '.') : [[name, value]]
  })
}
/** The words of a code in both languages, none of them empty. */
export function assertWords(pick, what) {
  const words = guideWords()
  for (const lang of LANGS) {
    const text = pick(words[lang])
    assert.ok(typeof text === 'string' && text.trim() !== '', `${what} has no words in ${lang}`)
  }
}

/** The leads of the approved mock-up (2027-01-02), which are sentences with a stop; `last`, the last page's line. */
const LEADS = Object.freeze([
  'agents.intro.lead', 'agents.installing.lead', 'agents.choose.lead', 'agents.all.lead', 'agents.other.lead', 'model.lead', 'model.empty', 'model.tasks.lead', 'model.form.lead', 'dsh.lead', 'say.lead',
])
/** Of these the ones that have two sentences there. */
const LONG = Object.freeze(['agents.intro.lead', 'agents.choose.lead'])
const STOP = /[。．]|\.(?=\s|$)/g
/** The words that are looked up by a code or a field's name, by their group: every one that is shown there. Connecting an agent: core's own-agents CONNECT.state, without the one that is seen and not said. */
const BY_CODE = Object.freeze({
  'agents.state': Object.freeze(['missing', 'connecting', 'signed-out', 'silent', 'unsupported']), 'agents.other': Object.freeze(['name', 'command']),
  'model.test.problem': Object.freeze(['sign-in', 'model', 'quota', 'busy', 'unreachable', 'silent', 'failed']),
  'dsh.step': LOCAL.steps, 'dsh.problem': Object.freeze([...LOCAL.problems, 'save']), 'dsh.needs': Object.freeze(['none', 'login', 'plugins']),
  'dsh.join': Object.freeze(['url', 'token', ...TARGET.refusals, 'empty', 'refused', 'unreachable', 'incompatible', 'unproven', 'failed']),
  dsh: Object.freeze(['stopped', 'failed']), say: Object.freeze(['notReady', 'unsent']),
})
/** The guide's code without its comments and its dictionary. */
const code = () => readdirSync(UI.dir).filter((file) => /^client\.guide.*\.js$/.test(file) && file !== 'client.guide-words.js')
  .map((file) => readFileSync(UI.file(file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')).join('\n')
/** Groups that have words of their own beside those of their codes. */
const MIXED = Object.freeze(['agents.other', 'dsh', 'dsh.join', 'say'])
/** What the code reads of its words, which it calls `t`, `w` or `words`. */
const SPOKEN = /(?:\b(?:t|w|words)|\bWORDS\[[^\]]*\])((?:\.\w+)+)/g
/** The keys of `words` that nothing in the code `reads`: each part by its name, or the last one by a code that there is. */
function unused(words, reads) {
  const named = new Set([...reads.matchAll(SPOKEN)].flatMap(([, chain]) => chain.slice(1).split('.')))
  return textsOf(words).map(([key]) => key).filter((key) => {
    const parts = key.split('.').filter((part) => !/^\d+$/.test(part))
    const group = parts.slice(0, -1).join('.')
    if (BY_CODE[group]?.includes(parts.at(-1))) return false
    return (BY_CODE[group] !== undefined && !MIXED.includes(group)) || !parts.every((part) => named.has(part))
  })
}

export function registerWordCases() {
  caseTest('GUIDE-WORDS-EP-01', 'keys', 'zh and en have exactly the same keys, and every text is a text with something in it', () => {
    const words = guideWords()
    assert.deepEqual(Object.keys(words).sort(), [...LANGS].sort())
    const [zh, en] = LANGS.map((lang) => textsOf(words[lang]))
    assert.deepEqual(zh.map(([key]) => key), en.map(([key]) => key))
    assert.deepEqual([...zh, ...en].filter(([, text]) => typeof text !== 'string' || text.trim() === ''), [])
  })
  caseTest('GUIDE-WORDS-EP-02', 'samples', 'a text that is made of a name says that name', () => {
    for (const lang of LANGS) for (const key of Object.keys(SAMPLE)) {
      const text = Object.fromEntries(textsOf(guideWords()[lang]))[key.replace('guide.', '')]
      assert.ok(text.includes('FBTEST'), `${lang} ${key}: ${text}`)
    }
  })
  for (const [group, codes] of Object.entries(BY_CODE)) {
    caseTest('GUIDE-WORDS-DT-03', group, `every code that ${group} is asked for has words: ${codes}`, () => {
      for (const one of codes) assertWords((t) => group.split('.').reduce((at, part) => at[part], t)[one], `${group} ${one}`)
    })
  }
  for (const lang of LANGS) {
    caseTest('GUIDE-WORDS-EP-04', 'gone, ' + lang, 'there are no words for a plugins page, and no text calls the reasoning effort 思考强度', () => {
      assert.deepEqual(textsOf(guideWords()[lang]).filter(([key, text]) => key.startsWith('plugins') || text.includes('思考强度')), [])
    })
    caseTest('GUIDE-WORDS-EP-05', 'end stop, ' + lang, 'only the leads of the approved mock-up end with a full stop', () => {
      assert.deepEqual(textsOf(guideWords()[lang]).filter(([key, text]) => !LEADS.includes(key) && /[。．.]$/.test(text)), [])
    })
    caseTest('GUIDE-WORDS-EP-06', 'one sentence, ' + lang, 'every text is one sentence, but for two leads of the approved mock-up', () => {
      assert.deepEqual(textsOf(guideWords()[lang]).filter(([key, text]) => !LONG.includes(key) && (text.slice(0, -1).match(STOP) ?? []).length > 0), [])
    })
  }
  caseTest('GUIDE-WORDS-DT-07', 'control', 'the check finds a word that no code names, one in a group that no code names, and a code that there is not', () => {
    const words = { used: 'x', lost: 'x', group: { used: 'x' }, model: { test: { problem: { quota: 'x', nowhere: 'x' } } } }
    assert.deepEqual(unused(words, 't.used; STATE.lost; t.model.test.problem[STATE.nowhere]'), ['lost', 'group.used', 'model.test.problem.nowhere'])
  })
  caseTest('GUIDE-WORDS-DT-07', 'every key', 'the guide\'s code says every text of the dictionary', () => {
    assert.deepEqual(unused(guideWords().en, code()), [])
  })
}
