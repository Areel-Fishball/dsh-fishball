# SMART-PROMPT workspace knowledge

> Current connector guidance is in the [connector README](README.md).

## Project vocabulary
- The connector does one thing: it exposes this DSH over MCP (OAuth, one token per agent). The npm package is `dsh-agent-connector`; its folder is `packages/dsh-connector`, and the row id, settings namespace and routes keep the name `dsh-connector`.
- Fishball (https://github.com/Arrosam/DSH-Fishball) is one client of it. It uses only the public MCP surface and the host service `dshConnectorTokens`, never package internals.
- Removed, and not to be brought back here: the sidebar UI (`dsh-connector-ui`), `dsh-connector-adapter`, `dsh-connector-shared`, `dsh-connector-watchdog`, `dshConnectorTools` and `set_access_url`.
- K1 is `packages/dsh-connector/mcp-schema` and K3 is `packages/dsh-connector/host-services`: change the README and the types together with the code.

## Conventions
- Each package keeps its suites in its own `tests/<suite>/` folder and runs them alone with `npm test --workspace <npm name>`, from the repository root, on the current DSH.
- Shared test tooling lives only in `packages/dsh-connector-test-helpers`; a package's tests never import another package's tests or sources.
- Behaviour across packages goes in an integration package under `integration/`; these run only before a release (`npm run test:release`).
