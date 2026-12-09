# Bots in Superpowers

Your assistant’s **saved name** opens its native conversation from the top menu of the Paseo sidebar. **Paseo
bot** is the fallback label while its profile is unavailable.
It is available across sidebar views. Choose the settings button beside it for profile, memory, skills and schedules.
If the item is hidden, search **Open Paseo bot** in Command Center or turn it on in Settings → Sidebar → Header.
On older installations with multiple profiles the row prefers the primary profile with an existing chat.
Historical conversations and schedules keep their native identities. Activity comes from the owning native
chat’s `lastActivityAt`, with valid `updatedAt` shown explicitly as **Last updated** when activity is
unavailable. Missing, invalid and future timestamps are omitted. Native snapshot updates refresh the time
without an additional polling loop.

Each host owns its bots. Recurring tasks use Paseo schedules. Each run uses its saved model and permission mode
and can post a result back to the bot. Creating a schedule or changing its permissions from chat requires confirmation.

## Switching from Paseo Bots

1. Update Superpowers on each host. While Paseo Bots is enabled, it continues handling bots.
2. Record the local bots, their chat and schedule IDs and the approval settings. Finish any running bot tasks.
3. Copy the host approval preferences from Paseo Bots to Superpowers. The settings documents are
   `approvals` and `bot-approvals`, respectively.
4. Disable Paseo Bots, then reload Superpowers. Open Bots and verify the same bots, chats, tasks and
   approval settings on that host before moving to the next one.

The two engines use the same host-local bot store and native workspace identities. Keep the existing plugin data.
To roll back, disable Superpowers before enabling Paseo Bots. Reload Superpowers with Paseo Bots enabled to
resume the other Superpowers features. Changing ownership requires a reload.

Bots uses the modern Paseo hook, subscription and composer APIs. Earlier clients retain the other Superpowers pages.
The integrated engine is adapted from the MIT-licensed Paseo Bots plugin, revision
`d2e39394d273deb31da97c72a338b8cdf3c1cd66`. Its license is in `bots/LICENSE`.
