/** kept-sessions world op (child side of ../kept-sessions.test.mjs): the system rows' ops plus the board's task port. */
import { ops as systemOps } from '../system/ext.mjs'
import { FAKE_CORE } from '../system/constants.mjs'

export const ops = (input) => ({
  ...systemOps(input),
  /** The registered port's `method(args)`, as core calls it: its value or refusal value; `threw` when it rejects. */
  async boardPort({ method, args }) {
    try { return await globalThis[FAKE_CORE.stateKey].taskPort[method](args) } catch (error) { return { threw: String(error?.message ?? error) } }
  },
})
