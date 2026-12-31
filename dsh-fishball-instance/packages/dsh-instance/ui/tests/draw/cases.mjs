/**
 * The sidebar row's black-box cases: Fishball in the main DSH's own UI. One test per row of USE-CASES.md, named
 * `<id> <row> [SDK x] <title> (<spec rows>)`. Techniques, Use Cases first: UC (each flow), EP, BVA, decision tables
 * (each rule) and state transitions (each transition).
 *
 * Level: integration (world.mjs): this component's real host entry and browser chunks in the SDK's own Cordis loader,
 * over the instance's real call port and fakes of the rest of the locator and of DSH's page services. Nothing is launched.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { caseName } from '@dsh-instance/test-helpers/cases'
import { until } from 'dsh-test-support/wait'
import { ADMIT, ATTR, CALL, CHILD, EXPECT, FIXTURE, HTTP, MARKUP_TAGS, PAGE_HOST, PORTAL, REFUSAL, ROUTE, SERVICE, SLOT, TAG, TEXT, TOOL, UI, WAIT } from './constants.mjs'
import { attrOf, byTag, fishProps, hostWorld, openPage, press, subtreeOf, textIn, withAttr } from './world.mjs'

/** A case: its id, row, title and the spec rows it covers (in the name), run on `sdk`. */
const draw = (sdk, id, part, title, specs, fn) => test(caseName(sdk, id, part, title + ' (' + specs + ')'), { timeout: WAIT.testMs }, fn)
const P = FIXTURE
const relative = (absolute) => absolute.slice(ROUTE.absolutePrefix.length)

// --------------------------------------------------------------------------------------------- worlds

/** Host + page. */
export async function world(t, sdk, { host = {}, page: pageOptions = {} } = {}) {
  const w = await hostWorld(t, sdk, host)
  const page = await openPage(t, w, pageOptions)
  return { w, page }
}

// --------------------------------------------------------------------------------------------- page readers

/** Fishball's sidebar row and its panel share one id. */
export const hostedRows = (page) => page.entries(SLOT.fish).filter((entry) => entry.options.id === PORTAL.panelId)
/** A slot label as DSH resolves it (a function is called). */
export const labelOf = (entry) => (typeof entry.options.label === 'function' ? entry.options.label() : entry.options.label)
export const mountHostedFish = (page) => page.mount(SLOT.fish, fishProps(), (entry) => entry.options.id === PORTAL.panelId)
/** Opens the panel through the same service as the instance settings page's Open Fishball. */
export async function mountMain(page) {
  assert.ok(await page.waitFor(() => page.portal()), 'no hosted portal service')
  assert.equal(page.portal().open(), true, 'the hosted portal did not open')
  assert.equal(page.activePanel(), PORTAL.panelId)
  return page.mount(SLOT.main, {}, (e) => e.options.key === page.activePanel())
}
export const mountOverlay = (page) => page.mount(SLOT.overlay)
export const one = (nodes, what) => { assert.equal(nodes.length, 1, what + ': ' + nodes.length); return nodes[0] }
const fishNode = (view) => withAttr(view.tree(), ATTR.fishLight)[0]
export const noticeNode = (page) => withAttr(page.tree(), ATTR.notice)[0]
/** Waits for `n` POSTs to a host route (a harness wait). */
const posted = (page, route, n = EXPECT.once) => page.waitFor(() => page.posts(route).length >= n)

// --------------------------------------------------------------------------------------------- shared assertions

