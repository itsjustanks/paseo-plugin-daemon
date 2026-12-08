import React from "react";
import {act,create,type ReactTestRenderer} from "react-test-renderer";
import {expect,it,vi} from "vitest";
const f=vi.hoisted(()=>{
  const ref=(kind:string,id:string,hostId="host")=>({kind,id,hostId,key:JSON.stringify([hostId,id])});
  const project=ref("project","p"),root=ref("workspace","root"),child=ref("workspace","child"),chat=ref("agent","main"),sibling=ref("agent","sibling"),worker=ref("agent","worker");
  return {project,root,child,chat,sibling,lookup:vi.fn(),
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
    useProject:f.lookup,useWorkspace:f.lookup,useAgent:f.lookup,
    useSettings:()=>({status:"ready",values:{group:"Workspace",avatars:{}},revision:"1",saving:false}),
  };
});
vi.mock("react-native",()=>({
  Platform:{OS:"ios"},PanResponder:{create:()=>({panHandlers:{}})},Image:"Image",ScrollView:"ScrollView",Text:"Text",View:"View",Pressable:"Pressable",TextInput:"TextInput",
  FlatList:({data,renderItem,keyExtractor,ListEmptyComponent}:any)=>data.length?data.map((item:any)=><React.Fragment key={keyExtractor(item)}>{renderItem({item})}</React.Fragment>):ListEmptyComponent,
}));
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
    // A newly selected workspace opens its real path; clicking a chevron still only folds.
    await act(async()=>ui.update(<ChatList view={{...base,active:{agent:null,workspace:f.child}}} openTree={()=>{}}/>));
    // Existing explicit manual fold stays in force, rather than disappearing on status updates.
    expect(label("Sibling,")).toBeTruthy();
    await act(async()=>press("Expand Lead"));
    expect(label("workspace Empty child,").props.accessibilityState.selected).toBe(true);
    expect(f.lookup).not.toHaveBeenCalled();
  }finally{await act(async()=>ui.unmount());}
});
