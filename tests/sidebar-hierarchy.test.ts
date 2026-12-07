import { expect, it } from "vitest";
import { rowKey, sidebarHierarchy, visibleSidebarRows, type Ref } from "../client/sidebar-hierarchy";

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
