import React from "react";
import {act,create,type ReactTestRenderer} from "react-test-renderer";
import {expect,it,vi} from "vitest";
const f=vi.hoisted(()=>{
  const ref=(kind:string,id:string,hostId="host")=>({kind,id,hostId,key:JSON.stringify([hostId,id])});
  const project=ref("project","p"),root=ref("workspace","root"),child=ref("workspace","child"),chat=ref("agent","main"),sibling=ref("agent","sibling"),worker=ref("agent","worker");
  return {project,root,child,chat,sibling,lookup:vi.fn(),group:"Workspace",list:vi.fn(),
    projects:[{ref:project,displayName:"Project",rootPath:"/project"}],
    workspaces:[{ref:root,project,name:"Root"},{ref:child,project,name:"Empty child",background:true,parentWorkspace:root,parentAgent:chat}],
    agents:[{ref:chat,hostId:"host",workspace:root,title:"Lead",provider:"codex",createdAt:"2026-01-01"},{ref:sibling,hostId:"host",workspace:root,title:"Sibling",provider:"codex",createdAt:"2026-01-02"},
      {ref:worker,hostId:"host",workspace:root,title:"Linked worker",provider:"codex",background:true,parentAgent:chat},
      {ref:ref("agent","internal"),hostId:"host",workspace:root,title:"Internal job",provider:"codex",background:true}],
  };
});
vi.mock("@getpaseo/plugin/client",()=>{
  const group=(rows:any[],query:any)=>{
    const result=new Map<string,any>();
    for(const row of rows.filter(r=>!query.where||query.where(r))) for(const value of query.groupBy(row)){
      const descriptor=typeof value==="string"?{key:value}:value;
      const group=result.get(descriptor.key)??{...descriptor,items:[]};group.items.push(row.ref);result.set(descriptor.key,group);
    }
    return [...result.values()];
  };
  return {useProjects:(q:any)=>group(f.projects,q),useWorkspaces:(q:any)=>group(f.workspaces,q),useAgents:(q:any)=>group(f.agents,q),
    useHosts:()=>[{serverId:"host",status:"online"}],useProject:f.lookup,useWorkspace:f.lookup,useAgent:f.lookup,
    useSettings:()=>({status:"ready",values:{group:f.group,avatars:{}},revision:"1",saving:false}),
  };
});
vi.mock("react-native",()=>({
  Platform:{OS:"ios"},PanResponder:{create:()=>({panHandlers:{}})},Image:"Image",ScrollView:"ScrollView",Text:"Text",View:"View",Pressable:"Pressable",TextInput:"TextInput",
  FlatList:(props:any)=>{f.list(props); const {data,renderItem,keyExtractor,ListEmptyComponent}=props;return data.length?data.map((item:any)=><React.Fragment key={keyExtractor(item)}>{renderItem({item})}</React.Fragment>):ListEmptyComponent;},
}));
vi.mock("@getpaseo/plugin/client/ui",()=>({Icon:()=>null, ScrollView:"ScrollView",TextInput:"TextInput"}));
vi.mock("@getpaseo/plugin/client/react-native",()=>({Icon:()=>null}));
vi.mock("../client/chat-sidebar-actions",()=>({applyChatAction:vi.fn(),unreadField:"test.unread"}));
import {ChatList} from "../client/chat-sidebar";
it("indexes public parent refs once, preserves sibling navigation, selects empty results and never looks up folded rows",async()=>{
  const navigation={openAgent:vi.fn(),openWorkspace:vi.fn()},base={theme:{colors:{}},active:{agent:null,workspace:null},navigation} as any;
  let ui!:ReactTestRenderer;
  const press=(label:string)=>ui.root.findByProps({accessibilityLabel:label}).props.onPress();
  const label=(prefix:string)=>ui.root.findAllByType("Pressable" as never).find(n=>n.props.accessibilityLabel?.startsWith(prefix))!;
  const search=(value:string)=>ui.root.findByProps({accessibilityLabel:"Search chats"}).props.onChangeText(value);
  try{
    await act(async()=>{ui=create(<ChatList view={base} openTree={()=>{}}/>);});
    expect(label("workspace Empty child,")).toBeUndefined();
    await act(async()=>press("Expand workspace Root"));
    await act(async()=>press("Expand Lead"));
    expect(label("Linked worker, Subagent")).toBeTruthy();
    expect(label("Internal job,")).toBeUndefined();
    expect(label("workspace Empty child,")).toBeTruthy();
    await act(async()=>label("workspace Empty child,").props.onPress());
    expect(navigation.openWorkspace).toHaveBeenLastCalledWith(f.child);
    await act(async()=>label("Sibling,").props.onPress());expect(navigation.openAgent).toHaveBeenLastCalledWith(f.sibling);
    await act(async()=>press("Collapse Lead"));
    expect(label("workspace Empty child,")).toBeUndefined();expect(label("Sibling,")).toBeTruthy();
    await act(async()=>search("empty"));
    expect(label("workspace Empty child,")).toBeTruthy();
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Search chats"}).props.onSubmitEditing());
    expect(navigation.openWorkspace).toHaveBeenLastCalledWith(f.child);
    await act(async()=>press("Clear search"));expect(label("workspace Empty child,")).toBeUndefined();
    // Selecting a descendant keeps the existing disclosure choices.
    await act(async()=>ui.update(<ChatList view={{...base,active:{agent:null,workspace:f.child}}} openTree={()=>{}}/>));
    // Existing explicit manual fold stays in force, rather than disappearing on status updates.
    expect(label("Sibling,")).toBeTruthy();
    await act(async()=>press("Expand Lead"));
    expect(label("workspace Empty child,").props.accessibilityState.selected).toBe(true);
    expect(f.lookup).not.toHaveBeenCalled();
  }finally{await act(async()=>ui.unmount());}
});