/** The services answer of `w`: status 200, exactly its keys. */
async function servicesOf(w) {
  const answer = await w.request('GET', ROUTE.services)
  assert.equal(answer.status, HTTP.ok, answer.text)
  assert.deepEqual(Object.keys(answer.json).sort(), [...ROUTE.servicesKeys].sort())
  return answer.json
}
/** Exactly `warns` instance-missing warning lines, and no line of it at another level. */
function assertDiagnostics(w, warns) {
  assert.equal(w.warns().length, warns, 'instance-missing warn lines: ' + JSON.stringify(w.diagnostics()))
  assert.equal(w.diagnostics().length, warns, 'instance-missing at another level')
  assert.deepEqual(w.errors(), [])
}
const assertNothingRegistered = (page) => assert.deepEqual(page.live().map((r) => r.slot), [], 'the row registered something')
const assertNoFrame = (view) => assert.deepEqual(byTag(view.tree(), TAG.iframe), [], 'an iframe was drawn')
const assertNoFrameRetry = (page) => assert.deepEqual(withAttr(page.tree(), ATTR.frameRetry), [], 'a Retry button of this row was drawn')
/** The hint view: the exact text, no iframe, no state tag. */
export function assertHint(view) {
  const hint = one(withAttr(view.tree(), ATTR.noInstance), 'hint nodes')
  assert.ok(textIn(hint).includes(TEXT.hint), 'hint text: ' + JSON.stringify(textIn(hint)))
  assertNoFrame(view)
  assert.deepEqual(withAttr(view.tree(), ATTR.embedState), [], 'a state tag beside the hint')
}
/** The hint is reached as the user does: the window is open (framed) and then the instance row is switched off. Returns the mounted view. */
export async function openThenLoseInstance(page, w) {
  const view = await mountMain(page)
  await assertFramed(page, view, w)
  await w.setInstance(true)
  assert.ok(await page.waitFor(() => withAttr(view.tree(), ATTR.noInstance).length > 0), 'no hint after the locator vanished')
  return view
}
/** The not-ready view (#77): state (+ code) tag, a Retry link to the instance's page, no frame, no hint. */
export async function assertNotReady(page, view, w, status) {
  assert.ok(await page.waitFor(() => withAttr(view.tree(), ATTR.embedState, status.state).length > 0), 'no state tag ' + status.state)
  if (status.code !== null) assert.equal(withAttr(view.tree(), ATTR.embedCode, status.code).length, EXPECT.once, 'no code tag ' + status.code)
  assertNoFrame(view)
  assert.deepEqual(withAttr(view.tree(), ATTR.noInstance), [], 'the hint beside a not-ready child')
  assertNoFrameRetry(page)
  const link = one(withAttr(view.tree(), ATTR.retryLink), 'Retry links')
  assert.equal(textIn(link), TEXT.settings)
  await press(page, link)
  assert.deepEqual(page.navigations, [{ openBundle: CHILD.bundle }], 'the Retry link does not open the instance settings page')
  assert.equal(w.child.retries, EXPECT.none, 'the window retried the child itself')
}
/** The ready view: the iframe src is exactly the last one-time url the locator minted (R-UI-02). */
export async function assertFramed(page, view, w) {
  assert.ok(await page.waitFor(() => byTag(view.tree(), TAG.iframe).length > 0), 'no iframe; the view shows ' + JSON.stringify(textIn(view.tree())))
  const frame = one(withAttr(view.tree(), ATTR.frame), 'frames')
  assert.equal(frame.props.src, w.child.admissions.at(-1).url, 'the frame src is not the admit url')
  return frame
}

