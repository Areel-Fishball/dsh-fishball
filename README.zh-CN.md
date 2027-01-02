<div align="center">

<img src="assets/fishball-icon.svg" alt="Fishball for DSH" width="88">

<h1>Fishball for DSH</h1>

<p>面向 <b>DeepSeek Harness (DSH)</b> 的常驻个人助手与 MCP/OAuth 控制面。</p>

<p>
  <a href="#快速上手嵌入版"><b>快速上手</b></a> ·
  <a href="#工作原理"><b>工作原理</b></a> ·
  <a href="#独立部署版"><b>独立部署</b></a> ·
  <a href="#通过-mcp-接入外部-agent"><b>MCP &amp; OAuth</b></a> ·
  <a href="#相关仓库"><b>相关仓库</b></a> ·
  <a href="README.md"><b>English</b></a>
</p>

<p>
  <a href="https://www.npmjs.com/package/dsh-fishball-bundle"><img alt="npm" src="https://img.shields.io/npm/v/dsh-fishball-bundle?label=npm&color=22d3ee&labelColor=0c1219"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-5eead4?labelColor=0c1219"></a>
  <img alt="DSH 0.2.2 line" src="https://img.shields.io/badge/DSH-%E2%89%A5%200.2.2--rc.3%20(0.2.2%20line)-a78bfa?labelColor=0c1219">
  <img alt="DSH 0.3.0 line" src="https://img.shields.io/badge/DSH-%E2%89%A5%200.3.0--rc.2%20(0.3.0%20line)-a78bfa?labelColor=0c1219">
  <img alt="DSH 0.4.0 line" src="https://img.shields.io/badge/DSH-%E2%89%A5%200.4.0--rc.1%20(0.4.0%20line)-a78bfa?labelColor=0c1219">
  <br>
  <img alt="协议" src="https://img.shields.io/badge/%E5%8D%8F%E8%AE%AE-MCP%20%2B%20OAuth%202.1-38bdf8?labelColor=0c1219">
  <img alt="Node" src="https://img.shields.io/badge/node-24.22.3%2B%20%7C%2026.13.1%2B-3c873a?logo=nodedotjs&logoColor=white&labelColor=0c1219">
  <a href="https://github.com/Areel-Fishball/dsh-fishball/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/Areel-Fishball/dsh-fishball?color=eab308&labelColor=0c1219"></a>
</p>

</div>

---

**Fishball** 在 **DeepSeek Harness (DSH)** 中运行一个专属的个人助手会话：它可以统筹协调你的其他 DSH 会话、汇总进度、转发或处理权限请求 / 提问 / 计划审批，并代你派发任务，而不会直接修改你的本地文件。

`dsh-fishball-bundle` 是面向普通用户的**一体化嵌入发行版**：一条安装命令即可装齐隔离运行的 Fishball 子实例、MCP/OAuth 连接器以及内置前端窗口。

> **一条命令开箱即用** — 无需手动维护第二套 DSH profile。`dsh-instance` 会自动拉起并看护隔离的 Fishball 子实例、同步 API-key 模型供应商并完成托管 Token 配置。
>
> **会话层级监督** — 每个 Project 都有自己的会话，你可以直接和它对话；每个任务由自己的会话负责。任务会话监督它派出的工作会话，Project 会话通过任务的报告与运行事件监督任务，并替你验收任务的结果，从不读取其对话记录。想亲自验收每个结果，在 Fishball 设置的 **附加功能** 里关掉 **允许项目会话自行标注任务完成**。
>
> **每个任务一个 Git worktree** — 在 Git 仓库里，每个任务都在自己的文件夹和分支上改代码，互不影响，也不动你正在改的文件。做完的代码留在任务的分支上，你说合并才合并，也可以把合并设成任务的一步。
>
> **预设** — 在某个项目的对话里说一次长期要求，它对这个项目和下面的所有子项目生效；在 Everything 里说，就对所有项目生效。适用的预设会随每个新会话一起开始。
>
> **外部智能体** — Codex、Claude Code、Antigravity 等可以承担工作会话。它们还可以用来运行 Fishball 自己的会话（beta）：Everything 和项目会话，或者任务会话。它们由第三方插件 DSH-NTR 运行，在 Fishball 里点一下就能安装。
>
> **开放 MCP + OAuth 2.1** — 内置的 `dsh-agent-connector` 同样允许 Claude Code、自建脚本或任意外部 MCP 客户端安全地管理已移交的 DSH 会话。

