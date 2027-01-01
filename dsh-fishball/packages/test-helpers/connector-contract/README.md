# connector-contract: the connector's 1.4.0 contract, kept as a fixture

The connector (`dsh-agent-connector`) is [its own repository](https://github.com/Areel-Fishball/dsh-agent-connector). Fishball also talks to
connectors of other DSHs, older ones included, so its tests keep a copy of the contract that 1.4.0 published, with what was
added after it: the credential proof, and 1.6.0's worktrees (`session_start`'s `worktree`, `worktree_close`):

| export | folder | what |
|---|---|---|
| `fishball-test-helpers/connector-contract/mcp-schema` | [mcp-schema/](<mcp-schema/README.md>) | K1: the MCP surface, OAuth documents and challenges, pairing rules, events |
| `fishball-test-helpers/connector-contract/tools` | [tools/](<tools/README.md>) | K2: the tools other plugins could add to a connector before 1.5.0: names, limits and validators |

[tests/connector-contract-drift.test.mjs](<../../../../tests/connector-contract-drift.test.mjs>) at the monorepo root compares
`mcp-schema` with the installed connector. Everything the installed one still publishes must equal the copy, apart from the
1.5.0 differences the test lists, and 1.6.0's worktrees while an older connector is installed. `tools/` has no counterpart in 1.5.0 and is not compared.

Rules: do not edit the code files here by hand, and do not remove what 1.5.0 withdrew while Fishball still understands older
connectors. When a new connector version adds or changes something Fishball uses, copy that part from the connector's
repository and adjust the test's lists. The modules import no DSH package and load in plain Node.
