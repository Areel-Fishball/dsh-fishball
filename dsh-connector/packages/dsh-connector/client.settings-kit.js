/**
 * The settings kit: the look, the save rule and the motion of the connector's settings page, in both its hosts
 * (DSH's Settings window and its Plugins page). The page starts it with `settingsKit(ctx, namespace)` inside its
 * plugin's apply.
 *
 * COPY holds the page's words by kind: labels (l.), purposes (p.), tooltips (t.), short words (w.) and validation
 * phrases (v.), in English and Chinese. The page draws no other words.
 *
 * Built on DSH's primitives (Button, Switch, SegmentedControl, Tooltip, Tag, Checkbox, Modal, StateDot), so focus,
 * hover, disabled and both themes are DSH's. What DSH has no primitive for is drawn here with DSH's theme tokens:
 * the tab strip (an underline that slides), the card, the label/control row, the staged footer, the saved tag and
 * the collapse. Motion is CSS transitions on transform, opacity and grid rows only; prefers-reduced-motion scales
 * every duration to ~0.
 */
window.__ModuleLoader__.load({
  id: 'dsh-agent-connector',
  chunk: 'client.settings-kit.js',
  factory(require) {
    const React = require('react')
    const {
      Button, Checkbox, Input, Modal, SegmentedControl, StateDot, Switch, Tag, Tooltip,
      IconCopyOutlineRegular, IconCheckOutlineRegular,
    } = require('@deepseek-ai/dsh-client-ui-primitives')
    const h = React.createElement

    const KIT = Object.freeze({
      style: 'dsh-connector-settings-kit-style-',
      prefix: Object.freeze({ label: 'l.', purpose: 'p.', tip: 't.', word: 'w.', valid: 'v.' }),
      /** How long the ✓ Saved tag stays before it fades (the mockup's flashSaved). */
      savedMs: 1400,
      tipMaxWidth: 280,
      tipSide: 'bottom',
      iconSize: 14,
      /** The narrowest a row keeps its label beside its control; below it the row stacks (README §2). */
      stackBelowPx: 560,
      /** Cards entering a section are staggered up to this many; later ones enter with the last delay. */
      staggerMax: 8,
      language: Object.freeze({ fallback: 'en', zh: 'zh' }),
      /** DSH's Tag tones and StateDot states for the design's four tones. */
      tagTone: Object.freeze({ ok: 'success', warn: 'warning', bad: 'danger', accent: 'info', plain: 'neutral' }),
      dot: Object.freeze({ ok: 'done', warn: 'warning', bad: 'error', idle: 'idle', busy: 'ongoing' }),
      button: Object.freeze({ primary: 'primary', outline: 'outline', ghost: 'ghost', size: 'sm' }),
      digits: /^\d+$/,
      escape: 'Escape',
    })
    /**
     * A card's state words (Card's `state` prop).
     */
    const STATE = Object.freeze({ loading: 'loading', unavailable: 'unavailable', readonly: 'readonly', ready: 'ready', absent: 'absent', busy: 'busy' })
    const CSS = Object.freeze({
      page: 'dsck-page', tabs: 'dsck-tabs', tab: 'dsck-tab', ink: 'dsck-ink', dot: 'dsck-dot', purpose: 'dsck-purpose', section: 'dsck-section',
      card: 'dsck-card', head: 'dsck-head', title: 'dsck-title', end: 'dsck-end', body: 'dsck-body', foot: 'dsck-foot', dirty: 'dsck-dirty',
      row: 'dsck-row', label: 'dsck-label', control: 'dsck-control', field: 'dsck-field', grid: 'dsck-grid', line: 'dsck-line', grow: 'dsck-grow',
      error: 'dsck-error', info: 'dsck-info', unit: 'dsck-unit', select: 'dsck-select', input: 'dsck-input', bad: 'dsck-bad', mono: 'dsck-mono', muted: 'dsck-muted',
      collapse: 'dsck-collapse', shut: 'dsck-shut', inner: 'dsck-inner', bar: 'dsck-bar', progress: 'dsck-progress', skeleton: 'dsck-skel',
      fade: 'dsck-fade', off: 'dsck-off', enter: 'dsck-enter', list: 'dsck-list', item: 'dsck-item', name: 'dsck-name', sub: 'dsck-sub', dim: 'dsck-dim',
      state: 'dsck-state', empty: 'dsck-empty', check: 'dsck-check',
    })
    const COPY = {
      en: {
        "l.cn.tokens": "Access tokens",
        "p.cn.tokens": "Tokens that let agents manage this DSH's sessions.",
        "l.cn.advanced": "Advanced",
        "p.cn.advanced": "Approval page, phone pairing and safety limits.",
        "l.cn.about": "About",
        "p.cn.about": "Version, components and the package README.",
        "l.cn.card.tokens": "Access tokens",
        "p.cn.card.tokens": "One token per agent. Whoever holds a token can manage this DSH's sessions.",
        "l.cn.card.phone": "Phone",
        "p.cn.card.phone": "The internet tunnel a phone reaches this DSH through (a Cloudflare quick tunnel). Nothing to set up: set cloudflared only when it is not on PATH.",
        "l.cn.card.approval": "Approval page",
        "p.cn.card.approval": "The page where browser clients sign in with a token (Connect).",
        "l.cn.card.limits": "Safety limits",
        "p.cn.card.limits": "Caps on what agents queue, send and read. Whole numbers, 1 or more.",
        "l.cn.phone.cloudflared": "cloudflared",
        "t.cn.phone.cloudflared": "The cloudflared program. Empty: cloudflared from PATH. Changing it restarts the tunnel, which then has a new address.",
        "l.cn.newToken": "New token",
        "t.cn.newToken": "Creates a token for one agent. Its value (dsht_…) is shown once, so copy it then. Lost it? Delete it and create a new one.",
        "l.cn.token.switch": "Enabled",
        "t.cn.token.switch": "Off refuses this token's agent until you switch it back on. Its sessions return to you, and requests waiting for it show in their sessions.",
        "l.cn.token.connected": "Connected",
        "t.cn.token.connected": "The agent is listening for events now.",
        "l.cn.token.offline": "Offline",
        "t.cn.token.offline": "Paired with an agent that is not connected now.",
        "l.cn.token.unused": "Never paired",
        "t.cn.token.unused": "No agent has used this token yet. The first agent to pair with it keeps it.",
        "l.cn.deleteUnused": "Delete unused",
        "t.cn.deleteUnused": "Deletes every token no agent has paired with, after you confirm. Paired tokens stay.",
        "l.cn.about.version": "Version",
        "l.cn.about.package": "Package",
        "l.cn.about.readme": "README",
        "p.cn.about.readme": "The package documentation, folded away from the settings.",
        "l.cn.approval.port": "Port",
        "t.cn.approval.port": "Port of the approval page, on the same host as DSH. Default 47615; 0 lets the system choose. If the port is busy, the connector retries every 30 s.",
        "l.cn.approval.dshName": "DSH name",
        "t.cn.approval.dshName": "Shown on the approval page and advertised over MCP as <name>-DSH. Empty: this device's name. A rename needs no re-pairing.",
        "l.cn.limit.queue": "Queued events",
        "t.cn.limit.queue": "Events an agent has not taken yet (messages, finish notices); more are refused. Default 200. Permission requests, questions and outcomes are never refused.",
        "l.cn.limit.callBytes": "Tool call excerpt",
        "t.cn.limit.callBytes": "Bytes of a requested tool call the agent sees. Default 8192. A longer request is rejected automatically unless a grant covers it; raise it to let longer calls through.",
        "l.cn.limit.messageBytes": "Message size",
        "t.cn.limit.messageBytes": "Largest message to or from a managed session, in bytes. Default 65536.",
        "l.cn.limit.readMessages": "Read messages",
        "t.cn.limit.readMessages": "Messages one session_read returns. Default 12.",
        "l.cn.limit.readBytes": "Read size",
        "t.cn.limit.readBytes": "Bytes one session_read returns. Default 12288.",
        "l.cn.limit.approvalPending": "Open sign-in requests per client",
        "t.cn.limit.approvalPending": "Sign-in requests one client can have open on the approval page at once; each expires after 10 minutes. One more is refused until one ends. Default 16.",
        "w.save": "Save",
        "w.discard": "Discard",
        "w.saving": "Saving",
        "w.saved": "Saved",
        "w.cancel": "Cancel",
        "w.retry": "Retry",
        "w.create": "Create",
        "w.copy": "Copy",
        "w.done": "Done",
        "w.tokenName": "Name",
        "w.tokenOnce": "Shown once",
        "w.search": "Search",
        "w.all": "All",
        "w.edit": "Edit",
        "w.del": "Delete",
        "w.moreRows": "Show {n} more",
        "w.unavailable": "Unavailable",
        "w.readOnly": "Read-only",
        "w.noTokens": "No tokens",
        "w.hosted": "Plugin",
        "w.phone": "Phone",
        "w.listening": "Listening on {p}",
        "w.discardQ": "Discard changes?",
        "w.keep": "Keep editing",
        "w.settings": "Settings",
        "w.readme": "Show README",
        "v.n1": "≥ 1",
        "v.range": "{min}–{max}",
        "w.connectorTitle": "Agent connector",
      },
      zh: {
        "l.cn.tokens": "访问 token",
        "p.cn.tokens": "让 agent 管理此 DSH 会话的 token。",
        "l.cn.advanced": "高级",
        "p.cn.advanced": "授权页面、手机配对和安全限制。",
        "l.cn.about": "关于",
        "p.cn.about": "版本、组件和软件包 README。",
        "l.cn.card.tokens": "访问 token",
        "p.cn.card.tokens": "每个 agent 一个 token。持有 token 的人即可管理此 DSH 的会话。",
        "l.cn.card.phone": "手机",
        "p.cn.card.phone": "手机连到此 DSH 所经的互联网隧道（Cloudflare 快速隧道）。无需设置：只有 cloudflared 不在 PATH 中时才填写它的路径。",
        "l.cn.card.approval": "授权页面",
        "p.cn.card.approval": "浏览器客户端用 token 登录（Connect）的页面。",
        "l.cn.card.limits": "安全限制",
        "p.cn.card.limits": "agent 排队、发送和读取内容的上限。均为 1 或更大的整数。",
        "l.cn.phone.cloudflared": "cloudflared",
        "t.cn.phone.cloudflared": "cloudflared 程序。留空：使用 PATH 中的 cloudflared。修改后隧道会重启，地址随之改变。",
        "l.cn.newToken": "新建 token",
        "t.cn.newToken": "为一个 agent 创建 token。它的值（dsht_…）只显示一次，请当时复制。丢失后请删除并重新创建。",
        "l.cn.token.switch": "启用",
        "t.cn.token.switch": "关闭后，使用这个 token 的 agent 会被拒绝，直到你重新开启。它管理的会话会回到你手中，等待它处理的请求会在各自会话中显示给你。",
        "l.cn.token.connected": "已连接",
        "t.cn.token.connected": "该 agent 此刻正在接收事件。",
        "l.cn.token.offline": "离线",
        "t.cn.token.offline": "已与 agent 配对，但它此刻未连接。",
        "l.cn.token.unused": "从未配对",
        "t.cn.token.unused": "还没有 agent 使用过这个 token。第一个用它配对的 agent 将一直占用它。",
        "l.cn.deleteUnused": "删除未使用的",
        "t.cn.deleteUnused": "确认后删除所有未被任何 agent 配对的 token。已配对的 token 保留。",
        "l.cn.about.version": "版本",
        "l.cn.about.package": "软件包",
        "l.cn.about.readme": "README",
        "p.cn.about.readme": "软件包文档，收在设置之外。",
        "l.cn.approval.port": "端口",
        "t.cn.approval.port": "授权页面的端口，与 DSH 使用同一主机。默认 47615；0 表示由系统选择。端口被占用时，connector 每 30 秒重试一次。",
        "l.cn.approval.dshName": "DSH 名称",
        "t.cn.approval.dshName": "显示在授权页面上，并通过 MCP 以 <名称>-DSH 公布。留空：使用本机设备名。改名无需重新配对。",
        "l.cn.limit.queue": "排队事件数",
        "t.cn.limit.queue": "agent 尚未取走的事件（消息、结束通知、插件贡献的事件）；超出后新的会被拒绝。默认 200。权限请求、问题及其结果从不被拒绝。",
        "l.cn.limit.callBytes": "工具调用摘录",
        "t.cn.limit.callBytes": "agent 能看到的工具调用请求的字节数。默认 8192。更长的请求会被自动拒绝，除非已有授权覆盖它；调大可放行更长的调用。",
        "l.cn.limit.messageBytes": "消息大小",
        "t.cn.limit.messageBytes": "与受管会话往来的单条消息的最大字节数。默认 65536。",
        "l.cn.limit.readMessages": "读取消息数",
        "t.cn.limit.readMessages": "一次 session_read 返回的消息数。默认 12。",
        "l.cn.limit.readBytes": "读取大小",
        "t.cn.limit.readBytes": "一次 session_read 返回的字节数。默认 12288。",
        "l.cn.limit.approvalPending": "每个客户端的待处理登录请求",
        "t.cn.limit.approvalPending": "一个客户端在授权页上同时可有的登录请求数；每个请求 10 分钟后过期。达到上限后，新请求会被拒绝，直到有请求结束。默认 16。",
        "w.save": "保存",
        "w.discard": "放弃",
        "w.saving": "保存中",
        "w.saved": "已保存",
        "w.cancel": "取消",
        "w.retry": "重试",
        "w.create": "创建",
        "w.copy": "复制",
        "w.done": "完成",
        "w.tokenName": "名称",
        "w.tokenOnce": "只显示一次",
        "w.search": "搜索",
        "w.all": "全部",
        "w.edit": "编辑",
        "w.del": "删除",
        "w.moreRows": "再显示 {n} 个",
        "w.unavailable": "不可用",
        "w.readOnly": "只读",
        "w.noTokens": "没有 token",
        "w.hosted": "插件",
        "w.phone": "手机",
        "w.listening": "监听 {p}",
        "w.discardQ": "放弃更改？",
        "w.keep": "继续编辑",
        "w.settings": "设置",
        "w.readme": "显示 README",
        "v.n1": "≥ 1",
        "v.range": "{min}–{max}",
        "w.connectorTitle": "Agent 连接器",
      },
    }

    // Design tokens (README §4) and the layout, in DSH's theme tokens. One sheet per owning page package.
    const SHEET = [
      ':root{--dsck-scale:1;--dsck-dur-1:calc(120ms * var(--dsck-scale));--dsck-dur-2:calc(200ms * var(--dsck-scale));--dsck-dur-3:calc(280ms * var(--dsck-scale));--dsck-ease-out:cubic-bezier(.16,1,.3,1);--dsck-ease-in:cubic-bezier(.4,0,1,1);--dsck-ease-move:cubic-bezier(.2,0,0,1);--dsck-stagger:calc(28ms * var(--dsck-scale))}',
      '@media (prefers-reduced-motion:reduce){:root{--dsck-scale:.001}}',
      '@keyframes dsck-enter{from{opacity:0;transform:translateY(6px)}}',
      '@keyframes dsck-pulse{50%{opacity:.45}}',
      '@keyframes dsck-slide{from{transform:translateX(-100%)}to{transform:translateX(250%)}}',
      '@keyframes dsck-glow{from{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 16%,transparent)}}',
      '.dsck-page{display:grid;gap:16px;min-width:0;max-width:860px;color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13);container-type:inline-size}',
      '.dsck-tabs{position:relative;display:flex;gap:2px;overflow-x:auto;scrollbar-width:none;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
      '.dsck-tabs::-webkit-scrollbar{display:none}',
      '.dsck-tab{flex:none;display:inline-flex;align-items:center;gap:5px;height:34px;padding:0 10px;border:0;background:none;cursor:pointer;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xs-strong-13);white-space:nowrap;transition:color var(--dsck-dur-2) var(--dsck-ease-move)}',
      '.dsck-tab[aria-selected=true]{color:var(--dsw-alias-label-primary)}',
      '.dsck-tab:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px;border-radius:var(--dsw-radius-sm)}',
      '.dsck-ink{position:absolute;bottom:0;left:0;height:2px;border-radius:2px;background:var(--dsw-alias-state-business-primary);transition:transform var(--dsck-dur-3) var(--dsck-ease-move),width var(--dsck-dur-3) var(--dsck-ease-move)}',
      '.dsck-dot{display:inline-block;flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-business-primary)}',
      '.dsck-purpose{margin:0;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xxs-12);line-height:17px}',
      '.dsck-section{display:grid;gap:16px;min-width:0}',
      '.dsck-enter{animation:dsck-enter var(--dsck-dur-2) var(--dsck-ease-out) both;animation-delay:calc(var(--dsck-i,0) * var(--dsck-stagger))}',
      // A section child that draws several cards (a fragment) keeps the section's spacing between them.
      '.dsck-section>.dsck-enter{display:grid;gap:16px}',
      '.dsck-label:empty{min-height:0}',
      '.dsck-card{display:grid;min-width:0;border-radius:var(--dsw-radius-xl);background:var(--dsw-alias-settings-card-fill);box-shadow:inset 0 0 0 .5px var(--dsw-alias-settings-card-stroke)}',
      '.dsck-head{display:flex;align-items:center;flex-wrap:wrap;gap:8px;min-height:44px;padding:10px 16px 4px}',
      '.dsck-title{margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:var(--dsw-font-xs-strong-13)}',
      '.dsck-end{margin-left:auto;display:flex;align-items:center;gap:8px}',
      '.dsck-card>.dsck-purpose{padding:0 16px 8px}',
      '.dsck-body{display:grid;gap:12px;padding:4px 16px 16px;min-width:0}',
      '.dsck-foot{display:flex;justify-content:flex-end;gap:8px;padding:10px 16px;border-top:.5px solid var(--dsw-alias-settings-card-stroke)}',
      '.dsck-row{display:grid;grid-template-columns:minmax(120px,200px) minmax(0,1fr);gap:4px 16px;align-items:start}',
      '@container (max-width:' + KIT.stackBelowPx + 'px){.dsck-row{grid-template-columns:1fr}.dsck-row>.dsck-label{padding-top:0}.dsck-grid{grid-template-columns:1fr}}',
      '.dsck-label{display:flex;align-items:center;min-height:32px;font:var(--dsw-font-xs-strong-13);min-width:0}',
      '.dsck-row>.dsck-label{padding-top:0}',
      '.dsck-control{display:grid;gap:6px;min-width:0}',
      '.dsck-control>[role=tablist]{justify-self:start}',
      '.dsck-field{display:grid;gap:6px;min-width:0}',
      '.dsck-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}',
      '.dsck-line{display:flex;align-items:center;flex-wrap:wrap;gap:8px;min-width:0}',
      '.dsck-grow{flex:1 1 180px;min-width:0}',
      '.dsck-error{margin:0;color:var(--dsw-alias-state-error-primary);font:var(--dsw-font-xxs-12);animation:dsck-enter var(--dsck-dur-2) var(--dsck-ease-out) both}',
      '.dsck-info{display:inline-grid;place-items:center;width:16px;height:16px;margin-left:4px;padding:0;border:0;border-radius:50%;background:none;color:var(--dsw-alias-label-tertiary);cursor:help;flex:none}',
      '.dsck-info:hover,.dsck-info:focus-visible,.dsck-info[aria-describedby]{color:var(--dsw-alias-state-business-primary);outline:none}',
      '.dsck-info:focus-visible{box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-state-business-primary) 45%,transparent)}',
      '.dsck-input,.dsck-select{box-sizing:border-box;width:100%;height:34px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13)}',
      '.dsck-input:focus-visible,.dsck-select:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}',
      '.dsck-input::placeholder{color:var(--dsw-alias-label-tertiary)}',
      '.dsck-input:disabled,.dsck-select:disabled{color:var(--dsw-alias-label-tertiary)}',
      '.dsck-input.dsck-bad{border-color:var(--dsw-alias-state-error-primary)}',
      '.dsck-unit{position:relative;min-width:0}.dsck-unit>.dsck-input{padding-right:64px}',
      '.dsck-unit>span{position:absolute;right:10px;top:8px;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12);pointer-events:none}',
      '.dsck-mono{font-family:var(--dsw-font-markdown-code-font-family,ui-monospace,monospace);font-size:12px;overflow-wrap:anywhere}',
      '.dsck-muted{color:var(--dsw-alias-label-secondary)}',
      '.dsck-state{display:inline-flex;align-items:center;gap:6px;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xxs-12);white-space:nowrap}',
      '.dsck-collapse{display:grid;grid-template-rows:1fr;opacity:1;transition:grid-template-rows var(--dsck-dur-3) var(--dsck-ease-out),opacity var(--dsck-dur-2) var(--dsck-ease-out)}',
      '.dsck-collapse.dsck-shut{grid-template-rows:0fr;opacity:0;transition-timing-function:var(--dsck-ease-in);transition-duration:var(--dsck-dur-2),var(--dsck-dur-1)}',
      '.dsck-inner{overflow:hidden;min-height:0;min-width:0}',
      '.dsck-shut>.dsck-inner{visibility:hidden;transition:visibility 0s var(--dsck-dur-2)}',
      '.dsck-bar{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:8px 12px;border-radius:var(--dsw-radius-md);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 14%,transparent);font:var(--dsw-font-xs-strong-13)}',
      '.dsck-bar>.dsck-end{margin-left:auto}',
      '.dsck-progress{flex:1 1 120px;height:2px;border-radius:2px;overflow:hidden;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 30%,transparent)}',
      '.dsck-progress::after{content:"";display:block;width:40%;height:100%;background:var(--dsw-alias-state-warn-primary);animation:dsck-slide calc(900ms * var(--dsck-scale)) var(--dsck-ease-move) infinite}',
      '.dsck-skel{height:14px;border-radius:6px;background:var(--dsw-alias-bg-layer-3);animation:dsck-pulse 1.2s infinite ease-in-out}',
      '.dsck-fade{transition:opacity var(--dsck-dur-2) var(--dsck-ease-out),transform var(--dsck-dur-2) var(--dsck-ease-out)}',
      '.dsck-fade.dsck-off{opacity:0;transform:scale(.9);pointer-events:none}',
      '.dsck-list{display:grid}',
      '.dsck-item{display:flex;align-items:center;flex-wrap:wrap;gap:10px;min-height:46px;padding:6px 16px;border-top:.5px solid var(--dsw-alias-settings-card-stroke);transition:opacity var(--dsck-dur-2) var(--dsck-ease-move)}',
      '.dsck-item:first-child{border-top:0}',
      '.dsck-item.dsck-enter{animation:dsck-enter var(--dsck-dur-2) var(--dsck-ease-out) both,dsck-glow calc(var(--dsck-dur-3) * 4) var(--dsck-ease-out)}',
      '.dsck-item>.dsck-end{margin-left:auto}',
      '.dsck-name{font:var(--dsw-font-xs-strong-13);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dsck-sub{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dsck-dim>:not(.dsck-end){opacity:.45}',
      '.dsck-empty{display:flex;align-items:center;gap:10px;padding:14px 16px;color:var(--dsw-alias-label-secondary)}',
      '.dsck-empty>.dsck-end{margin-left:auto}',
      '.dsck-check{display:flex;align-items:center;gap:2px}',
    ].join('\n')

    // ---------------------------------------------------------------- validation (the design's rules and phrases)

    /** A text check: '' when valid, else the design's phrase key and its values. Pure, so a page and its Save share it. */
    const RULES = Object.freeze({
      /** Whole number, 1 or more. */
      n1: (text) => (KIT.digits.test(text) && Number(text) >= 1 ? '' : { key: 'n1' }),
      /** A whole number in [min, max]; empty is allowed with `optional`. */
      range: (min, max, optional = false) => (text) => (optional && text === '') || (KIT.digits.test(text) && Number(text) >= min && Number(text) <= max) ? '' : { key: 'range', values: { min, max } },
    })
    // ---------------------------------------------------------------- the kit for one page package

    /**
     * Starts the kit for a page package: registers COPY under `namespace` with DSH's locale and mounts the style
     * sheet, both as effects of `ctx` (gone when the page plugin stops). Returns the copy helpers, the rules and
     * the components. Several packages may run the kit on one page; each uses its own namespace and sheet id.
     */
    function settingsKit(ctx, namespace) {
      ctx.effect(() => ctx.locale.register(namespace, COPY), namespace + ': settings kit words')
      ctx.effect(() => {
        const style = document.createElement('style')
        style.id = KIT.style + namespace
        style.textContent = SHEET
        document.head.appendChild(style)
        return () => style.remove()
      }, namespace + ': settings kit style')
      const t = ctx.locale.bind(namespace)
      const has = (key) => Object.hasOwn(COPY.en, key)
      const copy = Object.freeze({
        label: (key) => t(KIT.prefix.label + key),
        purpose: (key) => (has(KIT.prefix.purpose + key) ? t(KIT.prefix.purpose + key) : null),
        tip: (key) => (has(KIT.prefix.tip + key) ? t(KIT.prefix.tip + key) : null),
        word: (key, values) => t(KIT.prefix.word + key, values),
        /** The phrase of a failed rule, or null. */
        invalid: (failure) => (failure ? t(KIT.prefix.valid + failure.key, failure.values) : null),
      })
      /** Re-render on a language change (the words are looked up at render time). */
      const useLanguage = () => React.useSyncExternalStore((listener) => ctx.locale.subscribe(listener), () => ctx.locale.getSnapshot())

      // ---- page, tabs and the dirty registry

      const DirtyContext = React.createContext(null)

      /**
       * A card's staged state reported to its page: the tab shows a dot while any card of it is dirty, and
       * leaving that tab asks first. `discard` is the card's own Discard.
       */
      function useDirtyReport(id, dirty, discard) {
        const registry = React.useContext(DirtyContext)
        const latest = React.useRef(discard)
        latest.current = discard
        React.useEffect(() => {
          if (!registry) return undefined
          registry.report(id, dirty, () => latest.current?.())
          return () => registry.report(id, false)
        }, [registry, id, dirty])
      }

      /**
       * The underline tab strip (embedded hosts have their own left navigation, so never a second rail).
       * Arrow keys, Home and End move between tabs; the ink slides to the selected one.
       */
      function Tabs({ items, value, onSelect, dirty, label }) {
        const language = useLanguage()
        const list = React.useRef(null)
        const [ink, setInk] = React.useState(null)
        React.useLayoutEffect(() => {
          const tab = list.current?.querySelector('[aria-selected=true]')
          if (!tab) return
          setInk({ x: tab.offsetLeft, width: tab.offsetWidth })
          tab.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
        }, [value, items.length, language])
        const keys = { ArrowLeft: -1, ArrowRight: 1 }
        const onKeyDown = (event, index) => {
          const step = keys[event.key]
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : step === undefined ? -1 : (index + step + items.length) % items.length
          if (next < 0) return
          event.preventDefault()
          onSelect(items[next].id)
          list.current?.querySelectorAll('[role=tab]')[next]?.focus()
        }
        return h('div', { ref: list, role: 'tablist', 'aria-label': label, className: CSS.tabs },
          items.map((item, index) => h('button', {
            key: item.id, id: 'dsck-tab-' + item.id, type: 'button', role: 'tab', className: CSS.tab, 'aria-selected': item.id === value, 'aria-controls': 'dsck-panel-' + item.id,
            tabIndex: item.id === value ? 0 : -1, onClick: () => onSelect(item.id), onKeyDown: (event) => onKeyDown(event, index), 'data-settings-tab': item.id,
          }, item.label, dirty?.has(item.id) ? h('span', { className: CSS.dot, 'aria-hidden': true }) : null)),
          ink ? h('span', { className: CSS.ink, 'aria-hidden': true, style: { width: ink.width + 'px', transform: 'translateX(' + ink.x + 'px)' } }) : null)
      }

      /**
       * A tabbed settings page. `sections`: [{id, key (copy key of its label and purpose), render()}]. The active
       * section's purpose line sits under the tabs (the host already titles the page). Cards of the active section
       * report their staged state; leaving a dirty section asks "Discard changes?" (Discard runs every dirty
       * card's own Discard).
       */
      function SettingsPage({ sections, initial, label, before, dataset }) {
        useLanguage()
        const [active, setActive] = React.useState(() => sections.some((s) => s.id === initial) ? initial : sections[0]?.id)
        const [asking, setAsking] = React.useState(null)
        const dirtyCards = React.useRef(new Map())
        const [dirtyTabs, setDirtyTabs] = React.useState(() => new Set())
        const registry = React.useMemo(() => ({
          report(id, dirty, discard) {
            if (dirty) dirtyCards.current.set(id, discard)
            else dirtyCards.current.delete(id)
            const any = dirtyCards.current.size > 0
            setDirtyTabs((current) => (current.has(active) === any ? current : new Set(any ? [active] : [])))
          },
        }), [active])
        const current = sections.find((section) => section.id === active) ?? sections[0]
        const select = (id) => {
          if (id === active) return
          if (dirtyCards.current.size > 0) setAsking(id)
          else setActive(id)
        }
        const discardAndGo = () => {
          for (const discard of [...dirtyCards.current.values()]) discard?.()
          dirtyCards.current.clear()
          setDirtyTabs(new Set())
          setActive(asking)
          setAsking(null)
        }
        if (!current) return null
        const purpose = copy.purpose(current.key)
        return h('div', { className: CSS.page, ...dataset },
          sections.length > 1 ? h(Tabs, { items: sections.map((s) => ({ id: s.id, label: copy.label(s.key) })), value: current.id, onSelect: select, dirty: dirtyTabs, label }) : null,
          before ?? null,
          h('div', { key: current.id, id: 'dsck-panel-' + current.id, role: sections.length > 1 ? 'tabpanel' : undefined, 'aria-labelledby': sections.length > 1 ? 'dsck-tab-' + current.id : undefined, className: CSS.section, 'data-settings-section': current.id },
            purpose ? h('p', { className: CSS.purpose + ' ' + CSS.enter }, purpose) : null,
            h(DirtyContext.Provider, { value: registry }, h(Staggered, null, current.render({ registry })))),
          asking === null ? null : h(ConfirmDiscard, { onKeep: () => setAsking(null), onDiscard: discardAndGo }))
      }

      /** Children enter one after another (README §4: --stagger). Non-elements pass through unchanged. */
      function Staggered({ children }) {
        let index = 0
        // Children.toArray, not Children.map: it is the one Children helper every React-compatible renderer offers.
        return React.Children.toArray(children).map((child, position) => {
          if (!React.isValidElement(child)) return child
          const i = Math.min(index++, KIT.staggerMax)
          return h('div', { key: child.key ?? position, className: CSS.enter, style: { '--dsck-i': i, minWidth: 0 } }, child)
        })
      }

      function ConfirmDiscard({ onKeep, onDiscard }) {
        return h(Modal, {
          open: true, onClose: onKeep, title: copy.word('discardQ'), closeLabel: copy.word('keep'),
          footer: h(React.Fragment, null,
            h(Button, { variant: KIT.button.outline, onClick: onKeep }, copy.word('keep')),
            h(Button, { variant: KIT.button.primary, onClick: onDiscard, 'data-settings-discard-confirm': true }, copy.word('discard'))),
        })
      }

      // ---- cards and rows

      /**
       * A card: head (title, tags, ✓ Saved, end slot), its purpose line, then the body. `k` is its copy key; a
       * `title` overrides the label (a target's server name, drawn as text). `state`: 'loading' (skeleton),
       * 'unavailable' (Unavailable + Retry), 'readonly' (lock tag) or undefined. `footer` is a staged card's
       * `StagedFooter`.
       */
      function Card({ k, title, purpose, tags, end, saved, dirty, state, onRetry, footer, children, headProps, ...rest }) {
        const titleId = React.useId()
        const text = purpose === undefined ? (k ? copy.purpose(k) : null) : purpose
        return h('section', { className: CSS.card + (dirty ? ' ' + CSS.dirty : ''), 'aria-labelledby': titleId, 'data-settings-card': k, ...rest },
          h('div', { className: CSS.head, ...headProps },
            h('h3', { id: titleId, className: CSS.title, title: title ?? undefined }, title ?? copy.label(k)),
            dirty ? h('span', { className: CSS.dot, 'aria-hidden': true }) : null,
            tags ?? null,
            h('div', { className: CSS.end },
              h(SavedTag, { on: saved === true }),
              state === STATE.readonly ? h(KitTag, { tone: 'plain' }, copy.word('readOnly')) : null,
              end ?? null)),
          text ? h('p', { className: CSS.purpose }, text) : null,
          state === STATE.loading ? h(Skeleton)
            : state === STATE.unavailable ? h(Unavailable, { onRetry })
              : children === null || children === undefined || children === false ? null : h('div', { className: CSS.body }, children),
          footer ?? null)
      }

      /** A label (with its (i) when the copy has a tip) and its control side by side; stacked when narrow. */
      function Row({ k, label, htmlFor, children, ...rest }) {
        return h('div', { className: CSS.row, ...rest },
          h(Label, { k, label, htmlFor }),
          h('div', { className: CSS.control }, children))
      }

      /** A label over its control, for the two-column grid of short fields. */
      function Field({ k, label, htmlFor, children, ...rest }) {
        return h('div', { className: CSS.field, ...rest }, h(Label, { k, label, htmlFor }), children)
      }

      const Grid = ({ children }) => h('div', { className: CSS.grid }, children)
      const Line = ({ children, ...rest }) => h('div', { className: CSS.line, ...rest }, children)

      function Label({ k, label, htmlFor }) {
        const text = label ?? copy.label(k)
        // A row with no label (a status line under a field) keeps the control column, without a label's height.
        if (text === '' && !k) return h('span', { className: CSS.label })
        return h('span', { className: CSS.label },
          htmlFor ? h('label', { htmlFor }, text) : h('span', null, text),
          k ? h(InfoTip, { k, label: text }) : null)
      }

      /** The (i) of a field: DSH's Tooltip opens on hover, on focus and on tap, and Esc closes it (role=tooltip). */
      function InfoTip({ k, label }) {
        const tip = copy.tip(k)
        if (!tip) return null
        return h(Tooltip, { label: tip, openOnClick: true, side: KIT.tipSide, maxWidth: KIT.tipMaxWidth, portal: true },
          h('button', { type: 'button', className: CSS.info, 'aria-label': label ?? copy.label(k), 'data-settings-tip': k },
            h('svg', { width: KIT.iconSize, height: KIT.iconSize, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true },
              h('circle', { cx: 8, cy: 8, r: 6.2 }), h('path', { d: 'M8 7.2v4' }), h('circle', { cx: 8, cy: 4.9, r: 0.5, fill: 'currentColor' }))))
      }

      /** One short phrase under a field (validation or a server refusal), announced. */
      const FieldError = ({ id, text }) => (text ? h('p', { id, className: CSS.error, role: 'alert' }, text) : null)

      // ---- controls

      /** A text input in the kit's look; `invalid` marks it and links its error. */
      const TextInput = React.forwardRef(function TextInput({ invalid, errorId, className, ...props }, ref) {
        return h('input', { ref, type: 'text', className: CSS.input + (invalid ? ' ' + CSS.bad : '') + (className ? ' ' + className : ''), 'aria-invalid': invalid || undefined, 'aria-describedby': invalid ? errorId : undefined, ...props })
      })

      /** A number field with its unit inside; the default shows as the placeholder (README §2). */
      const NumberInput = React.forwardRef(function NumberInput({ unit, ...props }, ref) {
        return h('div', { className: CSS.unit }, h(TextInput, { ref, inputMode: 'numeric', ...props }), unit ? h('span', { 'aria-hidden': true }, unit) : null)
      })

      /** The one select style. `options`: [{value, label, disabled}]. */
      function Select({ options, className, ...props }) {
        return h('select', { className: CSS.select + (className ? ' ' + className : ''), ...props },
          options.map((option) => h('option', { key: option.value, value: option.value, disabled: option.disabled, hidden: option.hidden }, option.label)))
      }

      /** 2–3 choices: DSH's SegmentedControl. */
      const Segmented = (props) => h(SegmentedControl, props)

      /** A tag in one of the design's tones (ok, warn, bad, accent, plain). */
      const KitTag = ({ tone = 'plain', children, ...rest }) => h('span', rest, h(Tag, { tone: KIT.tagTone[tone] ?? KIT.tagTone.plain }, children))

      /** A state line: DSH's StateDot and its word. */
      const StateLine = ({ tone = 'idle', children, ...rest }) => h('span', { className: CSS.state, role: 'status', ...rest }, h(StateDot, { state: KIT.dot[tone] ?? KIT.dot.idle }), children)

      /** ✓ Saved, faded in after an immediate save (useSavedFlash). */
      const SavedTag = ({ on }) => h('span', { className: CSS.fade + (on ? '' : ' ' + CSS.off), 'aria-hidden': !on, role: on ? 'status' : undefined },
        h(Tag, { tone: KIT.tagTone.ok }, '✓ ' + copy.word('saved')))

      /** `[on, flash]`: flash shows ✓ Saved for a moment. */
      function useSavedFlash() {
        const [on, setOn] = React.useState(false)
        const timer = React.useRef(null)
        React.useEffect(() => () => clearTimeout(timer.current), [])
        const flash = React.useCallback(() => {
          clearTimeout(timer.current)
          setOn(true)
          timer.current = setTimeout(() => setOn(false), KIT.savedMs)
        }, [])
        return [on, flash]
      }

      /** Grid-row collapse (0fr ↔ 1fr): appears and leaves with the design's motion. */
      const Collapse = ({ open, children }) => h('div', { className: CSS.collapse + (open ? '' : ' ' + CSS.shut), 'aria-hidden': !open || undefined }, h('div', { className: CSS.inner }, children))

      /** A copy-to-clipboard icon button for a read-only value. */
      function CopyButton({ text }) {
        const [done, setDone] = React.useState(false)
        const copyText = async () => {
          try { await navigator.clipboard.writeText(text); setDone(true) } catch { setDone(false) }
        }
        return h(Button, { type: 'button', size: KIT.button.size, variant: KIT.button.ghost, 'aria-label': copy.word('copy'), onClick: () => void copyText() },
          h(done ? IconCheckOutlineRegular : IconCopyOutlineRegular, { size: KIT.iconSize }))
      }

      const Skeleton = () => h('div', { className: CSS.body, 'aria-busy': true }, [70, 45, 60].map((width) => h('div', { key: width, className: CSS.skeleton, style: { width: width + '%' } })))
      const Unavailable = ({ onRetry }) => h('div', { className: CSS.empty },
        h(StateLine, { tone: 'bad' }, copy.word('unavailable')),
        onRetry ? h('div', { className: CSS.end }, h(Button, { type: 'button', size: KIT.button.size, variant: KIT.button.outline, onClick: onRetry }, copy.word('retry'))) : null)

      /** A section's warning bar (README §3): one line at the top of a section, with an optional action at its end. */
      const Bar = ({ open, children, ...rest }) => h(Collapse, { open }, h('div', { className: CSS.bar, role: 'status', ...rest }, children))

      /** Discard / Save, sliding in while the card is dirty. */
      function StagedFooter({ open, saving, disabled, onDiscard, onSave }) {
        return h(Collapse, { open },
          h('div', { className: CSS.foot },
            h(Button, { type: 'button', size: KIT.button.size, variant: KIT.button.outline, disabled: saving, onClick: onDiscard, 'data-settings-discard': true }, copy.word('discard')),
            h(Button, { type: 'button', size: KIT.button.size, variant: KIT.button.primary, disabled: saving || disabled, onClick: onSave, 'data-settings-save': true }, saving ? copy.word('saving') : copy.word('save'))))
      }

      /**
       * A staged card's draft (README §3). `values`: the saved texts by field; `rules`: field → RULES check;
       * `save(draft)`: resolves to true, or to {field: phrase} for server refusals shown in the same slot.
       * Errors show on blur and on Save; Save focuses the first invalid field. A change of the saved values
       * (another writer) resets an untouched draft only. `writeOnly` fields (secrets) are never read back, so a
       * successful Save empties them itself.
       */
      function useStaged({ id, values, rules = {}, save, extraDirty = false, onDiscard, writeOnly = [], verbatim = [] }) {
        const [draft, setDraft] = React.useState(values)
        const [shown, setShown] = React.useState({})
        const [refused, setRefused] = React.useState({})
        const [saving, setSaving] = React.useState(false)
        const [saved, flash] = useSavedFlash()
        const refs = React.useRef({})
        const key = JSON.stringify(values)
        const touched = React.useRef(false)
        React.useEffect(() => { if (!touched.current) setDraft(values) }, [key])
        const fields = Object.keys(values)
        const dirty = extraDirty || fields.some((field) => draft[field] !== values[field])
        const failure = (field) => rules[field]?.(String(draft[field] ?? '').trim()) || ''
        const errorOf = (field) => refused[field] ?? (shown[field] ? copy.invalid(failure(field)) : null)
        const discard = () => {
          touched.current = false
          setDraft(values)
          setShown({})
          setRefused({})
          onDiscard?.()
        }
        useDirtyReport(id, dirty, discard)
        const edit = (field, text) => {
          touched.current = true
          setDraft((current) => ({ ...current, [field]: text }))
          setRefused((current) => (field in current ? { ...current, [field]: undefined } : current))
        }
        const blur = (field) => setShown((current) => ({ ...current, [field]: true }))
        const submit = async () => {
          const bad = fields.filter((field) => failure(field))
          if (bad.length) {
            setShown(Object.fromEntries(fields.map((field) => [field, true])))
            refs.current[bad[0]]?.focus()
            return false
          }
          setSaving(true)
          let answer = false
          // A `verbatim` field is saved exactly as typed (e.g. the connector's DSH name, kept with its spaces, D06).
          const text = (field) => String(draft[field] ?? '')
          try { answer = await save(Object.fromEntries(fields.map((field) => [field, verbatim.includes(field) ? text(field) : text(field).trim()]))) } catch { answer = false }
          setSaving(false)
          if (answer === true) {
            touched.current = false
            if (writeOnly.length) setDraft((current) => ({ ...current, ...Object.fromEntries(writeOnly.map((field) => [field, values[field]])) }))
            setShown({})
            setRefused({})
            flash()
            return true
          }
          if (answer && typeof answer === 'object') {
            setRefused(answer)
            refs.current[Object.keys(answer)[0]]?.focus()
          }
          return false
        }
        /** Props for one field's input: value, change, blur, error wiring and the focus ref. */
        const bind = (field, errorId) => ({
          value: draft[field] ?? '', invalid: Boolean(errorOf(field)), errorId,
          ref: (element) => { refs.current[field] = element },
          onChange: (event) => edit(field, event.target.value), onBlur: () => blur(field),
        })
        return { draft, edit, blur, bind, errorOf, dirty, saving, saved, flash, discard, submit,
          footer: h(StagedFooter, { open: dirty, saving, onDiscard: discard, onSave: () => void submit() }) }
      }

      /** A value field of a staged card: its row, its input, its error. */
      function StagedRow({ k, staged, field, input = TextInput, inputProps, children }) {
        const id = React.useId()
        const error = staged.errorOf(field)
        return h(Row, { k, htmlFor: id },
          children ? h(Line, null, h('div', { className: CSS.grow }, h(input, { id, ...staged.bind(field, id + '-error'), ...inputProps })), children)
            : h(input, { id, ...staged.bind(field, id + '-error'), ...inputProps }),
          h(FieldError, { id: id + '-error', text: error }))
      }

      /** The same as a grid field (label over input). */
      function StagedField({ k, staged, field, input = TextInput, inputProps }) {
        const id = React.useId()
        return h(Field, { k, htmlFor: id },
          h(input, { id, ...staged.bind(field, id + '-error'), ...inputProps }),
          h(FieldError, { id: id + '-error', text: staged.errorOf(field) }))
      }

      /** A list row: name, sub line, end tools; `dim` greys it (offline agents, Decision 3). */
      const Item = ({ name, sub, tags, end, dim, children, ...rest }) => h('div', { className: CSS.item + (dim ? ' ' + CSS.dim : ''), ...rest },
        h('div', { style: { minWidth: 0, flex: '1 1 160px' } },
          h('div', { className: CSS.line }, h('span', { className: CSS.name, title: typeof name === 'string' ? name : undefined }, name), tags ?? null),
          sub ? h('div', { className: CSS.sub }, sub) : null),
        end ? h('div', { className: CSS.end }, end) : null,
        children ?? null)

      /**
       * FLIP for a keyed list (README §4: reorder slides): call `capture()` before the order changes; after the
       * next render every `[data-flip]` child slides from its old place.
       */
      function useFlip(container) {
        const before = React.useRef(null)
        React.useLayoutEffect(() => {
          const old = before.current
          before.current = null
          if (!old || !container.current) return
          for (const element of container.current.querySelectorAll('[data-flip]')) {
            const top = old.get(element.dataset.flip)
            const dy = top === undefined ? 0 : top - element.getBoundingClientRect().top
            if (!dy) continue
            element.style.transition = 'none'
            element.style.transform = 'translateY(' + dy + 'px)'
            void element.offsetHeight
            element.style.transition = 'transform var(--dsck-dur-3) var(--dsck-ease-move)'
            element.style.transform = ''
          }
        })
        return () => {
          if (!container.current) return
          before.current = new Map([...container.current.querySelectorAll('[data-flip]')].map((element) => [element.dataset.flip, element.getBoundingClientRect().top]))
        }
      }


      return Object.freeze({
        state: STATE,
        copy, rules: RULES, css: CSS, useLanguage, useDirtyReport, useSavedFlash, useStaged, useFlip,
        SettingsPage, Tabs, Card, Row, Field, Grid, Line, Label, InfoTip, FieldError, TextInput, NumberInput, Select, Segmented,
        Switch, Checkbox, Button, Input, KitTag, StateLine, SavedTag, Collapse, CopyButton, Skeleton, Unavailable,
        StagedFooter, StagedRow, StagedField, ConfirmDiscard, Item, Bar,
      })
    }

    return { settingsKit }
  },
})
