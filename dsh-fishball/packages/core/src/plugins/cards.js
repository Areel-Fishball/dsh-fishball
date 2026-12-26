/**
 * The owner's cards for plugins (DESIGN §43), worded in the language of DSH's Settings → Language preference, as the task board's
 * review cards are. A label is display text: the decision is read from the labels of every language, so a card shown before a language
 * change is still answered by what it showed.
 */
import { CARD_LANGUAGE } from 'fishball-shared/profile-language'
import { PLUGINS } from './constants.js'

const { kind: KIND, source: SOURCE } = PLUGINS
export const DECISION = Object.freeze({ yes: 'yes', no: 'no' })

const COPY = Object.freeze({
  [CARD_LANGUAGE.en]: Object.freeze({
    install: Object.freeze({ header: 'Install a plugin', question: (name, version) => `Install ${name} ${version}?`, yes: 'Install', no: 'Don’t install' }),
    builds: Object.freeze({ header: 'Install a plugin', question: (name) => `Let ${name} run install scripts?`, yes: 'Run them and install', no: 'Don’t install' }),
    remove: Object.freeze({ header: 'Uninstall a plugin', question: (name, version) => `Uninstall ${name} ${version}?`, yes: 'Uninstall', no: 'Keep it' }),
    from: '**From**', npm: 'npm', folder: (path) => `your folder ${path}`, why: '**Why this one**', listed: '**Fishball’s recommended list**', isListed: 'on it', notListed: 'not on it',
    replaces: '**Replaces**', scripts: '**Scripts of**',
    stays: 'The permission stays for these packages, also when the install fails.',
    rights: 'A plugin has the same rights as Fishball: it can read and write the files on this device and the model keys.',
    choose: 'Pick one of the two options.',
  }),
  [CARD_LANGUAGE.zh]: Object.freeze({
    install: Object.freeze({ header: '安装插件', question: (name, version) => `安装 ${name} ${version}？`, yes: '允许安装', no: '不装' }),
    builds: Object.freeze({ header: '安装插件', question: (name) => `允许 ${name} 运行安装脚本？`, yes: '允许并安装', no: '不装了' }),
    remove: Object.freeze({ header: '卸载插件', question: (name, version) => `卸载 ${name} ${version}？`, yes: '卸载', no: '不卸' }),
    from: '**来源**', npm: 'npm', folder: (path) => `你的文件夹 ${path}`, why: '**选它的理由**', listed: '**Fishball 推荐列表**', isListed: '在', notListed: '不在',
    replaces: '**替换现在的**', scripts: '**要运行脚本的包**',
    stays: '允许后对这些包一直有效，装不上也一样。',
    rights: '插件和 Fishball 同权限，能读写这台设备上的文件和模型密钥。',
    choose: '请在两个选项里选一个。',
  }),
})

/** Text from outside (npm, a model) as plain text on a Markdown card: one line, nothing that formats, no web or mail address to click. Only an address's ASCII goes: Chinese puts no space after it. */
const plain = (text) => text.replace(/\s+/g, ' ').replace(/(?:https?:\/\/|www\.)[\x21-\x7e]*/gi, '').replace(/(?<=\S)@/g, ' at ').replace(/[\\`*_~{}[\]<>#+!|$&]/g, '\\$&').trim()
const code = (text) => '`' + text.replace(/[`\r\n]/g, ' ') + '`'

/** Which of COPY's three cards `request` shows. */
const cardOf = (request) => (request.kind === KIND.remove ? 'remove' : request.builds === undefined ? 'install' : 'builds')

function detailOf(request, copy) {
  if (request.kind === KIND.remove) return undefined
  const line = (label, text) => `${label}: ${text}`
  if (request.builds !== undefined) return [line(copy.scripts, request.builds.map(code).join(', ')), copy.stays, copy.rights].join('\n\n')
  return [
    line(copy.from, request.source === SOURCE.folder ? copy.folder(code(request.folder)) : copy.npm),
    ...(request.source === SOURCE.folder ? [] : [line(copy.listed, request.recommended ? copy.isListed : copy.notListed)]),
    ...(request.replaces === undefined ? [] : [line(copy.replaces, request.replaces)]),
    ...(request.reason === undefined ? [] : [line(copy.why, plain(request.reason))]),
    copy.rights,
  ].join('\n\n')
}

/** The waiting panel's card of a request that waits for the owner (asks/waiting.js `questions`). */
export function pluginCard(request, language) {
  const copy = COPY[language]
  const words = copy[cardOf(request)]
  const detail = detailOf(request, copy)
  return {
    cardId: request.cardId, askedAt: request.askedAt, direct: true,
    question: {
      id: request.cardId, header: words.header, question: words.question(request.name, request.version),
      ...(detail === undefined ? {} : { detail }), options: [{ label: words.yes }, { label: words.no }], choiceRequired: true,
    },
  }
}

/** What the owner chose on `request`'s card, or undefined when the answer names neither option. */
export function pluginDecision(request, selected) {
  if (selected?.length !== 1) return undefined
  const card = cardOf(request)
  for (const copy of Object.values(COPY)) {
    if (selected[0] === copy[card].yes) return DECISION.yes
    if (selected[0] === copy[card].no) return DECISION.no
  }
  return undefined
}
/** Why an answer without a choice comes back. */
export const chooseReason = (language) => COPY[language].choose
