import type { McpServerRow } from "../shared/connectors/contracts";
import type { Skill } from "../shared/memories/skill-contracts";

export type DirectoryKind = "Plugin" | "Connector" | "Skill";
export type DirectoryItem = { key: string; name: string; kind: DirectoryKind; detail: string; scope: string; screen?: string; params?: Record<string, string> };
type Installed = { id: string; name: string; description: string; status: string };

export function directoryItems(plugins: Installed[], skills: Skill[], servers: McpServerRow[], projects: { name: string; project: string }[]): DirectoryItem[] {
  const result: DirectoryItem[] = plugins.map(p => ({
    key: "plugin:" + p.id, name: p.name, kind: "Plugin", detail: p.description, scope: p.status,
  }));
  const inProjects = new Map<string, Set<string>>();
  for (const { name, project } of projects) {
    const places = inProjects.get(name) ?? new Set<string>();
    places.add(project);
    inProjects.set(name, places);
  }
  const byName = new Map(servers.map(row => [row.name, row]));
  for (const name of new Set([...byName.keys(), ...inProjects.keys()])) {
    const row = byName.get(name);
    const locations = new Set([...(inProjects.get(name) ?? []), ...(row?.localIn ?? []).map(local => local.project)]);
    const scopes = [row?.builtIn ? "Built-in" : row?.presentIn.length ? "User" : "", locations.size ? "Project" : ""].filter(Boolean);
    result.push({ key: "connector:" + name, name, kind: "Connector", scope: scopes.join(" · "),
      detail: [...locations].join(", "), screen: "mcp", params: row ? { tab: "servers", connector: name } : { tab: "projects", projectConnector: name } });
  }
  for (const skill of skills) result.push({ key: skill.id, name: skill.name, kind: "Skill",
    detail: skill.description, scope: skill.scope, screen: "skills", params: { tab: "skills", skill: skill.id } });
  return result.sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}

export function filterDirectory(items: DirectoryItem[], kind: DirectoryKind | "All", query: string) {
  const words = query.toLowerCase().trim().split(/\s+/);
  return items.filter(item => (kind === "All" || item.kind === kind) && words.every(word =>
    (item.name + " " + item.kind + " " + item.detail + " " + item.scope).toLowerCase().includes(word)));
}

/** Only explicit provider-reported problems warrant an attention badge. */
export function pluginAttention(status: string): string | null {
  const states = status.toLowerCase().split(/\s*·\s*/);
  if (states.some(state => ["error", "failed", "crashed", "incompatible"].includes(state))) return "Needs attention";
  return states.includes("disabled") ? "Disabled" : null;
}
