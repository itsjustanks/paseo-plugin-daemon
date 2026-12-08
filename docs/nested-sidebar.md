# Chats sidebar

Choose **Chats** in Settings → Sidebar → Sidebar view. Each workspace with
visible chats gets one full-width row. Its name wraps. Tap the name to open
the workspace, or its chevron to show the workspace’s chats. Expand a chat for
its subagents. An agent dispatched to another workspace appears in the workspace
where it runs. Background helpers stay hidden. Browse workspace tree also
includes workspaces without chats.

**All** groups workspaces by activity. The active workspace opens automatically.
Search by workspace, project, branch or chat name to reveal matching chats
and their parents. Clearing the search restores your folds. The plus button
opens Paseo’s new-workspace composer for the chosen project.

On compact screens the sidebar occupies the full window. A wide, docked
sidebar has a resize grip when Paseo manages its width.

The sidebar follows the selected Paseo appearance. Tools also offers **Chats Dark**
and **Chats Light** under Settings → Appearance on clients with plugin themes.
Choosing one applies its palette to the app, including the sidebar.

**Browse workspace tree** opens the previous hierarchical view.

Branches start folded to keep large project lists compact. The active workspace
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
archiving workspaces and background chats retain the normal filtering. During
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

Swipe a chat left, long-press it, or select its three dots. Swiping reveals
the actions. Pin applies to the whole workspace. Mark unread applies to the
individual conversation and is shared through its Tools metadata. Opening the
chat from this list clears its manual unread mark. The Pinned and Unread pills
include matching descendants under their parents. The left chevron expands a
branch. Indentation and a guide line show its children.

Archive workspace asks you to confirm the workspace and host. It archives all
chats in that workspace and Paseo may remove the associated worktree.

The default Activity view shows Pinned, Needs attention, Working and Idle when
there are matching chats. Each workspace appears once. Pinned takes priority,
then errors and requests for input, then running work. Unread marks remain in the Unread filter.
Opening a chat retains previously opened branches. Workspace names and chat creation order keep siblings
stable. Recent orders workspaces by activity.
The oldest top-level chat is marked Primary chat. Delegated conversations retain the Subagent label in their
own workspace.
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

Expanding a chat also requests its provider subagents from the chat’s own host. Each child opens the native
Paseo subagent tab. Provider subagents and workspaces have separate identifiers, even when their titles match.
