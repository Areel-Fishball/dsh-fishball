import assert from 'node:assert/strict'
import { until } from 'fishball-test-helpers/wait'
import { BUDGET, HOME, QUOTE, SENT } from './constants.mjs'
import { releaseCases, visibleTexts, waitForPage, withPage } from './facts.mjs'

const say = (message, quote) => [[{ tool: SENT.tool, args: { message, ...(quote === undefined ? {} : { quote }) } }], [{ text: SENT.after }]]

/** What the page shows of the quote bars, and of the owner's bubble a click has marked. */
const look = (tab) => tab.call(({ bar, highlight, ownerBubble }) => {
  const seen = (node) => { const { top, bottom } = node.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight }
  return {
    bars: [...document.querySelectorAll(bar)].map((node) => ({ says: node.textContent, over: node.parentElement.textContent.slice(node.textContent.length) })),
    lit: [...document.querySelectorAll('.' + highlight)].map((node) => ({ text: node.textContent, owner: node.matches(ownerBubble), seen: seen(node) })),
  }
}, QUOTE)

export function registerQuoteCases() {
  const test = releaseCases(HOME.quote, async (h, id, f) => {
    const turn = (text, message, quote) => h.call('turn', { sessionId: id, text, scripts: say(message, quote) })
    const { asked } = QUOTE
    await turn(asked.first, QUOTE.plain + ' 1')
    for (let i = 0; i < QUOTE.between; i += 1) await turn(asked.between + ' ' + i, QUOTE.plain + ' between ' + i)
    await turn(asked.last, QUOTE.reply + ' cut', QUOTE.cut)
    await turn(asked.last, QUOTE.reply + ' invented', QUOTE.invented)
    await withPage(h, async (tab) => {
      await waitForPage(tab, (s) => visibleTexts(s, QUOTE.reply + ' invented').length > 0, 'the last reply did not appear')
      f.before = await look(tab)
      await tab.call((bar) => document.querySelector(bar).click(), QUOTE.bar)
      await until(async () => (f.after = await look(tab)).lit.some(({ seen }) => seen), BUDGET.quoteMs, BUDGET.pollMs)
    })
  })

  test('MSG-QUOTE-ST-01', 'the model names cut words and invented ones: the bar shows the owner\'s whole sentence, and the invented quote shows none', (f) => {
    assert.deepEqual(f.before, { bars: [{ says: QUOTE.sentence, over: QUOTE.reply + ' cut' }], lit: [] })
  })
  test('MSG-QUOTE-ST-02', 'a click on the bar brings the owner\'s message into view and marks it', (f) => {
    assert.deepEqual(f.after.lit, [{ text: QUOTE.asked.first, owner: true, seen: true }])
  })
}
