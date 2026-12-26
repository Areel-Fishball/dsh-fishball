import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'
import { MESSAGE_TOOL } from '../src/manager/message-tools.js'

const { registerMessageTools } = await importBound(path.join(import.meta.dirname, '..', 'src', 'manager', 'message-user.js'))
const { PERSONA_ROLE } = await importBound(path.join(import.meta.dirname, '..', 'src', 'persona.js'))

const Q = Object.freeze({
  text: '**Short answer.**',
  quote: 'Which build should I check?',
  long200: 'q'.repeat(200),
  over201: 'q'.repeat(201),
})

function toolDefinition() {
  let definition
  let disposed = false
  const disposer = registerMessageTools({
    register(tool) { definition = tool; return () => { disposed = true } },
  })
  assert.equal(disposed, false)
  assert.equal(definition.name, MESSAGE_TOOL.send)
  disposer()
  assert.equal(disposed, true)
  return definition
}

test('message_user quote parameters: optional strings within the 200 letter contract, persona aligned', async () => {
  const def = toolDefinition()
  assert.deepEqual(def.parameters.required, ['message'])
  assert.equal(def.parameters.properties[MESSAGE_TOOL.quoteArgument].type, 'string')
  assert.match(def.parameters.properties.quote.description, /200/)
  assert.equal(MESSAGE_TOOL.quoteMaxLength, 200)
  assert.match(PERSONA_ROLE, /\bquote\b/)
  assert.match(PERSONA_ROLE, /conclusion first/)
})

test('message_user quote meta and execute: valid quote, exact boundary and compatibility without quote', async () => {
  const def = toolDefinition()
  const messageOnly = { message: Q.text }
  const fullArgs = { message: Q.text, quote: Q.quote }
  const fullMeta = def.output.presentationMeta(fullArgs, await def.execute(fullArgs))
  assert.deepEqual(fullMeta, {
    [MESSAGE_TOOL.meta]: Q.text,
    [MESSAGE_TOOL.quoteMeta]: { quote: Q.quote },
  })

  const boundaryArgs = { message: Q.text, quote: Q.long200 }
  const boundaryResult = await def.execute(boundaryArgs)
  assert.deepEqual(boundaryResult, { shown: true })
  assert.deepEqual(def.output.presentationMeta(boundaryArgs, boundaryResult), {
    [MESSAGE_TOOL.meta]: Q.text,
    [MESSAGE_TOOL.quoteMeta]: { quote: Q.long200 },
  })

  const legacyMeta = def.output.presentationMeta(messageOnly, await def.execute(messageOnly))
  assert.deepEqual(legacyMeta, { fishballMessage: Q.text }, 'sends without quote keep the exact legacy string meta')
})

test('message_user quote limits: an oversized quote is refused and never projected into meta', async () => {
  const def = toolDefinition()
  for (const [args, code, directMeta] of [
    [{ message: Q.text, quote: Q.over201 }, 'quote-too-long', { [MESSAGE_TOOL.meta]: Q.text }],
  ]) {
    const value = await def.execute(args)
    assert.deepEqual(value, { shown: false, code })
    assert.deepEqual(def.output.presentationMeta(args, value), {}, 'refused sends write no meta')
    assert.deepEqual(def.output.presentationMeta(args, { shown: true }), directMeta,
      'presentationMeta also drops an over-limit field against direct calls')
  }
})
