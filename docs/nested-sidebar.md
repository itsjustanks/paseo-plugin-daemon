# Nested chats and workspaces

In Paseo’s sidebar view picker, choose **Nested chats and workspaces**. This
Tools view uses the stock public sidebar API on supported clients. It does not
change the app’s header destinations or other sidebar views.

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

In Tools → Paseo Enhancements, review recommended plugins for the selected
daemon. Each Install action names the registry source and host before
confirmation. Existing and disabled installations keep their settings.
