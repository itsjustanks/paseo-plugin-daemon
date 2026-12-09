# Secrets MCP: local discovery and per-request consent

This stdio server exposes `secrets_search`, `secrets_request`, and `secrets_collect`.
It connects only to the daemon's private Unix consent socket. It does not open a
database, key, credential file or network endpoint. Search projects only label
and kind; notes, history, service/tags, account/access fields and payloads are
never discovery output. The daemon reads its encrypted catalogue and projects
names and kinds. Only the daemon can open the vault. Existing records use the
same label projection as the owner catalogue.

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

The approved value enters the tool transcript. Avoid repeating it in replies, telemetry, files or command arguments.
Use the approved scalar only for the requested operation in memory. If missing,
ask the owner to use `/vault-request` with `{name,kind,purpose}` only; the owner
enters the value in the existing masked form. MCP itself offers no value-entry,
save/delete, bulk export, generic RPC, endpoint or arbitrary file/path tools.

## Registration and packaging

The [plugin manifest](../../paseo-plugin.json) installs dependencies and builds `dist/secrets-mcp.cjs`.
The [integration](../../server/secrets-integration.ts) registers the host setting, consent broker and
hook. It checks the installed entry path and the host-local socket before reporting readiness.

Access defaults to off. Enabling it makes the MCP available to eligible new chats. Disabling it revokes
pending approvals. Each process creates its own capability. The local exchange accepts search, request
and collect, with a five-second timeout. An uncertain collection requires a fresh request.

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

The [consent broker](../vault/secret-consent.md) has separate tests for approval, expiry,
credential rotation and concurrent collection.