---

## 工作原理

```
主 DSH（你的工作区与常规会话）
  │
  ├── dsh-agent-connector        MCP (/api/agent/mcp) + OAuth 2.1 (/api/agent/oauth)、移交 / 收回（Hand over / Take back）
  └── dsh-instance               拉起并桥接隔离的 Fishball 子实例；侧边栏小鱼入口与内置窗口
        │
        └── Fishball 子实例（~/.dsh/fishball/runtime）
              └── fishball-core        助手运行时、人设、定时计划与预设
                    ├── fishball-heartbeat    心跳（Heartbeat）：空闲时保持提示缓存
                    └── fishball-taskboard    任务板（Taskboard）
```

由 [`cordis.patch.yml`](cordis.patch.yml) 将以下两个包装配在一起：

| 包含包 | 职责 |
| --- | --- |
| `dsh-instance` | 启动并管理隔离的 Fishball 子实例（`fishball-core`，连同它自带的心跳与任务板），自动同步 API-key 模型列表、配置托管 Token，并绘制侧边栏的 Fishball 入口与窗口。 |
| `dsh-agent-connector` | 通过 MCP（`/api/agent/mcp`）和 OAuth 2.1（`/api/agent/oauth`）暴露本 DSH 的会话能力，并提供会话**移交 / 收回**控件。它有[自己的仓库](https://github.com/Areel-Fishball/dsh-agent-connector)，单独发布；本 bundle 需要 1.6.0 或更高版本。 |

> **请勿重复安装：** 使用 `dsh-fishball-bundle` 时，**不要**再单独安装 `dsh-agent-connector`、`dsh-connector-amenities` 或 `dsh-instance`，否则会产生重复的插件条目。

---

## 快速上手（嵌入版）

### 环境要求

| 要求 | 说明 |
| --- | --- |
| **系统** | 插件版目前支持 macOS 和 Linux，Windows 用户请用[桌面版](https://github.com/Areel-Fishball/fishball-desktop/releases/latest)。 |
| **DSH** | 下表中任一系列的 DSH Web 或 DSH-X。不支持更早的 DSH，也不支持 0.2.3、0.3.1 和 0.4.1 版本。 |
| **Node.js** | DSH 0.3.0 和 0.4.0 系列需 24.x 的 `24.22.3` 及以上，或 `26.13.1+`；DSH 0.2.2 系列需 `24.9+`；包管理工具需 `22.14+`。 |
| **`$DSH_HOME`** | 默认 `~/.dsh` 必须是**真实的非符号链接目录**（否则子实例会报错 `INVALID_MAIN_HOME`）。 |

| DSH 系列 | 支持的 `engines.dsh` 范围 | Fishball 版本 |
| --- | --- | --- |
| 0.2.2 | `>=0.2.2-rc.3 <0.2.3-0` | `1.3.0` |
| 0.3.0 | `>=0.3.0-rc.2 <0.3.1-0` | `1.4.0` |
| 0.4.0 | `>=0.4.0-rc.1 <0.4.1-0` | `1.6.0` |

本页介绍的是 Fishball 1.6.0。旧版本请看 [1.5.0](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.5.0/README.zh-CN.md)、[1.4.0](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.4.0/README.zh-CN.md) 或 [1.3.0](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.3.0/README.zh-CN.md) 的说明。

**从 1.3.1 升级：** 请先完整备份 DSH 的 profile 和数据文件夹，并阅读 [1.4.0 升级说明（英文）](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.4.0/docs/releases/1.4.0.md#upgrade-notes)。没有完整备份就退不回旧版本。

**从 1.5.0 升级：** 请先阅读 [1.6.0 有哪些变化（英文）](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.6.0/docs/releases/1.6.0.md#before-you-update)。

**从 DSH 0.3 换过来：** 请先阅读 [1.5.0 升级说明（英文）](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.5.0/docs/releases/1.5.0.md#still-on-dsh-03)。同样，没有完整备份就退不回旧版本。

### 1. 安装

如果单独安装过 `dsh-agent-connector` / `dsh-connector-amenities` / `dsh-instance`，请先卸载它们，不要删除任何文件夹。

只有从 1.0 之前的预览版（`dsh-fishball`、`fishball-connector`、`fishball-instance`、`fishball-embed-ui`）升级时，才需要卸载这些旧包并删除 `<DSH_HOME>/fishball/`。**只要装过任何 1.x 版本（包括 alpha），就不要删除这个文件夹：里面是 Fishball 的全部聊天、项目和任务，删了无法恢复。**

Fishball 子实例无需任何操作：`dsh-instance` 会自动撤下其中旧的 `fishball-amenities`。

在 DSH 里打开 **插件 → 添加插件**，按你的 DSH 系列填入对应的 `dsh-fishball-bundle@版本号`，装好后启用。也可以先退出 DSH，再在终端执行其中一条（如使用非 `web` profile 请替换 `--profile` 参数）。请保留版本号，以免装到给其他 DSH 系列的版本。

```bash
# DSH 0.2.2 系列，0.2.2-rc.3 起
dsh plugin --profile web add dsh-fishball-bundle@1.3.0

# DSH 0.3.0 系列，0.3.0-rc.2 起
dsh plugin --profile web add dsh-fishball-bundle@1.4.0

# DSH 0.4.0 系列，0.4.0-rc.1 起
dsh plugin --profile web add dsh-fishball-bundle@1.6.0
```

> **更新 Fishball：** 先退出 DSH，用上面的终端命令；或在 DSH 里打开 **插件 → Fishball**，点 **升级到 1.6.0**。**添加插件** 会拒绝已经装过的插件。不要运行下面“卸载”里的清理脚本，它会删除你的聊天、项目和任务。如果还在用 DSH 0.3，请先看 [Still on DSH 0.3?](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.5.0/docs/releases/1.5.0.md#still-on-dsh-03)（英文）。

*（安装过程中 pnpm 可能会提示 `@deepseek-ai/*` 为 missing peer dependencies，这些包由 DSH 在运行时提供，属于正常现象，忽略即可。）*

### 2. 首次启动与引导设置

1. 启动 DSH，并在浏览器中使用 `http://127.0.0.1:<端口>` 或 `http://localhost:<端口>` 打开（为保证本地安全，Fishball 窗口仅允许本机回环地址访问）。
2. 点击左侧边栏的小鱼图标（或进入 **插件 → Fishball → 打开 Fishball**）。
3. 按首次启动引导向导完成配置：
   - **智能体**：接入外部智能体来代替 API 驱动 Fishball，也可以跳过。这一步会给 Fishball 安装第三方插件 DSH-NTR。
   - **Fishball 默认模型**：自动同步一次你的 API-key 模型供应商列表，并为 Fishball 所在 DSH 选择默认模型与思考强度；Fishball 始终跟随该 DSH 当前的默认模型。选好后会自动给模型发一条简短的测试消息，告诉你是否连通。*（OAuth 登录型供应商与非 HTTPS 端点不会自动同步，如有需要可在 Fishball 窗口内单独登录。）*
   - **DSH**：这台 DSH 会自动接入。想让 Codex、Claude Code 等外部智能体在它里面干活，在这里给它也安装 DSH-NTR，也可以跳过。以后要接入更多 DSH，在 Fishball 设置的 **连接** 里添加。
   - **第一条消息**：告诉 Fishball 要做什么。
4. 之后可随时打开 **插件 → Fishball** 在同一页面管理全部配置：
   - **Fishball 实例** 标签页：查看子实例运行状态、打开 Fishball、重启（也可以禁用第三方插件）、重新连接（Reconnect）、端口以及启停开关。
   - **MCP connector** 标签页：创建/管理 MCP Token（`dsht_...`）、配对手机、配置授权页面端口（默认 `47615`）、本 DSH 的名称以及安全限制参数。同一页面也在 **设置 → MCP connector** 中。

### 3. 卸载

1. 先退出 DSH（同时会停止嵌入的 Fishball 子进程）。
2. **只在你想删掉 Fishball 里的一切时才做这一步**：它会删除全部聊天、项目、任务、设置和插件，而且无法恢复。以后还想接着用，请跳过。清理脚本移除 `<DSH_HOME>/fishball/runtime`（若自定义了目录请加 `--home <路径>`）：

   ```bash
   node ~/.dsh/profiles/web/node_modules/dsh-instance/uninstall.js
   ```

3. 移除插件包：

   ```bash
   dsh plugin --profile web remove dsh-fishball-bundle
   ```

### 开发者渠道

`staging` 分支上还没发布的最新代码。**这是未经测试的预览：可能出错，它保存的数据，正式版也可能读不了。** 它来自 GitHub，不经过 npm，需要 DSH 0.4.0 系列。

先退出 DSH，再给预览版单独一个数据目录，这样你原来的聊天、项目和任务都不受影响。模型要在那里重新选一次。

```bash
# 安装。第一行只对当前终端窗口有效
export DSH_HOME=~/.dsh-staging
dsh plugin --profile web add "https://github.com/Areel-Fishball/dsh-fishball/releases/download/staging-build/dsh-fishball-staging.tgz?$(date +%s)"
dsh web

# 更新，先退出 DSH。地址末尾的时间会让 pnpm 重新下载
export DSH_HOME=~/.dsh-staging
dsh plugin --profile web remove dsh-fishball-bundle
dsh plugin --profile web add "https://github.com/Areel-Fishball/dsh-fishball/releases/download/staging-build/dsh-fishball-staging.tgz?$(date +%s)"
```

**换回正式版：** 退出 DSH，新开一个终端窗口启动，用的就还是你原来的数据目录。如果把预览版装进了原来的目录，先按上面的命令移除，再执行 `dsh plugin --profile web add dsh-fishball-bundle@1.6.0`；如果 Fishball 打不开原来的数据，就恢复这个目录的备份。

DSH 不会提示预览版有更新。**插件** 页上的版本号（如 `<版本>-staging.20270102093000.1a2b3c4-5d6e7f8`）写着时间，以及 Fishball 和连接器各自的提交，反馈问题时请附上。

---

## 独立部署版

如果你希望将 Fishball 运行在**另一套独立的 DSH 实例**中（本机另一个 profile 或另一台主机），并用它管理一个或多个目标 DSH：

### 第一步：在被管理的 DSH 上安装 Connector

先退出被管理的 DSH，然后执行：

```bash
# 由 Fishball 1.3.0 管理（DSH 0.2.2 系列）
dsh plugin --profile web add dsh-agent-connector@1.3.0

# 由 Fishball 1.4.0 管理（DSH 0.3.0 系列）
dsh plugin --profile web add dsh-agent-connector@1.4.0

# 由 Fishball 1.6.0 管理（DSH 0.3.0 或 0.4.0 系列）
dsh plugin --profile web add dsh-agent-connector@1.6.0
```

Connector 是独立的插件，有[自己的仓库](https://github.com/Areel-Fishball/dsh-agent-connector)。它只负责让其他 Agent 管理这台 DSH。从 1.5.0 起不再附带 `dsh-connector-adapter`（该插件用于让一台 DSH 登录另一台 DSH 的 Connector），从 1.4.0 起不再附带 `dsh-connector-watchdog`。此前单独安装的 `dsh-connector-adapter` 或 `dsh-connector-watchdog` 会继续加载，直到你移除它（`dsh plugin --profile web remove <名称>`）；两者都不再维护。

启动被管理的 DSH，打开 **设置 → MCP connector**，在 **访问 token** 下点击 **新建 token**，输入名称并点击 **创建**，立即复制保存 `dsht_...` 密钥（仅显示一次）。

### 第二步：在 Fishball DSH 上安装 Fishball

先退出专门用于运行 Fishball 的 DSH，然后执行：

```bash
# DSH 0.2.2 系列，0.2.2-rc.3 起
dsh plugin --profile fishball add fishball-core@1.3.0

# DSH 0.3.0 系列，0.3.0-rc.2 起
dsh plugin --profile fishball add fishball-core@1.4.0

# DSH 0.4.0 系列，0.4.0-rc.1 起
dsh plugin --profile fishball add fishball-core@1.6.0
```

*（请按实际 profile 名称替换 `--profile fishball`。）* `fishball-core` 会一并安装并加载 `fishball-heartbeat` 与 `fishball-taskboard`。

> **顾问已移除：** 从 1.4.0 起，`fishball-consultant` 不再属于 Fishball。如果你单独安装过 `fishball-consultant`，请将其移除（`dsh plugin --profile <profile> remove fishball-consultant`）；它残留的已保存设置会被忽略。

> **升级提示：** 如果之前安装过 `dsh-connector-amenities` 或 `fishball-amenities`，请在升级**之前**先移除它们（`dsh plugin --profile <profile> remove dsh-connector-amenities` / `fishball-amenities`）。`fishball-core` 会插入与 `fishball-amenities` 相同的插件条目，两者并存时 DSH 将无法启动；已保存的设置会保留。`dsh-connector-amenities` 中的插件没有后继版本。

### 第三步：将 Fishball 连接到被管理的 DSH

打开 Fishball DSH → **插件 → fishball-core**：

1. 将 **目标地址（Target）** 设为被管理 DSH 的 MCP 地址，例如 `http://127.0.0.1:<端口>/api/agent/mcp`（远程 DSH 请使用 `https://<域名>/api/agent/mcp`）。
2. 任选一种方式完成认证：
   - **直接填 Token**：将 `dsht_...` 粘贴到 **连接 DSH 的 Token** 中并保存。
   - **浏览器授权（OAuth PKCE + CIMD）**：托管一个 [Client ID Metadata Document](#方式-b浏览器--公开-oauth-客户端pkce-s256--cimd)，将 `https://...` 地址填入 **Client metadata URL**，点击 **连接**，并在授权页面（默认 `http://127.0.0.1:47615/authorize`）输入 `dsht_...` 确认授权。

> **本地与远程说明：** 非本机回环地址的连接必须使用 **HTTPS**（例如通过反向代理或内网穿透工具转发，并在启动 DSH 时传入 `--trusted-host`）。仅 `127.0.0.1`、`localhost` 和 `[::1]` 允许使用明文 HTTP。

---

## 通过 MCP 接入外部 Agent

任何兼容 MCP 的 Agent 或编排器（Claude Code、自建脚本或另一台 DSH 上的 Fishball）都可以管理运行了 `dsh-agent-connector` 的 DSH 会话。请先在 **插件 → Fishball → MCP connector**（嵌入版）或 **设置 → MCP connector**（独立版）中创建专属 `dsht_...` Token。

### 端点列表

| 用途 | 路径 |
| --- | --- |
| MCP Streamable HTTP（`2026-07-28`） | `/api/agent/mcp` |
| OAuth 2.1 签发 / Token 端点 | `/api/agent/oauth`（`/api/agent/oauth/token`） |
| 受保护资源元数据（RFC 9728） | `/.well-known/oauth-protected-resource/api/agent/mcp` |
| 授权服务器元数据（RFC 8414） | `/.well-known/oauth-authorization-server/api/agent/oauth` |
| 浏览器授权确认页（PKCE） | `http://127.0.0.1:47615/authorize` *（端口可配）* |

### 方式 A：机器 / 无头 Agent（`client_credentials`）

1. 向 `POST <origin>/api/agent/oauth/token` 请求 1 小时有效期的 Access Token：
   - `grant_type=client_credentials`
   - `client_id=<agent-id>`（`1–64` 位，匹配 `[A-Za-z0-9_-]+`）
   - `client_secret=<dsht_token>`（支持 HTTP Basic `client_secret_basic` 或表单参数 `client_secret_post`）
   - `resource=<origin>/api/agent/mcp`
2. 携带 `Authorization: Bearer <access_token>` 连接 `/api/agent/mcp`（**不要**附带浏览器的 `Origin` 请求头，服务端会拒绝带 `Origin` 的请求）。
3. 首次连接时 Token 仅拥有 `agent:pair` 权限——调用一次 MCP 工具 `pair`（可选传 `name`）将 `<agent-id>` 与该 Token 绑定，之后即可获得完整的 `agent` 权限。

### 方式 B：浏览器 / 公开 OAuth 客户端（PKCE `S256` + CIMD）

适用于没有 `client_secret` 的交互式 MCP 客户端：

1. 在公网 `https://` 上托管一份 **Client ID Metadata Document (CIMD)**（禁止重定向、不超过 5 KiB、不可指向私网或回环地址）：

   ```json
   {
     "client_id": "https://example.com/dsh/client.json",
     "client_name": "My Agent",
     "redirect_uris": ["http://127.0.0.1/callback"],
     "token_endpoint_auth_method": "none"
   }
   ```

   其中 `client_id` 必须与文档 URL 一致（`http://127.0.0.1:<端口>/callback` 允许任意回环端口）。
2. 使用 `client_id` = CIMD URL 走标准 OAuth 2.1 Authorization Code + PKCE（`S256`）流程，并在授权页输入 `dsht_...` Token 批准。Refresh Token 在每次使用时轮换。

### 会话与事件工作流

- **权限隔离**：Agent 只能看到并操作自己发起的会话（`session_start`），或用户主动**移交（Hand over）**给它的会话（可在 DSH 会话顶部或菜单中操作）。
- **事件邮箱**：订阅 `dsh-agent://events` 获取变更通知，使用 `inbox_poll` 拉取事件并使用 `inbox_ack` 确认消费。
- **审批与控制**：支持 `session_message`、`session_read`、`session_stop`、`session_redirect`、`session_release`、`approval_answer`、`question_answer` 与 `prompt_answer`；订阅 `dsh-agent://identity` 可实时获取 DSH 名称更新。
- **远程暴露**：需将 DSH Web 端口与授权端口（`47615`）一并通过反向代理或内网穿透暴露为 `https://`，并在启动 DSH 时传入 `--trusted-host`。

---

## 相关仓库

本仓库根目录是 bundle。各组件仍使用原有 npm 包名并独立发布。

| 目录 | 内容 |
| --- | --- |
| [`dsh-fishball/`](https://github.com/Areel-Fishball/dsh-fishball/tree/main/dsh-fishball) | Fishball 核心、界面与共享库 |
| [`dsh-fishball-instance/`](https://github.com/Areel-Fishball/dsh-fishball/tree/main/dsh-fishball-instance) | 嵌入式 Fishball 子运行时 |
| [`amenities/`](https://github.com/Areel-Fishball/dsh-fishball/tree/main/amenities) | 主 profile 和子 profile 的附加组件 |

连接器 `dsh-agent-connector` 位于[自己的仓库](https://github.com/Areel-Fishball/dsh-agent-connector)，从 npm 安装。

开发和打包方式见[工作区和发布指南](https://github.com/Areel-Fishball/dsh-fishball/blob/main/docs/layout.md)。

## 鱼丸全家

全部仓库都在 [github.com/Areel-Fishball](https://github.com/Areel-Fishball)。

| 仓库 | 是什么 | 适合谁 |
| --- | --- | --- |
| [fishball-desktop](https://github.com/Areel-Fishball/fishball-desktop) | 鱼丸（Fishball）的桌面应用，支持 Windows、Linux 和 Mac | 想用鱼丸，还没有装 DSH |
| [dsh-fishball](https://github.com/Areel-Fishball/dsh-fishball) | 鱼丸的 DeepSeek Harness (DSH) 插件 | 已经在用 DSH |
| [dsh-agent-connector](https://github.com/Areel-Fishball/dsh-agent-connector) | DSH 插件，让别的 agent 和你的手机通过 MCP 管理 DSH 的会话 | 想从外面操控一台 DSH，用不用鱼丸都行 |

## 许可证

[MIT](LICENSE)
