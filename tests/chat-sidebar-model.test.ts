import { expect, it } from "vitest";
import { chatDirectory, chatPlacements, workspaceOutline, chatStatus } from "../client/chat-sidebar-model";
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

it("uses configured machine names and keeps equal workspace IDs on distinct hosts", () => {
  const d = chatDirectory(
    [{key:"project", title:"Library", items:[main, peer]}],
    [{key:"activity", items:[parent, other]}, {key:rowKey(main), items:[parent]}, {key:rowKey(peer), items:[other]}],
    [{serverId:"local", label:" Build Mac "}, {serverId:"peer", label:"peer"}],
  );
  expect(d.workspaceItems.get(rowKey(main))?.hostLabel).toBe("Build Mac");
  expect(d.items.get(parent.key)?.hostLabel).toBe("Build Mac");
  expect(d.items.get(other.key)?.hostLabel).toBeUndefined();
  expect(d.workspaceItems.get(rowKey(peer))?.workspace.id).toBe(peer.id);
});
it("shows each workspace once and nests only same-workspace parent links", () => {
  const {entries,attention} = workspaceOutline(directory,"all","","Activity",allOpen,new Set());
  expect(attention).toBe(1);
  expect(entries.map(r=>r.kind==="section" ? r.title : r.key)).toEqual(["Pinned",rowKey(peer),other.key,"Unread",rowKey(main),parent.key,worker.key,lonely.key]);
  expect(entries.filter(r=>r.kind==="chat").map(r=>r.depth)).toEqual([1,1,2,1]);
  expect(entries.find(r=>r.key===rowKey(main))).toMatchObject({kind:"workspace", count:2, chatCount:3, status:"Working", unread:true});
  expect(chatStatus({backgroundWork:{count:1}})).toBe("Working");
});
it("reveals a folded search match and its ancestors without changing the saved folds or the keyboard target", () => {
  const closed = new Map([[rowKey(main),false],[parent.key,false]]);
  const query = workspaceOutline(directory,"unread","contrast","Project",closed,new Set(["Project:project:local"]));
  expect(query.entries.map(r=>r.key)).toEqual(["Project:project:local",rowKey(main),parent.key,worker.key]);
  expect(query.firstMatch?.ref).toEqual(worker);
  expect(workspaceOutline(directory,"all","design review","Workspace",closed,new Set()).entries[0]).toMatchObject({key:rowKey(main),count:2,chatCount:3});
  expect(workspaceOutline(directory,"all","","Project",closed,new Set(["Project:project:local"])).entries.map(r=>r.key))
    .toEqual(["Project:project:local","Project:project:peer",rowKey(peer)]);
});
it("opens children only for explicit disclosure or search", () => {
  const keys = (expanded:Map<string,boolean>)=>workspaceOutline(directory,"all","","Recent",expanded,new Set()).entries.map(r=>r.key);
  expect(keys(new Map())).toEqual([rowKey(main),rowKey(peer)]);
  expect(keys(new Map([[rowKey(main), true], [parent.key, true]]))).toContain(worker.key);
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
  expect(outline(false).filter(r => r.kind !== "section").map(r => r.key)).toEqual(outline(true).filter(r => r.kind !== "section").map(r => r.key));
  expect(outline(true).filter(r => r.kind === "chat" && r.primary).map(r => r.key)).toEqual([parent.key,other.key]);
  expect(outline(true).find(r => r.key === worker.key)).toMatchObject({primary:false,depth:2});
});

