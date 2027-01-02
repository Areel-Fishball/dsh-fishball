import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findAll, textOf } from 'fishball-test-helpers/react-shim'
import { NAV_PAGE, navPage } from './support/nav-page.mjs'

const Q = Object.freeze({
  kind: 'fishball-message',
  bubble: 'data-fishball-message',
  quoteBar: 'data-fishball-quote',
  quoteExpanded: 'data-quote-expanded',
  quoteHighlight: 'fishball-quote-highlight',
  text: '**Build is green.**',
  quote: 'Is the build green yet?',
  meta: Object.freeze({ quote: 'Is the build green yet?', messageId: 'fbtest-owner-1' }),
})

async function pageHarness(t) {
  let rawPage
  const page = await navPage(t, {
    prepare: (sandboxPage) => { rawPage = sandboxPage },
    session: () => Response.json({ sessionId: NAV_PAGE.manager, directReply: { version: 1, sessionId: NAV_PAGE.manager, afterSeq: 20, lastLegacyTurn: 0 } }),
    primitives: { MarkdownText: ({ text }) => text },
  })
  assert.deepEqual(page.log.errors, [], 'the real page mounts cleanly')
  const document = rawPage.document
  const definition = page.log.conversationDefinitions.find(({ kind }) => kind === Q.kind)?.definition
  assert.ok(definition)
  let Component
  const originalMount = page.shim.mount.bind(page.shim)
  page.shim.mount = (key, build) => {
    if (key === NAV_PAGE.slot.chatNode) {
      const first = build()[0]
      if (first?.type) Component = first.type
    }
    return originalMount(key, build)
  }
  const renderOnce = (node) => page.renderChatNodes([node], NAV_PAGE.manager)
  const mountView = (node) => {
    renderOnce(node)
    assert.ok(Component, 'ManagerMessage was rendered through the slot')
    page.shim.mount('quote-case', () => page.shim.React.createElement(Component, { node, t: (key) => key, viewedSessionId: NAV_PAGE.manager }))
    return page.shim.treeOf('quote-case')
  }
  return { page, document, definition, renderOnce, mountView }
}

function settledNode(definition, { text = Q.text, quoteMeta, seq = 12 } = {}) {
  const event = {
    type: 'tool/result', seq,
    surfaceOp: 'append',
    data: { turn: 4, message: { isError: false }, meta: { fishballMessage: text, ...(quoteMeta !== undefined ? { fishballMessageQuote: quoteMeta } : {}) } },
  }
  const matched = definition.match['tool/result'](event)
  assert.ok(matched)
  const state = definition.start({}, { ...matched, event })
  const node = definition.buildViewNode({ key: matched.id, id: matched.id, state, start: { event, location: undefined }, current: new Map() })
  assert.ok(node)
  return node
}

const quoteBarsOf = (tree) => findAll(tree, (n) => n.props && Object.hasOwn(n.props, Q.quoteBar))
const bubblesOf = (tree) => findAll(tree, (n) => n.props && Object.hasOwn(n.props, Q.bubble))

test('quote bubble projection and render: settled quote meta reaches node.data and draws above the body', async (t) => {
  const { definition, renderOnce } = await pageHarness(t)
  const full = settledNode(definition, { quoteMeta: Q.meta })
  assert.deepEqual(full.data.quote, Q.meta)

  const tree = renderOnce(full)
  const bubbles = bubblesOf(tree)
  assert.equal(bubbles.length, 1)
  assert.equal(bubbles[0].children.length, 2, 'bubble holds the quote bar then the Markdown body')
  const bars = quoteBarsOf(tree)
  assert.equal(bars.length, 1)
  assert.equal(bars[0].tag, 'button')
  assert.equal(textOf(bars[0]), Q.quote)
  assert.equal(bubbles[0].children[0], bars[0], 'the quote bar renders above the body')
  assert.equal(textOf(bubbles[0].children[1]), Q.text)
  assert.equal(textOf(bubbles[0]), Q.quote + Q.text)
})

test('a bubble without an owner\'s sentence has no bar, also when an old call names a quote that core never checked', async (t) => {
  const { definition, renderOnce } = await pageHarness(t)
  assert.equal(quoteBarsOf(renderOnce(settledNode(definition, { seq: 14 }))).length, 0)

  const callEvent = { type: 'tool/call', seq: 16, data: { turn: 1, name: 'message_user', callId: 'c1', arguments: JSON.stringify({ message: Q.text, quote: Q.quote }) } }
  const matched = definition.match['tool/call'](callEvent)
  const state = definition.start({}, { ...matched, event: callEvent, location: { turn: { turn: 1 } } })
  const node = definition.buildViewNode({ key: matched.id, id: matched.id, state, start: { event: callEvent, location: undefined }, current: new Map() })
  assert.equal(quoteBarsOf(renderOnce(node)).length, 0)
})

// The jump itself is seen on DSH's real page: integration-page-ui/tests/message-quote.test.mjs.
test('quote click: a message that is not on the page: the sentence unfolds, and folds again', async (t) => {
  const { page, document, definition, mountView } = await pageHarness(t)
  mountView(settledNode(definition, { quoteMeta: Q.meta }))
  const bar = () => quoteBarsOf(page.shim.treeOf('quote-case'))[0]
  document.querySelector = () => null
  for (const unfolded of [true, false]) {
    bar().props.onClick()
    await page.settle()
    assert.equal(Object.hasOwn(bar().props, Q.quoteExpanded), unfolded)
    // Two lines of it while it is folded, by the shared class.
    assert.equal([bar().children].flat().find(({ tag }) => tag === 'span').props.className, unfolded ? undefined : 'fb-two-lines')
  }
  assert.deepEqual(page.log.errors, [])
  const styles = page.styles().join('\n')
  for (const name of [Q.quoteBar, 'fb-two-lines', Q.quoteHighlight]) assert.ok(styles.includes(name), name)
})
