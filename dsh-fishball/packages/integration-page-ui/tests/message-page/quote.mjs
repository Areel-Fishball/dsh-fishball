import assert from 'node:assert/strict'
import { until } from 'fishball-test-helpers/wait'
import { BUDGET, HOME, QUOTE, SENT } from './constants.mjs'
import { releaseCases, visibleTexts, waitForPage, withPage } from './facts.mjs'

const say = (message, quote) => [[{ tool: SENT.tool, args: { message, ...(quote === undefined ? {} : { quote }) } }], [{ text: SENT.after }]]

/** Clicks the quote bar of the bubble that says `reply`; what the page shows of it and of the owner's bubbles once `settled`. */
async function press(tab, reply, settled) {
  await tab.call((bar, reply) => [...document.querySelectorAll(bar)].find((one) => one.parentElement.textContent.includes(reply)).click(), QUOTE.bar, reply)
  const look = () => tab.call(({ bar, expanded, highlight, ownerBubble }, reply) => {
    const seen = (node) => { const { top, bottom } = node.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight }
    const own = [...document.querySelectorAll(bar)].find((one) => one.parentElement.textContent.includes(reply))
    return { expanded: own.hasAttribute(expanded), lit: [...document.querySelectorAll('.' + highlight)].map((node) => ({ text: node.textContent, owner: node.matches(ownerBubble), seen: seen(node) })) }
  }, QUOTE, reply)
  let now
  await until(async () => settled(now = await look()), BUDGET.quoteMs, BUDGET.pollMs)
  return now
}

export function registerQuoteCases() {
  const test = releaseCases(HOME.quote, async (h, id, f) => {
    const turn = (text, message, quote) => h.call('turn', { sessionId: id, text, scripts: say(message, quote) })
    const { asked } = QUOTE
    await turn(asked.first, QUOTE.plain + ' 1')
    await turn(asked.again, QUOTE.plain + ' 2')
    for (let i = 0; i < QUOTE.between; i += 1) await turn(asked.between + ' ' + i, QUOTE.plain + ' between ' + i)
    await turn(asked.last, QUOTE.reply + ' known', QUOTE.words)
    await turn(QUOTE.later, QUOTE.reply + ' unknown', QUOTE.unknown)
    await withPage(h, async (tab) => {
      await waitForPage(tab, (s) => visibleTexts(s, QUOTE.unknown).length > 0, 'the last reply did not appear')
      f.known = await press(tab, QUOTE.reply + ' known', ({ lit, expanded }) => expanded || lit.some(({ seen }) => seen))
      f.unknown = await press(tab, QUOTE.reply + ' unknown', ({ expanded }) => expanded)
    })
  })

  test('MSG-QUOTE-ST-01', 'a click on a quote brings the owner\'s message that says it into view and marks it: the last one before the reply, however its lines break', (f) => {
    assert.equal(f.known.expanded, false, 'the bar unfolded instead of jumping')
    assert.deepEqual(f.known.lit.map(({ owner, seen }) => ({ owner, seen })), [{ owner: true, seen: true }])
    assert.ok(f.known.lit[0].text.startsWith('fbtest-quote-2'), f.known.lit[0].text)
  })
  test('MSG-QUOTE-ST-02', 'a quote that no message on the page says unfolds to its whole text', (f) => {
    assert.equal(f.unknown.expanded, true)
  })
}
