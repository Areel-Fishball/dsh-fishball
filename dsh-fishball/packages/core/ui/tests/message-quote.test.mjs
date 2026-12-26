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
  otherQuote: 'Second sentence from earlier.',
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
  const full = settledNode(definition, { quoteMeta: { quote: Q.quote } })
  assert.equal(full.data.quote, Q.quote)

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

test('quote bubble compatibility: legacy arguments carry quote and missing/blank quote meta draw no bar', async (t) => {
  const { definition, renderOnce } = await pageHarness(t)
  const plain = settledNode(definition, { seq: 14 })
  assert.equal(plain.data.quote, undefined)
  const plainTree = renderOnce(plain)
  assert.equal(quoteBarsOf(plainTree).length, 0)
  assert.equal(textOf(bubblesOf(plainTree)[0]), Q.text)

  for (const bad of [null, 'text', {}, { quote: '   ' }, { quote: 7 }]) {
    const node = settledNode(definition, { quoteMeta: bad, seq: 15 })
    assert.equal(node.data.quote, undefined)
    assert.equal(quoteBarsOf(renderOnce(node)).length, 0, 'malformed or blank quote meta never draws an empty bar')
  }

  const args = { message: Q.text, quote: Q.otherQuote }
  const callEvent = { type: 'tool/call', seq: 16, data: { turn: 1, name: 'message_user', callId: 'c1', arguments: JSON.stringify(args) } }
  const matched = definition.match['tool/call'](callEvent)
  const state = definition.start({}, { ...matched, event: callEvent, location: { turn: { turn: 1 } } })
  const legacyNode = definition.buildViewNode({ key: matched.id, id: matched.id, state, start: { event: callEvent, location: undefined }, current: new Map() })
  assert.equal(legacyNode.data.quote, Q.otherQuote)
  assert.equal(textOf(quoteBarsOf(renderOnce(legacyNode))[0]), Q.otherQuote)
})

// The jump itself is seen on DSH's real page: integration-page-ui/tests/message-quote.test.mjs.
test('quote click: a quote no owner message says unfolds, and folds again', async (t) => {
  const { page, document, definition, mountView } = await pageHarness(t)
  mountView(settledNode(definition, { quoteMeta: { quote: Q.quote } }))
  const bar = () => quoteBarsOf(page.shim.treeOf('quote-case'))[0]
  document.querySelectorAll = () => []
  for (const unfolded of [true, false]) {
    bar().props.onClick({ currentTarget: null })
    await page.settle()
    assert.equal(Object.hasOwn(bar().props, Q.quoteExpanded), unfolded)
  }
  assert.deepEqual(page.log.errors, [])
  const styles = page.styles().join('\n')
  for (const name of [Q.quoteBar, Q.quoteExpanded, Q.quoteHighlight]) assert.ok(styles.includes(name), name)
})
