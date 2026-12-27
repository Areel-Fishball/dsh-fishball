/** The sidebar state's live-change stream: one frame at once, then one per change. */
import { HTTP, LOG, SSE } from './constants.js'

/**
 * The open event streams. `open(request)` answers one stream; `publish()` sends the snapshot now
 * to every open one; `close()` ends them all. A stream ends when its request aborts, when its
 * reader cancels, or when a write to it fails (a browser that went away between abort and cleanup).
 * After `close()` a new request gets a stream that ends at once, after its one frame.
 *
 * Bounded per reader (review UI-02): a frame is a whole current-state snapshot, not a ledger entry,
 * so a reader that does not drain needs only the latest one. Each stream queues at most
 * `SSE.queuedFrames` frames (its strategy's high-water mark) and keeps one more, the latest, aside;
 * a newer snapshot replaces that one, and `pull` (the reader made room) queues it. A stalled
 * browser therefore holds a constant number of frames however many changes Fishball causes, and
 * when it drains, its last frame is the current state.
 * @param snapshot - `() => Snapshot`
 * @param logger - `{warn}`: a snapshot that throws while publishing is logged, never thrown into
 *   the change that caused it (that change has already taken effect)
 */
export function createStreams(snapshot, logger) {
  const encoder = new TextEncoder()
  const open = new Set()
  let closed = false
  const frame = (value) => encoder.encode(SSE.prefix + JSON.stringify(value) + SSE.suffix)

  function start(request) {
    let stream
    // Built before the stream is tracked, so a snapshot that throws leaves no stream behind (the
    // route then fails as a whole).
    const first = frame(snapshot())
    /** The latest frame the reader had no room for yet, or undefined (see above). */
    let pending
    let controller
    const enqueue = (bytes) => { try { controller.enqueue(bytes) } catch { stream.end() } }
    const body = new ReadableStream({
      start(streamController) {
        controller = streamController
        const end = () => {
          if (!open.delete(stream)) return
          request.signal?.removeEventListener('abort', end)
          pending = undefined
          try { controller.close() } catch { /* already closed by the reader */ }
        }
        stream = {
          end,
          // While a frame is held aside, a newer one replaces it there, even if the queue has room
          // again: the reader can empty the queue while a pull is still running, and a direct
          // enqueue would then be followed by the older held frame (review of R-FIX-CUI).
          push(bytes) {
            if (pending === undefined && controller.desiredSize > 0) enqueue(bytes)
            else pending = bytes
          },
        }
        open.add(stream)
        request.signal?.addEventListener('abort', end, { once: true })
        stream.push(first)
        if (closed || request.signal?.aborted) end()
      },
      pull() {
        if (pending === undefined) return
        const bytes = pending
        pending = undefined
        enqueue(bytes)
      },
      cancel: () => stream?.end(),
    }, new CountQueuingStrategy({ highWaterMark: SSE.queuedFrames }))
    return new Response(body, { status: HTTP.ok, headers: HTTP.eventStream })
  }

  return Object.freeze({
    open: start,
    publish() {
      if (open.size === 0) return
      let bytes
      try { bytes = frame(snapshot()) } catch (error) {
        logger.warn(LOG.publishFailed, error?.code ?? error?.name ?? typeof error)
        return
      }
      for (const stream of [...open]) stream.push(bytes)
    },
    close() {
      closed = true
      for (const stream of [...open]) stream.end()
    },
  })
}
