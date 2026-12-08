# Chats sidebar

Choose **Chats** in Settings → Sidebar → Sidebar view. Each available workspace gets one row,
including workspaces with no visible chats. Tap its name to open the workspace. The chevron beside the actions menu
shows its chats. Expand a chat to reveal its children. Real child workspaces nest under their
creating chat, otherwise under their recorded parent workspace, using public parent refs. Their
chats remain inside the owning workspace; sibling chats and independent roots stay reachable.
Missing, archived or cross-host parent refs leave a workspace at the root. Names and directory
paths never manufacture lineage. Background helpers stay hidden.

Right-click or long-press a chat to **Rename chat**, or open the three-dot menu. **Rename workspace** edits
the workspace title independently. Paseo saves these names on the owning host.

Select your assistant’s name at the foot of the Chats sidebar to open its conversation.
The adjacent settings button opens its
profile. The row follows updates to the chat. When Paseo supplies only an update timestamp, the row labels
it **Last updated**.
You can also choose **Open Paseo bot** in Command Center.

Chats shows the project below its title. Enable **Host** in sidebar display settings to include the
configured machine name. Right-click a chat to copy its session details. Provider subagents use the same
task descriptions as the native pill.

Use **All**, **Attention**, **Pinned** or **Unread** to filter the list. Activity headings stick as you scroll.
Selecting a workspace opens it and preserves its fold. Use the trailing chevron to show or hide its children.
Search by workspace, project, branch or chat name to reveal matching chats
and their parents. Clearing the search restores your folds. Use the folder button
to open a workspace, then start a chat from its native composer.

On compact screens the sidebar occupies the full window. A wide, docked
sidebar has a resize grip when Paseo manages its width.

The sidebar follows the selected Paseo appearance. Tools also offers **Chats Dark**
and **Chats Light** under Settings → Appearance on clients with plugin themes.
Choosing one applies its palette to the app, including the sidebar.

Open **Group chats → Browse project hierarchy** to explore the whole tree.

In the project hierarchy view, branches start folded. The active workspace
or chat opens its ancestor branch when selection changes. You can fold it again;
unrelated manual folds remain as you browse or navigate.

Search by project name, workspace title/name, or chat title. Search includes
folded branches and shows each match with its kind, ancestor names and host ID
so identical names on different hosts can be distinguished. All words must match
the item's own name; results retain the normal tree order. Workspace names also
match when a custom workspace title is displayed.

Select a chat or workspace result to use its normal navigation. Search stays
available; **Clear search** or Escape returns to your prior folds. Select a
project result to clear search and browse that project branch. Search itself
never rewrites your browsing choices. New active navigation opens only its
ancestor path. Search and folds last while this sidebar is mounted; they are
not saved to app preferences or synced between clients.

Only currently available public collection data is searched. Background and
archiving workspaces and unlinked background jobs stay hidden. Explicitly linked background children appear
under their parent. During
connection/loading, the view says available data appears as hosts load; the
public collection hooks expose no separate loading/error status. Search cannot
find unavailable or not-yet-loaded host data.

The view uses public collection grouping descriptors to index names, with no
per-item hook or remote lookup for folded rows or context ancestors. Only
rendered rows subscribe to individual entities. Search still scans the name
index, and the result list is virtualized. The view does not promise server-side
search, match ranking, saved folds, or automatic scrolling to the active row.

**Tree Sidebar** by nightwatcher314 is a separate registry plugin. Select it
in Settings → Sidebar → Sidebar view for an agent-first tree across worktrees.
Paseo displays one selected sidebar view at a time. The Tools workspace finder
and dispatch actions also work while Tree Sidebar is selected.

In Tools → Recommended plugins, browse integrations for the selected
daemon. Each Install action names the registry source and host before
confirmation. Existing and disabled installations keep their settings.

### Chat actions and grouping

Right-click for a menu anchored at the pointer. Tap the three dots, use Shift+F10 / the Context
Menu key on a row, or long-press on touch. Arrow keys, Home and End move through actions; Enter
or Space selects. Escape, Tab, outside tap or native back dismisses and returns focus. The menu
clamps to the window and scrolls on short screens. Swipe left also opens it. Avatar forms and
archive confirmation remain separate dialogs.

Pin applies to the whole workspace. Mark unread applies to the
individual conversation and is shared through its Tools metadata. Opening the
chat from this list clears its manual unread mark. The Pinned and Unread pills
include matching descendants under their parents. The left chevron expands a
branch. Indentation and a guide line show its children.

Archive workspace asks you to confirm the workspace and host. It archives all
chats in that workspace and Paseo may remove the associated worktree.

The Activity view groups roots under Pinned, Unread, Attention, Working, Done and Idle, in that order. Each
heading collapses. A workspace keeps its children together. The Unread filter also includes manually marked
chats inside pinned workspaces.

Working and Done use the most recent activity in the tree. Idle sorts by name, A–Z. Choose **Reorder
pinned** on the Pinned heading to drag a workspace or use its move buttons. The host saves your order for
the next visit.
Opening a chat retains previously opened branches. Workspace names and chat creation order keep siblings
stable. Recent orders workspaces by activity.
The oldest top-level chat is marked Primary chat. Real child workspaces follow the chat that
created them, with a disclosure count, a guide line and capped indentation. Their secondary
label identifies them as Child workspace, shows the available chat count including zero, and
names the host. Delegated chats retain the Subagent label in their own workspace. Every
accessible row label and archive confirmation retains the host.
Choose Recent, Project, Workspace or Status in Group chats for another view.
Select a group heading to fold it.
Set Project avatar in a row's actions for all chats in that project, or set
Workspace avatar to override it in one workspace. Enter initials, an emoji or
an HTTPS image URL. Clear the field to restore the inherited avatar. Tools
saves avatars and grouping with the sidebar installation. The public project
snapshot supplies an icon revision but no native icon image.

**Group chats** opens the same five choices as **Settings → Plugins → Superpowers → Sidebar**.
Changing grouping saves this host’s preference and keeps workspace avatars. On compact clients the chooser
opens as a sheet. Paseo controls the sidebar width. Its folded overlay and hinge-aligned layouts use a fixed width.

The Chats list indexes public collection snapshots once; empty and folded rows add no per-row
remote lookup. It can only show lineage and chats supplied by connected hosts. Expanding a chat queries its
own host for provider subagents. Selecting one opens its native
Paseo subagent tab. The disclosure includes direct provider children once loaded. Provider sessions
and child workspaces keep their own identities, even when they have the same title. Native touch/screen-
reader behavior requires device
validation; the web fixture covers desktop and phone widths with synthetic data.

Right-click or long-press a provider subagent to open its tab or copy its session ID.
