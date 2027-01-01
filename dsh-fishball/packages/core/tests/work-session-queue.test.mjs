/**
 * What becomes of a text the owner sent to a relayed work session (DESIGN §45.3 "When a text has arrived"; the contract is
 * `SEAM_WORK_SESSION`'s comment in fishball-shared/ui-seam): one that arrived is never listed as queued for good or as lost, though
 * the record shows it before the target answered the send; and what is queued or lost is listed again when he comes back to the
 * session. Same world as work-session.test.mjs, whose cases hold the plain send; here the target answers a send when the case says so.
 * Techniques: ST (sent, taken, in the record, lost, sent again, removed; left and opened again), DT (the target's answer × when it
 * comes; how he left × what the session did meanwhile; a task's status × what is kept), EP (how the record words a text; where the
 * same words were said before), BVA (the settling time of a late answer ± 1 ms; entries after the text against a page of the record).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { SEAM_WORK_SESSION } from 'fishball-shared/ui-seam'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import { OK, OTHER, OWNER_TEXT, QUIET_MS, R1, R2, SUBMISSION, SUBMISSION_2, TASK_STATUS, TYPED, boardOf, boardOfTasks, nothing, pendingOf, refused, seen, send, sends, shows, taskOf } from './work-session/owner.mjs'
import { RecordBook, STATE as SESSION_STATE } from './work-session/record.mjs'
import { ACTION, K1, REFUSAL, SESSION, TWIN, relayWorld } from './work-session/world.mjs'

const { WORK_SESSION } = await importBound(path.join(import.meta.dirname, '..', 'src', 'work-session', 'constants.js'))

const { leaseMs } = SEAM_WORK_SESSION
const { settleMs } = WORK_SESSION
/** Longer than a text may take to settle. */
const LONG_MS = 2 * settleMs
const THIRD = 's-3'
/** What the target says of a text: it took it, it refuses it, its answer never comes. */
const REPLY = Object.freeze({ taken: {}, refused: { refuse: K1.REFUSAL.queueFull }, none: { drop: true } })

/** An entry of the topic: a text that waits, and one that was lost. */
const waits = (submissionId = SUBMISSION, text = OWNER_TEXT) => ({ submissionId, text, lost: false })
const lost = (submissionId = SUBMISSION) => ({ ...waits(submissionId), lost: true })

/** The relay over a target that answers a text only when the case says so. */
async function lateWorld(t, options) {
  const unanswered = []
  const w = await relayWorld(t, { ...options, tool: () => new Promise((resolve) => { unanswered.push(resolve) }) })
  /** The owner sends a text and the target has it: `answer(reply)` is the target's answer, and resolves to what the page is told. */
  async function sending(relayId, more) {
    const told = send(w, relayId, more)
    await seen(() => unanswered.length > 0, () => 'precondition: the text is on its way')
    const answer = unanswered.shift()
    return { answer: (reply = REPLY.taken) => { answer(reply); return told } }
  }
  /** The owner sends a text and the target takes it. */
  return { ...w, sending, taken: async (relayId, more) => (await sending(relayId, more)).answer() }
}
/** Opens a session of the target whose record is followed from then on: its relay id. */
async function followed(w, more = {}) {
  const relayId = await w.opened(more)
  await w.live(more.sessionId)
  return relayId
}
/** `act` puts words in the record, and the relay reads them. */
async function recorded(w, relayId, act) {
  const count = () => w.session(relayId).log.texts().length
  const before = count()
  act(w.book)
  w.push()
  await seen(() => count() > before, () => 'precondition: the record was read')
}
const arrives = (w, relayId, text = OWNER_TEXT) => recorded(w, relayId, (book) => book.hear(text))
/** Time passes, and what comes of it is there. */
async function passes(w, ms) {
  await sleep(QUIET_MS)
  w.timers.pass(ms)
  await sleep(QUIET_MS)
}
/** The session's turn ends, and the time an idle session has to start on a text passes. */
async function rests(w, relayId) {
  w.book.end()
  w.push()
  await shows(w, relayId, 'state', SESSION_STATE.idle)
  await passes(w, settleMs)
}
/** An idle session that did not start on the owner's text, which `taken` sent: the relay id, the text lost. */
async function withLost(w, taken = (relayId) => send(w, relayId)) {
  w.book.state = SESSION_STATE.idle
  const relayId = await followed(w)
  assert.deepEqual(await taken(relayId), OK)
  await passes(w, settleMs)
  assert.deepEqual(pendingOf(w, relayId), [lost()], 'precondition: lost')
  return relayId
}
/** How a page goes away. */
const WAYS = [['leaves', (w) => w.leave()], ['lets its lease end', (w) => { w.timers.pass(leaseMs) }]]
const [[, leaves]] = WAYS
/** The page goes `away`, the session does `meanwhile`, the page comes back: the same relay id. */
async function leftAndBack(w, { away = leaves, meanwhile = () => {} } = {}) {
  await away(w)
  await nothing(w, 'away')
  await meanwhile(w.book)
  return followed(w)
}

