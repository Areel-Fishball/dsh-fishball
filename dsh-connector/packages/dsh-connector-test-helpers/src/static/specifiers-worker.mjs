/**
 * Worker for the static package checks: reads every module specifier a JS file names. It runs with
 * `--expose-internals` (WORKER.execArgv) for the acorn copy built into Node itself (acorn.mjs).
 *
 * Input (workerData): { files: string[] (absolute) }.
 * Output (one message): { results: { [file]: { error?: string, refs: {kind, specifier}[] } } }.
 */
import { parse, walk } from './acorn.mjs'
import { analyzeFiles } from './worker.mjs'

const KIND = Object.freeze({
  static: 'static', dynamic: 'dynamic-import', require: 'require', chunk: 'require.async', requireResolve: 'require.resolve', metaResolve: 'import.meta.resolve',
})

/** A literal string argument (a plain string or a template with no expressions), else null. */
function literal(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked
  return null
}

/** Every specifier one file names: import/export-from, import(), require(), require.async(), require.resolve(), import.meta.resolve(). */
function references(source) {
  const refs = []
  const add = (kind, node) => refs.push({ kind, specifier: literal(node) })
  walk.full(parse(source), (node) => {
    if ((node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration' || node.type === 'ExportNamedDeclaration') && node.source) add(KIND.static, node.source)
    else if (node.type === 'ImportExpression') add(KIND.dynamic, node.source)
    else if (node.type === 'CallExpression') {
      const { callee } = node
      if (callee.type === 'Identifier' && callee.name === 'require') add(KIND.require, node.arguments[0])
      else if (callee.type === 'MemberExpression') {
        const member = callee.property?.name
        if (callee.object.type === 'Identifier' && callee.object.name === 'require') {
          if (member === 'resolve') add(KIND.requireResolve, node.arguments[0])
          else if (member === 'async') add(KIND.chunk, node.arguments[0])
        } else if (callee.object.type === 'MetaProperty' && member === 'resolve') add(KIND.metaResolve, node.arguments[0])
      }
    }
  })
  return refs
}

analyzeFiles((source) => ({ refs: references(source) }), () => ({ refs: [] }))