it("offers only four filters, uses actual sticky indices and opens a real workspace without creating parentage",async()=>{
  const navigation={openAgent:vi.fn(),openWorkspace:vi.fn(),openProject:vi.fn()};
  const base={theme:{colors:{}},active:{agent:null,workspace:null},navigation} as any;
  let ui!:ReactTestRenderer;
  f.group="Activity";
  try {
    await act(async()=>{ui=create(<ChatList view={base} openTree={()=>{}}/>);});
    const controls=()=>ui.root.findAllByType("Pressable" as never);
    expect(controls().filter(n=>n.props.accessibilityRole==="tab").map(n=>n.props.accessibilityLabel)).toEqual(["All","Attention","Pinned","Unread"]);
    expect(controls().some(n=>["New chat","Browse workspace tree"].includes(n.props.accessibilityLabel))).toBe(false);
    const labels=controls().map(n=>n.props.accessibilityLabel);
    const titleIndex=labels.findIndex(label=>label?.startsWith("workspace Root,"));
    expect(titleIndex).toBeGreaterThanOrEqual(0);
    expect(labels.slice(titleIndex+1,titleIndex+3)).toEqual(["Expand workspace Root","Actions for workspace Root"]);
    const list=f.list.mock.lastCall![0];
    expect(list.stickyHeaderIndices).toEqual(list.data.flatMap((row:any,i:number)=>row.kind==="section"?[i]:[]));
    expect(list.stickyHeaderIndices).toEqual([0]);
    const press=(label:string)=>ui.root.findByProps({accessibilityLabel:label}).props.onPress();
    await act(async()=>press("Choose workspace"));
    expect(navigation.openProject).not.toHaveBeenCalled();
    await act(async()=>press("Open workspace Empty child, p, host"));
    expect(navigation.openWorkspace).toHaveBeenLastCalledWith(f.child);
    await act(async()=>ui.update(<ChatList view={{...base,active:{agent:f.chat,workspace:null}}} openTree={()=>{}}/>));
    await act(async()=>press("Open selected workspace"));
    expect(navigation.openWorkspace).toHaveBeenLastCalledWith(f.root);
    expect(navigation.openProject).not.toHaveBeenCalled();
    expect(controls().some(n=>n.props.accessibilityLabel?.startsWith("Lead, Primary chat"))).toBe(false);
    await act(async()=>press("Expand workspace Root"));
    const title=ui.root.findAllByType("Text" as never).find(n=>n.children.includes("Lead"))!;
    expect(title.props.numberOfLines).toBe(1);expect(title.props.ellipsizeMode).toBe("tail");
    expect(controls().some(n=>n.props.accessibilityLabel?.startsWith("Lead, Primary chat"))).toBe(true);
    await act(async()=>press("Group Idle"));
    expect(controls().some(n=>n.props.accessibilityLabel?.startsWith("workspace Root,"))).toBe(false);
    await act(async()=>press("Group Idle"));
    expect(controls().some(n=>n.props.accessibilityLabel?.startsWith("workspace Root,"))).toBe(true);
  } finally {f.group="Workspace";await act(async()=>ui.unmount());}
});
