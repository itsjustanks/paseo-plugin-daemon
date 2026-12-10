# Superpowers

Superpowers adds host and project tools, chat navigation, guest sharing, MCP connector
management, skills, and a credential vault to Paseo. It uses Paseo's existing chats, workspaces,
and provider sessions. Select a host in Paseo to see that host's data and controls.

## Setup

Superpowers requires Paseo 0.11.1 or newer. Some contributions depend on newer host or client
APIs. Open **Tools** in the sidebar or Command Center and follow the setup guide. **Open setup
guide** reopens it from Tools Help or Settings.

Linux and macOS support host discovery and process monitoring. Windows receiving forwards
are unverified. Connector sign-in and provider credentials depend on the service you configure.
Modal workers require a Modal account. SSH forwards use the receiving host's SSH configuration
and existing keys.

## Chats, guests and connectors

The optional Chats sidebar groups workspaces and nested chats. Open **Share chat** from a
chat row or with `/guest`, or use **Share workspace** and choose the primary chat. Create a
PIN-protected guest link to let visitors read and message that agent. They see the same replies
as the host. Optionally include related chats for reading.

The guest page is served from the host through a Cloudflare Quick Tunnel. It needs the host and
plugin to keep running and needs `cloudflared` on the host. The link can expire or be revoked.
Host or tunnel restarts end the share.
The guest page omits workspace files, tool traces, and private reasoning. Text masking is
best-effort, so review the conversation before sharing.
[Guest sharing guide](https://github.com/itsjustanks/paseo-superpowers/blob/main/docs/guest-viewer.md)

On supported clients, the composer’s MCP control opens the current agent’s connector panel.
Inspect the reported servers and tools there. Connector changes and built-in Paseo tools are
distinct from the inventory a running agent started with. The Skills surface browses skills on
the selected host. Superpowers includes guides for authoring skills and plugins, reviewing disk
and memory use, running Modal workers, and creating chat pages.
[Bundled skills](https://github.com/itsjustanks/paseo-superpowers/tree/main/skills)

### Choose where a chat runs

Open **Tools → Provider routing** on the host where the chat will run. ZeroSub manages signed-in provider
accounts. AI Router connects to an OmniRoute endpoint and adds a dedicated provider to Paseo’s new-chat picker
after model sync. Install either companion from **Recommended plugins**. To keep both routes available, leave AI
Router’s built-in Claude and Codex routing switches off. Choose **Claude** or **Codex** for a ZeroSub-managed
chat, or **AI Router** for an OmniRoute chat. The host running OmniRoute receives prompts sent through that
provider.

## Hosts, storage and workspaces

Tools displays CPU, memory, storage, running processes, and detected dev servers. Review a
process stop before confirming it. Host telemetry stays local until you explicitly share it,
for example by attaching a report to a chat. The chat excerpt picker similarly places the
selected excerpt into your draft; sending it shares that context with the selected agent provider.

The Machine picker can save a destination per chat. On a remote computer, choose an existing
**Chat checkout** before sending work. Paired-host agent access is opt-in and shares daemon
authority. Pairing for private app links grants a narrower permission. Project transfers have
their own grants and preview.
[Machine setup](https://github.com/itsjustanks/paseo-superpowers/blob/main/docs/thread-machine.md)

### Your first private connection

With Superpowers on both computers, create an app pairing code in **Tools → Machines** on the
host serving the project. Pair from the receiving host and create a local link for an eligible
running app. Open the displayed address on the receiving computer. The local port belongs
to that daemon's host. Close the forward or revoke peer access when done.

**Open in browser** can create a separate temporary HTTPS link. Choose **Install cloudflared** to download the
pinned binary from Cloudflare’s GitHub releases onto the host. The link uses Cloudflare’s
tunnel service. Paseo's native browser and the optional Remote Browser plugin have their own setup.
[Technical reference](https://github.com/itsjustanks/paseo-superpowers/blob/main/docs/technical-reference.md)

## Credentials and permissions

The encrypted vault belongs to the selected host. **Secrets** supports reviewed import and
export. If enabled, agents can look up credential names, while access to an individual field
requires a separate approval. Approving a field can expose its value to the requesting agent
and its provider.
[Secrets guide](https://github.com/itsjustanks/paseo-superpowers/blob/main/docs/vault/access.md)

The plugin runs with the daemon user’s privileges. Service sign-ins contact their own
providers, and features that launch work send the requested task and context to the selected
agent provider. Review the permissions before enabling sharing, authorizing a remote host,
or giving an agent access to credentials.
[Feature sources](https://github.com/itsjustanks/paseo-superpowers/blob/main/docs/feature-sources.md)