export function registerUDrawCases(sdk) {
  // ============================================================ Use cases
  draw(sdk, 'UDRAW-UC-01', 'main', 'the window frames the one-time admit url and POSTs opened once', 'UIM-UC-01, R-UI-02, Q-G3, §13.6', async (t) => {
    const { w, page } = await world(t, sdk)
    assert.equal(hostedRows(page).length, EXPECT.once, 'sidebar rows')
    const view = await mountMain(page)
    assert.equal(withAttr(view.tree(), ATTR.embed).filter((n) => n.tag === TAG.section).length, EXPECT.once, 'section[data-fishball-embed]')
    await assertFramed(page, view, w)
    assert.equal(withAttr(view.tree(), ATTR.embedState, CHILD.ready.state).length, EXPECT.once, 'no ready state tag')
    assert.ok(await posted(page, ROUTE.opened), 'opened was not POSTed')
    assert.equal(page.posts(ROUTE.opened).length, EXPECT.once, 'opened POSTs per mount')
    assert.deepEqual(withAttr(view.tree(), ATTR.noInstance), [], 'a no-instance hint beside a ready child')
    assert.deepEqual(withAttr(view.tree(), ATTR.retryLink), [], 'a Retry link beside a ready child')
    assertNoFrameRetry(page)
  })
  draw(sdk, 'UDRAW-UC-01', 'A1', 'a non-loopback page host: "Open DSH at 127.0.0.1 to use Fishball", no frame, no ticket', 'UIM-UC-01 E4, UIM-EP-02 row 4, R-UI-02', async (t) => {
    const { w, page } = await world(t, sdk, { page: { host: PAGE_HOST.tunnel } })
    const view = await mountMain(page)
    assert.ok(await page.waitFor(() => withAttr(view.tree(), ATTR.hostnameRefused).length > 0), 'no [data-fishball-hostname-refused]')
    assert.ok(textIn(view.tree()).includes(TEXT.refused), 'refusal text: ' + textIn(view.tree()))
    assertNoFrame(view)
    assert.deepEqual(w.child.admissions, [], 'a ticket was minted for a non-loopback host')
  })
  draw(sdk, 'UDRAW-UC-01', 'post', 'there is no Retry route: child/retry is not registered', '#77, R-UI-03 amended', async (t) => {
    const { w } = await world(t, sdk)
    assert.ok(!w.connection.paths().includes(ROUTE.retry), 'the retry route is registered')
    assert.equal((await w.request('POST', ROUTE.retry, {})).status, ROUTE.notFound)
    assert.equal(w.child.retries, EXPECT.none)
  })

  draw(sdk, 'UDRAW-UC-04', 'main', 'Fishball notifies → the bubble shows the message as text with count 1; the fish is lit', 'R-FN-01', async (t) => {
    const { w, page } = await world(t, sdk)
    await mountOverlay(page)
    const fish = await mountHostedFish(page)
    w.call(TOOL.notify, { message: P.message })
    assert.ok(await page.waitFor(() => noticeNode(page)), 'no bubble')
    const notice = noticeNode(page)
    assert.equal(notice.tag, TAG.button, 'the bubble is not a button')
    assert.ok(textIn(notice).includes(P.message))
    assert.equal(textIn(one(withAttr([notice], ATTR.noticeCount), 'count nodes')), EXPECT.firstNotice)
    assert.equal(attrOf(notice, ATTR.noticeImportant), undefined, 'important styling on an ordinary notice')
    assert.equal(attrOf(fishNode(fish), ATTR.fishLight), ATTR.on)
  })
  draw(sdk, 'UDRAW-UC-04', 'A1', 'an important notice → the bubble and the fish are important', 'R-FN-01', async (t) => {
    const { w, page } = await world(t, sdk)
    await mountOverlay(page)
    const fish = await mountHostedFish(page)
    w.call(TOOL.notify, { message: P.message, important: true })
    assert.ok(await page.waitFor(() => withAttr(page.tree(), ATTR.noticeImportant, ATTR.yes).length > 0), 'no important bubble')
    assert.equal(attrOf(fishNode(fish), ATTR.fishImportant), ATTR.yes)
  })
  draw(sdk, 'UDRAW-EP-05', 'message markup', 'a notice with markup is shown as text, never interpreted', 'R-FN-01 (plain text)', async (t) => {
    const { w, page } = await world(t, sdk)
    await mountOverlay(page)
    w.call(TOOL.notify, { message: P.markupMessage })
    assert.ok(await page.waitFor(() => noticeNode(page)))
    assert.ok(textIn(noticeNode(page)).includes(P.markupMessage), 'the markup text is not shown literally')
    assert.deepEqual(subtreeOf(noticeNode(page)).filter((n) => MARKUP_TAGS.includes(n.tag)).map((n) => n.tag), [])
  })

  draw(sdk, 'UDRAW-UC-05', 'main', 'attention.signal lights the fish; important animates it; opening the window clears it', 'EXT-UC-04 main 2–3, §13.6, R-UI-04', async (t) => {
    const { w, page } = await world(t, sdk)
    const fish = await mountHostedFish(page)
    w.call(TOOL.signal, { important: true })
    assert.ok(await page.waitFor(() => attrOf(fishNode(fish), ATTR.fishLight) === ATTR.on), 'the fish is not lit')
    assert.equal(attrOf(fishNode(fish), ATTR.fishImportant), ATTR.yes)
    await mountMain(page)
    assert.ok(await page.waitFor(() => attrOf(fishNode(fish), ATTR.fishLight) === ATTR.off), 'the fish stayed lit after the window opened')
  })

  draw(sdk, 'UDRAW-UC-06', 'main', 'each of Fishball\'s four tools is answered here; a name outside them is unsupported-operation', 'EXT-UC-04 main 1, R-EXT-13, R-FN-01', async (t) => {
    const { w } = await world(t, sdk)
    assert.deepEqual(w.send(TOOL.notify, { message: P.message }), CALL.accepted)
    assert.deepEqual(w.send(TOOL.signal, { important: true }), CALL.accepted)
    assert.deepEqual(w.send(TOOL.state), { ok: true, data: { count: 1, important: true } })
    assert.deepEqual(w.send(TOOL.identity, { icon: null }), CALL.accepted)
    for (const name of ['embed-ui.other', 'constructor', 'notify']) assert.deepEqual(w.send(name), CALL.unsupported, name)
  })
  draw(sdk, 'UDRAW-UC-06', 'A1', 'the row disabled → its tools are unsupported-operation and the latch and the notice reset; enabled → answered again', 'R-EXT-13, §13.6, R-FN-01, EXT-UC-04', async (t) => {
    const { w } = await world(t, sdk)
    w.call(TOOL.signal, { important: true })
    w.call(TOOL.notify, { message: P.message })
    await w.setUi(true)
    for (const name of Object.values(TOOL)) assert.deepEqual(w.send(name), CALL.unsupported, name)
    await w.setUi(false)
    assert.deepEqual(w.send(TOOL.state), { ok: true, data: { count: 0, important: false } })
    const { notice, light } = await w.snapshot()
    assert.deepEqual([notice, light], [null, { on: false, important: false }], 'the notice or the light outlived the row')
  })

  draw(sdk, 'UDRAW-UC-08', 'main', 'no instance: one instance-missing warning; page false; the child routes 503 instance-missing; nothing registered and no chunk loaded', 'UIM-UC-02, R-UI-01, QD4', async (t) => {
    const { w, page } = await world(t, sdk, { host: { child: null } })
    assertDiagnostics(w, EXPECT.once)
    assert.equal((await servicesOf(w)).page, false)
    for (const [method, key] of ROUTE.guarded) {
      const answer = await w.request(method, ROUTE[key], method === 'POST' ? { view: ADMIT.views[0], lang: TEXT.langs[0] } : undefined)
      assert.deepEqual([answer.status, answer.json], [REFUSAL.instanceMissing.status, { ok: false, code: REFUSAL.instanceMissing.code }], key + ': ' + answer.text)
    }
    assertNothingRegistered(page)
    assert.deepEqual(page.chunks, [])
  })

  // ============================================================ EP-01: availability seen by the host half
  const HOST_ROWS = [
    { row: 1, label: 'the instance', host: {}, page: true, warns: 0 },
    { row: 2, label: 'no instance', host: { child: null }, page: false, warns: 1 },
    { row: 3, label: 'an instance of apiVersion 2', host: { child: { apiVersion: SERVICE.otherApiVersions[1] } }, page: false, warns: 1 },
    { row: '3 (BVA)', label: 'an instance of apiVersion 0', host: { child: { apiVersion: SERVICE.otherApiVersions[0] } }, page: false, warns: 1 },
    { row: 4, label: 'the instance row disabled', host: { child: { disabled: true } }, page: false, warns: 1 },
  ]
  for (const r of HOST_ROWS) {
    draw(sdk, 'UDRAW-EP-01', r.row, `${r.label} → page ${r.page}; ${r.warns} warning`, 'UIM-EP-01, R-UI-01', async (t) => {
      const w = await hostWorld(t, sdk, r.host)
      const services = await servicesOf(w)
      assert.equal(services.page, r.page)
      assertDiagnostics(w, r.warns)
      assert.deepEqual(services.routes, Object.fromEntries(ROUTE.routeKeys.map((key) => [key, relative(ROUTE[key])])), 'the routes, page-relative')
    })
  }

  // ============================================================ EP-02: what the browser half registers
  const PAGE_ROWS = [
    { row: 1, label: 'full', host: {}, drawn: true },
    { row: 2, label: 'no instance', host: { child: null } },
    { row: 5, label: 'the services read fails', host: {}, page: { failServices: true } },
  ]
  for (const r of PAGE_ROWS) {
    draw(sdk, 'UDRAW-EP-02', r.row, `${r.label} → ${r.drawn ? 'the row, its panel and the overlay, one each' : 'nothing registered'}`, 'UIM-EP-01, R-UI-08, QD4', async (t) => {
      const { page } = await world(t, sdk, { host: r.host, page: r.page })
      if (!r.drawn) { assertNothingRegistered(page); return }
      assert.deepEqual(page.live().map((x) => x.slot).sort(), [SLOT.fish, SLOT.main, SLOT.overlay].sort())
      assert.equal(page.entries(SLOT.main)[0].options.key, PORTAL.panelId)
      const fish = await mountHostedFish(page)
      assert.equal(withAttr(fish.tree(), ATTR.fishMark).filter((n) => n.tag === TAG.svg).length, EXPECT.once, 'the fish has no svg[data-fishball-mark]')
    })
  }

  // UDRAW-EP-03 and UDRAW-UC-01 A2 share the lifecycle rows in polish-cases.mjs.

  // ============================================================ EP-06: the page host
  draw(sdk, 'UDRAW-EP-06', 1, 'a page at localhost → the admission names localhost and the frame src is its url', 'UIM-EP-02 row 2, R-UI-02', async (t) => {
    const { w, page } = await world(t, sdk, { page: { host: PAGE_HOST.localhost } })
    await assertFramed(page, await mountMain(page), w)
    assert.equal(w.child.admissions.at(-1).hostname, PAGE_HOST.localhost)
  })

  // ============================================================ EP-07: withdrawn surfaces
  draw(sdk, 'UDRAW-EP-07', 1, 'the client is its entry and flat chunks DSH serves (client.<name>.js); client.records.js and client.marks.js are gone', 'Q-G4 = A, U-SHELL split', () => {
    assert.deepEqual(fs.readdirSync(UI.clientDir).sort(), [UI.clientEntry, ...UI.chunks].sort())
    for (const file of UI.goneChunks) assert.equal(fs.existsSync(path.join(UI.clientDir, file)), false, file)
  })
  draw(sdk, 'UDRAW-EP-07', 2, 'no tool.call.toolview, no conversation.chat.node and no sidebar.brand.* registration', 'Q-G4 = A, Q-U2, R-UI-11', async (t) => {
    const { page } = await world(t, sdk)
    assert.deepEqual(page.registrations.filter((r) => [...SLOT.withdrawn, ...SLOT.brand].includes(r.slot)).map((r) => r.slot), [])
  })
  draw(sdk, 'UDRAW-EP-07', 5, "the 'fishball' locale namespace has English and Chinese, and English holds every relayed label", 'R-UI-10 (labels from locale files), HAND-EP-02 row 7', async (t) => {
    const { page } = await world(t, sdk)
    const dicts = page.dictionaries.filter((d) => d.ns === TEXT.namespace).map((d) => d.dicts)
    assert.ok(dicts.length > 0, 'no fishball namespace registered')
    for (const lang of TEXT.langs) assert.ok(dicts.some((d) => d[lang] && Object.keys(d[lang]).length > 0), 'no ' + lang + ' dictionary')
    const english = new Set(dicts.flatMap((d) => Object.values(d.en ?? {})))
    assert.deepEqual(TEXT.dictionary.filter((s) => !english.has(s)), [], 'English labels missing')
  })

  // ============================================================ BVA
  draw(sdk, 'UDRAW-BVA-03', 'appReady', 'the diagnostic waits for appReady: 0 lines before it fires, exactly 1 after', 'R-UI-01 (once the app is ready)', async (t) => {
    const w = await hostWorld(t, sdk, { child: null, appReady: 'pending' })
    assertDiagnostics(w, EXPECT.none)
    w.ready.fire()
    await until(() => w.warns().length > 0)
    assertDiagnostics(w, EXPECT.once)
  })
  draw(sdk, 'UDRAW-BVA-03', 'per activation', 'one line per row activation: 1, still 1 after two page opens, 2 after a disable and re-enable', 'R-UI-01', async (t) => {
    const w = await hostWorld(t, sdk, { child: null })
    await openPage(t, w)
    await openPage(t, w)
    assertDiagnostics(w, EXPECT.once)
    await w.setUi(true)
    await w.setUi(false)
    await until(() => w.warns().length >= EXPECT.twice)
    assertDiagnostics(w, EXPECT.perActivation * EXPECT.twice)
  })
  draw(sdk, 'UDRAW-BVA-05', '1 / re-render / remount', 'opened is POSTed once per mount: 1, still 1 after a live re-render, 2 after unmount and mount', '§13.6, R-FN-01', async (t) => {
    const { w, page } = await world(t, sdk)
    const view = await mountMain(page)
    assert.ok(await posted(page, ROUTE.opened))
    w.child.notify()
    w.call(TOOL.signal, { important: false })
    await page.settle()
    assert.equal(page.posts(ROUTE.opened).length, EXPECT.once, 'opened again on a re-render')
    await view.unmount()
    await mountMain(page)
    assert.ok(await posted(page, ROUTE.opened, EXPECT.twice))
    assert.equal(page.posts(ROUTE.opened).length, EXPECT.twice)
  })

  // ============================================================ DT-01: the fish
  const FISH_RULES = [
    { rule: 1, cause: 'nothing', act: () => {}, light: ATTR.off, important: false },
    { rule: 2, cause: 'signal(false)', act: (w) => w.call(TOOL.signal, { important: false }), light: ATTR.on, important: false },
    { rule: 3, cause: 'signal(true)', act: (w) => w.call(TOOL.signal, { important: true }), light: ATTR.on, important: true },
    { rule: 4, cause: 'notify', act: (w) => w.call(TOOL.notify, { message: P.message }), light: ATTR.on, important: false },
    { rule: 5, cause: 'notify(important)', act: (w) => w.call(TOOL.notify, { message: P.message, important: true }), light: ATTR.on, important: true },
  ]
  for (const r of FISH_RULES) {
    draw(sdk, 'UDRAW-DT-01', 'rule ' + r.rule, `${r.cause} → fish light ${r.light}${r.important ? ', important' : ''}`, '§13.6, R-UI-04, R-FN-01, UIB-DT-01', async (t) => {
      const { w, page } = await world(t, sdk)
      const fish = await mountHostedFish(page)
      r.act(w)
      assert.ok(await page.waitFor(() => attrOf(fishNode(fish), ATTR.fishLight) === r.light), 'fish light ' + attrOf(fishNode(fish), ATTR.fishLight))
      assert.equal(attrOf(fishNode(fish), ATTR.fishImportant), r.important ? ATTR.yes : undefined, 'important flag')
      assert.equal(withAttr(fish.tree(), ATTR.fishMark).length, EXPECT.once, 'no fish mark')
    })
  }

  // UDRAW-DT-02: hint / not-ready / ready / refused are covered by UIPD-DRAW-HINT,
  // UIPD-DRAW-NOTREADY and UDRAW-UC-01 main / A1 without remounting each branch.

  // ============================================================ ST-03: the prompt
  draw(sdk, 'UDRAW-ST-03', '#1–#5', 'None → notify → Shown(1) → notify → Shown(2) → click → None → notify → Shown(1) → window opened → None', 'R-FN-01, UIB-ST-02', async (t) => {
    const { w, page } = await world(t, sdk)
    await mountOverlay(page)
    const count = () => textIn(withAttr(page.tree(), ATTR.noticeCount)[0] ?? '')
    assert.equal(noticeNode(page), undefined, '#0 a bubble with no notice')
    w.call(TOOL.notify, { message: P.message })
    assert.ok(await page.waitFor(() => count() === EXPECT.firstNotice), '#1')
    w.call(TOOL.notify, { message: P.message2 })
    assert.ok(await page.waitFor(() => count() === EXPECT.secondNotice), '#2')
    assert.ok(textIn(noticeNode(page)).includes(P.message2) && !textIn(noticeNode(page)).includes(P.message), 'the newer notice did not replace the text')
    await press(page, noticeNode(page))
    assert.ok(await posted(page, ROUTE.dismiss), 'dismiss was not POSTed')
    assert.ok(await page.waitFor(() => !noticeNode(page)), '#3: the bubble stayed after the click')
    w.call(TOOL.notify, { message: P.message })
    assert.ok(await page.waitFor(() => count() === EXPECT.firstNotice), '#4')
    await mountMain(page)
    assert.ok(await page.waitFor(() => !noticeNode(page)), '#5')
  })

  // ============================================================ ST-04: the instance comes and goes
  draw(sdk, 'UDRAW-ST-04', '#4', 'the instance row disabled → its light and notice go, page false; enabled → Fishball is answered again', 'R-EXT-13, EXT-ST-01', async (t) => {
    const w = await hostWorld(t, sdk)
    w.call(TOOL.notify, { message: P.message, important: true })
    await w.setInstance(true)
    assert.equal((await servicesOf(w)).page, false)
    const { notice, light } = await w.snapshot()
    assert.deepEqual([notice, light], [null, { on: false, important: false }])
    await w.setInstance(false)
    assert.equal((await servicesOf(w)).page, true)
    assert.deepEqual(w.send(TOOL.notify, { message: P.message }), CALL.accepted)
  })
  draw(sdk, 'UDRAW-ST-04', '#5', 'this row loaded before the instance\'s → Fishball is answered once the instance is there', 'R-EXT-13 (follows the services)', async (t) => {
    const w = await hostWorld(t, sdk, { uiFirst: true })
    assert.deepEqual(w.send(TOOL.notify, { message: P.message }), CALL.accepted)
  })

  // ============================================================ ST-05: the window follows the child
  draw(sdk, 'UDRAW-ST-05', '#1', 'a failed child becomes ready → the window frames it with no reload', 'UIM-UC-01 E1 amended by #77', async (t) => {
    const failed = CHILD.notReady.find((c) => c.code !== null)
    const { w, page } = await world(t, sdk, { host: { child: { status: failed } } })
    const view = await mountMain(page)
    assert.ok(await page.waitFor(() => withAttr(view.tree(), ATTR.retryLink).length > 0))
    w.child.set(CHILD.ready)
    assert.ok(await page.waitFor(() => byTag(view.tree(), TAG.iframe).length > 0, WAIT.followMs), 'the window did not follow the ready child')
    assert.equal(withAttr(view.tree(), ATTR.frame)[0].props.src, w.child.admissions.at(-1).url)
  })
}