// ------------------------------------------------------------------------------------------- a text that arrived

/** What happens between the send and its answer: [row, `(w, relayId)`, whether the relay has read the text by then] */
const BEFORE_THE_ANSWER = [
  ['the relay reads the record during the call', arrives, true],
  ['the answer comes at once after it', (w) => { w.book.hear(OWNER_TEXT); w.push() }, false],
  ['the whole turn is over', async (w, relayId) => { await arrives(w, relayId); await rests(w, relayId) }, true],
  ['the page left and came back, then the record gets it', async (w, relayId) => { await leftAndBack(w); await arrives(w, relayId) }, true],
]
for (const [row, act, read] of BEFORE_THE_ANSWER) {
  caseTest('WSC-ST-17', row, 'a text the record holds before the target answered the send (' + row + ') has arrived: it is not listed, not while the turn runs and not after the session went idle, and never as lost; the submission reached the target once and the board was told once', async (t) => {
    const board = boardOf()
    const w = await lateWorld(t, { port: board })
    w.book.state = SESSION_STATE.idle
    const relayId = await followed(w)
    const text = await w.sending(relayId)
    const askedAgain = send(w, relayId)
    w.book.start()
    await act(w, relayId)
    assert.deepEqual([await text.answer(), await askedAgain], [OK, OK])
    await shows(w, relayId, 'pending', [])
    await rests(w, relayId)
    assert.deepEqual(pendingOf(w, relayId), [])
    assert.deepEqual(w.listedSince(relayId).filter((entry) => read || entry.lost), [], 'listed')
    assert.deepEqual([sends(w).length, board.told.length], [1, 1])
  })
}
for (const [row, typed, recordedAs] of TYPED) {
  caseTest('WSC-EP-08', row, 'a text (' + row + ') has arrived however the record words it: in the record before the answer, and in it while nobody showed the session', async (t) => {
    const w = await lateWorld(t)
    w.book.start()
    const relayId = await followed(w)
    const text = await w.sending(relayId, { text: typed })
    await arrives(w, relayId, recordedAs)
    assert.deepEqual(await text.answer(), OK)
    await sleep(QUIET_MS)
    assert.deepEqual(w.listedSince(relayId), [], 'before the answer')
    assert.deepEqual(await w.taken(relayId, { text: typed, submissionId: SUBMISSION_2 }), OK)
    assert.deepEqual(pendingOf(w, relayId), [waits(SUBMISSION_2, typed)])
    await leftAndBack(w, { meanwhile: (book) => book.hear(recordedAs) })
    await sleep(QUIET_MS)
    assert.deepEqual(pendingOf(w, relayId), [], 'while nobody showed it')
  })
}
caseTest('WSC-ST-18', 'taken late', 'nothing is listed while the send has no answer, however long and whatever else the session says; taken, the text waits; in the record, it is gone for good', async (t) => {
  const w = await lateWorld(t)
  w.book.start()
  const relayId = await followed(w)
  const text = await w.sending(relayId)
  await recorded(w, relayId, (book) => book.say('on it'))
  await passes(w, LONG_MS)
  assert.deepEqual(w.listedSince(relayId), [], 'without an answer')
  assert.deepEqual(await text.answer(), OK)
  assert.deepEqual(pendingOf(w, relayId), [waits()])
  await passes(w, LONG_MS)
  assert.deepEqual(pendingOf(w, relayId), [waits()], 'while the turn runs')
  await arrives(w, relayId)
  await shows(w, relayId, 'pending', [])
  await rests(w, relayId)
  assert.deepEqual(pendingOf(w, relayId), [])
})
/** An idle session and a late answer: [row, what the session does before the answer, what the page does after it] */
const IDLE = [
  ['idle all the time', () => {}, () => {}],
  ['idle before the answer', async (w, relayId) => { w.book.start(); w.push(); await shows(w, relayId, 'state', SESSION_STATE.running); await rests(w, relayId) }, () => {}],
  ['left and opened again after the answer', () => {}, (w) => leftAndBack(w)],
]
for (const [row, before, after] of IDLE) {
  caseTest('WSC-BVA-06', row, 'the time an idle session has for a text counts from the target\'s answer, not from the send (' + row + '): it waits a millisecond before the end and is lost at it', async (t) => {
    const w = await lateWorld(t)
    w.book.state = SESSION_STATE.idle
    const relayId = await followed(w)
    const text = await w.sending(relayId)
    await before(w, relayId)
    await passes(w, LONG_MS)
    assert.deepEqual(w.listedSince(relayId), [], 'without an answer')
    assert.deepEqual(await text.answer(), OK)
    await after(w)
    assert.deepEqual(pendingOf(w, relayId), [waits()], 'just taken')
    await passes(w, settleMs - 1)
    assert.deepEqual(pendingOf(w, relayId), [waits()], 'a millisecond before')
    await passes(w, 1)
    assert.deepEqual(pendingOf(w, relayId), [lost()])
  })
}
for (const [row, reply, code] of [['refused', REPLY.refused, K1.REFUSAL.queueFull], ['without an answer', REPLY.none, REFUSAL.unsure]]) {
  for (const [when, wait] of [['at once', 0], ['late', LONG_MS]]) {
    caseTest('WSC-DT-12', `${row}, ${when}`, `a send that ends ${row}, ${when}, is never listed, not while it is on its way and not after the settling time; a refused one is not told to the board`, async (t) => {
      const board = boardOf()
      const w = await lateWorld(t, { port: board })
      w.book.state = SESSION_STATE.idle
      const relayId = await followed(w)
      const text = await w.sending(relayId)
      if (wait > 0) await recorded(w, relayId, (book) => book.say('something else'))
      await passes(w, wait)
      assert.deepEqual(await text.answer(reply), refused(code))
      await passes(w, LONG_MS)
      assert.deepEqual([pendingOf(w, relayId), w.listedSince(relayId)], [[], []])
      if (reply === REPLY.refused) assert.deepEqual(board.told, [])
    })
  }
}
for (const [row, replies] of [['the first', [REPLY.refused, REPLY.taken]], ['the second', [REPLY.taken, REPLY.refused]]]) {
  caseTest('WSC-DT-12', `${row} of two equal texts refused`, `of two equal texts on their way at once the record shows one and the target refuses ${row}: the other one arrived, and nothing is listed as lost`, async (t) => {
    const w = await lateWorld(t)
    w.book.start()
    const relayId = await followed(w)
    const texts = [await w.sending(relayId), await w.sending(relayId, { submissionId: SUBMISSION_2 })]
    await arrives(w, relayId)
    for (const [at, reply] of replies.entries()) assert.equal((await texts[at].answer(reply)).ok, reply === REPLY.taken)
    await rests(w, relayId)
    assert.deepEqual(pendingOf(w, relayId), [])
  })
}
caseTest('WSC-DT-12', 'a lost text sent again, refused', 'the record gets a lost text after all while the same words are on their way again, and the target refuses these: nothing is listed as lost', async (t) => {
  const w = await lateWorld(t)
  const relayId = await withLost(w, w.taken)
  const again = await w.sending(relayId, { submissionId: SUBMISSION_2 })
  w.book.start()
  await arrives(w, relayId)
  assert.equal((await again.answer(REPLY.refused)).ok, false)
  await rests(w, relayId)
  assert.deepEqual(pendingOf(w, relayId), [])
})

