/** What the accept-result and accept-finish rows do with a task's result, and where they look for it (DESIGN §46.1, §46.2). */
import assert from 'node:assert/strict'
import { json, P, STATUS, SPEC } from './world.mjs'

export const LOOKED = 'fbtest opened the page and compared it with the goal'
export const MISSING = 'fbtest the empty state is missing'
/** The owner's own card of `id`'s final review, in their deck. */
export const ownersCard = (w, id) => w.reviews().filter(({ cardId }) => cardId === w.card(id).review?.id)
/** The notices that ask the owner to look at a task with that title. */
export const asksFor = (notices, title) => notices.filter(({ message }) => message.includes('Awaiting review') && message.includes(title))
/** `id`'s result is its Project session's to look at, and nobody asks the owner for it. */
export function unchecked(w, id, label = 'unchecked') {
  const { status, review, title } = w.card(id)
  assert.deepEqual([status, review.checking, review.passed, review.direct], [STATUS.awaitingReview, true, undefined, undefined], label + ': ' + json(review))
  assert.deepEqual([ownersCard(w, id).length, asksFor(w.notices, title).length], [0, 0], label + ': the owner has no card and no notice')
}
/** What a Project session does with the review that waits now: passes it, leaves it to the owner, sends it back. */
const decide = (action, words) => (w, id, project = P.top) => w.act(project, action, { taskId: id, reviewId: w.card(id).review.id, ...words })
export const passed = decide('pass', { checked: LOOKED })
export const askedOwner = decide('ask_owner', { checked: LOOKED })
export const sentBack = decide('send_back', { text: MISSING })
/** The Project session marks the task as finished itself (§46.2). */
export const markedDone = (w, id, project = P.top) => w.lead(project, 'taskboard_update', { id, status: STATUS.done })
/** What the owner does with it. */
export const accepted = (w, id) => w.owner('approve', { taskId: id, reviewId: w.card(id).review.id, expectedVersion: w.task(id).version })
export const refusedByOwner = (w, id, feedback = 'fbtest the owner says no') => w.owner('sendBack', { taskId: id, reviewId: w.card(id).review.id, feedback })
/** The task submits and its Project session sends it back, `count` times. */
export async function rounds(w, id, count) {
  for (let i = 0; i < count; i += 1) {
    w.notices.length = 0
    await w.submit(id)
    unchecked(w, id, 'result ' + (i + 1))
    assert.equal((await sentBack(w, id)).ok, true, 'send-back ' + (i + 1))
  }
}
/** The ways a submitted result gets to the owner whatever the setting is (§46.2), each leaving it with them; `direct`: why, when nobody checked it. */
export const TO_OWNER = Object.freeze({
  'asked by its Project session': { go: async (w, id) => { await w.submit(id); assert.equal((await askedOwner(w, id)).ok, true) } },
  'sent back three times': { direct: 'sent-back', go: async (w, id) => { await rounds(w, id, SPEC.sendBacks); await w.submit(id) } },
  'nobody acted on it': { direct: 'unanswered', go: async (w, id) => { await w.submit(id); await w.turns(P.top, SPEC.tells) } },
})
/** `id`'s result is the owner's to decide on. */
export function withOwner(w, id, label) {
  const { status, review } = w.card(id)
  assert.deepEqual([status, review?.checking, ownersCard(w, id).length, w.open(id, 'review').length], [STATUS.awaitingReview, undefined, 1, 0], label + ': with the owner: ' + json(review))
}
