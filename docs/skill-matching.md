# Skill matching runtime limits

Verified against installed CLI/plugin 0.20.2 and package-lock’s plugin/client 0.11.1 on 10 December 2026. No dependencies or versions changed.

The installed daemon consumes `pluginHookRegistry` from `@getpaseo/plugin/dist/server/lifecycle.js`. Its registered names are:

- `workspace.create.before`, `workspace.create.after`, `workspace.archive.after`
- `worktree.create.before`, `worktree.create.after`
- `agent.create.before`, `agent.create.after`, `agent.open.before`, `agent.close.after`, `agent.archive.after`
- `agent.turn.before`, `agent.turn.after`, `agent.permission.before`, `agent.permission.after`
- `terminal.create.before`, `command.run.before`

`agent.turn.before` has `waits: false` and carries only an agent and turn ID. It cannot supply or transform the pending prompt. Creation and session-open requests have no current user prompt. The locked SDK exposes the older `on` events (`agent.turn_started`, `agent.turn_ended`, permission requested/resolved, created/closed/archived and workspace created/archived) and `before` requests (`agent.create`, `agent.session_open`, `workspace.create`). Installed 0.20.2 explicitly maps these legacy names. Neither contract provides BB’s `message.dispatch` capability. No automatic matching hook is registered.

BB’s Agent Tools `classifier.ts` assigns section/subsection categories; `skill-suggest/suggest.ts` and `dispatch.ts` implement distinct model-assisted request ranking and queued-message insertion. Paseo reuses the existing header parser and provider launch/environment helpers, not that paid classification pipeline or its provider/model settings.

Manual preview is off by default and uses weighted exact lexical terms in names and descriptions. Acknowledgements and generic terms are gated; matching cannot infer synonyms, negation, or intent reliably. A name match or corroborated metadata overlap is needed. Review is required. No paid model requests, agent creation, sends, provider configuration changes or permission changes occur.

Metadata reads are limited to the selected provider’s configured user skill home, Codex’s shared user folder, current-directory ancestors up to the nearest `.git` boundary (32 levels maximum), and installed private Tools imports. Unrelated projects, managed/plugin/synced catalogues and uninstalled BB hub entries are excluded. Claude/Codex aliases use the existing launch inheritance resolver. Session-specific environment changes outside the saved provider configuration cannot be inferred. Unsupported providers retain native choices.

Preview reads at most 4,000 directory entries, directly under these roots. It reads at most the first 8 KiB of each SKILL.md and parses only a complete frontmatter header; body text is never searched or ranked. Oversized, malformed or missing headers and headers opting out of model invocation or user invocation are skipped. The bounded prefix read can include body bytes following a short header; these bytes are discarded. No background or turn-time discovery runs. Metadata caches last 60 seconds, at most 16 scoped entries; explicit refresh bypasses the cache. Overflow is reported as partial. The provider’s typed loaded-skill list is checked on each preview; unknown kinds, errors and ambiguous same-name paths cannot authorize provider-folder candidates. Private Tools imports are individually selected installations with no native-provider registration and remain eligible independently. Changes to files can remain stale until refresh/expiry.

The preview opens in the Explorer panel to keep the chat composer available. The default insertion limit is three matches and 2,048 UTF-8 bytes including reference framing (hard maxima: eight and 8,192). Only JSON-escaped names and paths are inserted, never descriptions or bodies. The original draft is preserved; slash arguments may seed an empty composer. Apply rechecks the same host-scoped, focused agent composer, exact original text and settings revision. A changed draft/focus/settings requires a new preview. Clients lacking the public `composers` accessor show a fallback and cannot write a draft. Attachments, native skill selectors, provider instructions and explicit user choices are untouched.

Private Tools session-open guidance performs a directory existence check and adds one fixed discovery/read hint, without enumerating skill names. History opens and unsupported providers remain skipped; prior instructions and other request fields are preserved. This bounds the Tools hint but does not suppress or shrink any provider-native catalogue. Existing open sessions retain their earlier context until a normal future session open; no agents are reloaded by this change.

Verification uses scoped Vitest tests, TypeScript checks, and the installed 0.20.2 plugin compiler with its Hermes getter check. `scripts/check-request-matching-runtime.mjs` accepts `PASEO_CLI_PACKAGE` pointing to the installed CLI package. It does not install or reload the plugin. Live daemon and native/mobile visual behavior require a later authorized installation.
