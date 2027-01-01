/**
 * What a general preset rests on (DESIGN §51.3): one whole message that the owner wrote in this conversation, or their whole answer to one question
 * of a card. A part is none, so that words cannot be taken out of what they said. White space alone may differ.
 */
import { isAppendSurfaceEvent } from '@deepseek-ai/dsh-session'
import { admittedAnswerBlocks } from '../asks/questions.js'
import { answerText } from '../asks/question-shape.js'
import { HOST } from '../events/constants.js'
import { ownerMessages } from '../manager/direct-reply.js'
import { isProjectMessageSource } from '../manager/owner-source.js'
import { completeWakeItems } from '../wake-queue/message.js'

const even = (text) => text.replace(/\s+/gu, ' ').trim()
/** Whether more than lines quoted from somebody else (`> …`, as the page's own Quote text writes them) stands there. */
const hasOwn = (text) => text.split('\n').some((line) => !/^\s*(?:>|$)/u.test(line))
const isWhole = (text, quote) => hasOwn(text) && even(text) === even(quote)

/** The id of the newest owner's message or card answer in `session` that says `quote` and nothing else, or undefined. */
export function ownerSaid(session, quote) {
  const events = session.snapshotEvents()
  const written = ownerMessages(events).findLast(({ text }) => isWhole(text, quote))
  if (written !== undefined) return written.id
  for (const { data } of events.filter((event) => event.type === HOST.userMessage && isAppendSurfaceEvent(event)).toReversed()) {
    if (isProjectMessageSource(data)) continue
    for (const item of completeWakeItems(data) ?? []) {
      if (admittedAnswerBlocks(session.id, data.content, item) !== undefined && isWhole(answerText(item.ref.answer), quote)) return data.id
    }
  }
  return undefined
}
