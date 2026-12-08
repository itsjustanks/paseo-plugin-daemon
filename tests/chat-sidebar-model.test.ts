import { expect, it } from "vitest";
import { chatDirectory, workspaceOutline, chatStatus } from "../client/chat-sidebar-model";
import { rowKey, type Ref } from "../client/sidebar-hierarchy";
import { treeIndent } from "../client/design";

function ref<K extends Ref["kind"]>(kind: K, id: string, hostId = "local"): Ref<K> {
  return { kind, id, hostId, key: JSON.stringify([hostId, id]) };
}
const main = ref("workspace","main"), peer = ref("workspace","main","peer");
const parent = ref("agent","root"), worker = ref("agent","worker"), other = ref("agent","root","peer");
const lonely = ref("agent","orphan");
const directory = chatDirectory([
  {key:"project:local", title:"Library",items:[main]}, {key:"project:peer", title:"Library",items:[peer]},
  {key:"ws-name:"+main.key,title:"Design review",items:[main]}, {key:"pinned",items:[peer]},
], [
  {key:"activity",items:[worker,other,parent,lonely]}, {key:rowKey(main),items:[worker,parent,lonely]}, {key:rowKey(peer),items:[other]},
  {key:"name:"+worker.key,title:"Contrast check",items:[worker]}, {key:"parent:"+parent.key,items:[worker,other]},
  {key:"parent:missing",items:[lonely]}, {key:"status:Working",items:[worker]}, {key:"unread",items:[worker]},
]);
const allOpen = new Map([[rowKey(main),true],[rowKey(peer),true],[parent.key,true]]);

it("shows each workspace once and nests only same-workspace parent links", () => {
  const {entries,attention} = workspaceOutline(directory,"all","","Activity",allOpen,new Set());
  expect(attention).toBe(1);
  expect(entries.map(r=>r.kind==="section" ? r.title : r.key)).toEqual(["Pinned",rowKey(peer),other.key,"Working",rowKey(main),parent.key,worker.key,lonely.key]);
  expect(entries.filter(r=>r.kind==="chat").map(r=>r.depth)).toEqual([1,1,2,1]);
  expect(entries.find(r=>r.key===rowKey(main))).toMatchObject({kind:"workspace", count:3, status:"Working", unread:true});
  expect(chatStatus({backgroundWork:{count:1}})).toBe("Working");
});
it("reveals a folded search match and its ancestors without changing the saved folds or the keyboard target", () => {
  const closed = new Map([[rowKey(main),false],[parent.key,false]]);
  const query = workspaceOutline(directory,"unread","contrast","Project",closed,new Set(["Project:project:local"]));
  expect(query.entries.map(r=>r.key)).toEqual(["Project:project:local",rowKey(main),parent.key,worker.key]);
  expect(query.firstMatch?.ref).toEqual(worker);
  expect(workspaceOutline(directory,"all","design review","Workspace",closed,new Set()).entries[0]).toMatchObject({key:rowKey(main),count:3});
  expect(workspaceOutline(directory,"all","","Project",closed,new Set(["Project:project:local"])).entries.map(r=>r.key))
    .toEqual(["Project:project:local","Project:project:peer",rowKey(peer)]);
});
it("opens the active workspace and chat ancestors while respecting independent manual folds", () => {
  const active = {workspace:main.key,agent:worker.key};
  const keys = (expanded:Map<string,boolean>)=>workspaceOutline(directory,"all","","Recent",expanded,new Set(),active).entries.map(r=>r.key);
  expect(keys(new Map())).toEqual([rowKey(main),parent.key,worker.key,lonely.key,rowKey(peer)]);
  expect(keys(new Map([[parent.key,false]]))).not.toContain(worker.key);
  expect(keys(new Map([[rowKey(main),false]]))).toEqual([rowKey(main),rowKey(peer)]);
  expect(workspaceOutline(directory,"pinned","","Workspace",allOpen,new Set()).entries.map(r=>r.key)).toEqual([rowKey(peer),other.key]);
  expect(workspaceOutline(directory,"project:local","","Status",allOpen,new Set()).entries.some(r=>r.key===other.key)).toBe(false);
});
it("caps deep indentation and keeps every member of a cyclic pair reachable", () => {
  const cyclic = chatDirectory([{key:"p",items:[main]}], [
    {key:"activity",items:[worker,parent]},{key:rowKey(main),items:[worker,parent]},
    {key:"parent:"+worker.key,items:[parent]}, {key:"parent:"+parent.key,items:[worker]},
  ]);
  expect(workspaceOutline(cyclic,"all","","Workspace",new Map([...allOpen,[worker.key,true]]),new Set()).entries).toHaveLength(3);
  expect([0,1,2,20].map(treeIndent)).toEqual([0,16,32,40]);
});

it("keeps parent and workspace order stable when reading changes the activity feed", () => {
  const later = ref("agent", "later");
  function make(reverse: boolean) {
    const refs = [later, worker, other, parent];
    return chatDirectory([
      {key:"project:local",title:"Library",items:[main,peer]},
      {key:"ws-name:"+main.key,title:"Alpha",items:[main]}, {key:"ws-name:"+peer.key,title:"Beta",items:[peer]},
    ], [
      {key:"activity",items:reverse ? refs.reverse() : refs}, {key:rowKey(main),items:[parent,later,worker]}, {key:rowKey(peer),items:[other]},
      {key:"parent:"+parent.key,items:[worker]}, {key:"created:2025-04-01",items:[parent]}, {key:"created:2025-05-01",items:[later,worker]},
      {key:"unread",items:reverse ? [] : [parent]},
    ]);
  }
  const outline = (reverse: boolean) => workspaceOutline(make(reverse), "all", "", "Activity", allOpen, new Set()).entries;
  expect(outline(false).map(r => r.key)).toEqual(outline(true).map(r => r.key));
  expect(outline(true).filter(r => r.kind === "chat" && r.primary).map(r => r.key)).toEqual([parent.key,other.key]);
  expect(outline(true).find(r => r.key === worker.key)).toMatchObject({primary:false,depth:2});
});
