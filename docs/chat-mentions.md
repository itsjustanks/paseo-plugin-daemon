# Reference another chat

In an existing Paseo chat, type `@` or a trailing token such as `@Expenses` to reveal **Chats**
above the composer. Open **Chats** to browse recent chats or search using the typed word.
Select a result to attach its recent conversation. Review the chip and finish editing the draft.

You can also type `@thread:` followed by a title or Paseo chat ID, or choose **Mention a chat**
in the composer controls. While you type a normal mention, that control reads **Chats** and
opens with the same query. Use it when the file suggestions cover the pill track. On phones,
the explicit button is in the composer controls sheet.

The picker searches the current host. Title search covers the recent directory. An exact local ID also
works for older eligible chats. The source chat stays read-only. Search reads metadata, and selecting a
chat fetches its recent visible user and assistant text. The attachment carries the source title and ID.
Tool output, attachments, hidden reasoning and code blocks are omitted. The text identifies truncation.

Paseo's workspace-file autocomplete continues to handle `@` and its usual keyboard shortcuts.
The **Chats** action leaves the draft and composer focus alone while you type. Email addresses, paths,
and tokens such as `@file.ts` stay outside chat discovery. After selecting a chat through **Chats**,
the original text stays in the draft and the attachment chip carries the reference. With the explicit
`@thread:` picker, the marker may remain if attachment insertion updates the composer snapshot.

Discovery uses the public composer pill track in Paseo 0.20.2. The picker applies to existing agent
composers with scoped access on the current host.

If you switch chats or edit the draft while an excerpt is loading, select the reference again in the
intended chat. A selected attachment remains a snapshot of the source at selection time.
