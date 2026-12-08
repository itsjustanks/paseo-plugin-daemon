# Bots in Superpowers

Enable Bots to keep your Assistant above the pinned group across workspace changes. Choose its portrait to resume its native chat.
Open its settings to edit its profile, private skills, memory, permissions and tasks. The shelf shows one Assistant across known hosts.
On older installations with several profiles it prefers the primary profile with an existing chat. Their saved conversations and schedules remain accessible in Paseo.
Search **Open Bots** in the Command Center to use the full page, including when the header is hidden.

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
