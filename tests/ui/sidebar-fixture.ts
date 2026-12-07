// Only the preview imports these public-hook fixtures. Group the same rows the SDK
// selector receives so searching and expanding exercise the real sidebar model.
import { useMemo } from "react";
import type { Ref } from "../../client/sidebar-hierarchy";

function ref<K extends Ref["kind"]>(kind: K, id: string): Ref<K> {
  return { kind, id, hostId: "Studio", key: JSON.stringify(["Studio", id]) };
}
const project = ref("project", "library");
const root = ref("workspace", "main");
const review = ref("agent", "review");
const child = ref("workspace", "mobile");
const projects = [{ ref: project, displayName: "Design library", rootPath: "/projects/library" }];
const workspaces = [
  { ref: root, project, name: "main", title: "Component library", directory: "/projects/library" },
  { ref: child, project, parentAgent: review, name: "mobile", title: "Mobile accessibility review", directory: "/projects/library/mobile" },
];
const agents = [
  { ref: review, workspace: root, title: "Review the component inventory", provider: "codex" },
  { ref: ref("agent", "labels"), workspace: child, title: "Check long labels and keyboard focus on small screens", provider: "claude" },
];
type Query<T> = { where?(v: T): boolean; groupBy(v: T): (string | { key: string; title: string })[] };
function useGroups<T extends { ref: Ref }>(items: T[], query: Query<T>) {
  return useMemo(() => {
    const groups = new Map<string, { key: string; title?: string; items: Ref[] }>();
    for (const item of items.filter(row => !query.where || query.where(row))) {
      for (const value of query.groupBy(item)) {
        const desc = typeof value === "string" ? { key: value } : value;
        const group = groups.get(desc.key) ?? { ...desc, items: [] };
        group.items.push(item.ref);
        groups.set(desc.key, group);
      }
    }
    return [...groups.values()];
  }, [items, query]);
}
export const useProjects = (q: Query<typeof projects[number]>) => useGroups(projects, q);
export const useWorkspaces = (q: Query<typeof workspaces[number]>) => useGroups(workspaces, q);
export const useAgents = (q: Query<typeof agents[number]>) => useGroups(agents, q);
export const useProject = (r: Ref) => projects.find(p => p.ref.key === r.key);
export const useWorkspace = (r: Ref) => workspaces.find(w => w.ref.key === r.key);
export const sidebarAgent = (r: Ref) => agents.find(a => a.ref.key === r.key);
