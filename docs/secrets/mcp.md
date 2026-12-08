# Secrets MCP: local discovery and per-request consent

This stdio server exposes `secrets_search`, `secrets_request`, and `secrets_collect`.
It connects only to the daemon's private Unix consent socket. It does not open a
database, key, credential file or network endpoint. Search projects only label
and kind; notes, history, service/tags, account/access fields and payloads are
never discovery output. The daemon broker owns label-table/legacy handling; do
not substitute the old `Vault.labels()` implementation, which decrypts records.
Legacy vaults without safe label metadata must remain unavailable until the
broker/owner performs its supported migration.

Request one exact `name` and `field` with a non-secret `purpose`. The broker
returns a pending request ID. The owner must explicitly approve in Secrets on
that same host. Collection returns pending/denied/expired/unavailable without a
value, or one delivered scalar, single-use. The server creates one random
32-byte session capability per process and keeps it out of tool arguments,
responses and logs. Restarting loses access to earlier pending requests. A
foreign ID/session cannot collect another process's approval. The broker is the
authority for expiry, revision checks, kind/field eligibility and issuance.
No MCP operation approves, decrypts, or bypasses that authority. Enabling MCP,
provider permission or forced environment variables never approves issuance.

Do not print delivered values in chat, telemetry, files or command arguments.
Use the approved scalar only for the requested operation in memory. If missing,
ask the owner to use `/vault-request` with `{name,kind,purpose}` only; the owner
enters the value in the existing masked form. MCP itself offers no value-entry,
save/delete, bulk export, generic RPC, endpoint or arbitrary file/path tools.

## Parent registration and packaging

1. Add a **second** manifest build step after the existing dependency step:
   `node scripts/build-secrets-mcp.mjs --output dist/secrets-mcp.cjs`.
   This bundles the official SDK and dependencies as Node 20-compatible CJS
   into the staged plugin package; no runtime install, loader or TypeScript
   execution is required. No live/global runtime path is changed by this step.
2. Parent calls `registerSecretConsent(server)` (owned separately), then
   `registerSecretsMcp(server, { enabled, socketPath, entryPath })` from
   `server/secrets-mcp/register.ts`. Include returned cleanup in plugin cleanup.
   `enabled:()=>Promise<boolean>` reads the host-scoped setting, default false;
   `socketPath:()=>Promise<string>` resolves the ready broker on that host;
   `entryPath` is a trusted absolute packaged `.cjs` path, or async accessor.
   Public SDK 0.11.1 has no plugin-root property. Parent can resolve installed
   `.path` with public `paseo plugin ls daemon-link --json`, then join
   `dist/secrets-mcp.cjs`, caching the trusted result for plugin lifetime.
3. The public `server.before('agent.create', ...)` hook adds only
   `superpowers-secrets` for eligible new interactive chats after explicit host
   opt-in. Internal agents, unsupported providers, name collisions, missing
   artifacts, failures/timeouts, cancellation and disabled state are left alone.
   Claude, Codex and OpenCode/custom providers extending them follow the existing
   supported provider resolver. Tool policies/preapprovals are never modified.
4. Launch uses daemon `process.execPath`, the packaged asset as its only argument,
   `ELECTRON_RUN_AS_NODE=1`, empty `NODE_OPTIONS`/`NODE_PATH`, and broker path in
   `SUPERPOWERS_SECRETS_SOCKET`. Session capability is generated inside the child,
   not in argv, MCP configuration or provider environment. Host A's registration
   must receive host A's socket/artifact; never reuse host B's resolver/cache.
5. Opt-out stops injection into future chats. Existing chat MCP processes and
   pending approvals remain governed by the broker and host UI; disable/deny or
   close those explicitly. Do not claim opt-out retroactively kills processes.

One newline-delimited JSON exchange per local connection implements the parent
wire agreement (`search`, `request`, `collect`). Responses are capped at 128 KiB;
query at 120 characters, search at 50 entries, name at 256 characters, purpose at
240, delivered string at 64 KiB, timeout at five seconds. Unknown fields are
stripped from successful responses; raw broker exceptions/errors are suppressed.
An uncertain request/collection is never retried automatically. Parent must
align broker field limits with these caps before release.

## Synthetic verification

`host-test -- node node_modules/vitest/vitest.mjs run tests/secrets-mcp.test.ts`
builds a self-contained CJS asset and launches two actual stdio SDK clients from
a temporary directory with no local dependencies. Initialize/list/call verifies
safe discovery, pending/no-value, private per-process sessions, denied/expired/
unavailable responses, approved single-field delivery, single use and foreign
request isolation. The synthetic broker owns approval state; no actual vault or
credential is read or issued. A dependency graph check excludes Vault/sqlite.
Tests also cover opt-in/off, internal/unsupported/custom providers, preserving
existing MCP/tool policies, collisions, missing assets and cleanup.

These tests prove the MCP boundary and adapter, not the separately owned
broker's encryption, migration, audit, owner authentication or UI consent.
Parent must run the combined broker/UI tests before enabling any live host.
