import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
const state=vi.hoisted(()=>{
  const ref=(kind:string,id:string,hostId="a")=>({kind,id,hostId,key:JSON.stringify([hostId,id])});
  const workspaces=["Alpha","Beta"].map((name,i)=>({ref:ref("workspace","same",i?"b":"a"),project:ref("project","p",i?"b":"a"),name,title:name,pinnedAt:"2026-12-01",background:false,archivingAt:null}));
  return {workspaces,values:{group:"Activity",avatars:{preserve:"🙂"},pinnedOrder:["workspace:missing"]} as any,save:vi.fn(),reject:false,status:"ready",agents:[] as any[]};
});
vi.mock("@getpaseo/plugin/client",()=>({
  useProjects:()=>[],
  useHosts:()=>[{serverId:"a",status:"online"},{serverId:"b",status:"online"}],
  useSettings:(definition:any)=>({status:state.status,values:definition.id === "chats-sidebar-folders" ? {folders:[{id:"alpha",name:"Alpha only",workspaces:[state.workspaces[0]?.ref.key]}]} : state.values,revision:"r1",saving:false,save:state.save}),
  useAgents:(query:any)=>{
    const groups=new Map<string,any>();
    for(const agent of state.agents)for(const value of query.groupBy(agent)){
      const desc=typeof value === "string" ? {key:value} : value;
      const group=groups.get(desc.key)??{...desc,items:[]};group.items.push(agent.ref);groups.set(desc.key,group);
    }
    return [...groups.values()];
  },useWorkspaces:(query:any)=>{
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
vi.mock("../client/chat-grouping",()=>({ChatGroupingSheet:({newFolder}:any)=>React.createElement("button",{accessibilityLabel:"New folder",onPress:newFolder} as any) }));
vi.mock("../client/chat-folders",async importOriginal=>({
  ...await importOriginal<typeof import("../client/chat-folders")>(),
  ChatFolderSheet:({show,close}:any)=><button aria-label="Choose Alpha folder" onClick={()=>{show("alpha");close();}} />,
}));
import { registerNestedSidebar } from "../client/nested-sidebar";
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
  await act(async()=>ui.root.findByProps({accessibilityLabel:"Show chat search"}).props.onPress());
  const search=ui.root.findByType("TextInput" as never);
  await act(async()=>search.props.onChangeText("Beta"));
  expect(ui.root.findByProps({accessibilityLabel:"Move pinned down: Beta"}).props.disabled).toBe(true);
  await act(async()=>search.props.onChangeText(""));
  state.reject=true;await press("Move pinned down: Beta");
  expect(ui.root.findAllByProps({accessibilityRole:"alert"})).toHaveLength(1);
  expect(state.values.pinnedOrder[0]).toBe('workspace:["b","same"]');
  await act(async()=>ui.unmount());
});


it("keeps the full Chats view available through loading, searches, pills and folder filtering",async()=>{
  const original=state.workspaces;
  state.status="loading";state.reject=false;
  state.values={group:"Activity",avatars:{},pinnedOrder:[]};
  let ui!:ReactTestRenderer;
  const register = vi.fn();
  registerNestedSidebar({addSidebarView:register});
  const Sidebar = register.mock.calls[0][0].Component;
  const render=()=> <Sidebar {...view} layout={{compact:true}}/>;
  const check=()=>{
    expect(ui.root.findAllByProps({testID:"assistant-dock"})).toHaveLength(0);
    expect(ui.root.findAllByType(ChatList)).toHaveLength(1);
  };
  const rows=()=>ui.root.findAllByType("span").map(node=>node.children[0]);
  const press=async(label:string)=>act(async()=>ui.root.findByProps({accessibilityLabel:label}).props.onPress());
  try {
    await act(async()=>{ui=create(render());});check();
    expect(rows()).toEqual([]); // A cold preference load must not paint a temporary Activity ordering.
    expect(ui.root.findAll(node=>node.props.accessibilityRole === "tab").map(node=>node.props.accessibilityLabel)).toEqual(["All","Pinned","Attention","Unread","Working now","Failed today"]);
    const strip=ui.root.findByProps({testID:"chat-folder-strip"});
    expect(strip.props.horizontal).toBe(true);
    expect(strip.findAllByProps({accessibilityLabel:"New folder"})).toHaveLength(0);
    expect(strip.findAllByProps({accessibilityLabel:"Chat settings"})).toHaveLength(0);
    state.status="ready";await act(async()=>ui.update(render()));check();
    expect(ui.root.findAllByProps({accessibilityLabel:"Alpha only"})).toHaveLength(1);
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Working now"}).props.onKeyDown({key:" ",preventDefault:vi.fn()}));
    check();expect(rows()).toEqual([]);
    expect(ui.root.findByProps({accessibilityLabel:"Working now"}).props["aria-selected"]).toBe(true);
    await press("Failed today");check();expect(rows()).toEqual([]);
    await press("All");
    expect(rows()).toEqual(["Alpha","Beta"]);
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Show chat search"}).props.onPress());
    await act(async()=>ui.root.findByType("TextInput" as never).props.onChangeText("Beta"));
    check();expect(rows()).toEqual(["Beta"]);
    await act(async()=>ui.root.findByType("TextInput" as never).props.onChangeText("missing"));
    check();expect(rows()).toEqual([]);
    await press("Close search");await press("Attention");check();expect(rows()).toEqual([]);
    await press("Unread");check();expect(rows()).toEqual([]);
    await press("Pinned");check();expect(rows()).toEqual(["Alpha","Beta"]);
    await press("All");await press("Chat settings");await press("New folder");
    await act(async()=>ui.root.findByProps({"aria-label":"Choose Alpha folder"}).props.onClick());
    check();expect(rows()).toEqual(["Alpha"]);
    await press("Clear folder filter");expect(rows()).toEqual(["Alpha","Beta"]);
    state.workspaces=[];await act(async()=>ui.update(render()));check();expect(rows()).toEqual([]);
  } finally {state.workspaces=original;state.status="ready";await act(async()=>ui.unmount());}
});

it("includes a genuine failure received after the sidebar mounted without waiting for midnight",async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date(2026,11,8,12));state.status="ready";state.agents=[];
  let ui!:ReactTestRenderer;const render=()=> <ChatList view={view} openTree={()=>{}}/>;
  try{
    await act(async()=>{ui=create(render());});
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Failed today"}).props.onPress());
    expect(ui.root.findAllByType("span")).toHaveLength(0);
    vi.setSystemTime(new Date(2026,11,8,12,1));
    state.agents=[{ref:{kind:"agent",id:"failure",hostId:"a",key:'["a","failure"]'},workspace:state.workspaces[0].ref,status:"error",title:"Failed build",lastActivityAt:new Date().toISOString()}];
    await act(async()=>ui.update(render()));
    expect(ui.root.findAllByType("span").map(node=>node.children[0])).toEqual(["Alpha"]);
  }finally{state.agents=[];await act(async()=>ui.unmount());vi.useRealTimers();}
});