// ------------------------------------------------------------------------------------------- equal words

/** He removes the text `SUBMISSION`. */
const removes = (w, relayId) => w.ask(ACTION.forget, { relayId, submissionId: SUBMISSION })
/** A lost text sent again: [when the record shows it, whether that is before the answer, what ends the old one] */
const AGAIN = [['before the answer', true, removes], ['after the answer', false, removes], ['after the answer, and the old one too', false, arrives]]
for (const [row, early, ends] of AGAIN) {
  caseTest('WSC-ST-19', row, 'a lost text that is sent again: the record shows it once (' + row + ') → the new one arrived and never becomes lost, what remains is the old one, lost, until it is removed or arrives after all', async (t) => {
    const w = await lateWorld(t)
    const relayId = await withLost(w, w.taken)
    const again = await w.sending(relayId, { submissionId: SUBMISSION_2 })
    assert.deepEqual(pendingOf(w, relayId), [lost()], 'on its way')
    w.book.start()
    if (early) await arrives(w, relayId)
    assert.deepEqual(await again.answer(), OK)
    if (!early) {
      assert.deepEqual(pendingOf(w, relayId), [lost(), waits(SUBMISSION_2)])
      await arrives(w, relayId)
    }
    await shows(w, relayId, 'pending', [lost()])
    await rests(w, relayId)
    assert.deepEqual(pendingOf(w, relayId), [lost()], 'after the turn')
    assert.deepEqual(w.listedSince(relayId).filter((entry) => entry.lost && entry.submissionId === SUBMISSION_2), [], 'the new one was called lost')
    await ends(w, relayId)
    await shows(w, relayId, 'pending', [])
  })
}

