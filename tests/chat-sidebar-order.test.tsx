import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
const state=vi.hoisted(()=>{
  const ref=(kind:string,id:string,hostId="a")=>({kind,id,hostId,key:JSON.stringify([hostId,id])});
  const workspaces=["Alpha","Beta"].map((name,i)=>({ref:ref("workspace","same",i?"b":"a"),project:ref("project","p",i?"b":"a"),name,title:name,pinnedAt:"2026-12-01",background:false,archivingAt:null}));
  return {workspaces,values:{group:"Activity",avatars:{preserve:"🙂"},pinnedOrder:["workspace:missing"]} as any,save:vi.fn(),reject:false};
});
vi.mock("@getpaseo/plugin/client",()=>({
  useHosts:()=>[{serverId:"a",status:"online"},{serverId:"b",status:"online"}],
  useSettings:()=>({status:"ready",values:state.values,revision:"r1",saving:false,save:state.save}),
  useAgents:()=>[],useWorkspaces:(query:any)=>{
    const result=new Map<string,any>();
    for(const w of state.workspaces) for(const value of query.groupBy(w)) {
      const desc=typeof value === "string" ? {key:value} : value;
      const group=result.get(desc.key)??{...desc,items:[]};group.items.push(w.ref);result.set(desc.key,group);
    }
    return [...result.values()];
  },
}));
vi.mock("react-native",()=>({Platform:{OS:"web"},PanResponder:{create:()=>({panHandlers:{}})},View:"View",Text:"Text",Pressable:"Pressable",TextInput:"TextInput",ScrollView:"ScrollView",
  FlatList:({data,renderItem}:any)=>data.map((item:any)=><React.Fragment key={item.key}>{renderItem({item})}</React.Fragment>),
}));
vi.mock("@getpaseo/plugin/client/react-native",()=>({Icon:()=>null}));
vi.mock("../client/chat-row",()=>({ChatRow:({row}:any)=><span data-row={row.key}>{row.item.title}</span>}));
vi.mock("../client/chat-grouping",()=>({ChatGroupingSheet:()=>null}));
import { ChatList } from "../client/chat-sidebar";
const view={theme:{colors:{}},active:{agent:null,workspace:null},navigation:{openAgent:vi.fn(),openWorkspace:vi.fn()}} as any;
it("keeps normal rows compact, separates fold/edit actions, saves order by revision and restores it on reload",async()=>{
  state.save.mockImplementation(async(values:any,revision:string)=>{expect(revision).toBe("r1");if(state.reject)return false;state.values=JSON.parse(JSON.stringify(values));return true;});
  let ui!:ReactTestRenderer;
  const mount=async()=>{await act(async()=>{ui=create(<ChatList view={view} openTree={()=>{}} />);});};
  const press=async(label:string)=>act(async()=>{ui.root.findByProps({accessibilityLabel:label}).props.onPress();});
  await mount();
  expect(ui.root.findAllByProps({accessibilityLabel:"Move pinned down: Alpha"})).toHaveLength(0);
  await press("Group Pinned"); // fold first; edit explicitly reveals the group
  expect(ui.root.findAllByType("span")).toHaveLength(0);
  await press("Reorder pinned");
  expect(ui.root.findAllByType("span")).toHaveLength(2);
  expect(ui.root.findByProps({accessibilityLabel:"Move pinned up: Alpha"}).props.disabled).toBe(true);
  await press("Move pinned down: Alpha");
  expect(state.values.pinnedOrder).toEqual(['workspace:["b","same"]','workspace:["a","same"]']);
  expect(state.values.avatars).toEqual({preserve:"🙂"});
  expect(state.values.group).toBe("Activity");
  await press("Finish reordering pinned");
  expect(ui.root.findAllByProps({accessibilityLabel:"Move pinned down: Alpha"})).toHaveLength(0);
  await act(async()=>ui.unmount());await mount();
  expect(ui.root.findAllByType("span").map(node=>node.children[0])).toEqual(["Beta","Alpha"]);
  await press("Reorder pinned");await press("Pinned");
  expect(ui.root.findByProps({accessibilityLabel:"Move pinned down: Beta"}).props.disabled).toBe(false);
  const search=ui.root.findByType("TextInput" as never);
  await act(async()=>search.props.onChangeText("Beta"));
  expect(ui.root.findByProps({accessibilityLabel:"Move pinned down: Beta"}).props.disabled).toBe(true);
  await act(async()=>search.props.onChangeText(""));
  state.reject=true;await press("Move pinned down: Beta");
  expect(ui.root.findAllByProps({accessibilityRole:"alert"})).toHaveLength(1);
  expect(state.values.pinnedOrder[0]).toBe('workspace:["b","same"]');
  await act(async()=>ui.unmount());
});
