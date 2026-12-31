/** The host half without a page: its state, tools and streams over a fake exposure, and a reader of its streams. */
import assert from 'node:assert/strict'
import { createUiState } from '../../src/host/state.js'
import { createStreams } from '../../src/host/stream.js'
import { uiCalls } from '../../src/host/tools.js'
import { SSE } from '../draw/constants.mjs'

export const json = (value) => JSON.stringify(value)

/** `call` is what the wire's calls reach; `published` counts the frames an open stream is owed. */
export function hostHalf() {
  let exposure = { exposedUrl: null, name: null }
  let published = 0
  const warnings = []
  const streams = createStreams(() => state.snapshot(), { warn: (...args) => warnings.push(args) })
  const state = createUiState({ exposure: () => exposure, changed: () => { published += 1; streams.publish() } })
  return { state, streams, warnings, call: uiCalls(state), published: () => published, expose(next) { exposure = next } }
}

/** Reads one stream frame by frame: `next()` answers the next snapshot, undefined at the stream's end, or 'waiting' when none is due. */
export function frameReader(response) {
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let pending
  return {
    async next() {
      pending ??= reader.read()
      const idle = new Promise((resolve) => setTimeout(resolve, 20, 'waiting'))
      const got = await Promise.race([pending, idle])
      if (got === 'waiting') return got
      pending = undefined
      if (got.done) return undefined
      const text = decoder.decode(got.value)
      assert.ok(text.startsWith(SSE.prefix) && text.endsWith(SSE.end), 'not one event: ' + json(text))
      return JSON.parse(text.slice(SSE.prefix.length, -SSE.end.length))
    },
    /** Every frame due now; `ended` says whether the stream is over. */
    async drain() {
      const frames = []
      for (;;) {
        const frame = await this.next()
        if (frame === 'waiting') return { frames, ended: false }
        if (frame === undefined) return { frames, ended: true }
        frames.push(frame)
      }
    },
    cancel: () => reader.cancel(),
  }
}