it("keeps read-time initialization and acknowledgment from moving workspace groups", async () => {
  const original = state.workspaces, priorValues = state.values;
  state.workspaces = original.map(workspace => ({ ...workspace, pinnedAt: "" }));
  state.status = "ready";
  state.values = {group:"Activity", avatars:{}, pinnedOrder:[]};
  const agents = state.workspaces.map((ws,i) => ({
    ref: {kind:"agent",id:"chat",key:JSON.stringify([ws.ref.hostId,"chat"]),hostId:ws.ref.hostId},
    hostId:ws.ref.hostId, workspace:ws.ref, title:ws.name, provider:"codex", status:"idle",
    attentionReason:"finished", lastActivityAt:`2026-12-0${i+1}T12:00:00Z`,
  }));
  state.agents = agents;
  let ui!: ReactTestRenderer;
  const render = () => <ChatList view={{...view,active:{agent:agents[0].ref,workspace:original[0].ref}}} openTree={()=>{}}/>;
  const labels = () => ui.root.findAllByType("span").map(node => node.children[0]);
  const group = (name:string) => ui.root.findAllByProps({accessibilityLabel:"Group "+name}).length > 0;
  const refresh = async (change:Record<string,unknown>) => {
    state.agents = [{...state.agents[0],...change},agents[1]];
    await act(async()=>ui.update(render()));
  };
  try {
    await act(async()=>{ui=create(render());});
    expect(labels()).toEqual(["Beta","Alpha"]);
    await refresh({status:"initializing",attentionReason:null,lastActivityAt:"2026-12-08T12:00:00Z"});
    expect(group("Done")).toBe(true);
    expect(group("Working")).toBe(false);
    expect(group("Idle")).toBe(false);
    expect(labels()).toEqual(["Beta","Alpha"]);
    await refresh({status:"idle"});
    expect(labels()).toEqual(["Beta","Alpha"]);
    await refresh({status:"running"});
    expect(group("Working")).toBe(true);
    await refresh({status:"idle",attentionReason:"permission"});
    expect(group("Attention")).toBe(true);
    await refresh({attentionReason:null,backgroundWork:{count:1}});
    expect(group("Working")).toBe(true);
    await refresh({backgroundWork:{count:0},attentionReason:"finished"});
    expect(labels()).toEqual(["Alpha","Beta"]);
    state.values.group="Project";
    await refresh({});
    state.status="loading";
    await refresh({});
    expect(group("Done")).toBe(false);
    state.status="ready";state.values.group="Activity";
    await refresh({});
    expect(group("Done")).toBe(true);
  } finally {
    state.workspaces=original; state.values=priorValues; state.agents=[]; state.status="ready";
    if(ui) await act(async()=>ui.unmount());
  }
});

