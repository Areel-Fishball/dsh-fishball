/**
 * The Fishball page's pairing copy (task F-PAIR; R-ID-07, R-ID-10, R-NAME-03; cases AUTH-UC-05,
 * NAME-DT-03). PROPOSED wording (W3 question P-3): the user reviews the en and zh lists at the W3
 * merge. Data only: frozen strings and pure template formatters that interpolate names only.
 * src/pairing/index.js `pairingView` draws it from core's `fishballInstance.ui.pairing.state()`
 * (K3a `ui.d.ts`; R-FIX-FUI); moved here from core's `ui/pairing` by F-UI.
 *
 * Keys are the property names of the words they draw: `PAIRING_STATE` (`warnMatch`, `needId`, …),
 * `CHOICE` (`continue`, `newToken`, …), K1's `REFUSAL` (`nameTaken`, `nameInvalid`) and
 * `ID_REFUSAL` (`idInvalid`). The id rule's bounds are K1's `ID_GRAMMAR`, so the copy names none.
 * R-FIX-FUI added the card's `title`, `chooseFailed` (a choice core refused or did not answer) and
 * `locale`, the `Intl` locale its times are written in (as DSH's own schedule copy names one,
 * `time.locale`).
 */
export const PAIRING_TEXT = Object.freeze({
  en: Object.freeze({
    title: 'Pairing',
    warnMatch: (name, lastSeen) => `This token is already paired with this id, by ${name} (last seen ${lastSeen}). Continue only if no other Fishball or agent uses this id with this token; otherwise use a new token and a new id.`,
    warnMismatch: (name, lastSeen) => `This token is already paired with another id, by ${name} (last seen ${lastSeen}). Use a new token.`,
    confirm: 'No other Fishball or agent uses this id with this token',
    continue: 'Continue With This Pairing',
    newTokenAndId: 'Use a New Token and a New ID',
    newToken: 'Use a New Token',
    needToken: 'New Token Needed',
    needId: 'ID Taken, choose a new one',
    idMismatch: 'Token paired with another ID, use a new one',
    idInvalid: 'Invalid ID, use only letters, digits, "_" or "-"',
    nameTaken: 'Name Taken, choose another',
    nameInvalid: 'Invalid Name, choose another',
    nameInUse: (name) => `Shown as ${name}`,
    nameless: (id) => `No Name, shown as ID: ${id}`,
    neverSeen: 'never',
    chooseFailed: 'Save Failed',
    locale: 'en',
  }),
  zh: Object.freeze({
    title: '配对',
    warnMatch: (name, lastSeen) => `此 token 已被 ${name} 以此 ID 配对（最近在线 ${lastSeen}）。仅当没有其他 Fishball 或智能体以此 token 使用此 ID 时才继续；否则请使用新的 token 和新的 ID。`,
    warnMismatch: (name, lastSeen) => `此 token 已被 ${name} 以另一个 ID 配对（最近在线 ${lastSeen}）。请使用新的 token。`,
    confirm: '没有其他 Fishball 或智能体以此 token 使用此 ID',
    continue: '继续使用此配对',
    newTokenAndId: '使用新的 token 和新的 ID',
    newToken: '使用新的 token',
    needToken: '需要新的 token',
    needId: 'ID 已被占用，换一个',
    idMismatch: 'token 已与另一个 ID 配对，换一个新的',
    idInvalid: 'ID 无效，只能使用字母、数字、"_" 或 "-"',
    nameTaken: '名称已被占用，换一个',
    nameInvalid: '名称无效，换一个',
    nameInUse: (name) => `显示为 ${name}`,
    nameless: (id) => `暂无名称，显示为 ID: ${id}`,
    neverSeen: '从未',
    chooseFailed: '保存失败',
    locale: 'zh-CN',
  }),
})

/** The language a pairing card falls back to. */
export const PAIRING_DEFAULT_LANG = 'en'
