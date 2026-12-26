/**
 * The owner's own words for a reply's quote bar. The model names a sentence; what is shown is the owner's, whole,
 * from a message the owner wrote in this Session. So an invented quote shows no bar, and words cut out of a sentence
 * show that sentence with its "not", and "…" says where the message goes on. The page jumps to the message by its id,
 * which the model never learns.
 */
import { ownerMessages } from './direct-reply.js'

/** A sentence longer than this (a pasted log, say) is no quote. */
const SHOWN_MAX = 1000
/** Stands where the bar leaves out something of the message. */
const MORE = '…'
const segmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' })
/** The full stop of a short form ends no sentence: "Do not write to Mr. Smith". Taking one for an end would drop the "not". */
const SHORT_FORM = /(?<!\p{L})(?:\p{L}|mrs?|ms|dr|prof|st|no|vs|etc|cf|approx|inc|ltd|[js]r)\.\s*$/iu
/** A run of Latin letters and digits, or any one other sign; punctuation and white space count for nothing. */
const WORD = /[\p{Script=Latin}\p{N}\p{M}]+|[^\s\p{P}]/gu

const wordsOf = (text) => [...text.matchAll(WORD)].map(({ 0: word, index }) => ({ word: word.normalize('NFKC').toLowerCase(), index }))
/** A line that quotes someone else, as the page's own Quote text writes it: none of the owner's words. Line breaks take its place. */
const ownOf = (text) => text.replace(/^[^\S\n]*>.*$/gmu, (line) => '\n'.repeat(line.length))
const SENTENCE_END = /[.!?。！？…][\p{Pe}\p{Pf}"']*$/u
const LIST_ITEM = /^\s*(?:[-*+•·–—]\s|[(（]?\d{1,3}(?:[)）、．]|\.\s)|[(（]?\p{L}[)）])/u
/** Whether one line break alone parts the two: that ends no sentence, unless a list item follows. */
const goesOn = (before, after) => /\S[^\S\n]*\n[^\S\n]*$/u.test(before) && /^[^\S\n]*\S/u.test(after) && !SENTENCE_END.test(before.trimEnd()) && !LIST_ITEM.test(after)

/** The sentences of `text`, each `{start, end}`. */
function sentencesOf(text) {
  const all = []
  for (const { segment, index } of segmenter.segment(text)) {
    const before = all.at(-1)
    const said = before === undefined ? '' : text.slice(before.start, before.end)
    if (SHORT_FORM.test(said) || goesOn(said, segment)) before.end = index + segment.length
    else all.push({ start: index, end: index + segment.length })
  }
  return all
}
const sameAt = (words, asked, at) => asked.every(({ word }, i) => words[at + i]?.word === word)

/**
 * @param {readonly object[]} events - the Session's log.
 * @param {unknown} quote - the words the model says the owner wrote.
 * @returns {{quote: string, messageId: string} | undefined} the owner's whole sentences that hold these words, with "…"
 *   where the message has more, of the newest message that says exactly them, else of the newest that holds them.
 */
export function ownerQuote(events, quote) {
  const asked = typeof quote === 'string' ? wordsOf(quote) : []
  if (asked.length === 0) return undefined
  const found = ownerMessages(events).toReversed().flatMap(({ id, text }) => {
    const own = ownOf(text)
    const words = wordsOf(own)
    const at = words.findIndex((_, i) => sameAt(words, asked, i))
    return at < 0 ? [] : [{ id, own, text, exact: words.length === asked.length, first: words[at].index, last: words[at + asked.length - 1].index }]
  })
  const said = found.find(({ exact }) => exact) ?? found[0]
  if (said === undefined) return undefined
  const held = sentencesOf(said.own).filter(({ start, end }) => start <= said.last && end > said.first)
  const [from, to] = [held[0].start, held.at(-1).end]
  const whole = said.own.slice(from, to).trim()
  if (whole.length > SHOWN_MAX) return undefined
  const more = (text) => (text.trim() === '' ? '' : MORE)
  return { quote: [more(said.text.slice(0, from)), whole, more(said.text.slice(to))].join(' ').trim(), messageId: said.id }
}
