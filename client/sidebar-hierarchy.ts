import { directoryOwners, indexTree, parentDirectory } from "./workspace-tree-model";

type Kind = "project" | "workspace" | "agent";
export type Ref<K extends Kind = Kind> = { readonly kind: K; readonly key: string; readonly hostId: string; readonly id: string };
export type Group<K extends Kind> = { readonly key: string; readonly items: readonly Ref<K>[] };
export const rowKey = (ref: Pick<Ref, "kind" | "hostId" | "id">) => ref.kind + ":" + JSON.stringify([ref.hostId, ref.id]);
export type Row = { key: string; ref: Ref; parent: string | null };

/** Collection group keys are directories for projects and typed parent refs for the other rows. */
export function sidebarHierarchy(projects: readonly Group<"project">[], workspaces: readonly Group<"workspace">[], agents: readonly Group<"agent">[]) {
  const rows = new Map<string, Row>();
  const candidates = new Map<string, Map<Kind, string>>();
  const directories = new Map<string, { path: string; key: string }[]>();
  for (const { key: path, items } of projects) {
    for (const ref of items) {
      const key = rowKey(ref);
      rows.set(key, { key, ref, parent: null });
      const entries = directories.get(ref.hostId) ?? [];
      entries.push({ key, path });
      directories.set(ref.hostId, entries);
    }
  }
  for (const entries of directories.values()) {
    const owners = directoryOwners(entries);
    for (const { key, path } of entries) rows.get(key)!.parent = parentDirectory(path, owners);
  }
  const visibleWorkspaces = new Set(workspaces.flatMap(group => group.items.map(rowKey)));
  const visibleAgents = new Set(agents.filter(group => visibleWorkspaces.has(group.key)).flatMap(group => group.items.map(rowKey)));
  const workspacePaths = new Map<string, string>();
  for (const { key: parentKey, items } of [...workspaces, ...agents]) {
    if (parentKey.startsWith("directory:")) {
      for (const ref of items) workspacePaths.set(rowKey(ref), parentKey.slice("directory:".length));
      continue;
    }
    for (const ref of items) {
      const key = rowKey(ref);
      if (ref.kind === "agent" && !visibleAgents.has(key)) continue;
      if (!rows.has(key)) rows.set(key, { key, ref, parent: null });
      const links = candidates.get(key) ?? new Map<Kind, string>();
      const kind = parentKey.slice(0, parentKey.indexOf(":")) as Kind;
      links.set(kind, parentKey);
      candidates.set(key, links);
    }
  }
  // Path inference belongs to one project on one host. Recorded dispatch links take precedence.
  for (const { key: project, items } of workspaces) {
    if (!project.startsWith("project:")) continue;
    const entries = items.flatMap(ref => {
      const key = rowKey(ref);
      const path = workspacePaths.get(key);
      return path && rows.get(project)?.ref.hostId === ref.hostId ? [{ key, path }] : [];
    });
    const owners = directoryOwners(entries);
    for (const { key, path } of entries) rows.get(key)!.parent = parentDirectory(path, owners);
  }
  for (const [key, links] of candidates) {
    const row = rows.get(key)!;
    const available = (kind: Kind) => {
      const target = rows.get(links.get(kind) ?? "");
      return target && target.key !== key && (kind === "agent" || target.ref.hostId === row.ref.hostId) ? target.key : null;
    };
    const workspace = available("workspace");
    const agent = available("agent");
    // A dispatched chat lives inside its new workspace even if its parent chat lives outside it.
    const crossWorkspace = agent && candidates.get(agent)?.get("workspace") !== workspace;
    const dispatched = workspace && (candidates.get(workspace)?.has("workspace") || candidates.get(workspace)?.has("agent"));
    if (row.ref.kind === "agent") row.parent = (crossWorkspace && dispatched ? null : agent) ?? workspace;
    else row.parent = (agent && candidates.get(agent)?.get("workspace") !== key ? agent : null) ?? workspace ?? row.parent ?? available("project");
  }
  return indexTree(rows);
}

export function visibleSidebarRows(tree: ReturnType<typeof sidebarHierarchy>, folded: ReadonlySet<string>) {
  const rows: { item: Row; depth: number }[] = [];
  const pending = (tree.get(null) ?? []).map(item => ({ item, depth: 0 })).reverse();
  while (pending.length) {
    const next = pending.pop()!;
    rows.push(next);
    const children = tree.get(next.item.key);
    if (!children || folded.has(next.item.key)) continue;
    for (let i = children.length - 1; i >= 0; i--) pending.push({ item: children[i]!, depth: next.depth + 1 });
  }
  return rows;
}

export type SidebarNames = ReadonlyMap<string, { label: string; aliases: string[] }>;

/** Public group descriptors carry names without mounting an entity hook for every hidden row. */
export function sidebarNames(groups: readonly (Group<Ref["kind"]> & { title?: string | null })[]) {
  const names = new Map<string, { label: string; aliases: string[] }>();
  for (const group of groups) {
    if (!group.key.startsWith("name:") && !group.key.startsWith("alias:")) continue;
    for (const ref of group.items) {
      const key = rowKey(ref), entry = names.get(key) ?? { label: "", aliases: [] };
      if (group.key.startsWith("name:")) entry.label = group.title ?? "";
      else if (group.title) entry.aliases.push(group.title);
      names.set(key, entry);
    }
  }
  return names;
}

export function sidebarAncestors(tree: ReturnType<typeof sidebarHierarchy>) {
  const byKey = new Map([...tree.values()].flat().map(row => [row.key, row]));
  return (key: string) => {
    const path: Row[] = [];
    let row = byKey.get(key);
    while (row?.parent) {
      const parent = byKey.get(row.parent);
      if (!parent) break;
      path.unshift(parent);
      row = parent;
    }
    return path;
  };
}

/** Search ignores folds but never changes them, and retains the original navigation refs. */
export function searchSidebarRows(tree: ReturnType<typeof sidebarHierarchy>, names: SidebarNames, query: string) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/);
  const ancestors = sidebarAncestors(tree);
  return visibleSidebarRows(tree, new Set()).map(row => row.item).filter(item => {
    const name = names.get(item.key);
    const text = [name?.label ?? "", ...(name?.aliases ?? [])].join(" ").toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  }).map(item => ({ item, depth: 0, context: [
    item.ref.kind === "agent" ? "Chat" : item.ref.kind === "workspace" ? "Workspace" : "Project",
    ...ancestors(item.key).map(parent => names.get(parent.key)?.label || parent.ref.id),
    item.ref.hostId,
  ].join(" › ") }));
}

/** Unknown branches start folded. Explicit browsing choices override that compact default. */
export function sidebarFolds(tree: ReturnType<typeof sidebarHierarchy>, expanded: ReadonlyMap<string, boolean>) {
  return new Set([...tree.keys()].filter((key): key is string => key !== null && expanded.get(key) !== true));
}
