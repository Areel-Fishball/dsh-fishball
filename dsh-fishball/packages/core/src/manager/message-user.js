/**
 * Send a durable Markdown bubble on Fishball's page. DSH journals the accepted message as tool
 * result metadata for native and programmatic calls, so a replay needs no separate transcript
 * or prior call event. Core uses that same settlement to suppress the turn's final-reply bubble.
 *
 * Registered only into the scope the caller passes (the manager's own agent scope, through X2), never
 * globally, so no other agent gets it.
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { ASK_TOOL } from '../asks/constants.js'
import { renderJson } from '../tool-output.js'
import { MESSAGE_TOOL } from './message-tools.js'
import { ownerQuote } from './owner-quote.js'

/**
 * The tool's argument, its model-facing words and its result values. The model reads the result,
 * so a message the page would not draw (blank after trimming; the page applies the same rule) is
 * reported back as not shown rather than silently dropped.
 */
const MESSAGE = Object.freeze({
  description: 'Send a persistent Markdown message bubble to the owner, in their language. Use this for anything they should see; the final reply does not add a bubble after a successful send. '
    + 'A bubble is only for one-off information: the owner may scroll it away quickly, so anything that needs their response goes in an '
    + `${ASK_TOOL.fileCard} question card, never in a message. `
    + 'Keep one thing per bubble: send several short conclusion-first bubbles instead of one long mixed one. When answering a specific sentence of the owner or replying after a delay, pass quote with their sentence. '
    + 'For a local image, use ![alt](<absolute path>). In a program, await this tool after checking the results you are reporting; printing them does not send a message.',
  argumentDescription: 'The whole message for the user, as Markdown. It must not be blank.',
  quoteArgumentDescription: 'Optional: the words of the owner that this bubble answers, copied exactly. The owner\'s whole sentence is shown above the bubble, and a click on it goes to that message; words the owner did not write in this conversation are left out.',
  emptyCode: 'message-empty',
})

const RESULT = Object.freeze({
  shown: Object.freeze({ shown: true }),
  empty: Object.freeze({ shown: false, code: MESSAGE.emptyCode }),
})

/**
 * The tool's DSH definition (dsh-tools `defineTool`, as the reminder tools are defined). Its value carries the owner's
 * sentence (owner-quote.js) from the call to the message's metadata; the model reads only whether the message is shown.
 */
function messageToolDefinition(session) {
  const { send, argument, quoteArgument, meta, quoteMeta } = MESSAGE_TOOL
  return defineTool({
    name: send,
    description: MESSAGE.description,
    parameters: {
      [argument]: { type: 'string', required: true, description: MESSAGE.argumentDescription },
      [quoteArgument]: { type: 'string', description: MESSAGE.quoteArgumentDescription },
    },
    output: {
      schema: { type: 'json' }, render: (args, { [quoteMeta]: _quote, ...value }) => renderJson(args, value),
      presentationMeta: (args, { shown, [quoteMeta]: quote }) => (shown ? { [meta]: args[argument], ...(quote === undefined ? {} : { [quoteMeta]: quote }) } : {}),
    },
    async execute(args) {
      if (args[argument].trim() === '') return RESULT.empty
      const quote = ownerQuote(session.snapshotEvents(), args[quoteArgument])
      return quote === undefined ? RESULT.shown : { ...RESULT.shown, [quoteMeta]: quote }
    },
  })
}

/**
 * Register the tool into one scope's DSH `tools` service (the manager's agent scope).
 * @param {{register(definition: object): () => void}} tools - the scope's tools service.
 * @param {{snapshotEvents(): readonly object[]}} session - the Session the messages are sent in.
 * @returns {() => void} removes the tool; the X2 fiber also removes it when it is disposed.
 */
export function registerMessageTools(tools, session) {
  return tools.register(messageToolDefinition(session))
}
