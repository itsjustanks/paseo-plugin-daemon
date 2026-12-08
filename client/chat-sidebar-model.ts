import { rowKey, type Ref, type Group } from "./sidebar-hierarchy";
import type { GroupMode } from "../shared/chat-sidebar-preferences";
import { indexTree } from "./workspace-tree-model";

type NamedGroup<K extends Ref["kind"]> = Group<K> & { title?: string | null };
export type ChatStatus = "Idle" | "Finished" | "Working" | "Needs input" | "Error";
const priority: ChatStatus[] = ["Idle", "Finished", "Working", "Needs input", "Error"];
export function chatStatus(agent: { status?: string; requiresAttention?: boolean; attentionReason?: string | null; backgroundWork?: { count: number } }): ChatStatus {
  if (agent.status === "error" || agent.attentionReason === "error") return "Error";
  if (agent.attentionReason === "permission") return "Needs input";
  if (agent.status === "running" || agent.status === "initializing" || (agent.backgroundWork?.count ?? 0) > 0) return "Working";
  if (agent.requiresAttention) return agent.attentionReason === "finished" ? "Finished" : "Needs input";
  return "Idle";
}
type Folder = { id: string; name: string; host: string };
export type ChatItem = { key: string; parent: string | null; ref: Ref<"agent">; workspace: Ref<"workspace">; title: string; project: Folder; created?: string; unread: boolean; pinned: boolean; workspaceName: string; branch?: string; time?: string; status: ChatStatus };
export function chatDirectory(workspaces: readonly NamedGroup<"workspace">[], groups: readonly NamedGroup<"agent">[]) {
  const projects = new Map<string, Folder>();
  const workspaceProjects = new Map<string, { project: Folder; workspace: Ref<"workspace"> }>();
  const branches = new Map<string, string>();
  const pinned = new Set<string>(), unread = new Set<string>();
  const workspaceNames = new Map<string, string>();
  for (const group of workspaces) {
    if (group.key.startsWith("branch:")) {
      for (const workspace of group.items) branches.set(workspace.key, group.key.slice(7));
      continue;
    }
    if (group.key === "pinned") {
      for (const workspace of group.items) pinned.add(workspace.key);
      continue;
    }
    if (group.key.startsWith("ws-name:")) {
      for (const workspace of group.items) workspaceNames.set(workspace.key, group.title || workspace.id);
      continue;
    }
    const folder = { id: group.key, name: group.title || "Project", host: group.items[0]?.hostId ?? "" };
    for (const workspace of group.items) workspaceProjects.set(rowKey(workspace), { project: folder, workspace });
  }
  const refs = groups.find(group => group.key === "activity")?.items ?? [];
  const byChat = new Map<string, { project: Folder; workspace: Ref<"workspace"> }>();
  const creation = new Map<string, string>();
  const times = new Map<string, string>();
  const parents = new Map<string, string>(), titles = new Map<string, string>(), statuses = new Map<string, ChatStatus>();
  for (const group of groups) {
    const project = workspaceProjects.get(group.key);
    if (group.key === "unread") for (const ref of group.items) unread.add(ref.key);
    else if (project) for (const ref of group.items) byChat.set(ref.key, project);
    else if (group.key.startsWith("parent:")) for (const ref of group.items) parents.set(ref.key, group.key.slice(7));
    else if (group.key.startsWith("name:")) for (const ref of group.items) titles.set(ref.key, group.title || "Chat");
    else if (group.key.startsWith("created:")) for (const ref of group.items) creation.set(ref.key, group.key.slice(8));
    else if (group.key.startsWith("time:")) for (const ref of group.items) times.set(ref.key, group.key.slice(5));
    else if (group.key.startsWith("status:")) for (const ref of group.items) statuses.set(ref.key, group.key.slice(7) as ChatStatus);
  }
  const items = new Map<string, ChatItem>();
  refs.forEach((ref) => {
    const location = byChat.get(ref.key);
    if (!location) return;
    const { project, workspace } = location;
    projects.set(project.id, project);
    items.set(ref.key, { key: ref.key, ref, project, workspace, branch: branches.get(workspace.key), pinned: pinned.has(workspace.key), unread: unread.has(ref.key), workspaceName: workspaceNames.get(workspace.key) || workspace.id, title: titles.get(ref.key) || "Chat", parent: parents.get(ref.key) ?? null, created: creation.get(ref.key), time: times.get(ref.key), status: statuses.get(ref.key) ?? "Idle" });
  });
  const links = new Map<string, { key: string; parent: string | null }>();
  const attentionWorkspaces = new Set<string>();
  for (const item of items.values()) {
    if (item.unread || item.status !== "Idle") attentionWorkspaces.add(item.workspace.key);
    const parent = item.parent && items.get(item.parent);
    links.set(item.key, { key: item.key, parent: parent && parent.workspace.key === item.workspace.key ? parent.key : null });
  }
  const tree = indexTree(links);
  // Activity updates arrive in a different order after opening a chat. Creation time and
  // the host-qualified ref stay stable, even when two siblings have the same title.
  const stableChats = (a: ChatItem, b: ChatItem) => Number(!!a.parent) - Number(!!b.parent)
    || (a.created && b.created ? a.created.localeCompare(b.created) : Number(!a.created) - Number(!b.created)) || a.key.localeCompare(b.key);
  const primary = new Set<string>(), seen = new Set<string>();
  for (const siblings of tree.values()) siblings.sort((a, b) => stableChats(items.get(a.key)!, items.get(b.key)!));
  for (const root of tree.get(null) ?? []) {
    const item = items.get(root.key)!;
    if (!item.parent && !seen.has(item.workspace.key)) { seen.add(item.workspace.key); primary.add(item.key); }
  }
  return { projects: [...projects.values()].sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)), items, links, tree, primary, attention: attentionWorkspaces.size };
}

