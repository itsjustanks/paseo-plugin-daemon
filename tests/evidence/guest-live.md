# Guest live view verification

Synthetic fixtures only. No real user chat was opened, shared, invited to, or mutated. HTTP fixtures bind
loopback; the tunnel manager is mocked. No Cloudflare or BB Connect exposure was requested.

## References reviewed

- Paseo public plugin RPC, host UI and lifecycle contracts. Existing GuestPanel/agent-panel registrations remain
  sufficient.
- Installed BB Guest View 0.3.2, `bb-plugin-guest-view/server.ts` and skill: bounded public transcript, redact
  text, omit tool contents/reasoning/files, expiry/revocation, owner-only resolution of guest prompts.
  Superpowers retains its existing PIN gate and explicit owner Approve-and-run flow rather than silently
  submitting suggestions.
- Installed public Paseo 0.20.2 `client/dist/daemon-client-core.d.ts`: fetchAgent, fetchAgents,
  fetchAgentTimeline, listProviderSubagents and fetchProviderSubagentTimeline. `protocol/dist/agent-labels.js`
  confirms `paseo.parent-agent-id` and `paseo.parent-server-id`; absent server means same host. Provider
  descriptors and timeline response IDs are checked before message projection.

## UX and trust checks

`guest-ui.test.tsx` renders the owner panel, verifies publish-only default, enables live sharing, selects one
synthetic native descendant, leaves a synthetic provider descendant unselected, and checks the exact create
payload and cleared PIN field.

Loopback HTTP tests verify authentication before live reads, a hashed CSP for the polling script,
textContent-based rendering rather than HTML injection, coalesced requests, safe message projection, and child
archive revocation. Existing prompt tests verify no send before approval, exact reviewed text, concurrent
approval exclusion and ambiguous-send handling without retries. Backend tests reject unrelated/cross-host native
chats, denied caller permissions, wrong response IDs and missing provider children.

Guest snapshots contain only selected chat labels, bounded status and redacted user/assistant text. No SDK
objects, IDs, tool payloads, credentials or reasoning are returned by the public update endpoint. The owner
picker receives IDs only through authenticated plugin RPCs.

## Bounds and compatibility

- Opt-in live mode; old create requests default to published-replies-only, with no selected targets. Existing
  PIN sessions, published replies, prompt states and RPC names remain compatible. Shares remain ephemeral as
  before; plugin cleanup closes them.
- Root plus up to four explicitly selected native/provider subchats. New descendants are not automatically included.
- One in-flight read per share, minimum four-second server refresh spacing, five-second browser polling. Closing
  the share discards in-flight output. At most four simultaneous owner shares and 32 PIN sessions/connections
  per listener retain existing bounds.
- Up to 60 timeline rows/chat, 2,000 characters/message and 32,000 message characters/snapshot divided across
  selected chats; most recent messages have priority. Tools and reasoning do not enter the guest projection.
- Same-host, confirmed ancestry only, bounded to 12 native ancestors. Picker scans up to 200 active records,
  includes at most eight native descendants and 40 total targets. Provider lineage must resolve within the
  returned bounded descriptor set. This is deliberately not an unbounded discovery/history browser.
- Public SDK read permission is checked for each selected native target/provider parent on refresh.
  Archive/close of a selected native target/provider parent ends its containing root share.

## Validation limits and integration

No browser/device visual run or public tunnel handshake was performed. Mocked owner UI and synthetic HTTP
receipts cover UX behavior but do not prove native appearance or a live Cloudflare connection. Redaction remains
best effort for arbitrary prose.

Full repository typecheck uses existing dependencies. A scoped installed-SDK 0.20.2 check covers the new Bots
reader, guest page, contracts and owner UI. Including existing tunnel dependency server/binaries.ts in that
additional check produces its unrelated AbortSignal.timeout declaration error; this was not weakened or patched
here.

Parent integration must refresh the bundled @superpowers/bots package to include the approved new guestReader
export. No new index entry registration is required: registerGuestViews now registers guest.targets; GuestPanel
uses it directly. No shared dependencies were installed or changed.
