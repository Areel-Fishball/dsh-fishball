/**
 * The one import point of the module under test, `packages/dsh-connector/src/ui/index.js` (C-UI-BACKEND):
 *
 *   import { provideUi, UI_ROUTE } from '…/src/ui/index.js'
 *   provideUi(ctx, {handover, maxNoteBytes, logger}) → disposer
 *
 * The module is imported bound to one SDK (its `@deepseek-ai/*` imports resolve to that SDK's installed packages), as
 * every connector suite does. If the surface changes, only this file is adapted.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { INSTANCE } from 'dsh-connector-test-helpers/legacy'
import { importInstance } from 'dsh-connector-test-helpers/sdk'
import { SUBJECT, SURFACE } from './constants.mjs'
import { FakeCtx, FakeHandover, recordingLogger } from './fakes.mjs'

/** The UI backend module bound to `sdk`, with every relayed export present. */
export async function uiModule(sdk) {
  assert.ok(fs.existsSync(SUBJECT.entry), `${path.relative(process.cwd(), SUBJECT.entry)} does not exist (C-UI-BACKEND "Owns" packages/dsh-connector/src/ui/)`)
  const mod = await importInstance(sdk, path.relative(INSTANCE.dir, SUBJECT.entry))
  for (const name of SUBJECT.exports) assert.ok(mod[name] !== undefined, `src/ui/index.js exports no ${name}`)
  assert.equal(typeof mod[SUBJECT.factory], 'function', `${SUBJECT.factory} is not a function`)
  return mod
}

/** The backend not provided yet, over a fresh FakeHandover: `provide()` puts it on `ctx`. */
export async function provideTo(sdk, ctx, { handover = new FakeHandover(), maxNoteBytes = () => SURFACE.maxBodyBytes } = {}) {
  const mod = await uiModule(sdk)
  const logger = recordingLogger()
  return { mod, handover, logger, provide: () => mod[SUBJECT.factory](ctx, { handover, maxNoteBytes, logger }) }
}

/** The backend on a FakeCtx: `{mod, handover, logger, ctx, end}`; `end` is its disposer. Ended by `t`. */
export async function unitBackend(t, sdk, options) {
  const ctx = new FakeCtx()
  const { provide, ...made } = await provideTo(sdk, ctx, options)
  const end = provide()
  t.after(() => ctx.dispose())
  return { ...made, ctx, end }
}
