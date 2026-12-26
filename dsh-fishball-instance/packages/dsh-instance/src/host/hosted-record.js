/**
 * The host's record of the hosted Fishball's token entry: `<mainHome>/fishball/hosted.json`, private,
 * `{format, instanceId, entries}`: this instance's own stable id, which the connector knows the entry's owner by, and
 * the entry's key. No value. Versions before 1.5.0 listed every entry they had made, newest last, and wrote two more
 * fields; they are read, and the list becomes the one entry at the next write.
 *
 * It lives beside the runtime tree, not in it: uninstall and a runtime reset remove `<mainHome>/fishball/runtime`
 * whole, and a reinstalled child must still find its entry.
 */
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { exists, jsonPrivate, privateDirectory, validId, writePrivate } from '../native-runtime/files.js'
import { HOSTED, fail } from '../native-runtime/constants.js'

const validKey = (key) => typeof key === 'string' && key !== ''
const valid = (record) => record?.format === HOSTED.record.format && validId(record.instanceId) && Array.isArray(record.entries) && record.entries.every(validKey)

/**
 * @param {string} file - the record's path (its folder is created private when missing)
 * @returns {Promise<{instanceId: string, entryKey(): string | undefined, earlier(): readonly string[], setEntry(entryKey: string): Promise<void>}>}
 *   A missing file starts with a new id and no entry, written at once so the id is stable; a damaged one rejects
 *   `INVALID_HOSTED_RECORD` (deleting it is a safe repair: the next start makes a new entry). The memory copy changes
 *   only after its write succeeded.
 */
export async function openHostedRecord(file) {
  let record
  if (await exists(file)) {
    try { record = await jsonPrivate(file) } catch (error) { if (error instanceof SyntaxError) fail(HOSTED.code.record); throw error }
    if (!valid(record)) fail(HOSTED.code.record)
  } else {
    await privateDirectory(path.dirname(file))
    record = { format: HOSTED.record.format, instanceId: randomUUID(), entries: [] }
    await writePrivate(file, record)
  }
  const { instanceId } = record
  const earlier = Object.freeze([...record.entries])
  let current = earlier.at(-1)
  let writing = Promise.resolve()
  return Object.freeze({
    instanceId,
    entryKey: () => current,
    /** Every entry the file listed when it was opened. */
    earlier: () => earlier,
    /** Makes `entryKey` the entry. Writes run one after another. */
    setEntry(entryKey) {
      const run = writing.then(async () => {
        await writePrivate(file, { format: HOSTED.record.format, instanceId, entries: [entryKey] })
        current = entryKey
      })
      writing = run.catch(() => {})
      return run
    },
  })
}