const SAID_ID = 'said-before'
/** Where the same words were said before: [row, before the opening, while the session is shown, during the call] */
const SAID = [
  ['twice before the opening', (book) => { for (let n = 1; n <= 2; n += 1) book.hear(OWNER_TEXT) }, () => {}, () => {}],
  ['while it was shown, before the send', () => {}, arrives, () => {}],
  ['before the opening, and their entry is told again during the call', (book) => book.hear(OWNER_TEXT, { id: SAID_ID }), () => {}, (book) => book.put({ id: SAID_ID })],
]
/** What the page does: [id, row, before the answer, after it] */
const STAYS_OR_BACK = [
  ['WSC-EP-09', 'stays', () => {}, () => {}],
  ['WSC-EP-10', 'leaves after the answer and comes back', () => {}, (w) => leftAndBack(w)],
  ['WSC-EP-10', 'leaves before the answer and comes back', (w) => leftAndBack(w), () => {}],
]
for (const [id, page, beforeAnswer, afterAnswer] of STAYS_OR_BACK) {
  for (const [row, before, shown, during] of SAID) {
    caseTest(id, `${row}; the page ${page}`, `the same words said ${row} are no sign that a text arrived: the page ${page} and the text is listed as waiting, until the record gets them once more`, async (t) => {
      const w = await lateWorld(t)
      w.book.start()
      before(w.book)
      const relayId = await followed(w)
      await shown(w, relayId)
      const text = await w.sending(relayId)
      await recorded(w, relayId, (book) => { during(book); book.say('on it') })
      await beforeAnswer(w)
      assert.deepEqual(await text.answer(), OK)
      await afterAnswer(w)
      await sleep(QUIET_MS)
      assert.deepEqual(pendingOf(w, relayId), [waits()])
      await recorded(w, relayId, (book) => book.say('still on it'))
      await sleep(QUIET_MS)
      assert.deepEqual(pendingOf(w, relayId), [waits()], 'after the next words')
      await arrives(w, relayId)
      await shows(w, relayId, 'pending', [])
    })
  }
}
/** Two equal texts, and when the record gets the first: [id, row, `(w, relayId, answers)`: `answers()` is the target's to both] */
const TWO = [
  ['WSC-EP-09', 'before the answers', async (w, relayId, answers) => { await arrives(w, relayId); await answers() }],
  ['WSC-EP-10', 'while nobody showed the session', async (w, _relayId, answers) => { await answers(); await leftAndBack(w, { meanwhile: (book) => book.hear(OWNER_TEXT) }) }],
]
for (const [id, row, first] of TWO) {
  caseTest(id, 'two equal texts, one in the record ' + row, 'two equal texts need two entries in the record: with one of them there ' + row + ' one still waits, with the second none', async (t) => {
    const w = await lateWorld(t)
    w.book.start()
    const relayId = await followed(w)
    const texts = [await w.sending(relayId), await w.sending(relayId, { submissionId: SUBMISSION_2 })]
    await first(w, relayId, async () => { for (const text of texts) assert.deepEqual(await text.answer(), OK) })
    await sleep(QUIET_MS)
    assert.deepEqual(pendingOf(w, relayId).map((entry) => entry.lost), [false])
    await arrives(w, relayId)
    await shows(w, relayId, 'pending', [])
  })
}

