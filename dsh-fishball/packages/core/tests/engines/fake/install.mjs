/**
 * Puts a fake coding agent (codex.mjs, …) on this machine as a program of its own, in a throwaway folder, and is the test's side of
 * its channel (agent.mjs says what the folder holds).
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { TEST_HOMES } from 'fishball-test-helpers/dsh-world'
import { RUNTIME } from 'fishball-test-helpers/runtime'

let count = 0
const VENDOR = path.join(import.meta.dirname, '..', 'vendor')

/**
 * @param kind - the fake's module name (codex, acp, claude); `command` the program's name
 * @param config - the agent's `config.json`; `schema` the vendor file it checks against
 */
export function installAgent({ kind, command, schema, config }) {
  const dir = path.join(TEST_HOMES, `fbtest-agent-${command}-${process.pid}-${++count}`)
  for (const folder of ['scripts', 'gates', 'bin']) fs.mkdirSync(path.join(dir, folder), { recursive: true })
  const program = path.join(dir, 'bin', command)
  fs.writeFileSync(program, [
    `#!${process.execPath}`,
    `import(${JSON.stringify(pathToFileURL(path.join(import.meta.dirname, kind + '.mjs')).href)}).then(({ main }) => main(${JSON.stringify(dir)}))`,
    '',
  ].join('\n'), { mode: 0o755 })
  const settings = { ajv: path.join(RUNTIME, 'ajv'), ...(schema === undefined ? {} : { schema: path.join(VENDOR, schema) }), ...config }
  const configFile = path.join(dir, 'config.json')
  const write = (value) => { fs.writeFileSync(configFile + '.new', JSON.stringify(value)); fs.renameSync(configFile + '.new', configFile) }
  write(settings)
  let names = 0
  const journal = (kindOf) => {
    let text = ''
    try { text = fs.readFileSync(path.join(dir, 'journal.jsonl'), 'utf8') } catch { return [] }
    // A program killed while it wrote leaves half a line, which the next one's continues: that one is no entry.
    const entries = text.split('\n').filter(Boolean).flatMap((line) => { try { return [JSON.parse(line)] } catch { return [] } })
    return kindOf === undefined ? entries : entries.filter(({ kind: is }) => is === kindOf)
  }
  return Object.freeze({
    dir, program, binDir: path.join(dir, 'bin'), journal,
    /** Changes the agent's behaviour; `undefined` takes a field away. Answers the undo. */
    set(patch) {
      const was = JSON.parse(fs.readFileSync(configFile, 'utf8'))
      write({ ...was, ...patch })
      return () => write(was)
    },
    /** The text of a message whose turn runs `steps`. */
    does(steps, words = 'fbtest work') {
      const name = `s${++names}`
      fs.writeFileSync(path.join(dir, 'scripts', name + '.json'), JSON.stringify(steps))
      return `${words} [[${name}]]`
    },
    open: (gate) => fs.writeFileSync(path.join(dir, 'gates', gate), ''),
    /** The lines the program got (`in`) or said (`out`) with this method, their params. */
    lines: (kindOf, method) => journal(kindOf).filter(({ message }) => message.method === method).map(({ message, pid }) => ({ pid, id: message.id, params: message.params })),
    remove: () => fs.rmSync(dir, { recursive: true, force: true }),
  })
}

/** Whether process `pid` still runs (a zombie does not). */
export function isAlive(pid) {
  try { process.kill(pid, 0) } catch { return false }
  try { return !/^State:\s+Z/m.test(fs.readFileSync(`/proc/${pid}/status`, 'utf8')) } catch { return true }
}
