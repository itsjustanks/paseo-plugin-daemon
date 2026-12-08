import { expect, it } from "vitest";
import { chatDirectory, chatStatus, movePinned, persistPinnedOrder, reconcilePinnedOrder, workspaceOutline } from "../client/chat-sidebar-model";
import { chatPreferences } from "../shared/chat-sidebar-preferences";
import { rowKey, type Ref } from "../client/sidebar-hierarchy";

function ref<K extends Ref["kind"]>(kind: K, id: string, hostId = "a"): Ref<K> {
  return {kind,id,hostId,key:JSON.stringify([hostId,id])};
}
function make() {
  const names = ["Zulu", "Alpha", "Zebra", "Beta", "Old", "New", "Pinned", "Pinned peer", "Input", "Error", "Unread"];
  const workspaces = names.map((_,i) => ref("workspace",String(i),i === 7 ? "b" : "a"));
  const agents = workspaces.map(w => ref("agent",w.id,w.hostId));
  const group = (key:string, indices:number[]) => ({key,items:indices.map(i=>agents[i])});
  const directory = chatDirectory([
    {key:"project",items:workspaces},
    ...names.map((title,i) => ({key:"ws-name:"+workspaces[i].key,title,items:[workspaces[i]]})),
    {key:"pinned",items:[workspaces[6],workspaces[7]]},
  ],[
    {key:"activity",items:agents},
    ...workspaces.map((w,i) => ({key:rowKey(w),items:[agents[i]]})),
    group("status:Working",[2,3,6]),group("status:Finished",[4,5]),
    group("status:Needs input",[8]),group("status:Error",[9]),group("unread",[6,10]),
    group("time:2026-12-01T12:00:00Z",[2,4,8]),group("time:2026-12-02T12:00:00Z",[3,5,9]),
  ]);
  return {directory,workspaces,agents};
}
it("uses pinned/unread/attention/working/done/idle precedence and per-section order", () => {
  const {directory,workspaces} = make();
  const result = workspaceOutline(directory,"all","","Activity",new Map(),new Set(),[rowKey(workspaces[7]),rowKey(workspaces[6])]);
  expect(result.entries.map(row => row.kind === "section" ? row.title : row.item.title)).toEqual([
    "Pinned","Pinned peer","Pinned","Unread","Unread","Attention","Error","Input","Working","Beta","Zebra","Done","New","Old","Idle","Alpha","Zulu",
  ]);
  expect(result.entries.filter(row => row.kind !== "section")).toHaveLength(workspaces.length);
  expect(chatStatus({status:"closed"})).toBe("Finished");
  expect(chatStatus({status:"running",attentionReason:"permission"})).toBe("Needs input");
  expect(chatStatus({status:"idle",requiresAttention:true,attentionReason:"finished"})).toBe("Finished");
});
it("keeps unread pinned items in the unread filter and respects manual section folds", () => {
  const {directory,workspaces} = make();
  const rows = workspaceOutline(directory,"unread","","Activity",new Map(),new Set()).entries;
  expect(rows.filter(row => row.kind !== "section").map(row=>row.key)).toEqual([rowKey(workspaces[6]),rowKey(workspaces[10])]);
  const folds = new Set(["Activity:Unread","Activity:Pinned"]);
  const folded = workspaceOutline(directory,"all","","Activity",new Map(),folds);
  expect(folded.entries.some(row=>row.key===rowKey(workspaces[10]))).toBe(false);
  expect(workspaceOutline(directory,"all","Unread","Activity",new Map(),folds).entries.some(row=>row.key===rowKey(workspaces[10]))).toBe(true);
  expect(folds.size).toBe(2);
});
it("normalizes recency, falls back to creation, and breaks equal/missing times by host-qualified key", () => {
  const a=ref("workspace","same"), b=ref("workspace","same","b"), aa=ref("agent","same"), bb=ref("agent","same","b");
  const groups=[{key:"activity",items:[aa,bb]},{key:rowKey(a),items:[aa]},{key:rowKey(b),items:[bb]},
    {key:"status:Working",items:[aa,bb]},{key:"time:invalid",items:[aa]},{key:"created:2026-12-01T12:00:00Z",items:[aa]},
    {key:"time:2026-12-01T14:00:00+02:00",items:[bb]}];
  const keys=(reverse:boolean)=>workspaceOutline(chatDirectory([{key:"p",items:reverse?[b,a]:[a,b]}],reverse?[...groups].reverse():groups),"all","","Activity",new Map(),new Set()).entries.map(row=>row.key);
  expect(keys(false)).toEqual(["Activity:Working",rowKey(a),rowKey(b)]);
  expect(keys(true)).toEqual(keys(false));
});
it("migrates legacy preferences, preserves a manual order through JSON reload, and retires missing refs", () => {
  const {directory,workspaces} = make(), a=rowKey(workspaces[6]),b=rowKey(workspaces[7]);
  expect(chatPreferences.schema.parse({group:"Activity",avatars:{}}).pinnedOrder).toEqual([]);
  const saved=chatPreferences.schema.parse(JSON.parse(JSON.stringify({group:"Activity",avatars:{},pinnedOrder:[b,"workspace:missing",b,a]})));
  expect(reconcilePinnedOrder(saved.pinnedOrder,[a,b])).toEqual([b,a]);
  expect(workspaceOutline(directory,"all","","Activity",new Map(),new Set(),saved.pinnedOrder).pinnedRoots).toEqual([b,a]);
  expect(reconcilePinnedOrder([b],[a,b,"new-host:ref"])).toEqual([b,a,"new-host:ref"]);
  expect(movePinned([a,b],b,a)).toEqual([b,a]);
  expect(movePinned([a,b],"missing",a)).toEqual([a,b]);
  expect(movePinned([a,b],a,a)).toEqual([a,b]);
});

it("preserves disconnected host slots while retiring missing online and malformed refs", () => {
  const a='workspace:["a","same"]', b='workspace:["b","same"]', offline='workspace:["offline","same"]';
  expect(persistPinnedOrder([a,offline,b,"workspace:bad",'workspace:["a","deleted"]'],[b,a],["offline"]))
    .toEqual([b,offline,a]);
  expect(persistPinnedOrder([a,offline,b],[b,a],[])).toEqual([b,a]);
});
