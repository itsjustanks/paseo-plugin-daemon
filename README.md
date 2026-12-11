# Superpowers for Paseo

Superpowers is an optional, trusted [Paseo](https://github.com/getpaseo/paseo) plugin for
managing machines, projects, chats, connectors and credentials. Paseo provides the base chat,
workspace and plugin interfaces. Superpowers adds PIN-protected guest sharing and an MCP
inspection panel alongside the chat composer.

[Superpowers homepage](https://itsjustanks.github.io/paseo-superpowers/)

## Install

Requires **Paseo 0.11.1 or newer**. In **Settings → Plugins**, add the full
[Superpowers GitHub URL](https://github.com/itsjustanks/paseo-superpowers), or use the CLI:

```sh
paseo plugin add git:itsjustanks/paseo-superpowers
paseo plugin ls
```

Enable the plugin on the host you want to manage. Look for **Superpowers** in Settings and
`daemon-link` in the CLI. Paseo prepares the managed checkout. For Git-managed installs, update
with `paseo plugin update daemon-link`.

This installs from GitHub. The [Daemon registry entry][legacy] still installs a previously
reviewed revision. Follow the [Superpowers 0.29.0 registry review][review] for the listing update.

[review]: https://github.com/getpaseo/plugins/pull/5043
[legacy]: https://paseo.sh/plugins/itsjustanks/daemon

## First run

1. Select a host and open **Tools** in the sidebar or choose **Open Tools** in Command Center.
   The guide opens the first time you enter Superpowers after activation. You can reopen it from
   **Open setup guide** in Tools Help or Settings.
2. Start with **Host** for resource use or **Storage** for the dev servers and projects on that host.
3. Open **Projects**, **Plugins**, or **Secrets** from the sidebar as needed. For the optional
   chat enhancements, choose **Chats** under **Settings → Sidebar**.

Superpowers runs with the daemon user's privileges. Private links, cross-host agent access and
per-field credential release have separate controls. See [platform support and limits](OVERVIEW.md).

## Explore

| Area | Start here |
| --- | --- |
| Machines and workspaces | [Host health, storage, browser and remote setup](OVERVIEW.md) |
| Chats and agents | [Chat references][mentions], [nested sidebar][sidebar], [agent controls][agents] |
| Connectors and skills | [Composer MCP inspection](#inspect-mcp-from-a-chat), [bundled guides](skills/) |
| Guest access | [Guest sharing guide](docs/guest-viewer.md) |
| Subscription accounts | [Account selection, usage and switching](docs/subscription-accounts.md) |
| Secrets | [Credential access and approvals](docs/vault/access.md) |
| Private apps and browsers | [Technical reference][technical], [headless setup][headless] |

[mentions]: docs/chat-mentions.md
[sidebar]: docs/nested-sidebar.md
[agents]: docs/agent-controls.md
[headless]: docs/headless-setup.md

![Guest view of a fictional shared conversation](assets/shared-conversation.png)

Choose **Share chat** or enter `/guest`, set a PIN and create the link. Guests can read the recent
conversation and message the same agent from their browser. Its replies appear in both places.

### Review a UI change

The [visual design review skill](skills/visual-design-review/SKILL.md) pairs the current screen with the
proposed design at the same viewport and state. With Gen-UI chat storage and an app that supports HtmlFrame,
a review opens inline with a draggable wipe. Switch to side by side, adjust the overlay opacity or highlight
pixel differences between equal-sized captures. PDF reviews use captures of the same page at the same scale.
Superpowers folds anonymous local image previews into a row you can open. Captioned comparisons stay visible.

### Inspect MCP from a chat

Open **Tools** beside **Machine** or use `/connectors` in an existing chat. Expand **Advertised tools** under a server
to see its tool names and descriptions. The panel shows the source of its settings and whether the connector is
enabled there. The running provider’s effective permissions can differ. Search multiple servers from
**Plugins → Connectors → Inventory → Advertised MCP tools**. [MCP inventory guide](docs/connected-mcp-tools.md)

### Choose a machine for a chat

In an existing chat, enter `/machine` to see your machines, or `/machine Build host` to filter the list.
Select a result to save it for that chat. You can also type `@` and choose **Machines**, or open
**Machine** in the composer controls. For a remote machine, select **Chat checkout**, choose the destination
workspace, and send your task. Superpowers remembers the selection for that chat.
These controls depend on the composer extension points supported by the selected Paseo client.
[Running work on another machine](docs/thread-machine.md)

### Share a workspace conversation

In the **Chats** sidebar, right-click a workspace and choose **Share workspace**. On touch screens
use the row’s actions menu. Choose the chat visitors should follow, set a PIN and an expiry,
then copy the guest link. You can also open sharing from an existing chat with `/guest`.

Guests can read recent messages and send a message to the primary agent. Both sides see its reply.
Any additional chats you include open for reading. Visitors can turn on message pointers to point
to a specific message together.
**End guest access** closes the link for everyone.

The host serves the guest page through its own Cloudflare Quick Tunnel. Keep the host and
Superpowers running while people use the link. Restarting the host or tunnel requires a new
link, including for a share with no scheduled expiry. [Guest sharing guide](docs/guest-viewer.md)

### Open a dev server in one press

In **Tools → Storage**, select an eligible running dev server and choose **Open in browser**.
See the [private access walkthrough](OVERVIEW.md#your-first-private-connection) for paired hosts.

<a id="your-first-private-connection"></a>

For pairing, permissions, and local URLs, see [Your first private connection][private].

<a id="inside-the-plugin"></a>

The [technical reference][technical] covers the workspace, browser and host controls.

### Troubleshooting

Check that `daemon-link` is running and that the intended host is selected. For dev servers, use
the URL shown in Tools and make sure the project is registered. See [platform and runtime
limits][technical] and the [headless setup guide](docs/headless-setup.md).

[private]: OVERVIEW.md#your-first-private-connection
[technical]: docs/technical-reference.md

<a id="paseo-compatibility"></a>
<a id="development-and-contributing"></a>

## Sources and contributing

Thanks to the upstream Paseo and plugin authors. Read the [feature sources](docs/feature-sources.md)
and the [Project Sync reference](https://github.com/itsjustanks/paseo-plugin-sync).
See [Contributing](CONTRIBUTING.md), [Validation](VALIDATION.md), and [Security](SECURITY.md).
[MIT license](LICENSE).

Skill matching is available under **Tools Settings → Skill matching**, the chat Command Center’s **Match
skills for this draft**, and `/match-skills <request>`. Enable manual preview, review matches, then add
selected file references to the unsent composer. Ranking uses installed skill headers, with no model calls.
It supports Claude/Codex user and current-checkout metadata plus private Tools imports; provider-folder
candidates require the live provider to report them as loaded skills. Count and UTF-8 byte limits bound
added references. Paseo 0.20.2 has no prompt-transform hook: matching is manual and does not reduce
provider-native skill catalogues. Private Tools session guidance no longer lists every skill. See [runtime
limits](docs/skill-matching.md).

For shipped defaults, optional presets and host-private skills, see
[Public defaults and host-owned preferences](docs/public-defaults.md).

For supported interactive connector views, see [MCP Apps](docs/mcp-apps.md).

**Design sign-off.** Ask the agent for an as-is/to-be review with matched screenshots. On the comparison card
select **Save review to Chat page**. In `/pages`, open the review to compare its saved captures, read the
evidence, and record **Approve design** or **Request changes** with your rationale. Decisions and previous
rounds stay with the chat. Saving requires a host with Node SQLite and Gen-UI chat storage for the original
captures.
