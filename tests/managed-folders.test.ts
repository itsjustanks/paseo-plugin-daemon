import { mkdtemp, mkdir, readFile, rm, symlink, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { makeManagedFolder, managedRoot, registerManagedFolders } from "../server/managed-folders";
const fixtures: string[] = [];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(path => rm(path, { recursive: true, force: true }))); });
async function fixture() { const path = await mkdtemp(join(tmpdir(), "managed-folders-")); fixtures.push(path); return path; }

it("defaults to the supplied managed root and requires absolute configured roots", () => {
  expect(managedRoot("/paseo/projects", "")).toBe("/paseo/projects");
  expect(managedRoot("/paseo/projects", "/work/projects")).toBe("/work/projects");
  expect(() => managedRoot("/paseo/projects", "relative")).toThrow(/absolute/);
});
it("creates only one new leaf, refuses traversal, existing content and symlinks", async () => {
  const root = await fixture();
  const leaf = await makeManagedFolder(root, "new-app", false);
  await writeFile(join(leaf, "keep"), "original");
  await expect(makeManagedFolder(root, "new-app", false)).rejects.toThrow();
  expect(await readFile(join(leaf, "keep"), "utf8")).toBe("original");
  for (const name of ["..", "../escape", "/absolute", "a/b", "a\\b"]) {
    await expect(makeManagedFolder(root, name, false)).rejects.toThrow();
  }
  await symlink(leaf, join(root, "alias"));
  await expect(makeManagedFolder(root, "alias", false)).rejects.toThrow();
});
it("initializes only the managed default and requires a custom root to exist", async () => {
  const root = await fixture();
  await expect(makeManagedFolder(join(root, "missing"), "app", false)).rejects.toThrow();
  const result = await makeManagedFolder(join(root, "managed"), "app", true);
  expect((await stat(result)).isDirectory()).toBe(true);
});
it("preserves the new folder on uncertain registration and never hooks native attachment", async () => {
  const root = await fixture();
  const handlers = new Map<string, Function>();
  let configured = "";
  const server = { registerSettings: () => ({ read: async () => ({ status: "ready", values: { projectsRoot: configured } }) }),
    handle: (rpc: { name: string }, fn: Function) => handlers.set(rpc.name, fn), before: vi.fn(), addHook: vi.fn() };
  registerManagedFolders(server as never, root);
  const create = handlers.get("machines.managed-folders.create")!;
  const nativeCreate = vi.fn().mockRejectedValue(Error("lost acknowledgement"));
  const context = { paseo: { workspaces: { create: nativeCreate } } };
  await expect(create({ name: "app", expectedRoot: "/stale" }, context)).rejects.toThrow(/changed/);
  expect(nativeCreate).not.toHaveBeenCalled();
  const result = await create({ name: "app", expectedRoot: root }, context);
  expect(result.workspaceId).toBeNull();
  expect((await stat(result.directory)).isDirectory()).toBe(true);
  expect(nativeCreate).toHaveBeenCalledWith({ source: { kind: "directory", path: result.directory }, title: "app" });
  expect(server.before).not.toHaveBeenCalled();
  expect(server.addHook).not.toHaveBeenCalled();
  configured = join(root, "custom"); await mkdir(configured);
  nativeCreate.mockResolvedValue({ id: "workspace" });
  expect((await create({ name: "next", expectedRoot: configured }, context)).workspaceId).toBe("workspace");
});
it("attaches existing children through native SDK and rejects symlink escapes", async () => {
 const root=await fixture();const outside=await fixture();await mkdir(join(root,"existing"));await symlink(outside,join(root,"escape"));
 const handlers=new Map<string,Function>();const server={registerSettings:()=>({read:async()=>({status:"ready",values:{projectsRoot:root}})}),handle:(rpc:{name:string},fn:Function)=>handlers.set(rpc.name,fn)};
 registerManagedFolders(server as never,root);const open=vi.fn().mockResolvedValue({id:"w"});const attach=handlers.get("machines.managed-folders.attach")!;
 expect(await attach({name:"existing",expectedRoot:root},{paseo:{workspaces:{open}}})).toMatchObject({workspaceId:"w"});
 expect(open).toHaveBeenCalledWith({cwd:join(root,"existing")});
 await expect(attach({name:"escape",expectedRoot:root},{paseo:{workspaces:{open}}})).rejects.toThrow(/inside/);expect(open).toHaveBeenCalledTimes(1);
});
