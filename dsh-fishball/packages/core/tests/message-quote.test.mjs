/**
 * The quote bar's words (src/manager/owner-quote.js): only what the owner wrote in this Session, as whole sentences.
 * Techniques: DT (what the model names × what the owner wrote), EP (who wrote it), BVA (the length limit). The jump
 * is seen on DSH's real page: integration-page-ui/tests/message-quote.test.mjs.
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import { MESSAGE_TOOL } from '../src/manager/message-tools.js'

const { registerMessageTools } = await importBound(path.join(import.meta.dirname, '..', 'src', 'manager', 'message-user.js'))
const TEXT = '**Short answer.**'
const OWNER = Object.freeze({ kind: 'user' })
const wrote = (id, text, source = OWNER, surfaceOp = 'append') => ({ type: 'user/message', surfaceOp, data: { id, role: 'user', source, content: [{ type: 'text', text }] } })

function sender(events) {
  let definition
  registerMessageTools({ register(tool) { definition = tool; return () => {} } }, { snapshotEvents: () => events })
  return definition
}
/** Sends one bubble that names `quote`: the metadata the page draws. The model always reads that it was shown. */
async function sent(events, quote) {
  const tool = sender(events)
  const args = { message: TEXT, ...(quote === undefined ? {} : { quote }) }
  const value = await tool.execute(args)
  assert.deepEqual(tool.output.render(args, value).map(({ text }) => JSON.parse(text)), [{ shown: true }])
  return tool.output.presentationMeta(args, value)
}
const bar = (quote, messageId) => ({ [MESSAGE_TOOL.meta]: TEXT, [MESSAGE_TOOL.quoteMeta]: { quote, messageId } })
const PLAIN = { [MESSAGE_TOOL.meta]: TEXT }

const NOT_YET = 'The report looks good. Do not delete the old folder yet. Thanks!'
const ZH = '周报先放着。旧文件夹先不要删，等我确认；“备份”也留着！还有会议室订了吗？'
const LONG = 'x'.repeat(1000)
for (const [part, events, quote, expected] of [
  ['no quote', [wrote('m1', NOT_YET)], undefined, PLAIN],
  ['a blank quote', [wrote('m1', NOT_YET)], ' \n ', PLAIN],
  ['only punctuation', [wrote('m1', NOT_YET)], '...', PLAIN],
  ['a whole sentence', [wrote('m1', NOT_YET)], 'Do not delete the old folder yet.', bar('… Do not delete the old folder yet. …', 'm1')],
  ['invented words', [wrote('m1', NOT_YET)], 'Yes, delete the old folder.', PLAIN],
  ['words cut so that the sense turns round', [wrote('m1', NOT_YET)], 'delete the old folder', bar('… Do not delete the old folder yet. …', 'm1')],
  ['a part of a word', [wrote('m1', 'I will do it yesterday.')], 'yes', PLAIN],
  ['words over two sentences', [wrote('m1', NOT_YET)], 'folder yet. Thanks', bar('… Do not delete the old folder yet. Thanks!', 'm1')],
  ['words after a short form', [wrote('m1', 'Do not write to Mr. Smith today. Thanks.')], 'Smith today', bar('Do not write to Mr. Smith today. …', 'm1')],
  ['words after an example', [wrote('m1', 'Never touch other folders, e.g. Archive.')], 'archive', bar('Never touch other folders, e.g. Archive.', 'm1')],
  ['another line break and letter case', [wrote('m1', 'First.\nDo not  delete\tthe OLD folder')], 'do not delete the old folder', bar('… Do not  delete\tthe OLD folder', 'm1')],
  ['Chinese, cut', [wrote('m1', ZH)], '删，等我确认', bar('… 旧文件夹先不要删，等我确认；“备份”也留着！ …', 'm1')],
  ['Chinese, other punctuation', [wrote('m1', ZH)], '会议室订了吗?', bar('… 还有会议室订了吗？', 'm1')],
  ['Chinese, "not" left out', [wrote('m1', ZH)], '旧文件夹先删', PLAIN],
  ['words of Fishball that the owner quoted', [wrote('m1', 'no\n\n> Approve the plan.\n> Then send it.')], 'Approve the plan', PLAIN],
  ['words before a quote of Fishball', [wrote('m1', 'Not yet.\n > Approve the plan.')], 'not yet', bar('Not yet. …', 'm1')],
  ['words after a quote of Fishball', [wrote('m1', '> Approve\nthe plan is bad')], 'plan is bad', bar('… the plan is bad', 'm1')],
  ['words after a line break', [wrote('m1', 'Do not\napprove.')], 'approve', bar('Do not\napprove.', 'm1')],
  ['words after a line break, Chinese', [wrote('m1', '先不要\r\n批准。谢谢')], '批准', bar('先不要\r\n批准。 …', 'm1')],
  ['words after a line that ends in a colon', [wrote('m1', 'Do not:\ndelete it')], 'delete it', bar('Do not:\ndelete it', 'm1')],
  ['a list item', [wrote('m1', 'Do not do any of these:\n- delete it\n- send it')], 'delete it', bar('… - delete it …', 'm1')],
  ['a numbered list item, Chinese', [wrote('m1', '这些都不要做：\n1、删旧文件夹\n2、发邮件')], '发邮件', bar('… 2、发邮件', 'm1')],
  ['a new paragraph', [wrote('m1', 'Not now\n\nApprove it')], 'approve it', bar('… Approve it', 'm1')],
  ['twice: the one that says exactly it', [wrote('m1', 'Delete it'), wrote('m2', 'If it is old, delete it.')], 'delete it', bar('Delete it', 'm1')],
  ['twice, neither exactly: the newest', [wrote('m1', 'Please delete it.'), wrote('m2', 'If old, delete it.')], 'delete it', bar('If old, delete it.', 'm2')],
  ['twice, both exactly: the newest', [wrote('m1', 'Go on'), wrote('m2', 'Go on.')], 'go on', bar('Go on.', 'm2')],
  ['from another program under the owner\'s kind', [wrote('m1', NOT_YET, { kind: 'user', principal: { kind: 'app' } })], 'The report looks good', PLAIN],
  ['from a notice', [wrote('m1', NOT_YET, { kind: 'fishball-notice', form: 'plugin', pluginId: 'fbtest' })], 'The report looks good', PLAIN],
  ['a copy that is not in the chat', [wrote('m1', NOT_YET, OWNER, 'replace')], 'The report looks good', PLAIN],
  ['a sentence of 1000 letters', [wrote('m1', LONG)], LONG, bar(LONG, 'm1')],
  ['a sentence of 1001 letters', [wrote('m1', LONG + 'x')], LONG + 'x', PLAIN],
]) caseTest('MSG-QUOTE-DT-01', part, `the model names ${part} → the message is sent, with the owner's own whole sentence or without a bar`, async () => {
  assert.deepEqual(await sent(events, quote), expected)
})

test('MSG-QUOTE-EP-02 a blank message with a quote is not shown and leaves no metadata', async () => {
  const tool = sender([wrote('m1', NOT_YET)])
  const args = { message: ' ', quote: 'Thanks!' }
  const value = await tool.execute(args)
  assert.equal(value.shown, false)
  assert.deepEqual(tool.output.presentationMeta(args, value), {})
})