it.each(["workspace", "agent"])("bridges a brief gap with a selected %s and clears a genuinely empty list", async selection => {
  const original = state.workspaces;
  state.status = "ready";
  const workspace = original[0].ref;
  const agent = {kind:"agent",id:"chat",hostId:workspace.hostId,key:JSON.stringify([workspace.hostId,"chat"])};
  state.agents = [{ref:agent,workspace,hostId:workspace.hostId,title:"Alpha chat",status:"idle"}];
  const selectedView = {...view, active:selection === "workspace" ? {workspace,agent:null} : {workspace:null,agent}};
  let ui!:ReactTestRenderer;
  const render = () => <ChatList view={selectedView} openTree={()=>{}}/>;
  const titles = () => ui.root.findAllByType("span").map(node=>node.children[0]);
  vi.useFakeTimers();
  try {
    await act(async()=>{ui=create(render());});
    const before = titles();
    expect(before).toHaveLength(2);
    state.workspaces=[];
    await act(async()=>ui.update(render()));
    expect(titles()).toEqual(before);
    await act(async()=>{vi.advanceTimersByTime(150);});
    state.workspaces=original;
    await act(async()=>ui.update(render()));
    await act(async()=>{vi.advanceTimersByTime(350);});
    expect(titles()).toEqual(before);
    state.workspaces=[];
    await act(async()=>ui.update(render()));
    await act(async()=>{vi.advanceTimersByTime(350);});
    expect(titles()).toEqual([]);
  } finally {
    if(ui) await act(async()=>ui.unmount());
    state.workspaces=original; state.agents=[];
    vi.useRealTimers();
  }
});

it("only offers the compact reorder action for a complete list with multiple pins", async () => {
  const original = state.workspaces;
  const previous = state.values;
  state.values = {...previous, group:"Activity"};
  state.status = "ready";
  let ui!: ReactTestRenderer;
  const render = () => <ChatList view={view} openTree={()=>{}} />;
  const button = () => ui.root.findAll(node =>
    typeof node.type === "string" && node.props.accessibilityLabel === "Reorder pinned");
  try {
    state.workspaces = original.slice(0,1);
    await act(async()=>{ui=create(render());});
    expect(button()).toHaveLength(0);
    state.workspaces = original;
    await act(async()=>ui.update(render()));
    expect(button()).toHaveLength(1);
    expect(button()[0].props.style({pressed:false})).toMatchObject({width:44,minHeight:44});
    expect(button()[0].findAllByType("Text" as never)).toHaveLength(0);
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Show chat search"}).props.onPress());
  const search=ui.root.findByType("TextInput" as never);
    await act(async()=>search.props.onChangeText("Alpha"));
    expect(button()).toHaveLength(0);
  } finally {
    state.workspaces=original;state.values=previous;
    if(ui) await act(async()=>ui.unmount());
  }
});

it("collapses search initially, preserves query and filters across updates, and Escape clears and restores focus",async()=>{
 let ui!:ReactTestRenderer;const focusInput=vi.fn(),focusToggle=vi.fn();
 const render=()=> <ChatList view={{...view,layout:{compact:true}} as any} openTree={()=>{}}/>;
 const press=async(label:string)=>act(async()=>ui.root.findByProps({accessibilityLabel:label}).props.onPress());
 try {
  await act(async()=>{ui=create(render(),{createNodeMock:(e:any)=>e.props.accessibilityLabel==="Search chats"?{focus:focusInput}:e.props.accessibilityLabel==="Show chat search"?{focus:focusToggle}:null});});
  expect(ui.root.findAllByProps({accessibilityLabel:"Search chats"})).toHaveLength(0);
  const toolbar=ui.root.findByProps({testID:"chat-filter-toolbar"});
  expect(toolbar.findAllByProps({accessibilityLabel:"New folder"})).toHaveLength(0);
  await act(async()=>ui.root.findByProps({accessibilityLabel:"Show chat search"}).props.onKeyDown({key:" ",preventDefault:vi.fn()}));
  await act(async()=>{await new Promise(r=>setTimeout(r,5));});expect(focusInput).toHaveBeenCalled();
  await act(async()=>ui.root.findByProps({accessibilityLabel:"Search chats"}).props.onChangeText("Beta"));
  await press("Pinned");await act(async()=>ui.update(render()));
  expect(ui.root.findByProps({accessibilityLabel:"Search chats"}).props.value).toBe("Beta");
  expect(ui.root.findByProps({accessibilityLabel:"Hide chat search"}).props.accessibilityState.expanded).toBe(true);
  await act(async()=>ui.root.findByProps({accessibilityLabel:"Search chats"}).props.onKeyPress({nativeEvent:{key:"Escape"}}));
  await act(async()=>{await new Promise(r=>setTimeout(r,5));});
  expect(focusToggle).toHaveBeenCalled();expect(ui.root.findAllByProps({accessibilityLabel:"Search chats"})).toHaveLength(0);
  await press("Show chat search");expect(ui.root.findByProps({accessibilityLabel:"Search chats"}).props.value).toBe("");
  await press("Close search");expect(ui.root.findAllByProps({accessibilityLabel:"Search chats"})).toHaveLength(0);
 }finally{await act(async()=>ui.unmount());}
});
