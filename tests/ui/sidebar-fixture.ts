// Only the preview imports these public-hook fixtures. Group the same rows the SDK
// selector receives so searching and expanding exercise the real sidebar model.
import { useMemo, useSyncExternalStore } from "react";
import type { Ref } from "../../client/sidebar-hierarchy";

function ref<K extends Ref["kind"]>(kind: K, id: string): Ref<K> {
  return { kind, id, hostId: "Studio", key: JSON.stringify(["Studio", id]) };
}
const project = ref("project", "library");
const root = ref("workspace", "main");
const review = ref("agent", "review");
const child = ref("workspace", "mobile");
const studio = ref("project", "studio"), studioWork = ref("workspace", "studio");
const projects = [{ ref: project, displayName: "Design library", rootPath: "/projects/library" }, { ref: studio, displayName: "Studio", rootPath: "/projects/studio" }];
const workspaces = [
  { ref: studioWork, project: studio, projectDisplayName: "Studio", name: "main", title: "Studio", branch: "main", directory: "/projects/studio" },
  { ref: root, project, projectDisplayName: "Design library", branch: "main", name: "main", title: "Component library accessibility and mobile navigation review", directory: "/projects/library" },
  { ref: child, project, projectDisplayName: "Design library", branch: "mobile", parentAgent: review, parentWorkspace: root, name: "mobile", title: "Mobile accessibility review", directory: "/projects/library/mobile" },
];
// Five genuine child workspaces, only one currently containing a native chat.
for (const [id,title] of [["keyboard","Keyboard navigation"],["empty","Empty child workspace"],["labels","Secondary labels"],["regressions","Regression checks"]]) {
  workspaces.push({ref:ref("workspace",id),project,projectDisplayName:"Design library",branch:id,parentAgent:review,parentWorkspace:root,
    name:id,title,directory:"/projects/library/"+id});
}
const agents = [
  { ref: review, workspace: root, createdAt:"2026-12-01T09:00:00Z", lastActivityAt: "2026-12-07T17:28:00Z", title: "Review the component inventory", provider: "codex" },
  { ref: ref("agent", "labels"), workspace: child, parentAgent: review, status: "running", lastActivityAt: "2026-12-07T17:32:00Z", title: "Check long labels and keyboard focus on small screens", provider: "claude" },
  { ref: ref("agent","review-links"), workspace: studioWork, title: "Review the project handoff", provider: "claude", requiresAttention: true, attentionReason: "permission", lastActivityAt: "2026-12-07T15:31:00Z" },
  { ref: ref("agent","contrast"), workspace: root, parentAgent: review, title: "Check contrast and accessible labels in the mobile sidebar", provider: "codex", status: "running" },
  { ref: ref("agent","release"), workspace: root, createdAt:"2026-12-02T09:00:00Z", title: "Prepare release notes", provider: "codex", lastActivityAt: "2026-12-07T13:59:00Z" },
];
// Independent roots provide real scroll distance across all activity sections.
for (const activity of ["pinned", "working", "idle"]) {
  for (let index = 0; index < 14; index++) {
    const id = `${activity}-${index}`, workspace = ref("workspace", id);
    workspaces.push({ ref: workspace, project, projectDisplayName: "Design library", name: id,
      title: `${activity === "pinned" ? "Pinned" : activity === "working" ? "Working" : "Idle"} workspace ${index + 1} with a deliberately long name for tail ellipsis`,
      branch: "main", directory: `/projects/library/${id}`,
      ...(activity === "pinned" ? { pinnedAt: "2026-12-01T09:00:00Z" } : {}) });
    agents.push({ ref: ref("agent", id), workspace, title: `Review ${id} with a long accessible chat title`, provider: "codex",
      ...(activity === "working" ? { status: "running" } : {}) });
  }
}
type Query<T> = { orderBy?: keyof T | readonly [keyof T, "desc"]; where?(v: T): boolean; groupBy(v: T): (string | { key: string; title: string })[] };
function useGroups<T extends { ref: Ref }>(items: T[], query: Query<T>) {
  const revision = useSyncExternalStore(subscribe, () => version);
  return useMemo(() => {
    const groups = new Map<string, { key: string; title?: string; items: Ref[] }>();
    const visible = items.filter(row => !query.where || query.where(row));
    if (query.orderBy) {
      const [field, direction] = Array.isArray(query.orderBy) ? query.orderBy : [query.orderBy, "asc"];
      visible.sort((a, b) => String(a[field as keyof T] ?? "").localeCompare(String(b[field as keyof T] ?? "")) * (direction === "desc" ? -1 : 1));
    }
    for (const item of visible) {
      for (const value of query.groupBy(item)) {
        const desc = typeof value === "string" ? { key: value } : value;
        const group = groups.get(desc.key) ?? { ...desc, items: [] };
        group.items.push(item.ref);
        groups.set(desc.key, group);
      }
    }
    return [...groups.values()];
  }, [items, query, revision]);
}
export const useProjects = (q: Query<typeof projects[number]>) => useGroups(projects, q);
export const useWorkspaces = (q: Query<typeof workspaces[number]>) => useGroups(workspaces, q);
export const useAgents = (q: Query<typeof agents[number]>) => useGroups(agents, q);
export const useProject = (r: Ref) => projects.find(p => p.ref.key === r.key);
export const useWorkspace = (r: Ref) => workspaces.find(w => w.ref.key === r.key);
export const sidebarAgent = (r: Ref) => agents.find(a => a.ref.key === r.key);

let version = 0;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function update() { version++; for (const listener of listeners) listener(); }
// Synthetic transition control for rendered status-marker QA; no daemon writes.
export function setFixtureChatStatus(id: string, status: "running" | "idle") {
  const chat = agents.find(agent => agent.ref.id === id);
  if (!chat) throw Error("Unknown fixture chat");
  chat.status = status;
  update();
}
export function renameFixtureChat(id:string,title:string) {
  const chat=agents.find(a=>a.ref.id===id);
  if(!chat) throw Error("Unknown chat");
  chat.title=title; update(); return {title};
}
export function getPaseoClient(host: string) {
  if (host !== "Studio") throw Error("Unknown fixture host");
  return {
    agents: { ref: (id: string) => ({ async setMetadata(metadata: Record<string, unknown>) {
      Object.assign(agents.find(a => a.ref.id === id)!, { metadata }); update();
    } }) },
    workspaces: { ref: (id: string) => {
      const workspace = workspaces.find(w => w.ref.id === id)!;
      return { async setTitle(title:string) { Object.assign(workspace,{title}); update(); return {title}; }, async setPinned(pinned: boolean) { Object.assign(workspace, { pinnedAt: pinned ? "now" : null }); update(); },
        async archive() { Object.assign(workspace, { archivingAt: "now" }); update(); return {error:null}; } };
    } },
  };
}
