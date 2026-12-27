/**
 * The snapshot stream (src/host/stream.js) and what a snapshot states (state.js). R-FIX-CUI UI-02: a stream whose reader
 * does not drain stays bounded, whatever the number of changes, and its last frame is the current snapshot.
 * Techniques: BVA over the number of unread changes, state transitions (stalled → reading → ended).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { FIXTURE, TOOL } from '../draw/constants.mjs'
import { frameReader, hostHalf } from './world.mjs'

/** The queued frame and the latest one kept aside. */
const MAX_FRAMES = 2
const open = (h, signal) => h.streams.open(new Request('http://127.0.0.1/', { signal }))
const changes = (h, n) => { for (let i = 0; i < n; i++) h.call(TOOL.notify, { message: FIXTURE.message }) }

test('UIB-SNAP the snapshot is {hosted, identity, attention, notice, light}; hosted is what Fishball reported', () => {
  const h = hostHalf()
  assert.deepEqual(h.state.snapshot(), { hosted: { url: null, name: null }, identity: { icon: null, appearance: null }, attention: { count: 0, important: false }, notice: null, light: { on: false, important: false } })
  h.expose({ exposedUrl: 'https://fishball.example/', name: '鱼丸' })
  assert.deepEqual(h.state.snapshot().hosted, { url: 'https://fishball.example/', name: '鱼丸' })
  h.expose(undefined)
  assert.deepEqual(h.state.snapshot().hosted, { url: null, name: null }, 'no usable instance')
})
test('UIB-ST-03 a reading client gets the whole snapshot at once, then one frame per change, in order', async () => {
  const h = hostHalf()
  const reader = frameReader(open(h))
  assert.deepEqual(await reader.next(), h.state.snapshot())
  for (let i = 1; i <= 3; i++) {
    changes(h, 1)
    assert.equal((await reader.next()).notice.count, i)
    assert.equal(await reader.next(), 'waiting')
  }
  await reader.cancel()
  changes(h, 1)
  assert.deepEqual(h.warnings, [])
})
for (const n of [1, 2, 500]) {
  test(`RFC-UI02 BVA (N = ${n}, no reads): at most ${MAX_FRAMES} frames wait, the last is the current snapshot`, async () => {
    const h = hostHalf()
    const response = open(h)
    changes(h, n)
    const { frames, ended } = await frameReader(response).drain()
    assert.ok(frames.length <= MAX_FRAMES, frames.length + ' frames were queued')
    assert.deepEqual(frames.at(-1), h.state.snapshot())
    assert.equal(ended, false)
  })
}
test('RFC-UI02 ST (read → 1, 2 → read → 3 → drain): no frame older than one already read follows it', async () => {
  const h = hostHalf()
  const reader = frameReader(open(h))
  const read = [await reader.next()]
  changes(h, 2)
  read.push(await reader.next())
  changes(h, 1)
  read.push(...(await reader.drain()).frames)
  const counts = read.map((frame) => frame.notice?.count ?? 0)
  assert.deepEqual(counts, [...counts].sort((a, b) => a - b))
  assert.deepEqual(read.at(-1), h.state.snapshot())
})
for (const [how, end] of [['abort', (h, abort) => abort.abort()], ['close', (h) => h.streams.close()]]) {
  test(`RFC-UI02 ST (stalled → ${how}): the stream ends and later changes do not throw`, async () => {
    const h = hostHalf()
    const abort = new AbortController()
    const response = open(h, abort.signal)
    changes(h, 5)
    end(h, abort)
    changes(h, 1)
    const { frames, ended } = await frameReader(response).drain()
    assert.ok(ended && frames.length <= MAX_FRAMES)
    assert.deepEqual(h.warnings, [])
  })
}
test('UIB-ST-03 a stream asked for after close gets its one frame and ends', async () => {
  const h = hostHalf()
  h.streams.close()
  const { frames, ended } = await frameReader(open(h)).drain()
  assert.deepEqual([frames, ended], [[h.state.snapshot()], true])
})
