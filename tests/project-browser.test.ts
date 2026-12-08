import { mkdtemp, mkdir, readFile, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { rm } from "node:fs/promises";
import { createProjectFolder, changeFile, listDirectory, previewFile, projectServers, searchFiles } from "../server/project-browser";
import { paseoProjects } from "../server/memories/daemon";
import { accountPlugins } from "../server/ai-plugins";
import { projectSkills, projectConnectors } from "../client/project-resources";
const roots: string[] = [];
async function temporary() {
  const root = await mkdtemp(join(tmpdir(), "projects-ui-"));
  roots.push(root);
  return root;
}
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

it("browses the registered tree in stable pages and distinguishes text, binary and links", async () => {
  const root = await temporary(),
    outside = await temporary();
  await mkdir(join(root, "src"));
  await Promise.all(Array.from({ length: 104 }, (_, i) => writeFile(join(root, "p" + i), "hello")));
  await writeFile(join(root, "src", "text"), "a".repeat(65535) + "é");
  await writeFile(join(root, "bin"), Buffer.from([0, 1]));
  await symlink(outside, join(root, "outside"));
  await writeFile(join(outside, "file"), "elsewhere");
  const page = await listDirectory(root, "", 0),
    next = await listDirectory(root, "", 100);
  expect(page.next).toBe(100);
  expect(page.entries[0]).toMatchObject({ name: "src", kind: "folder" });
  expect([...page.entries, ...next.entries].find(entry => entry.name === "p0")).toMatchObject({ name: "p0", kind: "file", bytes: 5 });
  expect([...page.entries, ...next.entries].find(entry => entry.name === "outside")).not.toHaveProperty("bytes");
  expect(new Set([...page.entries, ...next.entries].map((e) => e.name)).size).toBe(page.total);
  expect(await previewFile(root, "src/text")).toEqual({ text: "a".repeat(65535), truncated: true, bytes: 65537 });
  expect((await previewFile(root, "bin")).text).toBeNull();
  await expect(previewFile(root, "outside/file")).rejects.toThrow();
  await expect(listDirectory(root, "../", 0)).rejects.toThrow();
});

it("returns only server names and source files for this project", async () => {
  const root = await temporary();
  await mkdir(join(root, ".codex"));
  await mkdir(join(root, ".vscode"));
  await writeFile(join(root, ".codex/config.toml"), '[mcp_servers.notes]\ncommand = "private-value"');
  await writeFile(
    join(root, ".mcp.json"),
    JSON.stringify({ mcpServers: { notes: { env: { TOKEN: "private-value" } } } })
  );
  await writeFile(join(root, ".vscode/mcp.json"), "{broken}");
  const result = await projectServers(root);
  expect(result.servers).toEqual([
    { name: "notes", source: ".mcp.json" },
    { name: "notes", source: ".codex/config.toml" },
  ]);
  expect(result.unavailable).toEqual([".vscode/mcp.json"]);
  expect(JSON.stringify(result)).not.toContain("private-value");
  const servers = projectConnectors(root, result.servers, [
    { name: "private", localIn: [{ project: root + "-other" }], presentIn: [] },
    { name: "notes", localIn: [{ project: root }], presentIn: ["claude"] },
  ] as never);
  expect(servers).toEqual([
    { name: "notes", sources: [".mcp.json", ".codex/config.toml", "Local to project", "User-wide"] },
  ]);
  expect(
    projectSkills(root, [
      { id: "one", locations: [{ projectPath: root }] },
      { id: "two", projectPath: root + "-other", locations: [] },
    ] as never).map((s) => s.id)
  ).toEqual(["one"]);
});

it("uses provider declarations and ignores uninstalled cache entries", async () => {
  const dir = await temporary(),
    account = { id: "test", label: "Default", dir };
  await mkdir(join(dir, "plugins/cache/uninstalled"), { recursive: true });
  await writeFile(join(dir, "config.toml"), '[plugins."assist@local"]\nenabled = false');
  await writeFile(
    join(dir, "plugins/installed_plugins.json"),
    JSON.stringify({ plugins: { "review@team": [{ scope: "user", version: "1.0" }] } })
  );
  expect(await accountPlugins({ ...account, agent: "codex" })).toMatchObject([
    { name: "assist", status: "Codex · Disabled" },
  ]);
  expect(await accountPlugins({ ...account, agent: "claude" })).toMatchObject([
    { name: "review", status: "Claude Code · user · Installed" },
  ]);
  await writeFile(join(dir, "opencode.jsonc"), '{"plugin":["search-notes"], /* comment */}');
  expect(await accountPlugins({ ...account, agent: "opencode" })).toMatchObject([{ name: "search-notes" }]);
});

it("discovers skills roots for registered projects with no open workspace", async () => {
  const entries = await paseoProjects({
    projects: {
      list: async () => ({ projects: [{ projectRootPath: "/registered", projectDisplayName: "Registered" }] }),
    },
    workspaces: { list: async () => ({ entries: [] }) },
  } as never);
  expect(entries).toEqual([{ name: "Registered", path: "/registered" }]);
});

it("previews supported raster images up to the size limit", async () => {
  const root = await temporary();
  const bytes = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(70000, 42)]);
  await writeFile(join(root, "image"), bytes);
  expect(await previewFile(root, "image")).toMatchObject({
    image: "data:image/png;base64," + bytes.toString("base64"),
    bytes: bytes.length,
  });
  await writeFile(join(root, "large"), Buffer.concat([bytes, Buffer.alloc(512 * 1024)]));
  expect(await previewFile(root, "large")).toMatchObject({ text: null, message: expect.stringContaining("limit") });
});

