import { expect, it } from "vitest";
import { rowKey, sidebarHierarchy, sidebarNames, sidebarAncestors, sidebarFolds, searchSidebarRows, visibleSidebarRows, type Ref } from "../client/sidebar-hierarchy";

function ref<K extends Ref["kind"]>(kind: K, id: string, hostId = "one"): Ref<K> {
  return { kind, id, hostId, key: JSON.stringify([hostId, id]) };
}
const project = ref("project", "p"), sub = ref("project", "sub"), workspace = ref("workspace", "w");
const parent = ref("agent", "a"), child = ref("agent", "b"), dispatch = ref("workspace", "d"), worker = ref("agent", "q");
const group = <K extends Ref["kind"]>(key: string, ...items: Ref<K>[]) => ({ key, items });
it("shows nested projects, subchats and dispatched workspaces once and folds their descendants", () => {
  const tree = sidebarHierarchy([group("/app", project), group("/app/sub", sub)], [
    group(rowKey(project), workspace, dispatch), group(rowKey(child), dispatch), group(rowKey(workspace), dispatch),
  ], [group(rowKey(workspace), parent, child), group(rowKey(parent), child), group(rowKey(dispatch), worker), group(rowKey(child), worker)]);
  expect(visibleSidebarRows(tree, new Set()).map(({ item, depth }) => [item.ref.id, depth])).toEqual([
    ["p", 0], ["sub", 1], ["w", 1], ["a", 2], ["b", 3], ["d", 4], ["q", 5],
  ]);
  expect(visibleSidebarRows(tree, new Set([rowKey(child)])).map(r => r.item.ref.id)).toEqual(["p","sub","w","a","b"]);
});
it("falls back to a visible owner and prevents host collisions, cycles and hidden-workspace chats", () => {
  const foreign = ref("workspace", "w", "two");
  const tree = sidebarHierarchy([group("/app", project)], [
    group(rowKey(project), workspace, dispatch), group(rowKey(foreign), dispatch), group(rowKey(dispatch), workspace),
  ], [group(rowKey(workspace), parent, child), group(rowKey(parent), child), group(rowKey(child), parent), group(rowKey(foreign), worker)]);
  const all = visibleSidebarRows(tree, new Set());
  expect(all.map(r => r.item.ref.id).sort()).toEqual(["a","b","d","p","w"]);
  expect(tree.get(rowKey(project))?.map(r => r.ref.id)).toContain("d");
});

it("follows an explicit remote dispatch and uses nested folders only within a project", () => {
  const remote = ref("project", "p", "mini"), remoteRoot = ref("workspace", "w", "mini");
  const folder = ref("workspace", "folder", "mini"), job = ref("workspace", "job", "mini"), runner = ref("agent", "runner", "mini");
  const tree = sidebarHierarchy([group("/app", project, remote)], [
    group(rowKey(project), workspace), group(rowKey(remote), remoteRoot, folder, job),
    group("directory:/app", workspace, remoteRoot), group("directory:/app/local", folder),
    group("directory:/app/local/jobs", job), group(rowKey(parent), job),
  ], [group(rowKey(workspace), parent), group(rowKey(job), runner), group(rowKey(parent), runner)]);
  expect(tree.get(rowKey(remoteRoot))?.map(r => r.ref)).toEqual([folder]);
  expect(tree.get(rowKey(parent))?.map(r => r.ref)).toEqual([job]);
  expect(tree.get(rowKey(job))?.map(r => r.ref)).toEqual([runner]);
});

it("searches names across folded branches with original refs and ancestor context", () => {
  const tree = sidebarHierarchy([group("/app", project)], [group(rowKey(project), workspace)], [group(rowKey(workspace), parent, child), group(rowKey(parent), child)]);
  const names = sidebarNames([
    { ...group("name:" + rowKey(project), project), title: "Atlas" },
    { ...group("name:" + rowKey(workspace), workspace), title: "Release workspace" },
    { ...group("alias:" + rowKey(workspace), workspace), title: "main" },
    { ...group("name:" + rowKey(parent), parent), title: "Review" },
    { ...group("name:" + rowKey(child), child), title: "Audit API" },
  ]);
  const choices = new Map([[rowKey(project), true]]);
  const before = visibleSidebarRows(tree, sidebarFolds(tree, choices));
  expect(before.map(row => row.item.ref.id)).toEqual(["p", "w"]);
  const found = searchSidebarRows(tree, names, "  API AuDit  ");
  expect(found.map(row => row.item.ref)).toEqual([child]);
  expect(found[0]?.context).toBe("Chat › Atlas › Release workspace › Review › one");
  expect(searchSidebarRows(tree, names, "main")[0]?.item.ref).toBe(workspace);
  expect(searchSidebarRows(tree, names, "missing")).toEqual([]);
  expect(visibleSidebarRows(tree, sidebarFolds(tree, choices))).toEqual(before);
  expect(sidebarAncestors(tree)(rowKey(child)).map(row => row.ref)).toEqual([project, workspace, parent]);
});

it("keeps identically named host refs distinct and updates the public name projection", () => {
  const remote = ref("project", "p", "two");
  const tree = sidebarHierarchy([group("/app", project, remote)], [], []);
  const groups = [ { ...group("name:" + rowKey(project), project), title: "Shared" }, { ...group("name:" + rowKey(remote), remote), title: "Shared" } ];
  const matches = searchSidebarRows(tree, sidebarNames(groups), "shared");
  expect(matches.map(row => row.item.ref)).toEqual([project, remote]);
  expect(matches.map(row => row.context)).toEqual(["Project › one", "Project › two"]);
  expect(searchSidebarRows(tree, sidebarNames([{ ...groups[0]!, title: "Renamed" }, groups[1]!]), "renamed")[0]?.item.ref).toBe(project);
});

it("keeps a large folded project compact while searching its entire available name index", () => {
  const workspaces = Array.from({ length: 2000 }, (_, i) => ref("workspace", "workspace-" + i));
  const tree = sidebarHierarchy([group("/app", project)], [group(rowKey(project), ...workspaces)], []);
  const names = sidebarNames(workspaces.map((item, i) => ({ ...group("name:" + rowKey(item), item), title: i === 1999 ? "Needle release" : "Routine " + i })));
  expect(visibleSidebarRows(tree, sidebarFolds(tree, new Map()))).toHaveLength(1);
  expect(searchSidebarRows(tree, names, "needle").map(row => row.item.ref)).toEqual([workspaces[1999]]);
});
