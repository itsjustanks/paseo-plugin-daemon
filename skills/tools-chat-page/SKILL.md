---
name: tools-chat-page
description: Author a persistent Paseo chat page with inline Generative UI decisions and comparisons.
---

Use Chat page when the reader needs to revisit a report, prototype or decision. Keep ordinary answers in chat.

1. When asked to create or update a page, call tools_chat_page with action read. It selects the current
   conversation and returns its HTML and revision. Preserve existing content when editing.
2. Call tools_chat_page with action save, the revision from the read (null for a new page), and a
   self-contained HTML document of at most 512 KiB. Embed styles and small images. Use accessible
   controls and a responsive layout. If the revision changed, reread and reconcile the edits. Older
   clients can provide the exact file path through /pages → Ask agent to create page.
3. For charts, tables and choices in the conversation, use the installed Generative UI extension's render_ui
   tool or a fenced ui block. Use a fenced app block for a self-contained HTML interaction. Use the
   extension's component examples and validate the actual data. Keep private paths, credentials and personal
   content out of shared artifacts.
4. Tell the reader how to revisit the page through /pages and refresh after a save. The panel has no chat-send
   bridge. Keep communication in the chat and use inline Generative UI controls for decisions.

For design sign-off use the visual-design-review skill. The reader can save a comparison and its evidence to
/pages, then record a reasoned verdict. Read decisions through tools_chat_page with action reviews. Generic
page updates preserve these records.
