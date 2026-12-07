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

it("inherits the workspace creator, keeps unread descendants reachable and groups intact branches", async () => {
  const { groupChats } = await import("../client/chat-sidebar-model");
  const first = ref("workspace", "main"), second = ref("workspace", "review");
  const parent = ref("agent", "parent"), child = ref("agent","child");
  const dir = chatDirectory([
    {key:"project-one", title:"Alpha", items:[first,second]}, {key:"pinned",items:[second]},
    {key:"ws-parent:" + parent.key,items:[second]}, {key:"ws-name:" + first.key,title:"Main",items:[first]},
  ], [{key:"activity",items:[child,parent]}, {key:rowKey(first),items:[parent]}, {key:rowKey(second),items:[child]}, {key:"unread",items:[child]}]);
  for (const filter of ["attention","pinned","unread"]) {
    const rows = chatRows(dir,filter,"",new Map([[parent.key,true]]));
    expect(rows.map(row => [row.item.key,row.depth])).toEqual([[parent.key,0],[child.key,1]]);
    expect(rows[0].item.unread).toBe(false);
    expect(groupChats(rows,"Workspace",new Set())).toEqual([{id:"Workspace:"+first.key,title:"Alpha · Main",count:1},...rows]);
    expect(groupChats(rows,"Project",new Set(["Project:project-one"]))).toEqual([{id:"Project:project-one",title:"Alpha",count:1}]);
  }
});

it("keeps even folded descendants in the correct activity section, in priority order", async () => {
  const { groupChats } = await import("../client/chat-sidebar-model");
  const ws = ref("workspace","review"), pinned = ref("workspace","pin");
  const [idle,work,alert,root,child] = ["idle","work","alert","root","child"].map(id=>ref("agent",id));
  const dir = chatDirectory([{key:"project-one", items:[ws,pinned]},{key:"pinned",items:[pinned]}],[
    {key:"activity",items:[idle,work,alert,root,child]},{key:rowKey(ws),items:[idle,work,alert,root]},{key:rowKey(pinned),items:[child]},
    {key:"unread",items:[alert,child]},{key:"status:Working",items:[work,root]},{key:"parent:"+root.key,items:[child]},
  ]);
  const entries = groupChats(chatRows(dir,"all","",new Map()),"Activity",new Set());
  expect(entries.map(entry=>"item" in entry ? entry.item.ref.id : entry.title)).toEqual(["Pinned","root","Needs attention","alert","Working","work","Idle","idle"]);
});
