# Reference another chat

In the first message of a new chat or in an existing Paseo chat, type `@` or a trailing token such as
`@Expenses` to reveal **Chats**
above the composer. Open **Chats** to browse recent chats or search using the typed word.
Select a result to attach its recent conversation. Review the chip and finish editing the draft.

Type `@thread:` followed by a title or Paseo chat ID to open the picker directly.
While typing `@` or `@name`, **Chats** also appears in the composer controls. On phones,
use the controls sheet if file suggestions cover the pill. The shortcut disappears when
you finish typing the mention.

The picker searches the current host. Title search covers the recent directory. An exact local ID also
works for older eligible chats. The source chat stays read-only. Search reads metadata, and selecting a
chat fetches its recent visible user and assistant text. The attachment carries the source title and ID.
Tool output, attachments, hidden reasoning and code blocks are omitted. The text identifies truncation.

Paseo's workspace-file autocomplete continues to handle `@` and its usual keyboard shortcuts.
The **Chats** action leaves the draft and composer focus alone while you type. Email addresses, paths,
and tokens such as `@file.ts` stay outside chat discovery. After selecting a chat through **Chats**,
the original text stays in the draft and the attachment chip carries the reference. With the explicit
`@thread:` picker, the marker may remain if attachment insertion updates the composer snapshot.

Discovery uses the public composer pill track in Paseo 0.20.2. New-chat and new-workspace drafts use the
composer’s **Mention a chat** control or the explicit
`@thread:` picker. The attachment belongs to the draft from which you selected it.

If you switch chats or edit the draft while an excerpt is loading, select the reference again in the
intended chat. A selected attachment remains a snapshot of the source at selection time.
