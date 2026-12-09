# Guest chat presentation

The dedicated guest link remains independent of native AgentChat. Static HTML keeps native forms and a noscript explanation. PIN submission and approval/presence transport are unchanged. The composer is beneath the scrolling conversation; replies, review history and presence live in a native details disclosure.

Stock references: Paseo app `src/styles/theme.ts` (neutral zinc light/dark surfaces, content 15px) and `src/components/message.tsx` (`userMessageStylesheet`: surface3, 16px inset, asymmetric rounded bubble; assistantMessageStylesheet: unboxed content). The guest uses these values without loading the app runtime or fonts. Header/control labels stay compact, messages use 15px/1.4, and the working dot exists only for running status. Reduced motion removes its animation.

`render()` and `renderMessageText()` in server/guest-ui.ts are the presentation integration points. `update(data)`, `tick()`, request endpoints and CSP transport hooks are unchanged. A chat change clears the timeline. Within one chat, an append or delta retains existing article nodes, updates only changed bodies and removes only surplus rows. Plain-text suffixes append to the existing Text node. The article data-message index remains the pointer anchor.

Backreading scroll position and selection in unchanged rows survive deltas. A changed Markdown body is replaced and may lose a selection inside that body. Upstream stable message IDs would be needed for precise identity across prepended or reordered history; current snapshots provide indices. The stream worker should call update(data) and retain the existing bounded chat/message shape. Do not append a second renderer or replace the timeline wholesale.

Synthetic browser evidence is in guest-chat-polish/proof/design outside the checkout. No production data, public share, native transport or credentials are used.
