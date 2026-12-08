import type { Skill } from "../shared/memories/skill-contracts";
import type { McpServerRow } from "../shared/connectors/contracts";

const canonical = (path: string) => path.replace(/[/\\]+$/, "") || "/";
export function projectSkills(root: string, skills: readonly Skill[]) {
  const target = canonical(root);
  return skills.filter((skill) =>
    [skill.projectPath, ...skill.locations.map((location) => location.projectPath)].some(
      (path) => path !== undefined && canonical(path) === target
    )
  );
}

export function projectConnectors(
  root: string,
  shared: readonly { name: string; source: string }[],
  servers: readonly McpServerRow[]
) {
  const target = canonical(root);
  const names = new Map<string, Set<string>>();
  function add(name: string, source: string) {
    const scopes = names.get(name) ?? new Set();
    scopes.add(source);
    names.set(name, scopes);
  }
  for (const row of shared) add(row.name, row.source);
  for (const row of servers) {
    if (row.localIn?.some((local) => canonical(local.project) === target)) add(row.name, "Local to project");
    if (row.presentIn.length || row.builtIn) add(row.name, "User-wide");
  }
  return [...names]
    .map(([name, sources]) => ({ name, sources: [...sources] }))
    .sort(
      (a, b) =>
        Number(a.sources[0] === "User-wide") - Number(b.sources[0] === "User-wide") || a.name.localeCompare(b.name)
    );
}
