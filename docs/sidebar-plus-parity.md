# Sidebar+ parity and retirement dependencies

Inspected 8 Dec 2026. Source: installed checkout `/home/ankit/.local/state/paseo-ovh/plugins/sidebar-plus/748a8841-ba40-44ad-a6d9-9ee8f8775de6/checkout`, commit `3dcfa7f735e7a63ddac196218eac98a73a166067`. Superpowers base: `46def8d`. This is a source/settings-schema audit plus the parent’s saved-display inspection below; it does not imply unused groups/orders or authorize retirement. No installed settings or dependencies were modified. All implementation here is original code using the public plugin SDK and React Native; no third-party assets were copied.

“Implemented” means wired in this worktree; “partial” identifies the behavioral difference. Sessions-worker integration is explicitly pending below. The native page is Superpowers Settings → Sidebar, beside existing ChatsSettings. Public SDK settings documents use host scope and revision-checked saves.

## Every installed display setting

Source: Sidebar+ `shared/display-settings.ts`, `client/view-options.tsx`. Sidebar+ keeps host display v2 plus a legacy device document; Superpowers retains its existing v1 host `chats-sidebar-display` document and adds a defaulted `display` object.

| Sidebar+ key / choices | Superpowers equivalent and limits |
| --- | --- |
| `fields.branch`: line2, line3, hidden | Implemented Branch switch (`display.showBranch`); workspace details or inline child details. No line placement: child rows must stay one line. |
| `fields.project`: line2, line3, hidden | Implemented Project switch (`showProject`); same placement limit. |
| `fields.pullRequest`: line2, line3, hidden | Missing PR field and link. Needs workspace descriptor subscription and external-link UI. |
| `fields.checks`: line2, line3, hidden | Missing checks data and field. Needs workspace descriptor subscription. |
| `fields.diffStats`: line2, line3, hidden | Missing diff field. Needs descriptor data and presentation. |
| `fields.services`: line2, line3, hidden | Missing per-row service field. Other Superpowers Tools screens do not constitute sidebar parity. |
| `fields.labels`: line2, line3, hidden | Missing labels field and controls. |
| `title`: title, name, branch | Partial: real workspace title/name fallback remains mandatory; chat title remains mandatory. New Workspace name on chat rows switch adds context, not title substitution. Branch can appear as details. |
| `grouping`: project, status, label | Partial: existing Group chats by offers Activity, Recent, Project, Workspace, Status. No label grouping. Nested workspace/chat ancestry stays intact. |
| `checksDisplay`: iconAndText, icon, none | Missing, follows missing checks field. |
| `sort`: name, lastActivity, created | Partial: Workspace/Project alphabetical; Recent by aggregate latest activity; Activity pins manual, idle alphabetical, other buckets recent. No independently selectable creation sort. |
| `manualOrder`: boolean | Partial: existing manual pinned workspace order only. No per-project manual workspace order. |
| `openTopWorkspaceOn`: off, single | Missing project-header navigation option. Workspace headers already open their actual workspace, with independent disclosure. |
| `projectIcons`: sidebarPlus, paseo | Partial: custom workspace/project avatars already supported; new Workspace avatars visibility switch. No native project icon import or heading icon-source switch. |
| `showHosts`: boolean | Partial: new Host switch controls row identifier text, not host sections. Multi-host identity is retained independently of visibility. |
| `hostColors`: server-id→color | Missing host tag colors. |
| `showSearchField`: boolean | Search is always visible; no toggle. Existing search matches chat/workspace title, project, branch, host identifier, not labels or friendly host label. |
| `showBackground`: boolean | Missing background visibility toggle. Existing queries hide unrelated background work while keeping explicit child workspaces/agents. |
| `showLastActivity`: boolean | Implemented Last activity switch (`showTime`), absolute localized time/date, omitted if absent/invalid. Not Sidebar+'s shared minute-relative clock. |
| `showRunningAgents`: boolean | Partial: existing disclosure counts children/provider sessions, not a running-only count or running-agent picker. |
| `textSize`: small, default, large | Missing independent font-size control. Theme-based typography remains fixed. |
| `rowHeight`: compact, default, comfortable | Partial: Row spacing offers Compact and Comfortable. Child min height 44/48, root 52/64; never Sidebar+'s sub-44 row taps. |
| `indentation`: small, medium, large | Missing indentation control; existing bounded tree indentation remains. |
| `sectionRowLimit`: 1–99, default 6 | Missing cap/Show more; all matching roots remain available. |
| `sectionAgeLimitDays`: 0–365, default 30 | Missing age cap/Show more; no silently hidden stale roots. |
| Device `display.filters.hosts` | Missing multi-host allowlist filter. Host remains searchable. |
| Device `display.filters.projects` | Partial: Project grouping/search, no persistent allowlist filter. |
| Device `display.filters.labels` | Missing label filter. |
| Legacy device display migration | No automatic import. Superpowers owns a separate plugin document. Sidebar+ data remains unchanged. |

