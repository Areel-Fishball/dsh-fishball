# Vendor protocol schema (tests only)

What the fake coding agents check every line against, both ways. Never packed: `tests/` is not in the package's `files`.

- `codex-app-server.schema.json`: written by `codex app-server generate-json-schema --experimental` of `@openai/codex` 0.180.0
  (Copyright OpenAI, Apache-2.0), cut to the methods the fake speaks. `experimental` names the fields that Codex takes only from
  a client that asked for its experimental API.

Its descriptions were taken out; nothing else was changed. `build.mjs` makes it again from a newer version. Claude Code
publishes no JSON Schema: `../fake/claude-shapes.mjs` restates the shapes it needs.
