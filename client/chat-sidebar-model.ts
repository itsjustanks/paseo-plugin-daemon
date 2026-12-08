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
export type WorkspaceItem = Omit<ChatItem, "ref" | "parent"> & { ref?: never; parent: null };
export function chatDirectory(workspaces: readonly NamedGroup<"workspace">[], groups: readonly NamedGroup<"agent">[]) {
  const projects = new Map<string, Folder>();
  const workspaceProjects = new Map<string, { project: Folder; workspace: Ref<"workspace"> }>();
  const branches = new Map<string, string>();
  const pinned = new Set<string>(), unread = new Set<string>();
  const workspaceNames = new Map<string, string>();
  const workspaceParents = new Map<string, string>(), workspaceAgents = new Map<string, string>();
  for (const group of workspaces) {
    if (group.key.startsWith("ws-parent:") || group.key.startsWith("ws-agent:")) {
      const target = group.key.startsWith("ws-parent:") ? workspaceParents : workspaceAgents;
      for (const workspace of group.items) target.set(workspace.key, group.key.slice(group.key.indexOf(":") + 1));
      continue;
    }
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
  const workspaceItems = new Map<string, WorkspaceItem>();
  for (const [key, {project, workspace}] of workspaceProjects) {
    projects.set(project.id, project);
    workspaceItems.set(key, { key, workspace, project, title: workspaceNames.get(workspace.key) || workspace.id,
      workspaceName: workspaceNames.get(workspace.key) || workspace.id, branch: branches.get(workspace.key),
      parent: null, pinned: pinned.has(workspace.key), unread: false, status: "Idle" });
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
  // Workspace lineage is explicit SDK data, never inferred from names or directories.
  // An agent edge is usable only on the same host and, if supplied, in the named parent workspace.
  const outlineLinks = new Map<string, {key: string; parent: string | null}>();
  for (const [key, item] of workspaceItems) {
    const parentKey = workspaceParents.get(item.workspace.key);
    const parentWorkspace = parentKey && workspaceItems.get("workspace:" + parentKey);
    const parentAgentKey = workspaceAgents.get(item.workspace.key);
    const parentAgent = parentAgentKey && items.get(parentAgentKey);
    const agentFits = parentAgent && parentAgent.ref.hostId === item.workspace.hostId
      && parentAgent.workspace.key !== item.workspace.key && (!parentKey || parentAgent.workspace.key === parentKey);
    const workspaceFits = parentWorkspace && parentWorkspace.workspace.hostId === item.workspace.hostId && parentWorkspace.key !== key;
    outlineLinks.set(key, {key, parent: agentFits ? parentAgent.key : workspaceFits ? parentWorkspace.key : null});
  }
  for (const [key, link] of links) outlineLinks.set(key, {key, parent: link.parent ?? rowKey(items.get(key)!.workspace)});
  const outlineTree = indexTree(outlineLinks);
  // Chats precede child workspaces; stable chat creation/ref ordering survives read updates.
  for (const siblings of outlineTree.values()) siblings.sort((a,b) => {
    const aa = items.get(a.key), bb = items.get(b.key);
    if (aa && bb) return stableChats(aa,bb);
    if (aa || bb) return aa ? -1 : 1;
    return workspaceItems.get(a.key)!.workspaceName.localeCompare(workspaceItems.get(b.key)!.workspaceName) || a.key.localeCompare(b.key);
  });
  return { workspaceItems, outlineLinks, outlineTree, projects: [...projects.values()].sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)), items, links, tree, primary, attention: attentionWorkspaces.size };
}

export type Activity = "Pinned" | "Needs attention" | "Working" | "Idle";
const activities: Activity[] = ["Pinned", "Needs attention", "Working", "Idle"];
function activityOf(item: ChatItem | WorkspaceItem): Activity {
  if (item.pinned) return "Pinned";
  if (item.status === "Error" || item.status === "Needs input") return "Needs attention";
  return item.status === "Working" ? "Working" : "Idle";
}
export type ChatRowData = { kind: "chat"; primary: boolean; key: string; item: ChatItem; depth: number; open: boolean; count: number };
export type WorkspaceRowData = { kind: "workspace"; key: string; item: WorkspaceItem; depth: number; open: boolean; count: number; chatCount: number; workspaceCount: number; status: ChatStatus; activity: Activity; unread: boolean };
export type Section = { kind: "section"; key: string; title: string; count: number };
type Entry = Section | WorkspaceRowData | ChatRowData;

function workspaceMatches(item: ChatItem | WorkspaceItem, folder: string) {
  if (folder === "all") return true;
  if (folder === "pinned") return item.pinned;
  if (folder === "unread") return item.unread;
  if (folder === "attention") return item.unread || item.status !== "Idle";
  return item.project.id === folder;
}

/** A single tree of real workspaces and chats. Ancestors provide search/filter context;
 * independent roots remain independent, and empty workspaces have no invented agent ref. */
