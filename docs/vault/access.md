# Vault ownership and agent access

The encrypted copy belongs to one Paseo daemon. Pairing a second device does not
replicate it. The device may display the owner's screen through Paseo's authenticated
connection; it does not create a second vault or move encryption keys.

## Open the catalogue

Open **Secrets**, or select **Open Secrets** in Command Center.
On a paired client, use the native host picker to select the machine that owns the records.

## One-time access from a chat

In **Secrets → Agent access**, turn on **Secrets MCP** for the owning host.
New eligible chats receive the local `superpowers-secrets` MCP. Each installed
host has its own setting, vault and request queue.

1. The agent calls `secrets_search` to find names and credential types.
2. The agent calls `secrets_request` with one exact name, one field and its purpose.
3. Open **Secrets → Agent access → Pending requests** on that host. Check the name, field,
   origin, purpose and expiry, then choose **Approve once** or **Deny request**.
4. The originating MCP process calls `secrets_collect`. An approved value can
   appear in the agent transcript. The claim expires after two minutes and
   is consumed on delivery. Credential rotation, a host access-setting change
   or a plugin restart invalidates the claim.

MCP discovery exposes names and kinds. Approval covers only the selected
field, such as a login password or an SSH username. Dismissing the review
leaves the request pending until expiry. The origin identifies the local
MCP process by its private capability. It does not authenticate a model
or a chat title. Full-access local shells and trusted daemon administrators
retain their existing OS and vault privileges.

## Owner workflow

1. Identify the owning daemon from the task. Open `/vault` in that owner's
   context, then filter the catalogue by name/type. Discovery returns only
   `{name, kind}`. Listing never issues a credential.
2. Request **one exact name** with an explicit, short, non-secret purpose. The
   owner UI asks for Purpose before issuing. Issuance is one named record, never
   a batch/export. The value stays in editor state, masked by default, outside
   the query cache. Close the editor or switch owners to discard that state.
3. If absent, use `/vault-request` with only JSON intent, for example:
   `{"name":"EXAMPLE_SERVICE_KEY","kind":"secret","purpose":"Connect the example service"}`.
   It opens a prefilled, masked entry form. The human types the value there and
   explicitly saves. Cancelling does not save or issue anything. Extra keys such
   as `value`, `password` or `privateKey` are rejected by the slash command.
4. Do not put values in chat, slash arguments, URLs, shell argv, telemetry or
   plain files. A future trusted operation should consume the single issued
   record in process memory and discard it after use. Never print an issuance
   response. Purpose text must describe the operation, not contain a credential.

Trusted plugin callbacks may use the existing public `rpc` capability with
`envCatalogue` and `issueCredential` from `shared/env-catalog.ts`. For example,
`rpc(issueCredential, {name: "EXAMPLE_SERVICE_KEY", purpose: "Connect example service"})`.
This is a capability passed to a registered plugin callback, not a general shell
command or a new globally exposed endpoint. Keep the returned object out of chat,
logging, returned diagnostics and query caches. The server validates purpose
again, even if a caller bypasses the client schema.

The catalogue supports optional `query` and `kind` discovery filters. Issuance
requires `name` and a nonempty purpose (maximum 240 characters). Unknown names
fail without returning records. Save/delete still require current revisions.

## Audit and compatibility

An additive SQLite migration adds nullable `purpose` to journal rows. Old rows
and their action/time/name HMAC stay intact. New UI issuances record a trimmed
purpose, redacted for common secret patterns and known values in the issued
record. Credential identifiers remain HMACs; purpose is non-secret audit metadata and may
mention labels supplied by the caller.
History accepts older rows without purpose. Internal existing consumers such as
Modal continue to work, with null purpose for their pre-existing call path.
New issuance clients must supply purpose. Deploy the matching client and server together.

Paseo supports masked entry in the owner UI and one-time named field retrieval through its local Secrets MCP.