// ------------------------------------------------------------------------------------------- left, and opened again

/** What the session did while nobody showed it: [row, in its record, what is listed when he is back, and once the settling time passed] */
const MEANWHILE = [
  ['still runs', (book) => book.say('still on it'), [waits()], [waits()]],
  ['ran out without it', (book) => { book.say('done'); book.end() }, undefined, [lost()]],
  ['got it and still runs', (book) => { book.hear(OWNER_TEXT); book.say('on it') }, [], []],
  ['got it and ran out', (book) => { book.hear(OWNER_TEXT); book.say('done'); book.end() }, [], []],
]
for (const [way, away] of WAYS) {
  for (const [row, meanwhile, atOnce, settled] of MEANWHILE) {
    caseTest('WSC-DT-13', `the page ${way}, the session ${row}`, `a queued text whose page ${way} while the session ${row}: back, and back once more, ${settled.length === 0 ? 'nothing is listed' : settled[0].lost ? 'it is listed as lost' : 'it is listed as waiting'}`, async (t) => {
      const w = await relayWorld(t)
      w.book.start()
      const relayId = await followed(w)
      assert.deepEqual(await send(w, relayId), OK)
      assert.deepEqual(pendingOf(w, relayId), [waits()])
      const since = w.frames()
      assert.equal(await leftAndBack(w, { away, meanwhile }), relayId)
      if (atOnce !== undefined) assert.deepEqual(pendingOf(w, relayId), atOnce, 'back')
      await passes(w, settleMs)
      assert.deepEqual(pendingOf(w, relayId), settled, 'settled')
      if (settled.length === 0) assert.deepEqual(w.listedSince(relayId, since), [], 'listed for a moment')
      await leftAndBack(w, { away })
      assert.deepEqual(pendingOf(w, relayId), settled, 'back once more')
    })
  }
}
/** Entries the record got after the text, in pages of three: the text on the newest page, first on the one before, and further back. */
const PAGE = 3
for (const count of [PAGE - 1, PAGE, 2 * PAGE]) {
  caseTest('WSC-BVA-07', `${count} entries after it, in pages of ${PAGE}`, `a text the record got while nobody showed the session, and ${count} entries after it, has arrived; with the same words only from before the send it still waits`, async (t) => {
    for (const arrived of [true, false]) {
      const book = new RecordBook({ pageEntries: PAGE })
      book.start()
      book.hear(OWNER_TEXT)
      const w = await relayWorld(t, { books: { [SESSION]: book } })
      const relayId = await followed(w)
      await send(w, relayId)
      await leftAndBack(w, { meanwhile: () => {
        if (arrived) book.hear(OWNER_TEXT)
        for (let n = 1; n <= count; n += 1) book.say('words ' + n)
      } })
      await sleep(QUIET_MS)
      assert.deepEqual(pendingOf(w, relayId), arrived ? [] : [waits()], `arrived: ${arrived}`)
    }
  })
}
for (const [way, away] of WAYS) {
  caseTest('WSC-ST-20', `a lost text, the page ${way}`, `a lost text whose page ${way} is still lost when he is back, and again; once the record got it while nobody showed the session it is gone`, async (t) => {
    const w = await relayWorld(t)
    const relayId = await withLost(w)
    for (let n = 1; n <= 2; n += 1) {
      await leftAndBack(w, { away })
      assert.deepEqual(pendingOf(w, relayId), [lost()], 'visit ' + n)
      await passes(w, settleMs)
      assert.deepEqual(pendingOf(w, relayId), [lost()], 'visit ' + n + ', settled')
    }
    await leftAndBack(w, { away, meanwhile: (book) => book.hear(OWNER_TEXT) })
    await sleep(QUIET_MS)
    assert.deepEqual(pendingOf(w, relayId), [])
  })
}
/** [row, the relay id of a session with a text like that] */
const REMOVED = [
  ['a lost text', withLost],
  ['a waiting text', async (w) => { w.book.start(); const relayId = await followed(w); await send(w, relayId); return relayId }],
]
for (const [row, prepared] of REMOVED) {
  for (const comesBackFirst of [false, true]) {
    caseTest('WSC-ST-21', `${row} removed ${comesBackFirst ? 'after coming back' : 'before leaving'}`, row + ' that he removed ' + (comesBackFirst ? 'after coming back' : 'before leaving') + ' is removed for good: gone at once, and not there at the next coming back', async (t) => {
      const w = await relayWorld(t)
      const relayId = await prepared(w)
      if (comesBackFirst) {
        await leftAndBack(w)
        assert.equal(pendingOf(w, relayId).length, 1, 'precondition: listed')
      }
      assert.deepEqual([await removes(w, relayId), pendingOf(w, relayId)], [OK, []])
      const since = w.frames()
      await leftAndBack(w)
      await passes(w, settleMs)
      assert.deepEqual([pendingOf(w, relayId), w.listedSince(relayId, since)], [[], []])
    })
  }
}
caseTest('WSC-EP-11', 'another session', 'a queued text is listed for its own session alone: not for another one of the target, nor for the one with its id on another target, whether both are shown or he goes from one to the other and back', async (t) => {
  const w = await relayWorld(t)
  const others = [{ sessionId: OTHER }, TWIN]
  w.book.start()
  const relayId = await w.opened()
  await send(w, relayId)
  for (const other of others) assert.deepEqual(pendingOf(w, await w.opened({ ...other, reader: R2 })), [], 'both shown')
  await w.leave(R2)
  for (const other of others) {
    const otherId = await w.opened(other)
    await sleep(QUIET_MS)
    assert.deepEqual(Object.keys(w.frame()), [otherId], 'precondition: he went there')
    assert.deepEqual(pendingOf(w, otherId), [], 'gone there')
    assert.equal(await w.opened(), relayId)
    assert.deepEqual(pendingOf(w, relayId), [waits()], 'and back')
  }
})
/** Left without an answer: [row, what the record gets while nobody shows the session, the target's answer, the page's, what is listed] */
const LEFT_UNANSWERED = [
  ['taken', () => {}, REPLY.taken, OK, [waits()]],
  ['taken, and the record has it', (book) => book.hear(OWNER_TEXT), REPLY.taken, OK, []],
  ['refused', () => {}, REPLY.refused, refused(K1.REFUSAL.queueFull), []],
  ['no answer', () => {}, REPLY.none, refused(REFUSAL.unsure), []],
]
for (const [row, meanwhile, reply, told, expected] of LEFT_UNANSWERED) {
  for (const answeredAway of [true, false]) {
    const when = answeredAway ? 'while nobody showed the session' : 'after he came back'
    caseTest('WSC-DT-14', `${row} ${when}`, `a text whose page left before the answer, which came ${when} (${row}): back, ${expected.length === 0 ? 'nothing is listed' : 'it is listed as waiting'}`, async (t) => {
      const w = await lateWorld(t)
      w.book.start()
      const relayId = await followed(w)
      const text = await w.sending(relayId)
      const answers = async () => { assert.deepEqual(await text.answer(reply), told) }
      await leftAndBack(w, { meanwhile: async (book) => { meanwhile(book); if (answeredAway) await answers() } })
      if (!answeredAway) {
        assert.deepEqual(pendingOf(w, relayId), [], 'without an answer')
        await answers()
      }
      await passes(w, LONG_MS)
      assert.deepEqual(pendingOf(w, relayId), expected)
    })
  }
}
/** Nothing waits when he leaves: [row, the target's answer to what he sent (undefined: he sent nothing), whether the record got it] */
const NOTHING_LEFT = [['nothing was sent', undefined, false], ['the text arrived', REPLY.taken, true], ['the text was refused', REPLY.refused, false], ['the answer never came', REPLY.none, false]]
for (const [row, reply, arrived] of NOTHING_LEFT) {
  caseTest('WSC-DT-15', row, 'left with nothing waiting (' + row + '), coming back lists nothing', async (t) => {
    const w = await lateWorld(t)
    w.book.start()
    const relayId = await followed(w)
    if (reply !== undefined) await (await w.sending(relayId)).answer(reply)
    if (arrived) await arrives(w, relayId)
    await shows(w, relayId, 'pending', [])
    const since = w.frames()
    await leftAndBack(w, { meanwhile: (book) => { book.say('done'); book.end() } })
    await passes(w, settleMs)
    assert.deepEqual([pendingOf(w, relayId), w.listedSince(relayId, since)], [[], []])
  })
}

