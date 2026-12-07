/** All inputs belong to a single selected Paseo host. Paths are display metadata only. */
type Project = { projectId: string; projectRootPath: string; projectCustomName?: string | null; projectDisplayName: string };
type Workspace = { id: string; projectId: string; workspaceDirectory: string; name: string; title?: string | null; background?: boolean; archivingAt?: string | null; parentWorkspaceId?: string | null };
type Chat = { id: string; title: string | null; workspaceId?: string | null; parentAgentId?: string | null; labels: Record<string, string>; archivedAt?: string | null; provider: string; model?: string | null; status: string };
export type TreeItem = { key: string; id: string; title: string; parent: string | null; kind: "project" | "workspace" | "chat"; directory?: string; chat?: Pick<Chat, "id" | "workspaceId" | "provider" | "model" | "status"> };

function directory(path: string) {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}

export function parentDirectory(path: string, owners: ReadonlyMap<string, string | null>) {
  let current = directory(path);
  while (current.includes("/")) {
    current = current.slice(0, current.lastIndexOf("/"));
    const owner = owners.get(current);
    if (owner) return owner;
  }
  return null;
}

export function directoryOwners(items: { path: string; key: string }[]) {
  const owners = new Map<string, string | null>();
  for (const { path, key } of items) {
    const normalized = directory(path);
    owners.set(normalized, owners.has(normalized) ? null : key);
  }
  return owners;
}

export function workspaceTree(projects: Project[], workspaces: Workspace[], chats: Chat[], hostId: string) {
  const rows = new Map<string, TreeItem>();
  const roots = directoryOwners(projects.map(p => ({ path: p.projectRootPath, key: "p:" + p.projectId })));
  const visible = workspaces.filter(w => !w.background && !w.archivingAt);
  const hidden = new Set(workspaces.filter(w => w.background || w.archivingAt).map(w => w.id));
  for (const p of projects) {
    const key = "p:" + p.projectId;
    rows.set(key, { key, id: p.projectId, kind: "project", directory: p.projectRootPath, title: p.projectCustomName || p.projectDisplayName, parent: parentDirectory(p.projectRootPath, roots) });
  }
  const byProject = new Map<string, Workspace[]>();
  for (const w of visible) {
    const list = byProject.get(w.projectId) ?? [];
    list.push(w);
    byProject.set(w.projectId, list);
  }
  for (const [projectId, list] of byProject) {
    const dirs = directoryOwners(list.map(w => ({ path: w.workspaceDirectory, key: "w:" + w.id })));
    for (const w of list) {
      const key = "w:" + w.id;
      const folderParent = parentDirectory(w.workspaceDirectory, dirs) ?? "p:" + projectId;
      rows.set(key, { key, id: w.id, kind: "workspace", directory: w.workspaceDirectory, title: w.title || w.name, parent: w.parentWorkspaceId ? "w:" + w.parentWorkspaceId : folderParent });
    }
  }
  const active = chats.filter(a => !a.archivedAt && !hidden.has(a.workspaceId ?? ""));
  const ids = new Set(active.map(a => a.id));
  for (const a of active) {
    const key = "a:" + a.id;
    const parentHost = a.labels["paseo.parent-server-id"];
    const parent = (!parentHost || parentHost === hostId) && (a.parentAgentId || a.labels["paseo.parent-agent-id"]);
    rows.set(key, { key, id: a.id, kind: "chat", chat: { id: a.id, workspaceId: a.workspaceId, provider: a.provider, model: a.model, status: a.status }, title: a.title || a.provider + " chat",
      parent: parent && ids.has(parent) ? "a:" + parent : a.workspaceId ? "w:" + a.workspaceId : null });
  }
  return indexTree(rows);
}

export function indexTree<T extends { key: string; parent: string | null }>(rows: Map<string, T>) {
  // Broken or circular links must leave every row reachable, exactly once.
  const checked = new Set<string>();
  for (const node of rows.values()) {
    let cur = node;
    const path = new Set<string>();
    while (!checked.has(cur.key)) {
      path.add(cur.key);
      const next = cur.parent && rows.get(cur.parent);
      if (!next || path.has(next.key)) { cur.parent = null; break; }
      cur = next;
    }
    for (const key of path) checked.add(key);
  }
  const children = new Map<string | null, T[]>();
  for (const node of rows.values()) {
    const list = children.get(node.parent) ?? [];
    list.push(node);
    children.set(node.parent, list);
  }
  return children;
}

/** Flat matches include nested workspaces even when their parents are folded. */
export function searchTree(tree: ReadonlyMap<string | null, TreeItem[]>, query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = Array.from(tree.values()).flat().filter(item => {
    const label = (item.title + " " + (item.directory ?? "")).toLowerCase();
    return terms.every(term => label.includes(term));
  });
  const rank = (item: TreeItem) => terms.every(term => item.title.toLowerCase().includes(term)) ? 0 : 1;
  return matches.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
}
