# What comes with Superpowers

One Paseo installation registers the Superpowers client and server. Its manifest ID is `daemon-link` for compatibility
with existing installs. The install runs npm to fetch runtime libraries and build the Secrets MCP. The feature pages
have different relationships to their original plugins.

## Included in this repository

- **Connectors, Skills and Memories.** Superpowers registers their client screens and server handlers directly.
  The MCP manager and memory/skill management code live under `client/`, `server/` and `shared/`. The
  `connectors/` and `memories/` folders retain their licenses and test suites. The six guides in `skills/`
  ship with the plugin. The composer’s MCP control opens the current agent’s connector panel on
  supported Paseo clients. Your own skills and configured account grants belong to their owning host.
- **Assistant bot.** The adapted Paseo Bots engine lives in [bots/](../bots/). npm installs that folder as
  `@superpowers/bots` using `file:bots`. There is no separately published Bots npm package to install.
  If standalone Bots still owns the host store, follow the [ownership handoff](bots.md).
- **Chats, Projects and Secrets.** These are Superpowers implementations. Chats builds the tree, groups,
  status badges and session actions from Paseo data. Explorer uses project-scoped file operations and
  takes design cues from Folder. Secrets has its own encrypted store, import/export and consent broker.
  Installing Superpowers does not import personal vault entries, machine connections or prompt text.
- **Guest sharing.** Superpowers serves the PIN-protected guest viewer through a Cloudflare
  Quick Tunnel. Visitors can read the conversation and send messages to the primary agent.
  Existing review links keep the owner’s approval flow.
  The original chat, agent runtime and pairing controls remain Paseo's.
  See the [guest sharing guide](guest-viewer.md).
- **Machines and host tools.** The machine picker, checkout review, Modal worker controls, resource tables
  and storage browser live here. Modal is an SDK dependency. Pairing computers and deciding which can
  run work are separate setup steps. The cross-daemon adaptation is credited below.

## Bundled account management

Superpowers includes Kapybara’s MIT-licensed subscription engine and account controls
from the pinned npm package `@kapybara/zerosub`. Tools → Accounts shows native Paseo
quota windows, remaining capacity and reset times. Built-in account management adds
provider sign-in, defaults, per-chat selection, and switching at a subscription limit.
[Account setup and cutover](subscription-accounts.md).

## Optional companion plugins

- **Standalone ZeroSub** remains supported on hosts already using it. Superpowers detects the current owner
  and links to its accounts and preferences.
- **Prompt Suggestions** supplies suggested text. Superpowers can place the suggestion in an empty draft.
- **Later**, **Usage Auto Resume** and **Generative UI** supply their own commands, retry behavior or chat
  rendering when installed. Recommended plugins lists them separately.
- **Folder**, **Tree Sidebar** and **Session IDs** remain optional. Superpowers covers project browsing,
  chat hierarchy and session copying. Folder also supports specialist operations such as mounts and transfers.

## Native Paseo services

Chats, workspaces, provider sessions and schedules belong to the host daemon. Superpowers presents them via
the plugin SDK. Replacing a feature page does not change who owns a chat or turn a registered machine into
an authorized command destination.
See [machine setup](thread-machine.md) and the [dependency manifest](../package.json).

## Source credits

- **[Shared browser][shared-browser]** — retained source from the earlier managed workspace subsystem for control,
  input, tabs, video/JPEG capture, display controls, private runtime and workspace MCP, alongside the
  earlier external observer. Current installations use Paseo’s browser or the separate Remote Browser plugin.
  Superpowers does not register the old Tools Browser launcher. Base source revision
  `daed6eb12f4156ca392f71c48e7a9ccca231ae8c`; streaming updates checked against
  `504b5907a3b44d72c0a15757a9a9f6e7ca03dd29`;
  [retained notices and adaptations](managed-browser-source.md), [managed setup](managed-browser.md),
  and [external observation limits](browser-viewing.md).
- **[Top][top]** — resource-monitoring design reference.
  Hosts implements its own resource summaries and process/workspace tables using its existing telemetry,
  filtering, sorting and actions. No Top code or plugin-helper runtime was copied into this integration.
- **[Continuity][continuity]** — **not integrated**. Hosts does not perform
  context compaction, session handoff, automatic agent continuation or provider transition. Existing custom
  provider support is separate from Continuity and does not implement those features.

- **[Cross-daemon][cross-daemon]** — adapted code
  integrated into Hosts' existing Workspaces connections. Opt-in shares full daemon authority, separately
  from restricted app/file grants. Source revision `975f8c4c062cb78ca82b203c8952e6c31621a9e6`;
  [retained MIT notice](cross-daemon-LICENSE.txt). See [integration boundaries](cross-daemon-integration.md).

- **[Paseo Dev Stack](https://github.com/itsjustanks/paseo-dev-stack)** — external runtime/setup reference.
  The [headless guide](headless-setup.md) explains persistent runtime/browser dependencies and a separate
  recovery helper. Hosts adds reviewed fixed recovery operations for an existing Docker container or
  systemd service; it does not bundle Dev Stack, create containers or provision credentials.
- **[devbox-fleet](https://github.com/omrihaviv/devbox-fleet)** — external fleet/runtime reference;
  **not integrated**. Hosts does not bundle its fleet tooling, provision development boxes or implement its
  orchestration. Hosts' saved SSH recovery operations and optional cross-daemon coordination are separate
  features, not a devbox-fleet integration.

[shared-browser]:
  https://github.com/omercnet/paseo-plugins/tree/504b5907a3b44d72c0a15757a9a9f6e7ca03dd29/paseo-shared-browser
[top]:
  https://github.com/xpufx/paseo/tree/db0d84781271d655afb025d0e4d217cb2c6c288b/plugins/top
[continuity]:
  https://github.com/keefeere/paseo-continuity/tree/063b7e272ee1946f05e9a4845d239821aa02a049
[cross-daemon]:
  https://github.com/maxwell-01/maxs-paseo-plugins/tree/975f8c4c062cb78ca82b203c8952e6c31621a9e6/cross-daemon