export function workspaceOutline(directory: ReturnType<typeof chatDirectory>, folder: string, query: string,
  mode: GroupMode, expanded: ReadonlyMap<string, boolean>, folded: ReadonlySet<string>,
  active: { workspace?: string; agent?: string } = {}) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean), searching = terms.length > 0;
  const {outlineLinks: links, outlineTree: tree, items, workspaceItems, attention} = directory;
  const included = new Set<string>(), ancestors = new Set<string>();
  const summary = new Map<string, {status: ChatStatus; unread: boolean; time?: string; count: number}>();
  for (const item of items.values()) {
    const key = rowKey(item.workspace), current = summary.get(key) ?? {status: "Idle", unread: false, count: 0};
    if (priority.indexOf(item.status) > priority.indexOf(current.status)) current.status = item.status;
    current.count++; current.unread ||= item.unread;
    if (item.time && (!current.time || item.time > current.time)) current.time = item.time;
    summary.set(key, current);
  }
  const matches = (item: ChatItem | WorkspaceItem) => workspaceMatches(item, folder)
    && terms.every(term => [item.title, item.workspaceName, item.project.name, item.branch, item.workspace.hostId].join(" ").toLocaleLowerCase().includes(term));
  let firstMatch: ChatItem | WorkspaceItem | undefined;
  for (const item of items.values()) if (matches(item)) { included.add(item.key); firstMatch ??= item; }
  for (const [key, item] of workspaceItems) if (matches({...item, ...summary.get(key)})) { included.add(key); firstMatch ??= item; }
  const revealParents = (key: string, reveal: boolean, visited: Set<string>) => {
    let parent = links.get(key)?.parent;
    while (parent && !visited.has(parent)) {
      visited.add(parent); included.add(parent);
      if (reveal) ancestors.add(parent);
      parent = links.get(parent)?.parent;
    }
  };
  const visited = new Set<string>();
  for (const key of [...included]) revealParents(key, searching, visited);
  const activeKey = active.agent ?? (active.workspace ? "workspace:" + active.workspace : undefined);
  if (activeKey && included.has(activeKey)) revealParents(activeKey, true, new Set());

  // Aggregate section state in one postorder pass. Grouping a root never tears its
  // child workspaces away from their parent chat, even if their activity differs.
  const aggregates = new Map<string, {status: ChatStatus; unread: boolean; pinned: boolean; time?: string}>();
  const traversal: string[] = [], stack = [...(tree.get(null) ?? [])].reverse();
  while (stack.length) {
    const node = stack.pop()!; traversal.push(node.key);
    for (const child of tree.get(node.key) ?? []) stack.push(child);
  }
  for (const key of traversal.reverse()) {
    const item = items.get(key) ?? workspaceItems.get(key)!;
    const current = {status: item.status, unread: item.unread, pinned: item.pinned, time: item.time};
    for (const child of tree.get(key) ?? []) {
      const value = aggregates.get(child.key)!;
      if (priority.indexOf(value.status) > priority.indexOf(current.status)) current.status = value.status;
      current.unread ||= value.unread; current.pinned ||= value.pinned;
      if (value.time && (!current.time || value.time > current.time)) current.time = value.time;
    }
    aggregates.set(key, current);
  }
  const sections = new Map<string, {header: Section; roots: string[]}>();
  let roots = (tree.get(null) ?? []).filter(node => included.has(node.key));
  if (mode === "Recent") roots = [...roots].sort((a,b) => (aggregates.get(b.key)?.time ?? "").localeCompare(aggregates.get(a.key)?.time ?? "") || a.key.localeCompare(b.key));
  for (const root of roots) {
    const item = workspaceItems.get(root.key) ?? items.get(root.key)!;
    const value = aggregates.get(root.key)!;
    const title = mode === "Activity" ? activityOf({...item, ...value}) : mode === "Project" ? item.project.name : mode === "Status" ? value.status : "";
    const id = mode + ":" + (mode === "Project" ? item.project.id : title);
    const section = sections.get(id) ?? {header: {kind: "section", key: id, title, count: 0}, roots: []};
    section.header.count++; section.roots.push(root.key); sections.set(id,section);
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
    const pending = section.roots.map(key => ({key, depth: 0})).reverse();
    while (pending.length) {
      const {key,depth} = pending.pop()!;
      const children = (tree.get(key) ?? []).filter(child => included.has(child.key));
      const workspace = workspaceItems.get(key), chat = items.get(key);
      const open = (searching && ancestors.has(key)) || searching && !!workspace || (expanded.get(key) ?? (ancestors.has(key) || !!workspace && workspace.workspace.key === active.workspace));
      if (workspace) {
        const state = summary.get(key);
        entries.push({kind: "workspace", key, item: {...workspace, time: state?.time}, depth, open, count: children.length,
          chatCount: state?.count ?? 0, workspaceCount: children.filter(child => workspaceItems.has(child.key)).length,
          status: state?.status ?? "Idle", activity: activityOf({...workspace, ...aggregates.get(key)}), unread: state?.unread ?? false});
      } else if (chat) entries.push({kind: "chat", key, item: chat, depth, open, count: children.length, primary: directory.primary.has(key)});
      if (open) for (let i=children.length-1;i>=0;i--) pending.push({key:children[i].key, depth:depth+1});
    }
  }
  return {entries, firstMatch, attention};
}
