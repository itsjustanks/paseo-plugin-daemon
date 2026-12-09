# Sharing a conversation

Right-click a workspace in the Superpowers **Chats** sidebar, or use the row’s actions button
on a phone. Choose **Share workspace** and pick the primary chat. To start from a particular
chat, choose **Share chat** on its row or enter `/guest` in its composer.

## Invite someone

1. Choose **Chat with agent** to let PIN holders send messages to the primary chat and read its replies.
   This uses the agent’s current model, permissions and tools and can consume provider usage.
   It requires Paseo 0.18.2 or later. Messages sent during a turn join the native queue.
   For per-message approval, choose **Review suggestions**. In that mode you can share the live conversation
   or publish individual replies. Up to four additional chats can be included for reading.
2. Choose the expiry and set a PIN of 6–12 digits.
3. Create the link. When it’s ready, copy it and give your guest the PIN. The guest can open it
   in a browser without a Paseo account.

For a workspace with several chats, only the primary chat receives guest messages. The viewer
includes only the additional conversations you selected. Opening the sharing menu by itself
does not publish anything.

## Collaborate

With **Chat with agent**, the guest types in the primary chat. Both you and the guest see the message
and the agent’s response in that conversation. Other shared chats are view-only. If delivery is uncertain,
check the conversation before resending. Ending the link stops further submissions. Messages Paseo has
already accepted remain part of the chat.

Existing review links keep their permissions. To enable direct collaboration, end the old link and create
a new one. With **Review suggestions**, approve or dismiss each proposal from the owner’s sharing controls.

A running chat shows **Working**. During a native turn, the guest page can display complete
sentences before the reply finishes. Code, unfinished phrases and text that might contain
credentials wait for the completed reply. Chats without live event support refresh from recent
history. Guests who scroll back can use **Show latest messages** to return to the reply.

Visitors can turn on **Guest presence** to appear in the owner’s count. With message pointers on,
people reading the same conversation can point to a shared message with the mouse or keyboard.
Open the same guest link and enable pointers to join them. Pointers disappear when the visitor
leaves the message, changes chats, or stops sharing their position.

Guests see a browser timeline of the shared messages. Workspace files, tool traces, private
reasoning and your desktop remain private. Review the conversation before sharing. Text masking
is best-effort.

Use **View original chat in Paseo** in the owner's sharing panel to see the native timeline.
Use **Open guest view** to see exactly what the invitation shows. The invitation opens in a browser
and signs the visitor into this share with its PIN. Paseo's native chat runs on a paired host and
can show tool calls and permission prompts. The public plugin SDK has no pairing grant scoped to a single chat.

[Paseo chat component](https://paseo.sh/docs/plugins/reference#agent-chat) ·
[Paseo pairing](https://paseo.sh/docs/security)

## End access

**End guest access** closes the link for everyone. Time-limited links expire after one, four
or 24 hours. **Until revoked** has no clock deadline while the original host and tunnel keep
running. Archiving the shared chat, stopping the plugin or restarting the tunnel ends the share.
An idle guest may need to enter the PIN again after 24 hours.

The plugin serves the page on the host through a Cloudflare Quick Tunnel. A URL that stays the
same across host restarts requires a stable HTTPS hostname and persistent invitation state.
[Cloudflare tunnel lifetimes](https://developers.cloudflare.com/tunnel/concepts/)