it("shows five real child workspaces including empty ones under the dispatching chat without hiding its siblings", () => {
  const children = Array.from({length:5},(_,i)=>ref("workspace","child-"+i));
  const native = ref("agent","native"), sibling = ref("agent","sibling"), independent = ref("workspace","independent");
  const d = chatDirectory([
    {key:"project:local",title:"App SDK",items:[main,...children,independent]},
    {key:"ws-parent:"+main.key,items:children},{key:"ws-agent:"+parent.key,items:children},
    ...children.map((w,i)=>({key:"ws-name:"+w.key,title:"Child "+i,items:[w]})),
  ],[
    {key:"activity",items:[parent,sibling,native]},{key:rowKey(main),items:[parent,sibling]},
    {key:rowKey(children[0]),items:[native]},{key:"parent:"+parent.key,items:[native]},
  ]);
  const open = new Map([[rowKey(main),true],[parent.key,true],...children.map(w=>[rowKey(w),true] as const)]);
  const rows = workspaceOutline(d,"all","","Workspace",open,new Set()).entries;
  expect(workspaceOutline(d,"all","child 4","Workspace",new Map(),new Set()).firstMatch?.workspace).toEqual(children[4]);
  const childRows = rows.filter(r=>r.kind==="workspace" && children.some(w=>rowKey(w)===r.key));
  expect(childRows).toHaveLength(5);
  expect(childRows.every(r=>r.kind==="workspace" && r.depth===2 && r.item.ref===undefined)).toBe(true);
  expect(childRows.map(r=>r.kind==="workspace" ? r.chatCount : -1)).toEqual([1,0,0,0,0]);
  expect(rows.find(r=>r.key===native.key)).toMatchObject({kind:"chat",depth:3,item:{ref:native}});
  expect(rows.find(r=>r.key===sibling.key)).toMatchObject({kind:"chat",depth:1,item:{ref:sibling}});
  expect(rows.find(r=>r.key===rowKey(independent))).toMatchObject({depth:0});
  expect(rows.filter(r=>r.kind==="workspace").map(r=>r.key)).toHaveLength(new Set(rows.filter(r=>r.kind==="workspace").map(r=>r.key)).size);
  const collapsed = workspaceOutline(d,"all","","Workspace",new Map([...open,[parent.key,false]]),new Set()).entries;
  expect(collapsed.some(r=>r.key===rowKey(children[4]))).toBe(false);
  expect(collapsed.some(r=>r.key===sibling.key)).toBe(true);
  // Search traverses closed ancestors; clearing it restores the saved folds.
  expect(workspaceOutline(d,"all","child 4","Workspace",new Map(),new Set()).entries.map(r=>r.key))
    .toEqual([rowKey(main),parent.key,rowKey(children[4])]);
  const active = workspaceOutline(d,"all","","Workspace",new Map(),new Set()).entries;
  expect(active.some(r=>r.key===native.key)).toBe(false);
});
it("uses workspace-only lineage, rejects cross-host/conflicting agent edges, and repairs cycles", () => {
  const a=ref("workspace","a"), b=ref("workspace","b"), c=ref("workspace","c"), foreign=ref("workspace","a","peer");
  const d=chatDirectory([
    {key:"p",title:"One",items:[main,a,b,c]}, {key:"p:peer",title:"Two",items:[foreign]},
    {key:"ws-parent:"+main.key,items:[a,b]}, {key:"ws-agent:"+other.key,items:[a]},
    {key:"ws-parent:"+b.key,items:[c]}, {key:"ws-parent:"+c.key,items:[b]},
    {key:"ws-parent:"+main.key,items:[foreign]},
  ],[{key:"activity",items:[parent,other]},{key:rowKey(main),items:[parent]},{key:rowKey(foreign),items:[other]}]);
  expect(d.outlineLinks.get(rowKey(a))?.parent).toBe(rowKey(main));
  expect(d.outlineLinks.get(rowKey(foreign))?.parent).toBeNull();
  const rows=workspaceOutline(d,"all","","Workspace",new Map([...d.outlineLinks.keys()].map(k=>[k,true])),new Set()).entries;
  expect(rows.filter(r=>r.kind==="workspace")).toHaveLength(5);
  expect(new Set(rows.map(r=>r.key)).size).toBe(rows.length);
});

it.each(["Idle", "Working"] as const)("keeps read writes out of %s recency and admits later activity", status => {
  const item = directory.items.get(parent.key)!;
  const at = (day: number) => new Date(Date.UTC(2026, 11, day)).toISOString();
  let placements: ReturnType<typeof chatPlacements> = new Map();
  function observe(unread: boolean, day: number) {
    const items = new Map([[item.key, {...item, status, unread, time: at(day)}]]);
    placements = chatPlacements(items, placements);
    return placements.get(item.key)?.time;
  }
  expect(observe(true, 1)).toBe(at(1));
  expect(observe(false, 3)).toBe(at(1));
  expect(observe(false, 3)).toBe(at(1));
  expect(observe(false, 4)).toBe(at(4));
});
