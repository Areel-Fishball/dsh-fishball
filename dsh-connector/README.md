# DSH agent connector

A plugin for DeepSeek Harness (DSH) that exposes it over [MCP](https://modelcontextprotocol.io), with OAuth and one token
per agent, so that other agents and your phone can manage its sessions.

```bash
dsh plugin --profile web add dsh-agent-connector
```

**[Read the guide](<packages/dsh-connector/README.md>)**: connect an agent, pair a phone, settings, security and
troubleshooting.

Any standard MCP client can use the connector. [Fishball](https://github.com/Arrosam/DSH-Fishball) is one of them; its
bundle `dsh-fishball` already installs the connector, so do not add it twice.

## In this repository

| Folder | npm name | What it is |
| --- | --- | --- |
| [`packages/dsh-connector`](<packages/dsh-connector/README.md>) | `dsh-agent-connector` | The plugin. The only package that is published. |
| [`packages/dsh-connector-test-helpers`](<packages/dsh-connector-test-helpers/README.md>) | `dsh-connector-test-helpers` | Shared test tools. Private. |
| [`integration/`](<integration/README.md>) | private | Checks across packages, run before a release. |

The contracts are in [`mcp-schema`](<packages/dsh-connector/mcp-schema/README.md>) (the MCP surface) and
[`host-services`](<packages/dsh-connector/host-services/README.md>) (services for other plugins of the same DSH).

## Testing

```bash
npm test --workspace dsh-agent-connector
```

The rules, options and environment variables are in [the testing guide](<docs/testing/README.md>).

## Releasing

- `npm run test:release` runs the packages and the integration checks on the supported DSH versions. Only before a
  release.
- `npm run pack` builds the release tarball, its checksums and the install documents into `.runtime/release/<version>/`.
- `npm run pack:check` checks an existing release again, offline.

## Licence

[MIT](LICENSE)
