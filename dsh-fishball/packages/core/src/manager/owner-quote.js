/**
 * The owner's own words for a reply's quote bar. The model names a sentence; what is shown is the owner's, whole,
 * from a message the owner wrote in this Session. So an invented quote shows no bar, and words cut out of a sentence
 * show that sentence with its "not". A message the page then jumps to is named by its id, which the model never learns.
 */
import { ownerMessages } from './direct-reply.js'

/** A sentence longer than this (a pasted log, say) is no quote. */
const SHOWN_MAX = 1000
const segmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' })
/** The full stop of a short form ends no sentence: "Do not write to Mr. Smith". Taking one for an end would drop the "not". */
const SHORT_FORM = /(?<!\p{L})(?:\p{L}|mrs?|ms|dr|prof|st|no|vs|etc|cf|approx|inc|ltd|[js]r)\.\s*$/iu
/** A run of Latin letters and digits, or any one other sign; punctuation and white space count for nothing. */
const WORD = /[\p{Script=Latin}\p{N}\p{M}]+|[^\s\p{P}]/gu

const wordsOf = (text) => [...text.matchAll(WORD)].map(({ 0: word, index }) => ({ word: word.normalize('NFKC').toLowerCase(), index }))
/** The sentences of `text`, each `{start, end}`. */
function sentencesOf(text) {
  const all = []
  for (const { segment, index } of segmenter.segment(text)) {
    const before = all.at(-1)
    if (before !== undefined && SHORT_FORM.test(text.slice(before.start, before.end))) before.end = index + segment.length
    else all.push({ start: index, end: index + segment.length })
  }
  return all
}
const sameAt = (words, asked, at) => asked.every(({ word }, i) => words[at + i]?.word === word)

/**
 * @param {readonly object[]} events - the Session's log.
 * @param {unknown} quote - the words the model says the owner wrote.
 * @returns {{quote: string, messageId: string} | undefined} the owner's whole sentences that hold these words, of the
 *   newest message that says exactly them, else of the newest that holds them.
 */
export function ownerQuote(events, quote) {
  const asked = typeof quote === 'string' ? wordsOf(quote) : []
  if (asked.length === 0) return undefined
  const found = ownerMessages(events).toReversed().flatMap(({ id, text }) => {
    const words = wordsOf(text)
    const at = words.findIndex((_, i) => sameAt(words, asked, i))
    return at < 0 ? [] : [{ id, text, exact: words.length === asked.length, first: words[at].index, last: words[at + asked.length - 1].index }]
  })
  const said = found.find(({ exact }) => exact) ?? found[0]
  if (said === undefined) return undefined
  const held = sentencesOf(said.text).filter(({ start, end }) => start <= said.last && end > said.first)
  const whole = said.text.slice(held[0].start, held.at(-1).end).trim()
  return whole.length > SHOWN_MAX ? undefined : { quote: whole, messageId: said.id }
}
