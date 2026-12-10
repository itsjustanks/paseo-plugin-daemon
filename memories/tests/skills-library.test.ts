import { expect, test } from "vitest";
import { SkillSchema } from "../../shared/memories/skill-contracts";
import { FindingSchema } from "../../shared/memories/contracts";
import { inSkillScope, libraryProblems, librarySections, librarySkills } from "../../shared/memories/skills-library";
import { skillsLanding, skillsParams, skillsScreenTitle } from "../../client/memories/skills-nav";

const skill = (id: string, scope = "user", extra = {}) => SkillSchema.parse({
  id, name: "deploy", folder: "deploy", description: "Deploy the app", path: `/skills/${id}`,
  locations: [], provenance: "by-hand", scope, readBy: ["claude"], access: "editable",
  files: 1, bytes: 100, listing: { claude: 20, codex: 20 }, can: {}, ...extra,
});

test("library navigation round trips scopes and pages; old links keep their meaning", () => {
  for (const tab of ["skills", "problems", "sections", "add"] as const) {
    for (const scope of ["user", "project", "other", "all"] as const) {
      const place = { tab, scope };
      expect(skillsLanding(skillsParams(place))).toEqual(place);
    }
  }
  expect(skillsLanding({ tab: "guide" })).toEqual({ tab: "help" });
  expect(skillsLanding({ tab: "skills", scope: "invented" })).toEqual({ tab: "skills" });
  const id = "sk_0123456789abcdef01234567";
  expect(skillsLanding({ tab: "problems", skill: id })).toEqual({ tab: "skills", skillId: id });
  expect(skillsLanding({ add: "github" })).toEqual({ tab: "add", add: "github" });
  expect(skillsScreenTitle({ tab: "problems" })).toBe("Skills · Problems");
  expect(skillsScreenTitle({ tab: "sections" })).toBe("Skills · Sections");
});

test("user, project and other scopes remain separate while search and agent filters intersect", () => {
  const skills = [skill("u"), skill("p", "project"), skill("m", "managed"), skill("plug", "plugin"),
    skill("c", "user", { name: "review", description: "Check changes", readBy: ["codex"] })];
  expect(librarySkills(skills, "user").map(s => s.id)).toEqual(["u", "c"]);
  expect(librarySkills(skills, "project").map(s => s.id)).toEqual(["p"]);
  expect(librarySkills(skills, "other").map(s => s.id)).toEqual(["m", "plug"]);
  expect(librarySkills(skills, "user", "DEPLOY app", "claude").map(s => s.id)).toEqual(["u"]);
  expect(librarySkills(skills, "user", "review", "claude")).toEqual([]);
  expect(inSkillScope({ scope: "future-managed" }, "other")).toBe(true);
  expect(librarySections(skills).map(s => s.count)).toEqual([2, 1, 2]);
});

test("problems preserve real conflicts, broken reports and fix ids without inventing conflicts", () => {
  const skills = [skill("u"), skill("p", "project")];
  const conflict = FindingSchema.parse({ id: "duplicate-real", kind: "duplicate", sourceIds: ["u", "p"], message: "Different instructions", action: { kind: "review", label: "Compare them" } });
  const broken = FindingSchema.parse({ id: "broken-real", kind: "broken-link", message: "Link target missing", detail: "/skills/missing", action: { kind: "fix", label: "Remove the broken link" } });
  expect(libraryProblems(skills, [], "all")).toEqual([]);
  expect(libraryProblems(skills, [conflict, broken], "user")).toEqual([conflict]);
  expect(libraryProblems(skills, [conflict, broken], "all")).toEqual([conflict, broken]);
  expect(libraryProblems(skills, [conflict, broken], "other")).toEqual([]);
});

test("metadata gaps include reasons and owner guidance; server header reports aren't duplicated", () => {
  const skills = [skill("u", "user", { description: "  " }), skill("ro", "managed", { description: "", access: "read-only", reason: "Update through the plugin" })];
  const gaps = libraryProblems(skills, [], "all");
  expect(gaps).toHaveLength(2);
  expect(gaps[0].message).toContain("no description");
  expect(gaps[0].detail).toContain("/skills/u");
  expect(gaps[1].detail).toContain("Update through the plugin");
  expect(gaps.every(g => g.action?.kind === "open")).toBe(true);
  const reported = FindingSchema.parse({ id: "invalid-u", kind: "invalid", sourceIds: ["u"], message: "Header missing", detail: "No description" });
  expect(libraryProblems(skills, [reported], "user")).toEqual([reported]);
  const info = skill("i", "user", { problems: [{ code: "cut", severity: "info", message: "Description cut" }] });
  expect(libraryProblems([info], [], "all")[0].message).toContain("Description cut");
});
