/** DSH's request as the one message an agent gets. */
import { EARLIER, TEXT } from './constants.js'

const text = (value) => ({ type: 'text', text: value })
export const textOf = (content = []) => content.map((block) => (block.type === 'text' ? block.text : block.type === 'tool-call' ? `[${block.name} ${block.arguments}]` : block.type === 'reasoning' ? '' : `[${block.type}]`)).filter(Boolean).join('\n')

/** Fishball's instructions, whole or what changed in them; nothing when the agent has them. */
export function instructionBlocks({ kind, text: words, mark }) {
  if (kind === 'none' || words === '') return []
  return [text(`${kind === 'full' ? TEXT.lead + '\n\n' : ''}<fishball-instructions version="${mark}"${kind === 'changed' ? ' replaces="earlier"' : ''}>\n${words}\n</fishball-instructions>`)]
}

/** The owner's words as they are; anything else with where it comes from, so that it is never taken for theirs. */
export const messageBlocks = ({ source, content }) => (source?.kind === 'user' ? [...content]
  : [text(`<message from="${source?.kind ?? 'dsh'}">`), ...content, text('</message>')])

/** The conversation so far for an agent that was not there: the newest part that fits. */
export function earlierBlocks(messages) {
  const lines = []
  let left = EARLIER.chars
  for (const { role, source, content } of messages.filter((message) => message.role !== 'system' && message.source?.kind !== EARLIER.context).reverse()) {
    const words = textOf(content)
    const line = `${role === 'user' && source?.kind !== 'user' ? source?.kind : role}: ${role === 'tool' ? words.slice(0, EARLIER.resultChars) : words}`
    if (line.length > left) { lines.push('…'); break }
    left -= line.length
    lines.push(line)
  }
  return lines.length === 0 ? [] : [text(`<conversation-so-far>\n${lines.reverse().join('\n\n')}\n</conversation-so-far>`)]
}