export type Activity = "Pinned" | "Needs attention" | "Working" | "Idle";
const activities: Activity[] = ["Pinned", "Needs attention", "Working", "Idle"];
function activityOf(item: ChatItem): Activity {
  if (item.pinned) return "Pinned";
  if (item.status === "Error" || item.status === "Needs input") return "Needs attention";
  return item.status === "Working" ? "Working" : "Idle";
}
export type ChatRowData = { kind: "chat"; primary: boolean; key: string; item: ChatItem; depth: number; open: boolean; count: number };
export type WorkspaceRowData = { kind: "workspace"; key: string; item: ChatItem; open: boolean; count: number; status: ChatStatus; activity: Activity; unread: boolean };
export type Section = { kind: "section"; key: string; title: string; count: number };
type Entry = Section | WorkspaceRowData | ChatRowData;
type Branch = { header: WorkspaceRowData; chats: ChatItem[] };

function workspaceMatches(item: ChatItem, folder: string) {
  if (folder === "all") return true;
  if (folder === "pinned") return item.pinned;
  if (folder === "unread") return item.unread;
  if (folder === "attention") return item.unread || item.status !== "Idle";
  return item.project.id === folder;
}

/** Partition by the real workspace reference before following agent-parent edges.
 * A chat dispatched into a different workspace stays under its owning workspace. */
