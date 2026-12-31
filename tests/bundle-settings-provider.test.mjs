import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const BUNDLE = Object.freeze({
  name: 'dsh-fishball-bundle',
  settingsSection: 'settings.section',
  configure: 'plugins.bundle.config',
})

test('the all-in-one client exposes Configure without loading a chunk or registering a native Settings shell', async () => {
  let entry
  const file = import.meta.resolve(BUNDLE.name + '/client')
  runInNewContext(readFileSync(new URL(file), 'utf8'), {
    window: { __ModuleLoader__: { load: (registration) => { entry = registration } } },
  }, { filename: file })
  assert.equal(entry?.id, BUNDLE.name)
  const chunks = []
  const plugins = []
  const registrations = []
  const require = Object.assign((name) => {
    assert.equal(name, 'react')
    return {}
  }, {
    async: async (file) => { chunks.push(file); return {} },
  })
  const ctx = {
    effect: (run) => run(),
    plugin: (plugin) => plugins.push(plugin.name),
    locale: { bind: () => () => '', register() {} },
    slots: {
      inject: (_name, run) => run(),
      register: ({ name, key }) => registrations.push([name, key]),
    },
  }
  entry.factory(require).apply(ctx)

  assert.deepEqual(chunks, [], 'the root client requests no chunk')
  assert.deepEqual(plugins, [], 'and starts no part of its own')
  assert.deepEqual(registrations.filter(([name]) => name === BUNDLE.settingsSection), [])
  assert.deepEqual(registrations.filter(([name]) => name === BUNDLE.configure), [[BUNDLE.configure, BUNDLE.name]])
})
