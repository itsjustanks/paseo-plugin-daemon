# Request-scoped Secrets MCP consent

The owner authorizes one named field per request. Approval permits that field to enter the requesting agent's tool response and potentially its transcript. Approval is never inferred from an MCP argument, environment variable or model-supplied identity. This implementation changes no live preferences and was tested only with synthetic records.

## Parent integration

`registerSecretConsent(server, { enabled: async () => boolean })` from `server/secret-consent.ts` registers UI RPCs synchronously and returns:

- `socketPath(): Promise<string>`: checks current opt-in, lazily starts a private Unix listener and waits for readiness. Inject the returned exact path only into the MCP stdio process environment as `SUPERPOWERS_SECRETS_SOCKET`. Never accept a model-chosen path.
- `dispose(): Promise<void>`: mark closed, invalidate all authority, destroy connections and await listener shutdown. Include in plugin cleanup.
- `revoke(): void`: invalidate all pending/approved requests on an opt-out settings transition. Parent must call this from the settings subscription, including when switching off then back on without a socket call between transitions. Dynamic enabled checks alone cannot observe an unobserved transient toggle.
- `broker`: state-machine export for synthetic verification; do not expose to the model.

No root registration, injection, MCP stdio process, UI or live preference changes are included in this worker. The parent and MCP worker own those integrations.

## UI contracts

Shared exports in `shared/secret-requests.ts`:

- `secretRequests`, RPC `daemon-link.secrets.requests`: `{}` → `{requests:[{id,name,kind,field,purpose,expiresAt,origin,hostScope}]}`. Lists pending, unexpired metadata only.
- `decideSecretRequest`, RPC `daemon-link.secrets.decide`: `{id,decision:"approve"|"deny"}` → `{ok:true}` or safe error. The host UI must show the exact name, kind, field, purpose, origin and expiry before explicit action. Neither list nor decision issues credentials. Decisions reject requests already decided, expired, missing or changed.

The fixed origin is “Local MCP capability holder; process and model identity are not authenticated”. `hostScope` hashes this daemon's resolved local home path; transport is physically local to that host. It is not a verified model name, PID, user account label or portable cross-host identity. The authenticated Paseo host UI is the decision trust boundary; the socket has no decision relay. Trusted host clients/plugins remain in the application's existing trust boundary.

## Local wire

One UTF-8 newline-delimited JSON request and response per connection. Unknown keys, bundled names, caller identity, approval flags and invalid session/request tokens are rejected by strict schemas. Successes:

```text
{op:"search",query?:string,kind?:"secret"|"ssh"|"ftp"|"login",limit?:1..50}
  → {ok:true,entries:[{name,kind}]}
{op:"request",session:<64 lowercase hex>,name,field,purpose}
  → {ok:true,requestId:<64 lowercase hex>,status:"pending",expiresAt:<epoch-ms>}
{op:"collect",session:<same process capability>,requestId}
  → {ok:true,status:"pending"|"denied"|"expired"|"unavailable"|"delivered",value?:string|number}
```

Failures contain only `{ok:false,error:<safe fixed message>}`. Missing and foreign request IDs both return unavailable. Expired rows already pruned also return unavailable. No record bundle, access object, ciphertext, plaintext value in discovery or session capability is returned through the UI RPCs. Cancellation by the owner is a denial; process disconnect cancels the in-flight operation. There is no approve/deny/get/cancel proxy over this socket.

The MCP process must generate its 256-bit session capability in RAM, retain it privately and never display it in tools, model prompts, logs or env/config. The broker stores only its hash. This binds collection to the initiating capability, not to a verified executable identity. The request ID is separately cryptographically random.

## Containment and limits

The broker uses `/tmp/sp-secrets-<uid>-<daemon-home-hash-prefix>/<random-generation>.sock`, not a LAN/TCP listener. It creates/checks a real owner-only 0700 directory (rejecting symlinks/foreign ownership/insecure modes) and sets the socket to 0600. A fresh generation avoids stale socket deletion and prevents old clients inheriting a new listener after SIGKILL. No arbitrary input path is accepted, and no prior socket is unlinked. Normal server close removes only its own socket. This authenticates the local OS-user boundary; another process already running as the same UID or root is trusted at that boundary and can reach the listener. The capability and explicit owner approval provide request binding, not isolation from that OS principal.

Requests are limited to 8192 bytes; accepted connections have a 5-second absolute deadline plus idle timeout, at most 16 live connections, and a global 240-lines-per-minute limit. Malformed requests also consume the rate budget. State retains at most 64 requests, at most 8 per session, each valid for 2 minutes (maximum configured TTL 5 minutes). Pruning occurs on access; retained stale memory is bounded. No persistent approval cache exists. Restart, dispose and opt-out revoke authority; call `revoke()` for transient toggle transitions as described above.

Enabled is checked on every search, request, collect, UI list and decision, with exceptions treated as disabled. Closed and socket cancellation are checked after asynchronous enabled reads. No await occurs between an approved claim's final lookup, consumption and synchronous vault transaction. A claim is consumed before issuance, including unavailable/error paths; concurrent or replayed claims cannot deliver again. A disconnected operation that never reached claim consumption may be retried by its original session before expiry.

## Vault binding and audit

`Vault.ciphertextRevision(name)` hashes the encrypted box without decrypting. Request creation obtains projected name/kind via the existing host-side `labels()` API, bracketed by opaque revisions to reject rotation during metadata lookup. `labels()` transiently decodes inside the vault to project name/kind; no new plaintext index is created. Requests/approval do not call `issue()` or retain plaintext credentials. Approval rechecks the box hash. Collection rechecks again.

`Vault.issue(name, purpose, expectedCiphertextRevision?, requestedField?)` is additive and backward compatible. Both optional constraints are checked inside its existing BEGIN IMMEDIATE transaction, before issuance audit. An absent/disallowed optional field fails without an issue row. This closes rotation between the broker check and issuance. The broker calls it only for an explicitly approved, bound claim and extracts exactly one string or number. Requested string fields above 64 KiB UTF-8 are refused before audit/return (JSON escaping may expand the wire representation). Other account fields remain local to the vault operation, never serialized to the socket.

Successful issue audit uses bounded JSON context containing request ID, field, a session-hash prefix, a host-scope prefix and a short purpose. Existing vault redaction removes common secret patterns and known record secrets before storage; no session capability or returned value is logged. Audit purpose retains its existing 240-character bound. Request purpose is untrusted non-secret intent and is sanitized before displaying. No new plaintext audit/database table, tracing or diagnostic value logging is added. JavaScript strings and socket buffers are transient; deterministic memory erasure is not promised.

## Synthetic verification

Guarded tests cover real Unix socket request→UI RPC decision→single-field collection, owner-only permissions, random restart generation, concurrent approval and 16-way concurrent collection, foreign/replayed IDs, all status paths, opt-out after startup, teardown while enabled checks wait, field allowlists, numeric/secret fields, absent fields without issue audit, ciphertext rotation/deletion, atomic expected-revision rejection, size/rate/state bounds and audit/database absence of synthetic plaintext values. Existing vault tests retain encryption, key, migration and two-argument issuance compatibility coverage. No real credential issuance, installation or production change occurred.
