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
export type ChatItem = { key: string; parent: string | null; ref: Ref<"agent">; workspace: Ref<"workspace">; title: string; project: Folder; rank: number; unread: boolean; pinned: boolean; workspaceName: string; branch?: string; time?: string; status: ChatStatus };
export function chatDirectory(workspaces: readonly NamedGroup<"workspace">[], groups: readonly NamedGroup<"agent">[]) {
  const projects = new Map<string, Folder>();
  const workspaceProjects = new Map<string, { project: Folder; workspace: Ref<"workspace"> }>();
  const branches = new Map<string, string>();
  const pinned = new Set<string>(), unread = new Set<string>();
  const workspaceNames = new Map<string, string>(), workspaceParents = new Map<string, string>();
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
    if (group.key.startsWith("ws-parent:")) {
      for (const workspace of group.items) workspaceParents.set(workspace.key, group.key.slice(10));
      continue;
    }
    const folder = { id: group.key, name: group.title || "Project", host: group.items[0]?.hostId ?? "" };
    for (const workspace of group.items) workspaceProjects.set(rowKey(workspace), { project: folder, workspace });
  }
  const refs = groups.find(group => group.key === "activity")?.items ?? [];
  const byChat = new Map<string, { project: Folder; workspace: Ref<"workspace"> }>();
  const times = new Map<string, string>();
  const parents = new Map<string, string>(), titles = new Map<string, string>(), statuses = new Map<string, ChatStatus>();
  for (const group of groups) {
    const project = workspaceProjects.get(group.key);
    if (group.key === "unread") for (const ref of group.items) unread.add(ref.key);
    else if (project) for (const ref of group.items) byChat.set(ref.key, project);
    else if (group.key.startsWith("parent:")) for (const ref of group.items) parents.set(ref.key, group.key.slice(7));
    else if (group.key.startsWith("name:")) for (const ref of group.items) titles.set(ref.key, group.title || "Chat");
    else if (group.key.startsWith("time:")) for (const ref of group.items) times.set(ref.key, group.key.slice(5));
    else if (group.key.startsWith("status:")) for (const ref of group.items) statuses.set(ref.key, group.key.slice(7) as ChatStatus);
  }
  const items = new Map<string, ChatItem>();
  refs.forEach((ref, rank) => {
    const location = byChat.get(ref.key);
    if (!location) return;
    const { project, workspace } = location;
    projects.set(project.id, project);
    items.set(ref.key, { key: ref.key, ref, project, workspace, branch: branches.get(workspace.key), pinned: pinned.has(workspace.key), unread: unread.has(ref.key), workspaceName: workspaceNames.get(workspace.key) || workspace.id, title: titles.get(ref.key) || "Chat", parent: parents.get(ref.key) ?? workspaceParents.get(workspace.key) ?? null, rank, time: times.get(ref.key), status: statuses.get(ref.key) ?? "Idle" });
  });
  return { projects: [...projects.values()], items };
}

export function chatRows(directory: ReturnType<typeof chatDirectory>, folder: string, query: string, expanded: ReadonlyMap<string, boolean>, active?: string) {
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const items = new Map<string, ChatItem>();
  for (const item of directory.items.values()) {
    if (folder !== "all" && folder !== "attention" && folder !== "pinned" && folder !== "unread" && item.project.id !== folder) continue;
    if (!terms.every(term => (item.title + " " + item.project.name).toLocaleLowerCase().includes(term))) continue;
    items.set(item.key, { ...item, parent: terms.length ? null : item.parent });
  }
  const tree = indexTree(items);
  const roots = tree.get(null) ?? [];
  const ordered = [...roots];
  for (let i = 0; i < ordered.length; i++) {
    for (const child of tree.get(ordered[i].key) ?? []) ordered.push(child);
  }
  const matches = (row: ChatItem) => folder === "unread" ? row.unread : folder === "pinned" ? row.pinned : folder === "attention" ? row.status !== "Idle" || row.unread : true;
  const included = new Set<string>();
  const pinnedBranches = new Set<string>(), attentionBranches = new Set<string>();
  const activeAncestors = new Set<string>();
  for (const row of ordered.reverse()) {
    if (matches(row)) included.add(row.key);
    if (row.pinned) pinnedBranches.add(row.key);
    if (row.unread || row.status === "Error" || row.status === "Needs input" || row.status === "Finished") attentionBranches.add(row.key);
    const parent = row.parent && items.get(row.parent);
    if (!parent) continue;
    if (included.has(row.key)) included.add(parent.key);
    if (pinnedBranches.has(row.key)) pinnedBranches.add(parent.key);
    if (attentionBranches.has(row.key)) attentionBranches.add(parent.key);
    if (row.rank < parent.rank) { parent.rank = row.rank; parent.time = row.time; }
    if (priority.indexOf(row.status) > priority.indexOf(parent.status)) parent.status = row.status;
    if (row.key === active || activeAncestors.has(row.key)) activeAncestors.add(parent.key);
  }
  const rows = [];
  const pending = roots.sort((a, b) => Number(pinnedBranches.has(a.key)) - Number(pinnedBranches.has(b.key)) || b.rank - a.rank).map(item => ({ item, depth: 0 }));
  while (pending.length) {
    const current = pending.pop()!;
    if (!included.has(current.item.key)) continue;
    const children = (tree.get(current.item.key) ?? []).filter(child => included.has(child.key));
    const open = expanded.get(current.item.key) ?? activeAncestors.has(current.item.key);
    const activity = pinnedBranches.has(current.item.key) ? "Pinned" : attentionBranches.has(current.item.key) ? "Needs attention" : current.item.status === "Working" ? "Working" : "Idle";
    rows.push({ ...current, activity, count: children.length, open });
    if (open) for (const child of children.sort((a, b) => b.rank - a.rank)) pending.push({ item: child, depth: current.depth + 1 });
  }
  return rows;
}

export type ListRow = ReturnType<typeof chatRows>[number];
export type Section = { id: string; title: string; count: number };

export function groupChats(rows: ListRow[], mode: GroupMode, folded: ReadonlySet<string>): (ListRow | Section)[] {
  if (mode === "Recent") return rows;
  const sections = new Map<string, { header: Section; rows: ListRow[] }>();
  let section: { header: Section; rows: ListRow[] } | undefined;
  for (const row of rows) {
    const item = row.item;
    if (!section || row.depth === 0) {
      const id = mode + ":" + (mode === "Activity" ? row.activity : mode === "Project" ? item.project.id : mode === "Workspace" ? item.workspace.key : item.status);
      const title = mode === "Activity" ? row.activity : mode === "Project" ? item.project.name : mode === "Workspace" ? item.project.name + " · " + item.workspaceName : item.status;
      section = sections.get(id) ?? { header: { id, title, count: 0 }, rows: [] };
      sections.set(id, section);
      section.header.count++;
    }
    section.rows.push(row);
  }
  const ordered = [...sections.values()];
  if (mode === "Activity") {
    const order = ["Pinned", "Needs attention", "Working", "Idle"];
    ordered.sort((a, b) => order.indexOf(a.header.title) - order.indexOf(b.header.title));
  }
  return ordered.flatMap(({ header, rows }): (Section | ListRow)[] => folded.has(header.id) ? [header] : [header, ...rows]);
}
