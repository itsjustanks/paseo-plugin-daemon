# Composer Predictions

Superpowers reuses ready `prompt-suggestions` / `prompt-suggestion` timeline rows. It does not create a second model request, send a message, focus a different tab, or mutate attachments. BB Composer Predictions was read as a reference: it offers editable insertion and suppresses consumed generations. This integration uses Paseo's existing predictions instead of calling BB or importing BB internals.

## Settings integration

Register `composerPredictionsSettings` from `shared/composer-predictions.ts` on the server. It is host-scoped, document ID `composer-predictions`, version 1, with `mode: automatic | manual | off`, default `automatic`.

Render `ComposerPredictionsSettings` from `client/composer-predictions-settings.tsx` with `{theme}` in Tools and/or the plugin settings screen. Loading, invalid and failed settings never authorize insertion; save errors remain visible. Parent owns registration and live configuration.

## Supported behavior

On Paseo 0.20.2, public `useComposers` subscriptions watch the named existing agent and current focused agent. A mounted reply-draft contribution reads the existing prediction from the timeline tail and observes later updates. In Automatic mode it inserts on arrival, chat opening, or a matching focus change only if:

1. The live suggestion still matches the current component and has not been invalidated or consumed.
2. Fresh `client.composers({agentId})` and `client.composers({focused:true})` reads return the identical handle.
3. The current composer is an existing agent chat and its prompt is exactly empty (whitespace counts as a human draft).
4. No human draft was observed for this prediction while it loaded.

The reads and `setPrompt` run synchronously with no asynchronous boundary. Paseo's installed client scopes both selectors to its installation's server; the source caches a handle per current model state. Prop host changes are also rejected within an installation. We never use a retained hook snapshot to authorize a later write. `setPrompt` changes text only, retaining native files, images and plugin attachments. The public `attachments` property exposes this plugin's attachments only; we deliberately do not interpret it as all-attachment visibility.

Automatic mode renders no above-composer reply button. Manual mode renders an acceptance button; its click repeats the same fresh reads and empty-text check. Off renders nothing. No mode calls `send`, `focus`, `insertText`, or attachment APIs.

Accepted/suppressed prediction IDs and text are retained in the registration's host/chat history, surviving component remount and navigation. Clearing or editing the same prediction does not reinsert it. A newly completed conversation can offer a new generation. Subscription revisions invalidate slow fetches on newer events, replacements, turns and teardown. A human edit observed during a slow hydration is not erased by discovering a newer conversation boundary.

## Limits

- Automatic insertion needs both public `client.composers` and `useComposers`. Old hosts safely register no draft contribution; the stock plugin's manual copy route remains available. There is no DOM, Fiber, private store or private host import fallback.
- Suppression lasts for the plugin registration/client session; a complete app reload or plugin reload loses the in-memory consumed set. Existing saved human text is still checked. If a person clears an accepted prediction and then fully reloads, the same still-ready stock timeline row can be offered again. A durable dismissal API is not public in this stock plugin.
- No existing ready prediction means no insertion. The stock engine controls eligibility, generation timing and abstention. The observer reads the last 16 timeline entries, so a prediction outside that tail is safely ignored.
- The scoped get/set operations are synchronous, but the SDK has no atomic conditional replacement API. These guards protect against ordinary user-event and async-fetch races; we do not claim a host-level compare-and-swap operation.
- Native on-device behavior was not exercised in this checkout. Race coverage uses public API-shaped snapshots and React subscription rerenders.

## Stock Prompt Suggestions display

Inspected installed `paseo-prompt-suggestions` at `/home/ankit/.local/state/paseo-ovh/plugins/prompt-suggestions/b5427835-f9d5-4b55-b89c-a1125737d6f0/node_modules/paseo-prompt-suggestions`:

- `shared/settings.ts` exposes only `providers` and `model`; no display-only switch exists.
- `index.client.tsx` unconditionally registers its timeline renderer and placeholder bridge.
- `client/suggestion-row.tsx` displays a card in compact/native/unreachable-composer layouts; desktop web can use a placeholder instead.
- Disabling the stock plugin disables prediction generation too. Superpowers cannot hide its UI through public settings while retaining generation. Parent owns any live configuration choice; this change does not alter it.

Public API evidence: installed `@getpaseo/plugin/dist/client/composer.d.ts`, `contracts.d.ts` and public exports under the installed 0.20.2 CLI. Read-only host source evidence: `packages/app/src/plugins/composer-items/source.ts` and `model.ts` in the existing `paseo-header-source` receipt. Shipped code imports only public SDK paths.

Verification: guarded repository typecheck (all three tsconfigs); guarded `tests/reply-draft.test.tsx` (17 tests); whitespace diff check.
