# Chat references in the composer

Parent integration: import and call `registerChatMentionComposer(client)` from `client/chat-mentions.tsx` once in the client contribution; invoke its optional cleanup on disposal. Register the existing **hosts** attachment source first. This feature registers only a composer item, not another attachment source or root screen. The source label remains Tools. The shared contracts came from worker commit 77a026c (local cherry-pick 9e8c3c9).

The public APIs used are `addComposerItem`, `useComposer`, `useComposers`, `client.composers`, `composer.addAttachment`, and `setPrompt`. They are runtime-detected because the package's minimum SDK declarations predate the installed composer API. Missing composer/current-focus support means no control is registered. No private store, DOM/Fiber lookup, provider override or send API is used.

## Behavior

- An explicit @ button opens the shared Sheet. Search accepts chat title or exact local Paseo agent ID; every keystroke goes through the metadata-only search contract after a short debounce. Only selecting a result invokes resolve for its bounded excerpt.
- A trailing `@thread:query` token shows inline results without moving focus from the message input. Ordinary @file input is untouched. Without a public caret API, a marker elsewhere in the message is not activated.
- Selection adds one plugin attachment through sourceId `hosts`. Existing text and attachments are preserved. Duplicate source/item IDs are skipped, and the installed app also deduplicates by plugin/source/item ID. The client caps excerpt text at 16,000 characters.
- Before resolve, the selected row's named composer is compared with the focused snapshot. An exact match is refused as “You’re already in this chat”, with no excerpt read. If the host cannot provide that identity check, selection is refused rather than guessed.
- No automatic sending, real chat reads during tests, or changes to native file-mention search.

## Race and compatibility limits

The public composer snapshot has no stable ID. Every selected response must still match the exact original `useComposer` snapshot, the current focused accessor and the current picker instance. A focus change, edit, attachment update, cancellation or disposal invalidates pending work. This deliberately means a user may need to reopen/reselect after editing while a result loads.

After insertion, the unchanged typed suffix is removed **only if the public accessor still returns the same snapshot and text**. Native insertion commonly publishes a new snapshot, in which case the marker is retained to avoid overwriting user edits. The user can remove it before sending. This is a safety limit of the current public API; there is no transactional text+attachment command or compare-and-swap editing API. No focus is stolen to an old composer.

New-chat/new-workspace composers do not have the public focused-agent lookup used here, so the feature currently renders only in existing agent composers. Initial metadata search may show the current chat; it is refused before resolving if selected. The picker uses accessible buttons and native Tab/Enter/Space behavior; it does not intercept arrow keys or the host's file @ dropdown.

## Verification

`tests/chat-mentions-state.test.ts` and `tests/chat-mentions.test.tsx` cover typed input, exact-ID query forwarding, nonselection, self-reference, stale focus before React rerenders, late search/results, edits, cancellation, disposal, duplicate registration/attachments, attachment failure and marker preservation. All are synthetic. `thread-mentions/proof/composer` contains the public-SDK fixture, phone/desktop images and browser receipts. Host-native composer/Sheet chrome is simulated; final installed toolbar placement belongs to parent integration.