export function workspaceOutline(directory: ReturnType<typeof chatDirectory>, folder: string, query: string,
  mode: GroupMode, expanded: ReadonlyMap<string, boolean>, folded: ReadonlySet<string>,
  active: { workspace?: string; agent?: string } = {}) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  const workspaces = new Map<string, Branch>();
  const included = new Set<string>(), ancestors = new Set<string>();
  const { links, tree, attention } = directory;
  let firstMatch: ChatItem | undefined;
  const activeWorkspace = active.workspace ?? directory.items.get(active.agent ?? "")?.workspace.key;
  for (const item of directory.items.values()) {
    if (!workspaceMatches(item, folder)) continue;
    if (searching) {
      const label = [item.title, item.workspaceName, item.project.name, item.branch].join(" ").toLocaleLowerCase();
      if (!terms.every(term => label.includes(term))) continue;
    }
    firstMatch ??= item;
    included.add(item.key);
    const workspaceKey = rowKey(item.workspace);
    const activity = activityOf(item);
    let branch = workspaces.get(workspaceKey);
    if (!branch) {
      const focused = item.workspace.key === activeWorkspace;
      branch = { chats: [], header: { kind: "workspace", key: workspaceKey, item, count: 0,
        status: item.status, activity, unread: false, open: searching || (expanded.get(workspaceKey) ?? focused) } };
      workspaces.set(workspaceKey, branch);
    }
    branch.header.count++;
    branch.header.unread ||= item.unread;
    if (priority.indexOf(item.status) > priority.indexOf(branch.header.status)) branch.header.status = item.status;
    if (activities.indexOf(activity) < activities.indexOf(branch.header.activity)) branch.header.activity = activity;
  }

  // Walk only until a shared ancestor path has already been visited.
  const revealParents = (key: string, reveal: boolean, visited: Set<string>) => {
    let parent = links.get(key)?.parent;
    while (parent && !visited.has(parent)) {
      visited.add(parent);
      included.add(parent);
      if (reveal) ancestors.add(parent);
      parent = links.get(parent)?.parent;
    }
  };
  const visited = new Set<string>();
  for (const key of [...included]) revealParents(key, searching, visited);
  if (active.agent && included.has(active.agent)) revealParents(active.agent, true, new Set());
  for (const root of tree.get(null) ?? []) {
    if (!included.has(root.key)) continue;
    const item = directory.items.get(root.key)!;
    workspaces.get(rowKey(item.workspace))!.chats.push(item);
  }

  const branches = [...workspaces.values()];
  if (mode !== "Recent") branches.sort((a,b) => a.header.item.workspaceName.localeCompare(b.header.item.workspaceName) || a.header.key.localeCompare(b.header.key));
  const sections = new Map<string, { header: Section; branches: Branch[] }>();
  for (const branch of branches) {
    const { activity, item, status } = branch.header;
    const title = mode === "Activity" ? activity : mode === "Project" ? item.project.name : mode === "Status" ? status : "";
    const id = mode + ":" + (mode === "Project" ? item.project.id : title);
    const section = sections.get(id) ?? { header: { kind: "section", key: id, title, count: 0 }, branches: [] };
    section.header.count++;
    section.branches.push(branch);
    sections.set(id, section);
  }
  const ordered = [...sections.values()];
  if (mode === "Activity") ordered.sort((a,b) => activities.indexOf(a.header.title as Activity) - activities.indexOf(b.header.title as Activity));
  if (mode === "Project" || mode === "Status") ordered.sort((a,b) => a.header.title.localeCompare(b.header.title) || a.header.key.localeCompare(b.header.key));
  const entries: Entry[] = [];
  for (const section of ordered) {
    if (section.header.title) {
      entries.push(section.header);
      if (!searching && folded.has(section.header.key)) continue;
    }
    for (const {header, chats} of section.branches) {
      entries.push(header);
      if (!header.open) continue;
      const stack = chats.map(item => ({item, depth: 1})).reverse();
      while (stack.length) {
        const current = stack.pop()!;
        const key = current.item.key;
        const children = (tree.get(key) ?? []).filter(child => included.has(child.key));
        const open = (searching && ancestors.has(key)) || (expanded.get(key) ?? ancestors.has(key));
        entries.push({kind: "chat", primary: directory.primary.has(key), key, ...current, count: children.length, open});
        if (open) for (let i = children.length - 1; i >= 0; i--) {
          stack.push({item: directory.items.get(children[i].key)!, depth: current.depth + 1});
        }
      }
    }
  }
  return { entries, firstMatch, attention };
}
