# Reference another chat

In an existing Paseo chat, type `@thread:` followed by a title or Paseo chat ID at the end of the draft.
You can also choose **Mention a chat** beside the composer and search there. Select a result to attach
its recent conversation. Review the chip, finish writing, and send when ready.

The picker searches the current host. Title search covers the recent directory. An exact local ID also
works for older eligible chats. The source chat stays read-only. Search reads metadata, and selecting a
chat fetches its recent visible user and assistant text. The attachment carries the source title and ID.
Tool output, attachments, hidden reasoning and code blocks are omitted. The text identifies truncation.

Bare `@` continues to use Paseo's workspace-file picker. Superpowers uses public composer controls and
Paseo's text attachment format. The picker works in an existing agent composer on clients with scoped
composer access. Drafts for a new chat or workspace lack that handle. When attachment insertion updates
the composer snapshot, the typed marker may remain in the prompt. The chip carries the reference.

If you switch chats or edit the draft while an excerpt is loading, select the reference again in the
intended chat. A selected attachment remains a snapshot of the source at selection time.
