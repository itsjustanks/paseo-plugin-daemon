import { expect, it } from "vitest";
import { chatDirectory, chatRows, chatStatus } from "../client/chat-sidebar-model";
import { rowKey, type Ref } from "../client/sidebar-hierarchy";

function ref<K extends Ref["kind"]>(kind: K, id: string, hostId = "local"): Ref<K> {
  return { kind, id, hostId, key: JSON.stringify([hostId, id]) };
}

it("rolls a child's activity and status into its parent and keeps same-named projects on different hosts separate", () => {
  const local = ref("workspace", "main"), peer = ref("workspace", "main", "peer");
  const child = ref("agent", "worker"), parent = ref("agent", "review"), other = ref("agent", "review", "peer");
  const directory = chatDirectory([
    { key: "project-local", title: "Library", items: [local] }, { key: "project-peer", title: "Library", items: [peer] },
  ], [
    { key: "activity", items: [child, other, parent] }, { key: rowKey(local), items: [parent, child] }, { key: rowKey(peer), items: [other] },
    { key: "name:" + child.key, title: "Mobile tests", items: [child] }, { key: "parent:" + parent.key, items: [child] },
    { key: "status:Needs input", items: [child] }, { key: "time:2026-12-07T12:00:00Z", items: [child] },
  ]);
  const all = chatRows(directory, "all", "", new Map());
  expect(all.map(r => r.item.ref)).toEqual([parent, other]);
  expect(all[0]).toMatchObject({ count: 1, item: { status: "Needs input", time: "2026-12-07T12:00:00Z" } });
  expect(chatRows(directory, "attention", "", new Map([[parent.key, true]])).map(r => r.item.ref)).toEqual([parent, child]);
  expect(chatRows(directory, "project-peer", "", new Map()).map(r => r.item.ref)).toEqual([other]);
  expect(chatRows(directory, "all", "mobile", new Map()).map(r => r.item.ref)).toEqual([child]);
  expect(chatRows(directory, "all", "", new Map(), child.key)[1]).toMatchObject({ depth: 1, item: {ref: child} });
  expect(chatStatus({status: "idle", backgroundWork: {count: 1}})).toBe("Working");
});