it("displays the extension name for authenticated package sources", async () => {
  const dir = await temporary();
  await writeFile(
    join(dir, "opencode.json"),
    JSON.stringify({ plugin: ["git+https://example:private-value@localhost/team/extension.git?value=hidden"] })
  );
  const records = await accountPlugins({ id: "sample", label: "Sample", dir, agent: "opencode" });
  expect(records[0].name).toBe("extension.git");
  expect(JSON.stringify(records)).not.toMatch(/private-value|hidden/);
});

it("searches nested paths without traversing links, dependencies or Git metadata", async () => {
  const root = await temporary(), outside = await temporary();
  for(const folder of ["src","node_modules",".git"]) {
    await mkdir(join(root,folder)); await writeFile(join(root,folder,"match.md"),"result");
  }
  await writeFile(join(outside,"match.md"),"external");
  await symlink(outside,join(root,"link"));
  expect(await searchFiles(root,"MATCH")).toEqual({paths:["src/match.md"],partial:false});
});
it("preserves conflicting edits and makes a recoverable copy only after exact file confirmation", async () => {
  const root=await temporary(), path="notes.md", filename=join(root,path);
  await writeFile(filename,"first");
  const {revision}=await previewFile(root,path);
  expect(revision).toBeTruthy();
  await changeFile(root,path,revision!,{kind:"save",text:"second"});
  expect(await readFile(filename,"utf8")).toBe("second");
  await expect(changeFile(root,path,revision!,{kind:"remove",confirmedPath:path})).rejects.toThrow("changed");
  const second=(await previewFile(root,path)).revision!;
  await expect(changeFile(root,path,second,{kind:"remove",confirmedPath:"other.md"})).rejects.toThrow("Confirm");
  await symlink(filename,join(root,"alias"));
  await expect(changeFile(root,"alias",second,{kind:"save",text:"outside"})).rejects.toThrow();
  const removed=await changeFile(root,path,second,{kind:"remove",confirmedPath:path});
  await expect(stat(filename)).rejects.toThrow();
  expect(await readFile(join(root,removed.backup!),"utf8")).toBe("second");
});

it("creates one new directory under the selected parent and reports collisions", async () => {
  const root = await temporary();
  await mkdir(join(root, "existing"));
  expect(await createProjectFolder(root, "existing", "Design notes")).toEqual({path:"existing/Design notes"});
  expect((await listDirectory(root, "existing", 0)).entries).toMatchObject([{name:"Design notes",kind:"folder"}]);
  await expect(createProjectFolder(root, "existing", "Design notes")).rejects.toThrow("already uses");
  for (const name of ["", "..", "parent/child"]) await expect(createProjectFolder(root, "", name)).rejects.toThrow();
  await symlink(await temporary(), join(root, "link"));
  await expect(createProjectFolder(root, "link", "new")).rejects.toThrow("link");
});