## Other stored documents and capabilities

| Sidebar+ document / capability | Superpowers state and dependency |
| --- | --- |
| Host `groups.groups[]` (`id`, `name`, `color`, `icon`, `parentId`) | Missing custom named groups/subgroups, colors and icons. Native project hierarchy is a separate feature, not an import. |
| Host `groups.membership` | Missing custom project→group mapping. No conversion is attempted. |
| Host `groups.projectOrder` | Missing manual project ordering. |
| Host `appearance.projects` and `appearance.pinned` (`color`, `icon`) | Partial: existing avatar mappings support project/workspace emoji, initials or HTTPS images. No pinned-heading appearance or equivalent named colors/icons. |
| Host/device `workspace-order.projects` | Missing manual workspace order per project and legacy migration. |
| Host/device `pinned-order.order` | Existing Superpowers pin order uses host-qualified workspace row keys, a different document/representation. No migration from Sidebar+ ordering. |
| Device `collapse.groups`, `projects`, `sections`, `pinned` | Partial: runtime section/workspace expansion in Chats; no persistent collapse-state migration. |
| Device `collapse.collapsedByDefault` | Missing global start-collapsed option. |
| Drag groups/subgroups/projects/workspaces, touch drag | Partial: existing pinned reorder supports drag and explicit move buttons. No custom-group/project/workspace drag. |
| Collapse/expand all and subgroup moves | Missing global/group operations; individual disclosure remains available. |
| Status and unread | Existing truthful workspace aggregate and chat status/unread remain visible, unaffected by display reset. Status taxonomy is not byte-for-byte Sidebar+ status buckets. |
| PR badge opens PR; checks text/icon | Missing per-row affordances and checks renderer. |
| Running-agent count opens agent picker | Missing running-only picker; existing chat/provider disclosure remains. |
| Jump to current / latest | Missing dedicated scroll-to controls; search and navigation are not equivalent. |
| Sticky headings | Implemented existing FlatList sticky headers plus Keep section headings visible switch. Native/web layout still requires visual verification after parent integration. |
| Workspace menu copy path/branch, labels | Missing in Chats; rename, pin/unpin and archive already exist. Avatar actions are additional Superpowers behavior. |
| Project menu create workspace, move/style/copy/archive | Missing equivalent menu in Chats; Open workspace navigates a real workspace, never pretends to create a chat. |
| Bulk archive quick picks (Done, PR merged, Idle >7d, All/None), exclusions, progress/cancel | Missing. Single-workspace archive confirmation is not bulk parity. |
| Multi-host project sections and colored host tags | Partial: host-qualified refs, row host identifier switch and public host-aware navigation; no host sections/colors. |
| Nine locale catalogs; theme colors | Partial: theme colors reused; settings labels are English. No copied translations or licensed assets. |
| Sidebar+ separate sidebar registration (`sidebar-plus`) | Remains installed and untouched. Superpowers adds its own settings and existing Chats UI only. |

## Additions beyond Sidebar+

