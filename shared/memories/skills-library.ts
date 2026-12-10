import type { Finding } from "./contracts";
import type { Skill } from "./skill-contracts";

/** Display only: scope and diagnostics come from inventory, never skill bodies. */
export const SKILL_LIBRARY_SCOPES = [
  { value: "user", label: "User skills" },
  { value: "project", label: "Project skills" },
  { value: "other", label: "Managed and plugin skills" },
  { value: "all", label: "All scopes" },
] as const;
export type SkillLibraryScope = typeof SKILL_LIBRARY_SCOPES[number]["value"];
export function skillLibraryScope(raw: unknown): SkillLibraryScope | undefined {
  return SKILL_LIBRARY_SCOPES.find(scope => scope.value === raw)?.value;
}
export function inSkillScope(skill: Pick<Skill, "scope">, scope: SkillLibraryScope): boolean {
  return scope === "all" || (scope === "other" ? skill.scope !== "user" && skill.scope !== "project" : skill.scope === scope);
}
export function librarySkills(skills: readonly Skill[], scope: SkillLibraryScope, query = "", agent = "all"): Skill[] {
  const terms = query.trim().toLowerCase().split(/\s+/);
  return skills.filter(skill => inSkillScope(skill, scope) && (agent === "all" || skill.readBy.includes(agent)) &&
    terms.every(term => `${skill.name} ${skill.description}`.toLowerCase().includes(term)))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/** Preserve server findings and their fix ids. Supplement only absent metadata diagnostics. */
export function libraryProblems(skills: readonly Skill[], findings: readonly Finding[], scope: SkillLibraryScope): Finding[] {
  const ids = new Set(skills.filter(skill => inSkillScope(skill, scope)).map(skill => skill.id));
  const result = findings.filter(finding => scope === "all" || finding.sourceIds.some(id => ids.has(id)));
  for (const skill of skills) {
    if (!ids.has(skill.id)) continue;
    const problems = [...skill.problems];
    if (!skill.description.trim() && !problems.some(problem => problem.code === "no-description")) {
      problems.push({ code: "no-description", severity: "warn", message: "It has no description, so agents can't tell when to use it." });
    }
    // The server's invalid finding already combines this skill's warning reasons.
    const covered = findings.some(finding => finding.kind === "invalid" && finding.sourceIds.includes(skill.id));
    for (const problem of problems) {
      if (covered && problem.severity === "warn") continue;
      result.push({ id: `metadata:${skill.id}:${problem.code}`, kind: "invalid", severity: problem.severity,
        sourceIds: [skill.id], entryKeys: [], message: `${skill.name}: ${problem.message}`,
        detail: `${skill.path}. ${skill.access === "editable" ? "Review the instructions and correct this entry at its source." : skill.reason || "Managed elsewhere; update it through its owner."}`,
        action: { kind: "open", label: "Open skill", sourceId: skill.id } });
    }
  }
  return result;
}

/** These are installed scope sections, not inferred topic categories. */
export function librarySections(skills: readonly Skill[]) {
  return SKILL_LIBRARY_SCOPES.filter(scope => scope.value !== "all").map(scope => ({
    ...scope, count: skills.filter(skill => inSkillScope(skill, scope.value)).length,
  }));
}

export type TopicSection = { name: string; unclassified: boolean; subsections: { name: string; skills: Skill[] }[] };

/** Only saved exact-name assignments count. Never infer families or collapse installed copies. */
export function savedSkillSections(skills: readonly Skill[], categories: unknown): TopicSection[] {
  const sections = new Map<string | null, Map<string, Skill[]>>();
  for (const skill of skills) {
    const candidate = categories && typeof categories === "object" && Object.hasOwn(categories, skill.name)
      ? (categories as Record<string, unknown>)[skill.name] : undefined;
    const category = candidate && typeof candidate === "object" ? candidate as Record<string, unknown> : undefined;
    const saved = typeof category?.section === "string" && category.section.trim() &&
      typeof category?.subsection === "string" && category.subsection.trim();
    const section = saved ? category!.section as string : null;
    const subsection = saved ? category!.subsection as string : "Unclassified";
    if (!sections.has(section)) sections.set(section, new Map());
    const children = sections.get(section)!;
    children.set(subsection, [...(children.get(subsection) ?? []), skill]);
  }
  return [...sections].sort(([a], [b]) => a === null ? 1 : b === null ? -1 : a.localeCompare(b))
    .map(([name, children]) => ({ name: name ?? "Unclassified", unclassified: name === null,
      subsections: [...children].sort(([a], [b]) => a.localeCompare(b)).map(([name, skills]) => ({ name,
        skills: [...skills].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path) || a.id.localeCompare(b.id)) })) }));
}

/** Canonical copies may have multiple account links. Keep each exact path/account once. */
export function skillLocationRows(skill: Skill) {
  const seen = new Set<string>();
  return (skill.locations.length ? skill.locations : [{ path: skill.path, root: skill.scope, link: false }])
    .filter(location => {
      const key = JSON.stringify([location.path, location.accountId ?? null]);
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
}
