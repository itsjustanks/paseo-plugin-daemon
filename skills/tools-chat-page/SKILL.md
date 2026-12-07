---
name: tools-chat-page
description: Create or update a persistent artifact beside a Paseo chat and use Generative UI for inline decisions and comparisons.
---

Use Chat page when the reader needs to revisit a report, prototype or decision. Keep ordinary answers in chat.

1. Use the exact page path supplied by the current chat's Tools panel. If the path is missing, ask the reader to open /pages and choose Ask agent to create page. A different chat, even in the same project, has a different path.
2. Read the existing document. Preserve the user's content, then write one self-contained index.html of at most 512 KiB. Embed styles, small images and scripts. Use accessible controls, a responsive layout, and meaningful content with scripts off. Save via a temporary sibling and rename when possible.
3. For charts, tables and choices in the conversation, use the installed Generative UI extension's render_ui tool or a fenced ui block. Use a fenced app block for a self-contained HTML interaction. Use the extension's component examples and validate the actual data. Keep private paths, credentials and personal content out of shared artifacts.
4. Tell the reader how to revisit the page through /pages and refresh after a save. The panel has no chat-send bridge. Keep communication in the chat and use inline Generative UI controls for decisions.