| Superpowers preference | Actual rendering |
| --- | --- |
| `display.showWorkspace` | Workspace context after the chat title; workspace headings keep their real title. |
| `display.showAvatar` | Hides/shows existing workspace/project avatar visuals; mappings preserved. |
| `display.showProvider`, `display.showModel` | Independent switches. `sidebarRowDetails` consumes optional `item.provider` / `item.model` strings on chat rows only. **Sessions worker must supply these via truthful public collection descriptors before release.** Current isolated base has neither field; absent values render nothing. Workspace rows never infer a provider/model. |
| `display.showFolders` | Shows/hides All/Attention/Pinned/Unread tabs. When hidden, effective filter is All, so an invisible filter cannot hide chats. No stored folders deleted. |
| `display.showSectionCounts` | Shows/hides root counts in section headings. Disclosure-child counts remain available. |
| `display.stickySections` | Enables/disables actual FlatList sticky indices. |
| Reset display | Replaces only nested `display` defaults. Preserves `group`, `pinnedOrder`, `avatars` and all separate documents, including third-party folders/settings. Not a full settings reset. |
| Display example | Fictional values rendered from saved display settings; example model is explicitly labeled fictional. No daemon/session is created. |

## Verified installed display usage

Parent thread `thr_tknm6cquwx` reported its OVH saved-document inspection on 8 Dec 2026: `grouping=status`, `sort=lastActivity`, `projectIcons=paseo`; services and labels are assigned to line3; checks, PR and diff are hidden. These are actual dependencies, not hypothetical settings. Superpowers Status grouping is available but does not implement Sidebar+'s exact time-in-status section ordering; native project icons, service details and labels remain gaps. Hidden checks/PR/diff fields are not current visible dependencies in that saved document. Parent decided to retain Sidebar+ where these gaps remain. No conclusion is made about other host/device documents without inspecting them.

## Actual dependencies before any retirement

1. **User data:** source confirms Sidebar+ owns host groups/membership/projectOrder, appearance, display, workspace-order and pinned-order; device display filters and collapse, plus legacy device order documents. The parent verified the display usage above; remaining groups/order/appearance/filter/collapse usage has not been verified by this worker. Parent must preserve/export those documents through supported plugin settings access before considering retirement. Absence of an implementation is not permission to discard a document. No disable/removal is authorized here.
2. **Public snapshot fields:** branch/project/title/labels/activity/background and agent parentage must be supplied by the host's public collection APIs. Superpowers currently uses a compatibility wrapper for newer collection hooks; installation on an older SDK alone does not guarantee host availability.
3. **Rich workspace descriptors:** Sidebar+ `client/workspace-descriptors.tsx` subscribes once per online host using `getPaseoClient(host).workspaces.list({subscribe:{},filter:{includeBackground:true}})` and releases subscriptions; PR/checks/diff/services depend on those descriptors. They are not available merely by adding row toggles. An equivalent implementation requires supported host SDK versions and cleanup/error handling.
4. **Session fields:** connect Sessions worker's public provider/model labels to optional `ChatItem.provider` / `ChatItem.model`. Do not infer a model from provider, workspace, or a settings default. This worker's tests demonstrate visibility with supplied strings and omission with absent data, not live model discovery.
5. **Native project icon limitation:** installed Sidebar+ `server/project-icon.ts` reads Paseo's internal uploaded-icon path and hashes detected repository assets against icon revisions. That implementation is not copied: public SDK 0.11.1 does not provide an equivalent icon-byte field in Superpowers. Custom avatar visibility is truthful partial coverage.
6. **Orders/identity:** Sidebar+ workspace refs and Superpowers typed row keys differ. Any later opt-in migration needs host-qualified mapping, offline-host preservation and independent recovery. Reset here performs no migration or pruning.
7. **Capabilities after merge:** parent must combine dialog-worker changes in `chat-row.tsx` / `chat-sidebar.tsx` with this worker's narrow display wiring; this worker does not overwrite grouping/dialog changes. No shared dependency mutation, new package, deployment, push or retirement was performed.

## Validation and limits

Guarded `host-test -- …vitest run` passed 22 tests across display settings, actual sidebar rendering, chat list, pin order, context menu and model suites. Includes legacy document defaults, revision-checked saves, serialization/remount, display-only reset preserving group/pins/avatars/extra folder values, rejection errors, actual folder/sticky/row visibility, absent session labels, child single-line truncation and 44-point action taps. Guarded repository main `tsc --noEmit` passed with the new tests. No browser/native visual review, production-host settings persistence, installed plugin build or live session discovery was performed in this worker; parent owns integrated verification. Persist/remount test uses SDK mocks and JSON serialization, not a real daemon reload.
