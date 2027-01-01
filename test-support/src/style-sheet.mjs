/**
 * A constructed style sheet (`new CSSStyleSheet()`) for pages that run without a browser.
 *
 * As in a browser, `insertRule(text, index = 0)` takes exactly ONE top-level rule: none, more than one or
 * broken text throws a `SyntaxError` DOMException that names the text, an index past the end an `IndexSizeError`.
 * A page that lists its rules as strings and inserts each one therefore fails here as it would there.
 * `replaceSync` / `replace` take any number of rules and, as a browser does, leave out the ones they cannot read.
 *
 * What a rule is, is decided by its outline alone: a prelude and one `{}` block, or an at-rule up to its `;`. What the
 * selector, the at-rule's name or the declarations say is not checked, so a text that passes here can still be refused
 * there (an unknown pseudo-class, an `@import`). One difference goes the other way: a browser closes what the
 * end of the text or of the line leaves open (a block, a string, a comment) and ends a statement without its `;`; here
 * those are errors. `cssText` is the rule as it was written, not a browser's serialisation.
 */

const ERROR = Object.freeze({ syntax: 'SyntaxError', index: 'IndexSizeError' })
const FAULT = Object.freeze({
  none: 'no rule', many: 'more than one rule', noBlock: 'text that is no rule', noSelector: 'a block without a selector', open: 'an unfinished rule',
})
const MARK = Object.freeze({ at: '@', block: '{', blockEnd: '}', end: ';', newline: '\n' })
/** What opens a group, and what closes it. Inside a group any other closer is plain text. */
const CLOSER = Object.freeze({ '{': '}', '(': ')', '[': ']' })
/** CSS reads each of these as one newline. */
const NEWLINE = /\r\n?|\f/g
/**
 * One step through a text: blanks or a comment; a string, an unquoted `url()` or a name, whatever braces they hold
 * or escape; one of those left open; else one character. A name is read whole, so that `my-url(` is not taken for `url(`.
 */
const STEP = new RegExp([
  String.raw`(?<blank>[ \t\n]+|/\*[^]*?\*/)`,
  String.raw`"(?:[^"\\\n]|\\[^])*"|'(?:[^'\\\n]|\\[^])*'`,
  String.raw`url\([ \t\n]*(?!["' \t\n])(?:[^)\\]|\\[^])*\)`,
  String.raw`(?<open>["']|/\*|url\([ \t\n]*(?!["' \t\n]))`,
  String.raw`[#@]?(?:[-\w]|[^\0-\x7f]|\\[^\n])+`,
  '[^]',
].join('|'), 'giu')

/** The top-level rules of a text in order, each as `{text, fault}`; `fault` says why it is none. */
function rulesIn(source) {
  const text = source.replace(NEWLINE, MARK.newline)
  const rules = []
  const closers = []
  let rule = null
  const finish = (end) => { rules.push({ text: text.slice(rule.from, end).trimEnd(), fault: rule.fault }); rule = null }
  for (const { 0: step, index, groups } of text.matchAll(STEP)) {
    if (groups.blank !== undefined) continue
    const first = rule === null
    if (first) rule = { from: index, statement: step.startsWith(MARK.at), fault: undefined }
    // From here on nothing can be told apart.
    if (groups.open !== undefined) { rule.fault = FAULT.open; break }
    if (closers.length > 0) {
      if (step !== closers.at(-1)) { if (Object.hasOwn(CLOSER, step)) closers.push(CLOSER[step]); continue }
      closers.pop()
      if (closers.length === 0 && step === MARK.blockEnd) finish(index + step.length)
    } else if (Object.hasOwn(CLOSER, step)) {
      if (first && step === MARK.block) rule.fault = FAULT.noSelector
      closers.push(CLOSER[step])
    } else if (step === MARK.end && rule.statement) finish(index + step.length)
    // No selector holds either of them; a browser drops the text with the block it runs into.
    else if (step === MARK.end || step === MARK.blockEnd) rule.fault = FAULT.noBlock
  }
  if (rule !== null) { rule.fault ??= closers.length > 0 || rule.statement ? FAULT.open : FAULT.noBlock; finish(text.length) }
  return rules
}

const asRule = ({ text }) => ({ cssText: text })
const fail = (method, why, name) => { throw new DOMException(`Failed to execute '${method}' on 'CSSStyleSheet': ${why}`, name) }

/** `insertRule`, `deleteRule`, `replaceSync`, `replace` and the live list `cssRules`, each rule as `{cssText}`. */
export class ConstructedStyleSheet {
  #rules = []

  get cssRules() { return this.#rules }

  insertRule(rule, index = 0) {
    const found = rulesIn(String(rule))
    const fault = found.length === 0 ? FAULT.none : found.find((one) => one.fault)?.fault ?? (found.length > 1 ? FAULT.many : undefined)
    if (fault) fail('insertRule', `${fault} in '${rule}'`, ERROR.syntax)
    const at = this.#at('insertRule', index, this.#rules.length)
    this.#rules.splice(at, 0, asRule(found[0]))
    return at
  }

  deleteRule(index) { this.#rules.splice(this.#at('deleteRule', index, this.#rules.length - 1), 1) }

  replaceSync(text) { this.#rules.splice(0, this.#rules.length, ...rulesIn(String(text)).filter((rule) => !rule.fault).map(asRule)) }

  async replace(text) { this.replaceSync(text); return this }

  /** The index as a browser reads it, an unsigned integer (-1 is far past the end); higher than `last` it throws. */
  #at(method, index, last) {
    const at = index >>> 0
    if (at > last) fail(method, `the index ${index} is past the end (${this.#rules.length} rules)`, ERROR.index)
    return at
  }
}
