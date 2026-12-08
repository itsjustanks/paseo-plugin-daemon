# Consent broker

The owner reviews each named field in the host’s Secrets screen. The agent receives only the approved scalar.
An approved value may enter the agent transcript. See the [owner workflow](access.md) for setup and use.

## Host boundary

The plugin registers owner RPCs to list pending requests and record an approval or denial.
The local stdio MCP reaches a separate, host-owned Unix socket. Its wire contract accepts search, request
and collect. Each MCP process creates a private random session capability. The broker binds the request to
the session, host, credential ciphertext revision, field and expiry. The displayed origin identifies a local
MCP session. It cannot authenticate a person, model or chat title.

Socket files use a random generation name under an owner-only directory. Stopping the broker cancels outstanding
requests and destroys active connections. Disable and re-enable requires a fresh request. This channel limits what
the MCP can do. Paseo administration and processes running with the vault owner's OS permissions remain trusted.

## Issuance

Search projects names and credential types from the existing encrypted vault. The owner queue and decisions
contain metadata. The daemon keeps pending and approved claims in memory. A decision alone does not issue a value.

Collection consumes the approved claim before issuance. The vault verifies the ciphertext revision, credential
kind, allowed field and size within its write transaction and records the issuance. Missing or replaced credentials
require a new request. The audit stores the credential’s keyed identifier, request and field context, abbreviated
host and session hashes, and a bounded, redacted purpose. An interrupted delivery requires another approval.

## Tests

The synthetic integration suite exercises the packaged MCP over stdio, a real private socket and a temporary
encrypted vault. It checks denial, one-time collection, record rotation, foreign sessions, host setting changes,
expiry, restart and the absence of credential values from owner review data and issuance logs.
