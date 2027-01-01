/**
 * The row of a kind of work's DSH preset (native.js) that adds its text to the system prompt. A session keeps the text it started with: what
 * its own log already holds goes before what the preset says now, also after a restart or a compaction.
 */
import z from '@deepseek-ai/schemastery'
import { PRESETS } from './constants.js'

const EVENT = 'system/message'
export const name = 'fishball-preset-text'
export const inject = ['systemPrompt']
export const Config = z.object({ text: z.string().required() })

/** The text of section `section` as `session` first got it, or undefined. */
export function firstTextOf(session, section) {
  for (const { type, data } of session?.snapshotEvents?.() ?? []) {
    if (type !== EVENT) continue
    const found = data?.message?.source?.sections?.find(({ name: at, state }) => at === section && state === 'active')
    const text = found === undefined ? undefined : data.message.content?.[found.contentIndex]?.text
    if (typeof text === 'string' && text !== '') return text
  }
  return undefined
}

export function apply(ctx, { text }) {
  const held = new WeakMap()
  ctx.systemPrompt.section({
    ...PRESETS.kind, interpolate: false,
    text: ({ session } = {}) => {
      if (session === undefined) return text
      if (!held.has(session)) held.set(session, firstTextOf(session, PRESETS.kind.name) ?? text)
      return held.get(session)
    },
  })
}
