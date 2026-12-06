import { expect, it } from "vitest";
import { workspaceTree } from "../client/workspace-tree-model";

const project = (id: string, path: string) => ({ projectId: id, projectRootPath: path, projectDisplayName: id });
const workspace = (id: string, dir: string, proj = "app") => ({ id, name: id, projectId: proj, workspaceDirectory: dir });
const chat = (id: string, workspaceId: string, parent?: string) => ({ id, workspaceId, title: id, labels: {}, provider: "codex", status: "idle", parentAgentId: parent });

it("nests by folder boundary and uses actual chat lineage across workspaces", () => {
  const tree = workspaceTree([project("app", "/app"), project("api", "/app/api"), project("apple", "/apple")],
    [workspace("root", "/app"), workspace("docs", "/app/docs"), workspace("api", "/app/api", "api")],
    [chat("a", "root"), chat("b", "api", "a"), { ...chat("c", "docs"), labels: { "paseo.parent-agent-id": "b" } }], "host");
  const ids = (parent: string | null) => tree.get(parent)?.map(x => x.key);
  expect(ids(null)).toEqual(["p:app", "p:apple"]);
  expect(ids("p:app")).toEqual(["p:api", "w:root"]);
  expect(ids("w:root")).toEqual(["w:docs", "a:a"]);
  expect(ids("a:a")).toEqual(["a:b"]);
  expect(ids("a:b")).toEqual(["a:c"]);
});

it("keeps siblings sharing a checkout independent and preserves recoverable orphans", () => {
  const tree = workspaceTree([project("app", "/app")],
    [workspace("one", "/app"), workspace("two", "/app"), workspace("api", "/app/api"), { ...workspace("hidden", "/elsewhere"), background: true }],
    [{ ...chat("old", "one"), archivedAt: "yesterday" }, chat("child", "two", "old"), chat("hidden-chat", "hidden"), chat("cycle1","one","cycle2"), chat("cycle2","one","cycle1")], "host");
  expect(tree.get("p:app")?.map(x => x.id)).toEqual(["one", "two", "api"]);
  expect(tree.get("w:two")?.map(x => x.id)).toEqual(["child"]);
  const all: string[] = [];
  function walk(key: string | null) {
    for (const n of tree.get(key) ?? []) { expect(all).not.toContain(n.key); all.push(n.key); walk(n.key); }
  }
  walk(null);
  expect(all).toHaveLength(7);
  expect(all).not.toContain("a:old");
  expect(all).not.toContain("a:hidden-chat");
});

it("finds nested projects by label and checkout path with closed parents", async () => {
  const { searchTree } = await import("../client/workspace-tree-model");
  const tree = workspaceTree([project("Main", "/apps"), project("Payments", "/apps/billing")],
    [workspace("Audit", "/apps/billing/review", "Payments")], [], "host");
  expect(searchTree(tree, "BILLING review").map(row => row.title)).toEqual(["Audit"]);
  expect(searchTree(tree, "payments").map(row => row.title)).toEqual(["Payments"]);
});