// ------------------------------------------------------------------------------------------- the task closes

/** [the status the session's task gets, whether its page left before, whether its text is kept] */
const CLOSINGS = [[TASK_STATUS.done, false, false], [TASK_STATUS.done, true, false], [TASK_STATUS.dropped, true, false], [TASK_STATUS.submitted, true, true]]
for (const [status, left, kept] of CLOSINGS) {
  const page = left ? 'nobody shows the session' : 'the session is shown'
  caseTest('WSC-DT-16', `${status} while ${page}`, `a text queued on a session whose task becomes ${status} while ${page}: the task open again, after another session was opened in between, ${kept ? 'it is' : 'nothing of it is'} listed; what is queued on another task's session is kept`, async (t) => {
    const board = boardOfTasks(SESSION, OTHER, THIRD)
    const w = await relayWorld(t, { port: board })
    w.book.start()
    const relayId = await w.opened()
    const otherId = await w.opened({ sessionId: OTHER, reader: R2 })
    for (const id of [relayId, otherId]) assert.deepEqual(await send(w, id), OK)
    await w.leave(R2)
    if (left) await w.leave(R1)
    board.status[taskOf(SESSION)] = status
    if (!left) assert.deepEqual(await w.keep(R1), refused(REFUSAL.closed))
    await nothing(w, 'away')
    await w.opened({ sessionId: THIRD })
    board.status[taskOf(SESSION)] = TASK_STATUS.open
    assert.deepEqual([await w.opened(), await w.opened({ sessionId: OTHER, reader: R2 })], [relayId, otherId])
    await passes(w, settleMs)
    assert.deepEqual([pendingOf(w, relayId), pendingOf(w, otherId)], [kept ? [waits()] : [], [waits()]])
  })
}
for (const [row, answeredFirst] of [['before another session is opened', true], ['after another session was opened', false]]) {
  caseTest('WSC-ST-22', 'answered ' + row, 'a text the target takes only after its session\'s task closed, ' + row + ', is not kept: the task open again, nothing of it is listed', async (t) => {
    const board = boardOfTasks(SESSION, OTHER)
    const w = await lateWorld(t, { port: board })
    w.book.start()
    const relayId = await w.opened()
    const text = await w.sending(relayId)
    board.status[taskOf(SESSION)] = TASK_STATUS.done
    assert.deepEqual(await w.keep(), refused(REFUSAL.closed))
    await nothing(w, 'closed')
    const steps = [() => text.answer(), () => w.opened({ sessionId: OTHER })]
    for (const step of answeredFirst ? steps : steps.toReversed()) await step()
    board.status[taskOf(SESSION)] = TASK_STATUS.open
    await w.opened()
    await passes(w, settleMs)
    assert.deepEqual(pendingOf(w, relayId), [])
  })
}
