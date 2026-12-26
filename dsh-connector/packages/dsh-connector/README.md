# dsh-agent-connector

**Let other agents and your phone manage the sessions of this DeepSeek Harness (DSH).**

The connector is a DSH plugin that does one thing: it exposes this DSH over [MCP](https://modelcontextprotocol.io),
with its own OAuth 2.1 sign-in and one token per agent. An agent with a token can:

- start sessions, send them messages, read them and stop them;
- answer their permission requests, questions and plan reviews;
- hear from them: it gets an event when a session finishes, asks something or is handed to it.

Any standard MCP client can connect: Claude Code, your own script, or [Fishball](https://github.com/Arrosam/DSH-Fishball),
which is just one of its clients. If you installed Fishball's bundle (`dsh-fishball`), you already have the connector: do
not add it again.

- [Install](#install)
- [Connect an agent](#connect-an-agent)
- [Pair a phone](#pair-a-phone)
- [Who answers a session](#who-answers-a-session)
- [Settings](#settings)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [Upgrading to 1.5.0](#upgrading-to-150)
- [For developers](#for-developers)

## Install

You need DSH 0.3.0-rc.2 or a later 0.3.0 version, with its web app (`@deepseek-ai/dsh-web-app`) in the same profile.

1. Quit DSH and add the plugin to your profile (`web` is an example):

   ```bash
   dsh plugin --profile web add dsh-agent-connector
   ```

   A warning about missing `@deepseek-ai/*` peers is normal: DSH provides them when it runs.
2. Start DSH and open **Settings → Agent connector**. The same page is on the plugin's page under **Plugins**.

To uninstall, remove it on the Plugins page, or quit DSH and run
`dsh plugin --profile web remove dsh-agent-connector`. Agents lose access at once. The connector's settings and stored
data stay in the profile.

## Connect an agent

First create a token: **Access tokens → New token**, name it after the agent, and press **Create**. The value starts
with `dsht_` and is shown **once**: copy it before you press **Done**. A token belongs to the first agent that pairs
with it, so make one for each agent.

The agent connects to this DSH's MCP endpoint, on the same address and port as DSH's web page:

```
http://127.0.0.1:<port>/api/agent/mcp
```

### Claude Code

```bash
claude mcp add --transport http dsh http://127.0.0.1:<port>/api/agent/mcp
```

Then run `/mcp` in Claude Code, choose `dsh` and authenticate. Your browser opens the connector's approval page: paste the
token, name the agent if you like, and press **Authorize**. Claude Code now appears under **Connected** or **Offline** on
the Access tokens tab.

Any other client that signs in through a browser works the same way. It must:

- speak MCP revision `2026-07-28` (older revisions are refused);
- use the authorization code grant with PKCE `S256`;
- identify itself with a Client ID Metadata Document at a public https address. There is no dynamic client registration.

### Scripts and other clients without a browser

1. Get an access token with the client credentials grant. The client id is an id you choose for the agent (1 to 64
   characters of `A–Z a–z 0–9 _ -`); the client secret is the token.

   ```bash
   ORIGIN=http://127.0.0.1:<port>
   curl "$ORIGIN/api/agent/oauth/token" \
     --data-urlencode grant_type=client_credentials \
     --data-urlencode client_id=my-agent \
     --data-urlencode "client_secret=$DSH_AGENT_TOKEN" \
     --data-urlencode "resource=$ORIGIN/api/agent/mcp"
   ```

2. Call the MCP tool `pair` once, with an optional `name`. Until then the access token can do nothing else. Afterwards
   the token belongs to this agent id.
3. An access token lasts one hour and has no refresh token: request a new one when it expires.

A token that was first used on the approval page cannot be used this way: create another one.

### What the agent can use

| Group | Tools |
| --- | --- |
| Sessions | `sessions_list`, `session_start`, `session_message`, `session_redirect`, `session_stop`, `session_read`, `session_release` |
| What a session can start with | `workspaces_list`, `workspace_create`, `models_list`, `presets_list` |
| Requests | `approvals_list`, `approval_answer`, `question_answer`, `prompts_list`, `prompt_answer` |
| Standing grants | `grants_list`, `grant_revoke` |
| Attachments | `attachment_put`, `attachment_read` |
| Events | `inbox_poll`, `inbox_ack` |
| Identity | `pair`, `set_name` |

An agent that wants events subscribes to the resource `dsh-agent://events`, reads them with `inbox_poll` and confirms
them with `inbox_ack`. It counts as **connected** while that subscription is open. Events wait for an agent that is
offline.

## Pair a phone

This works with the [Fishball app](https://github.com/Arrosam/Fishball) for Android. The phone reaches this DSH through a
Cloudflare quick tunnel, which needs the `cloudflared` program on this computer, but no Cloudflare account and no other
setup.

1. **Access tokens → New token**, name it and press **Create**.
2. Under the token, beside **Connect a phone**, press **Tunnel**. When the tunnel is ready, a QR code appears.
3. Scan the code in the app. The phone pairs under the name **Phone**. If that name is taken, it gets another one.
4. Press **Done**. The list cannot show the token or the code again.

The tunnel runs while a switched-on phone token exists, and stops with DSH. Its address is new each time it starts, for
example after DSH restarts. The phone then needs a new code: delete its token, create a new one and scan again.

To cut a phone off, switch its token off or delete it.

## Who answers a session

- **An agent sees and controls only its own sessions:** the ones it started and the ones you handed to it.
- **Hand over to …** in a session's header and in its sidebar menu gives the session to an agent, with an optional
  note. A green light means the agent is connected, a red one that it is offline; you can hand over either way.
- A managed session shows **Managed by …** and a small plug in the sidebar. **Take back** returns it to you.
- **Permission requests** of a managed session go to its agent, and only the agent decides them. They wait without a
  time limit, also while the agent is offline. Take the session back to decide yourself.
- **Questions and plan reviews** go to the agent and also show their card in the session. The first answer counts.
- An agent can allow one call, or grant matching calls for later. Every decision needs a reason. The connector judges the
  risk of each call itself: a standing grant works only for calls it finds low risk, and each high-risk allow is written
  to DSH's log with the agent's reason.
- A permission request whose call is too long to show whole is rejected without asking anyone, and the session is told
  to use shorter calls.
- When you switch off or delete an agent's token, its sessions return to you.
- Sessions that no agent manages behave as in plain DSH.

## Settings

Every change applies without a restart. The same fields are in DSH's own form for the plugin.

### Access tokens

- The switch turns a token off and on. Off refuses the agent. Its waiting events are kept for 30 days, but its sessions
  return to you and stay with you when you switch it on again.
- The pencil renames a token. This changes only the label here, never the agent's own name.
- **⋯ → Delete** removes a token for good. **Delete unused** removes every token that no agent has paired with.
- A lost value cannot be shown again: delete the token and create a new one.
- The **Plugin** tag marks a token that another plugin of this DSH made for itself, such as Fishball's. The **Phone** tag
  marks one that was shown as a phone code.

### Advanced

| Setting | Default | Meaning |
| --- | --- | --- |
| Approval page → **Port** | 47615 | The port of the page where browser clients sign in, on the same host as DSH. `0` lets the system choose. |
| Approval page → **DSH name** | this device's name | Shown on the approval page, and to agents as `<name>-DSH`. A rename needs no new pairing. |
| Phone → **cloudflared** | `cloudflared` from `PATH` | The program that runs the tunnel. A change restarts the tunnel, which gets a new address. |
| **Queued events** | 200 | Messages and finish notices waiting for one agent; more are refused. Permission requests, questions and their outcomes are never refused. |
| **Tool call excerpt** | 8192 bytes | The longest tool call an agent is asked about. A longer one is rejected. |
| **Message size** | 65536 bytes | The largest message to or from a managed session. |
| **Read messages** | 12 | How many messages `session_read` returns. |
| **Read size** | 12288 bytes | How many bytes `session_read` returns. |
| **Open sign-in requests per client** | 16 | Open requests of one client on the approval page. Each ends after 10 minutes. |

## Security

- **A token gives full control.** Whoever holds it can start sessions and approve what they do. Treat it like a
  password.
- The connector stores only a SHA-256 digest of each token, never the value.
- Plain http is accepted only on `localhost`, `127.0.0.1` and `[::1]`. To reach DSH from elsewhere, use https: start DSH
  with TLS or put it behind your own tunnel, and add the public host name to DSH's `--trusted-host` list. Route both DSH's
  port and the approval port under that one host name.
- Web pages cannot call the endpoint: a request with an `Origin` header is refused.
- Wrong tokens are rate-limited. A valid token is never refused because someone else guessed wrong.
- The phone tunnel serves only what the app needs: pairing, token renewal and MCP. DSH's own page and the approval page
  are never published. Its encryption ends at Cloudflare, so Cloudflare can see that traffic.
- The approval page shows the client's name as **unverified**: a client can claim any name. Authorize only a sign-in
  that you started yourself.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| The plugin stays pending on the Plugins page | DSH's web app is not in this profile. Add it. |
| The approval page does not open; the card says the port is in use | Choose another port under **Advanced → Approval page**. The connector also tries again every 30 seconds. |
| The agent gets 401 `invalid_client` | The token is wrong, off or deleted, or it was first used on the approval page: a script then needs its own token. |
| `already-paired` | The token belongs to another agent id. Create a new token. |
| `id-taken` | Another token already holds this agent id. Delete that token, or use another id. |
| 503 `insecure-listener` | DSH listens on a network address over plain http. Use https or a loopback address. |
| 403 with an empty answer | The host name is not trusted (see [Security](#security)), or the request came from a web page. |
| A notice about duplicated tokens or tokens added by hand | The tokens it names refuse service. Delete them and create new ones. |
| `cloudflared` is missing | Install it, or set its path under **Advanced → Phone**. |
| The phone stopped connecting after a restart | The tunnel has a new address. Make a new token and scan its code. |
| A session waits and shows no prompt | An agent manages it and has not answered. Use **Take back** to answer it yourself. |

## Upgrading to 1.5.0

Your tokens, paired agents, managed sessions and waiting events are kept. No agent has to pair again. What changed:

- **The adapter is gone.** `dsh-connector-adapter` let this DSH's own agent use another DSH's connector. A DSH that used
  it loses those tools.
- **The sidebar entry moved to Fishball.** The connector draws no sidebar entry, window, light or notification any more.
  Its **Sidebar** settings (display name, Override URL) are ignored. Hand over and Take back stay here.
- **Agents have fewer tools.** `set_access_url` and the tools that other plugins added are removed. A plugin that used
  the service `dshConnectorTools` finds it missing.
- **New name and icon.** The page is called **Agent connector**, and its icon is a plug. A newly paired phone is called
  **Phone**.

## For developers

### Routes

On DSH's own web address:

| Path | What it is |
| --- | --- |
| `/api/agent/mcp` | The MCP endpoint (Streamable HTTP). |
| `/api/agent/oauth/token` | The token endpoint. The issuer is `/api/agent/oauth`. |
| `/api/agent/oauth/proof` | Lets a client on plain http check that this DSH knows its token before it sends the token. |
| `/.well-known/oauth-protected-resource/api/agent/mcp` | Protected-resource metadata (RFC 9728). |
| `/.well-known/oauth-authorization-server/api/agent/oauth` | Authorization-server metadata (RFC 8414). |

The approval page is `/authorize` on its own port. Phone pairing is `/api/agent/oauth/ticket`, served only through the
phone tunnel. The full contract (tools, schemas, events, codes, limits and the proof) is in
[`mcp-schema`](<mcp-schema/README.md>), which is also exported as data: `import … from 'dsh-agent-connector/mcp-schema'`.

Besides `dsh-agent://events`, an agent can read and subscribe to `dsh-agent://identity` (this DSH's name and version) and
to `dsh-agent://session/{sessionId}/record`, the whole masked conversation of a session it manages.

### A token for your own plugin

A plugin of the same DSH that runs its own MCP client can get its token from the service `dshConnectorTokens`, so the
owner need not copy one:

```js
const tokens = ctx.get('dshConnectorTokens') // undefined without the connector
if (tokens?.apiVersion === 2) {
  const answer = await tokens.open('my-plugin', { label: 'My plugin', entryKey, values: [heldToken], create: true })
}
```

[`host-services`](<host-services/README.md>) describes it and the hand-over service `dshConnectorHandover`.

### Layout

| Path | What it holds |
| --- | --- |
| `index.js`, `cordis.patch.yml` | The plugin's row in DSH. |
| `client.js`, `client.settings-section.js`, `client.settings-kit.js` | The settings page, on the Plugins page and in the Settings window. |
| `client.marks.js` | Hand over, Take back and the managed marks. |
| `mcp-schema/`, `host-services/` | The two contracts. |
| `src/wire/` | Puts the modules together. |
| `src/mcp/` | The MCP endpoint, the tools, the OAuth server and the approval page. |
| `src/domain/` | What the tools do: sessions, permissions, questions, grants, attachments. |
| `src/tokens/`, `src/owned/`, `src/pairs/`, `src/revocation/` | Tokens, other plugins' tokens, paired agents, switching off and deleting. |
| `src/mailbox/`, `src/routing/`, `src/handover/`, `src/record/` | Events, who manages a session, Hand over, the session record. |
| `src/phone/` | Phone pairing and the tunnel. |
| `src/settings/`, `src/settings-page/`, `src/ui/` | The settings, and the host side of the page and of the marks. |
| `tests/` | One folder per suite. |

Run the suites from the repository root with `npm test --workspace dsh-agent-connector`; see
[the testing guide](<../../docs/testing/README.md>).

## Licence

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
