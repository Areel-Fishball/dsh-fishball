/**
 * The sidebar targets' copy (MULTI-3; first F-STATUS's strip copy: R-FB-03, R-FB-04,
 * R-FB-10, R-BND-05, R-EXT-14; design §6.3a). Data only: frozen strings and pure template formatters
 * that interpolate names, codes and numbers only.
 *
 * `line` keys are the link's states (`SEAM_STATUS.link`), Connect's states (`SEAM_STATUS.connect`)
 * and `fishball-off`, computed from those constants so a rename cannot drift; their words are the
 * strip's, unchanged. A code is shown verbatim after the word (`code`): the codes are the documented
 * words a user can look up. `state` keys are the four public states (`SEAM_TARGETS.state`),
 * `placeholder` keys `SEAM_TARGETS.placeholder` (Q01: the user's "未设置/名字未知"), `identity` keys
 * `SEAM_TARGETS.identity`. `words` are the sidebar's own labels.
 *
 * `words.sessions` (the heading of a target's running managed sessions) and `untitledSession` (a
 * session the connector sent no title for): PROPOSED wording, en and zh, for the user's review.
 * `words.running` / `words.waiting` name a listed session's state beside its dot (the waiting
 * words are the user's "Waiting for You", 2026-11-30; zh PROPOSED).
 */
import { SEAM_STATUS, SEAM_TARGETS } from 'fishball-shared/ui-seam'

const { link: LS, connect: CS, reason: RS } = SEAM_STATUS
const { state: TS, placeholder: PH, identity: ID } = SEAM_TARGETS
const OFF = SEAM_STATUS.fishball.off

export const STATUS_TEXT = Object.freeze({
  en: Object.freeze({
    title: 'DSH Targets',
    empty: 'Add a DSH target in Settings > Fishball > Connections',
    line: Object.freeze({
      [LS.connected]: 'Connected',
      [LS.unset]: 'Address Not Set',
      [LS.unreachable]: 'Unreachable',
      [LS.refused]: 'Credential Refused',
      [SEAM_STATUS.unproven]: 'Identity Unconfirmed, update its connector to 1.5.0 or later',
      [CS.needsAuthorization]: 'Not Connected',
      [CS.authorizing]: 'Finish on the approval page',
      [CS.needsConfiguration]: 'Connect Not Configured',
      [CS.failed]: 'Connect Failed',
      [OFF]: 'Fishball Is Off',
    }),
    code: (text, code) => `${text} (${code})`,
    set: (list) => `Enabled but not loaded: ${list}`,
    reason: Object.freeze({ [RS.skipped]: 'skipped', [RS.failed]: 'failed to start' }),
    member: (name, reason) => `${name} (${reason})`,
    tools: (count) => (count === 1 ? '1 contributed tool offered' : `${count} contributed tools offered`),
    separator: ', ',
    control: Object.freeze({ [SEAM_STATUS.control.connect]: 'Connect', [SEAM_STATUS.control.cancel]: 'Cancel' }),
    retry: 'Reconnect',
    state: Object.freeze({ [TS.connected]: 'Connected', [TS.connecting]: 'Connecting', [TS.failed]: 'Failed', [TS.notSet]: 'Not Set' }),
    placeholder: Object.freeze({ [PH.unset]: 'Not Set', [PH.unnamed]: 'Name Unavailable' }),
    identity: Object.freeze({
      [ID.pending]: 'Name Pending',
      [ID.live]: 'Name Up to Date',
      [ID.unsupported]: 'Name Read at Each Connection',
      [ID.stale]: 'Name May Be Outdated',
    }),
    words: Object.freeze({
      address: 'Address',
      openApproval: 'Open the Approval Page',
      settings: 'Fishball Settings',
      sessions: 'Running Sessions',
      running: 'Running',
      waiting: 'Waiting for You',
    }),
    untitledSession: 'Untitled Session',
  }),
  zh: Object.freeze({
    title: 'DSH 目标',
    empty: '前往「设置 > Fishball > 连接」添加 DSH 目标',
    line: Object.freeze({
      [LS.connected]: '已连接',
      [LS.unset]: '未设置地址',
      [LS.unreachable]: '无法连接',
      [LS.refused]: '凭据被拒绝',
      [SEAM_STATUS.unproven]: '身份未确认，更新它的连接器到 1.5.0 或更高版本',
      [CS.needsAuthorization]: '未连接',
      [CS.authorizing]: '在授权页面上完成',
      [CS.needsConfiguration]: '连接未配置',
      [CS.failed]: '连接失败',
      [OFF]: 'Fishball 已关闭',
    }),
    code: (text, code) => `${text}（${code}）`,
    set: (list) => `已启用但未加载：${list}`,
    reason: Object.freeze({ [RS.skipped]: '已跳过', [RS.failed]: '启动失败' }),
    member: (name, reason) => `${name}（${reason}）`,
    tools: (count) => `已提供 ${count} 个贡献工具`,
    separator: '、',
    control: Object.freeze({ [SEAM_STATUS.control.connect]: '连接', [SEAM_STATUS.control.cancel]: '取消' }),
    retry: '重新连接',
    state: Object.freeze({ [TS.connected]: '已连接', [TS.connecting]: '连接中', [TS.failed]: '失败', [TS.notSet]: '未设置' }),
    placeholder: Object.freeze({ [PH.unset]: '未设置', [PH.unnamed]: '名字未知' }),
    identity: Object.freeze({
      [ID.pending]: '名称等待中',
      [ID.live]: '名称实时更新',
      [ID.unsupported]: '名称在每次连接时读取',
      [ID.stale]: '名称可能过时',
    }),
    words: Object.freeze({
      address: '地址',
      openApproval: '打开授权页面',
      settings: 'Fishball 设置',
      sessions: '运行中的会话',
      running: '运行中',
      waiting: '等你处理',
    }),
    untitledSession: '未命名会话',
  }),
})

/** The language the view falls back to. */
export const STATUS_DEFAULT_LANG = 'en'
