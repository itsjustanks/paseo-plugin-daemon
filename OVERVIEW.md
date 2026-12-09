# Superpowers

See CPU, memory, disk use and dev servers on the selected Paseo host. Processes offers All processes,
Heavy jobs, Browsers and Housekeeping views. Review a process tree before stopping it; protected agents
and daemon processes explain why they cannot be stopped here. Existing settings and defaults are preserved.

Workspaces lists the current snapshot of up to 50 running listeners with workspace/project association,
CPU, memory, ports, Open and reviewed Stop. Memory sorts highest first. Ownership stays unknown when
it cannot be identified. Disk measurements are separate and run only when requested.
Same-user apps can appear outside registered projects and without an active chat. Manual Stop reviews
ownership and the process tree with Cancel selected by default. Open and sharing still require verified
project and port scope; inventory alone does not authorise automatic stops.

Open Workspaces → Workspace tree to browse nested folders and chats on the selected host. Expand a chat to open it
or start an empty subthread with its provider and model. Children appear under their parent, including across worktrees.

Machines shows cached CPU, memory and free disk space for each online computer running Tools.
You can read these measurements with agent access off.

## Work with an always-on remote host

- Open the workspace Browser to share tabs, navigation and input with new workspace agents. Human control
  takes priority. Supported web clients use video with JPEG fallback; hiding the panel detaches its viewer.
  The browser keeps running on the selected host. Browser cards and a shortcut connect this view to chats.
- Watch external Agent Browser sessions separately. This observer checks process and endpoint ownership
  and does not control, navigate or close an independently launched browser.
- Machines lists your paired computers and guides optional agent access across computers, off by default.
  Explicit confirmation shares
  full daemon authority between opted-in hosts, separately from restricted app and file access.
  Turning it off does not revoke pairing links already shared.
- Recover another host from Host or Command Center → Machines. Select an online helper, save a
  hostname/SSH alias and local SSH config/key reference, then test or review a fixed recovery action.
  Remove deletes only the saved connection. No startup SSH, automatic recovery or credential setup.

## Setup and limits

The managed workspace browser requires Paseo 0.11.1 or newer and prepared private assets. Connected-host
coordination requires connected-host APIs; unavailable runtimes show an update explanation.
External Agent Browser 0.27.0 local Chromium TCP sessions are supported when fresh same-user IPC, process
and exact loopback listener ownership can be proven. Pipe-only, external or ambiguous sessions explain
why attach is unavailable. External observation is bounded to roughly one frame per second; the agent
keeps control. It is distinct from the managed browser's video and human-control path.

For laptop-off use, run the agent and browser on an always-on remote host. A sleeping laptop cannot keep
its own local host running. Paseo's desktop browser navigation opens a local tab and is separate from
this remote viewer. An offline target needs a reachable recovery helper; if all helpers are down, use
the provider console. Housekeeping retains its existing preview/live confirmation and Linux limits.

Read the [headless setup guide](docs/headless-setup.md), [browser support details](docs/browser-viewing.md)
and [full README](README.md). This trusted plugin runs with the selected daemon user's privileges.

Tools destinations use a grouped desktop rail and a labelled mobile picker.
Under Manage, ZeroSub opens the selected host’s provider accounts and switching preferences.
Under Customize, Enhancements explains the native sidebar controls. Recommended plugins
has a searchable host inventory and installation actions.

Machines opens on Computers. Switch to Sandboxes for Modal workers, lifecycle controls,
provider credentials and worker preferences. A worker attached to a chat can open that chat.
Machines can compare user-level MCP names across connected computers. Host shows physical memory headroom,
resident swap and pages read back from swap. Usage ranks loaded chats by their provider-reported session cost.
Open a chat and use `/burn` to review individual turns for today, seven days or thirty days.
Set a per-chat USD budget in that panel to see warnings at 80% and 100% of provider-reported session cost.
Search Help for instructions or use the Command Center action **Search the Tools guide**.

The optional Chats sidebar includes a compact workspace tree that searches
names across folded branches. Clear search to return to your browsing folds.
See the [nested sidebar guide](docs/nested-sidebar.md) for scope and controls.

Host → Host disk browser lists folders outside projects, with allocated-size
sorting and bounded pages. Recursive measurement is explicit and reports partial
results. It reads metadata only and leaves workspace cleanup unchanged. See the
[host disk browser guide](docs/host-disk-browser.md) for limits and scope.

## Your first private connection

1. Install Superpowers on both computers. Run the app inside a registered Paseo project on the
   hosting computer, then open **Tools → Storage** to confirm the port is listed.
2. On the hosting computer, open **Tools → Machines → Private apps and project files** and create
   a pairing code. Select the receiving computer in Paseo's host picker and use **Pair host**.
3. On the receiving computer, select the paired host and choose **Create local link** for the app.
   Open the displayed URL on the receiving computer. The local port belongs to that daemon's host.
4. Use **Close forward** to close the link without stopping the app. **Revoke access** on the
   hosting computer removes the peer's permission and closes its connections.

App pairing does not grant process control, file sharing, or agent access. For a device without a
Paseo daemon, **Open in browser** can create a temporary authenticated HTTPS link. The link expires
and can be closed from its service card. For transport details and SSH options, see the
[technical reference](docs/technical-reference.md#everyday-use).

### Service link behavior

**Tools → Storage** shows eligible services that are already running. Opening a public HTTPS
link does not start or stop the app. The card shows its state and expiry. **Extend** renews a
live link, and **Close link** revokes it. Choose **Private forward** for saved SSH forwards or
paired-host links. Host discovery and process monitoring support Linux and macOS. Receiving a
forward on Windows is unverified.

Temporary browser links use an authenticated session and currently target HTTP on IPv4
loopback. Use private forwarding for Server-Sent Events or apps that need their original
localhost origin. If a service is missing, register the project, start the app, and review its
port in Storage. See [framework behavior](docs/technical-reference.md#framework-behavior).

### Release and platform compatibility

The plugin manifest requires Paseo 0.11.1 or newer. Features are gated by the APIs on the
selected host and client. Local installation, runtime preparation and development checks are
documented in [Contributing](CONTRIBUTING.md) and [Validation](VALIDATION.md).
