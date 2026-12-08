import { expect, it } from "vitest";
import { directoryItems, filterDirectory, pluginAttention } from "../client/plugins-entries";
import type { Skill } from "../shared/memories/skill-contracts";

it("keeps same-named resources and combines each connector's scopes", () => {
  const skills = [{ id: "sk_one", name: "Maps", scope: "managed", description: "Places" }, { id: "sk_two", name: "Maps", scope: "project", description: "Mapping" }] as Skill[];
  const items = directoryItems([{ id: "maps", name: "Maps", description: "", status: "running" }], skills,
    [{ name: "Maps", presentIn: ["editor"], localIn: [{ destId: "editor", project: "Mobile" }], transport: "http", detail: "", authStyle: "oauth-or-none", inlineCredentialsIn: [] }],
    [{ name: "Maps", project: "Studio" }, { name: "Local", project: "Tools" }, { name: "Local", project: "Tools" }]);
  expect(new Set(items.map(item => item.key)).size).toBe(5);
  expect(filterDirectory(items, "Connector", "maps mobile")[0]).toMatchObject({ scope: "User · Project", params: { connector: "Maps", tab: "servers" } });
  expect(filterDirectory(items, "All", "local")[0]).toMatchObject({ detail: "Tools", params: { tab: "projects", projectConnector: "Local" } });
  expect(filterDirectory(items, "Skill", " places ")[0]?.params?.skill).toBe("sk_one");
  expect(filterDirectory(items, "Skill", "")).toHaveLength(2);
  expect(filterDirectory(items, "Plugin", "missing")).toEqual([]);
});

it("only badges explicit problem states, without claiming configured plugins are healthy", () => {
  expect(pluginAttention("Codex · Disabled")).toBe("Disabled");
  expect(pluginAttention("Pi · failed")).toBe("Needs attention");
  for (const state of ["Claude Code · Installed", "OpenCode · Configured", "Codex · Enabled", "running", "Disabled plugin · Installed"]) expect(pluginAttention(state)).toBeNull();
});
