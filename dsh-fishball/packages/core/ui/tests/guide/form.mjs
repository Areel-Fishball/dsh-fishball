/** One of DSH's settings forms (`configForms.get`) as the guide's model reads and writes it, without a page. */
import { applyOps } from 'fishball-test-helpers/scripted-page'

export { settle } from 'fishball-test-helpers/wait'

/** `value` undefined: not read yet. `answer`: what the next write gives, true applies it. `listening()` counts its listeners. */
export function snapshotForm(value) {
  const listeners = new Set()
  const form = {
    writes: [], answer: true, listening: () => listeners.size,
    getSnapshot: () => ({ value }),
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
    set(next) { value = next; for (const listener of [...listeners]) listener() },
    async mutate(ops) {
      form.writes.push(structuredClone(ops))
      if (form.answer instanceof Error) throw form.answer
      if (form.answer) form.set(applyOps(value, structuredClone(ops)))
      return form.answer
    },
  }
  return form
}
