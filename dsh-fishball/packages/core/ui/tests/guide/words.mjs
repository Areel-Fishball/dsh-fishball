/** R4: the guide's words. Every code the model part can produce is made by the cases of ./join.mjs and ./plugins.mjs and has its words asserted there. */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { recommendedList } from 'fishball-shared/recommended'
import { LANGS, PLUGIN, TARGET } from './constants.mjs'
import { guideWords } from './world.mjs'

/** Sample arguments for the words that are made of a name or a number. */
const SAMPLE = Object.freeze({ 'guide.stepOf': [2, 4, 'FBTEST'], 'plugins.build': ['FBTEST'], 'plugins.failed': ['FBTEST'] })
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
  caseTest('GUIDE-WORDS-DT-03', 'targets', 'every state of a target (ui-seam SEAM_TARGETS.state) has words', () => {
    for (const state of Object.values(TARGET.state)) assertWords((t) => t.agents.state[state], 'target state ' + state)
  })
  caseTest('GUIDE-WORDS-DT-04', 'plugins', 'every recommended memory plugin has a line that says what it does', () => {
    const { plugins } = recommendedList().categories.find(({ category }) => category === PLUGIN.category)
    for (const { packageName } of plugins) assertWords((t) => t.plugins.about[packageName], packageName)
  })
}
