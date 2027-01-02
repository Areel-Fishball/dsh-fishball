# Third-party notices

fishball-core is MIT-licensed ([LICENSE](LICENSE)).

It runs inside DeepSeek Harness and uses the host's installed packages as peer dependencies: `@deepseek-ai/*` (MIT, Copyright (c) 2026 DeepSeek) and `@deepseek-ai/cordis` (MIT, Copyright (c) 2021-present Shigma).

## Bundled runtime dependencies

The fishball-core tarball includes `@modelcontextprotocol/client` 2.4.0 and its runtime dependencies so it can be installed offline. Each package carries its own license.

- `@modelcontextprotocol/client` and `@modelcontextprotocol/core` 2.4.0 (Copyright (c) 2024-2025 Model Context Protocol a Series of LF Projects, LLC). Their manifests declare Apache-2.0. As their LICENSE files explain, earlier MIT contributions whose authors have not consented to relicensing remain under MIT.
- `zod` (MIT, Copyright (c) 2025 Colin McDonnell); `jose` (MIT, Copyright (c) 2018 Filip Skokan); `pkce-challenge` (MIT, Copyright (c) 2019).
- `eventsource` (MIT, Copyright (c) EventSource GitHub organisation); `eventsource-parser` (MIT, Copyright (c) 2026 Espen Hovlandsdal).
- `cross-spawn` (MIT, Copyright (c) 2018 Made With MOXY Lda); `path-key` and `shebang-regex` (MIT, Copyright (c) Sindre Sorhus); `shebang-command` (MIT, Copyright (c) Kevin Mårtensson).
- `which` and `isexe` (ISC, Copyright (c) Isaac Z. Schlueter and Contributors).

## Marks of external agents

The first-run guide (`ui/client.guide-agents.js`) shows a mark over the name of each agent that the plugin DSH-NTR offers. They only say which agent is meant. All are drawn as plain shapes in one colour, Fishball's pink, and not in their makers' colours. Fishball is not made, endorsed or sponsored by any of their makers. Each name and mark is a trademark of its owner, and the licences below cover the drawings, not the trademarks.

- **Codex** (OpenAI), **Cursor** (Anysphere), **Grok** (xAI), **GLM** (Zhipu), **Qwen** (Alibaba), **OpenCode** (Anomaly), **GitHub Copilot** (GitHub), **Qoder** (Alibaba), **CodeBuddy** (Tencent), **Doubao** (ByteDance), **Devin** (Cognition), **Junie** (JetBrains), **Mistral** (Mistral AI), **Cline**, **Kilo Code**, **Goose** and **Pi**: the drawings of `@lobehub/icons-static-svg` 1.107.0, shapes unchanged, without their colours (Codex without its white square, CodeBuddy's parts as one path). MIT, with this notice:

> MIT License
>
> Copyright (c) 2023 LobeHub
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

- **Auggie** (Augment Code) and **Phanthy Code**: the drawings of `dsh-ntr` 0.9.2 (`src/client/agent-icon.tsx`), shapes unchanged, without their colours. Apache-2.0 (https://www.apache.org/licenses/LICENSE-2.0). dsh-ntr says that it drew Phanthy's itself.
- **Claude Code** (an asterisk) and **Antigravity** (a shuriken of four points) have plain signs of our own, which are not their makers' marks: Anthropic asks for written permission for its logos, Google for its approval. Gemini CLI, Kiro and Kimi Code have the guide's neutral picture, since their makers' terms allow no such use of a logo without permission or do not name it.

Any third-party code added later must be listed here with its licence and notice.
