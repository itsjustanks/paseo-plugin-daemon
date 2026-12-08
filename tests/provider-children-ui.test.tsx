import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: {OS: "ios"}, ScrollView: "ScrollView", Modal: "Modal", useWindowDimensions: () => ({width:390, height:844}), Pressable: "Pressable", View: "View", Text: "Text" }));
vi.mock("@getpaseo/plugin/client/ui",()=>({Icon:()=>null, ScrollView:"ScrollView",TextInput:"TextInput"}));
vi.mock("@getpaseo/plugin/client/react-native", () => ({ Icon: "Icon" }));
vi.mock("../client/feedback", () => ({Sheet:({children}:any)=><>{children}</>,copyToClipboard: vi.fn(async () => true)}));
import { copyToClipboard } from "../client/feedback";
import { ProviderChildren, providerRows, registerProviderNavigation } from "../client/provider-subagents";

it("shows every provider child and opens the native panel on the owning host", async () => {
  const children = Array.from({ length: 6 }, (_, i) => ({ id: String(i), title: "Worker " + i, parent: i === 5 ? "2" : null, status: "completed", provider:"codex", subtitle:"Supplied subtitle" }));
  const open = vi.fn(), workspaceLayout = vi.fn(() => ({ open })), rpc = vi.fn(async () => ({ children }));
  const client = { rpc, workspaceLayout, paseo: { hosts: { list: async () => ({ self: { serverId: "source" } }) } } };
  const close = registerProviderNavigation(client as never);
  const queryClient = new QueryClient();
  let root: ReactTestRenderer | undefined;
  try {
    await Promise.resolve();
    const openWorkspace = vi.fn(), workspace = { id: "w1", hostId: "source", key: '["source","w1"]', kind: "workspace" };
    await act(async () => {
      root = create(<QueryClientProvider client={queryClient}><ProviderChildren depth={1}
        item={{ ref: { hostId: "source", id: "parent" }, workspace } as never}
        view={{ theme: {colors: {}}, navigation: { openWorkspace } } as never} /></QueryClientProvider>);
    });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    const buttons = root!.root.findAll(node => typeof node.type === "string" && node.props.accessibilityRole === "button");
    expect(buttons.filter(node => node.props.accessibilityLabel.includes(", subagent,"))).toHaveLength(6);
    expect(buttons.find(n=>n.props.accessibilityLabel.includes(", subagent,"))!.props.style({pressed:false})).toMatchObject({flexDirection:"row",alignItems:"center",minHeight:44});
    const toggle = (prefix: string) => root!.root.findAll(node => typeof node.type === "string" && node.props.accessibilityLabel?.startsWith(prefix))[0];
    await act(async () => toggle("Collapse Worker 2").props.onPress());
    expect(toggle("Worker 5,")).toBeUndefined();
    await act(async () => toggle("Expand Worker 2").props.onPress());
    const nested = toggle("Worker 5,");
    await act(async () => nested!.props.onLongPress({nativeEvent:{pageX:30, pageY:80}}));
    expect(toggle("Copy subagent ID")).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
    await act(async () => toggle("Open subagent").props.onPress());
    expect(rpc.mock.calls[0]).toEqual([expect.anything(), { workspaceId: "w1", agentId: "parent", hostId: "source" }]);
    expect(openWorkspace).toHaveBeenCalledWith(workspace);
    expect(workspaceLayout).toHaveBeenCalledWith("w1");
    expect(open).toHaveBeenCalledWith({ panelId: "paseo/subagent", params: { parentAgentId: "parent", subagentId: "5" } });
    await act(async () => toggle("Worker 0,")!.props.onLongPress({nativeEvent:{pageX:30,pageY:80}}));
    await act(async () => toggle("Subagent details")!.props.onPress());
    const text=root!.root.findAllByType("Text" as never).flatMap(node=>node.children).join(" ");
    expect(text).toContain("Provider: codex");expect(text).toContain("Model: Not supplied");expect(text).toContain("Subtitle: Supplied subtitle");
    expect(providerRows(children).find(row => row.child.id === "5")?.depth).toBe(1);
  } finally {
    await act(async () => root?.unmount());
    queryClient.clear();
    close();
  }
});

it("uses semantic names at every nesting level while keeping transport IDs for copy/open/details",async()=>{
  const children=[
    {id:"raw-parent-id",parent:null,title:"raw-parent-id",description:"Plan expenses work",subtitle:null,status:"running",provider:"claude"},
    {id:"raw-child-id",parent:"raw-parent-id",title:"Explore",description:"Check tax rules",subtitle:"Explore · Opus 5.5",status:"completed",provider:"claude"},
  ];
  const open=vi.fn(),workspaceLayout=vi.fn(()=>({open})),rpc=vi.fn(async()=>({children}));
  const cleanup=registerProviderNavigation({rpc,workspaceLayout,paseo:{hosts:{list:async()=>({self:{serverId:"naming-host"}})}}} as never);
  const queryClient=new QueryClient();let ui!:ReactTestRenderer;
  try {
    await Promise.resolve();
    await act(async()=>{ui=create(<QueryClientProvider client={queryClient}><ProviderChildren depth={1} item={{ref:{hostId:"naming-host",id:"native-parent"},workspace:{id:"work"}} as never} view={{theme:{colors:{}},navigation:{openWorkspace:vi.fn()}} as never}/></QueryClientProvider>);});
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
    const find=(prefix:string)=>ui.root.findAll(node=>typeof node.type === "string" && node.props.accessibilityLabel?.startsWith(prefix))[0];
    expect(find("Plan expenses work, subagent,")).toBeTruthy();expect(find("Check tax rules, subagent,")).toBeTruthy();
    const texts=()=>ui.root.findAllByType("Text" as never).flatMap(node=>node.children);
    expect(texts()).not.toContain("raw-parent-id");expect(texts()).not.toContain("raw-child-id");
    expect(ui.root.findByProps({children:"Check tax rules"}).props.numberOfLines).toBe(1);
    await act(async()=>find("Collapse Plan expenses work subagents").props.onPress());
    expect(find("Check tax rules, subagent,")).toBeUndefined();
    await act(async()=>find("Expand Plan expenses work subagents").props.onPress());
    await act(async()=>find("Check tax rules, subagent,").props.onPress());
    expect(open).toHaveBeenCalledWith({panelId:"paseo/subagent",params:{parentAgentId:"native-parent",subagentId:"raw-child-id"}});
    await act(async()=>find("Actions for subagent Check tax rules").props.onPress());
    await act(async()=>find("Copy subagent ID").props.onPress());expect(copyToClipboard).toHaveBeenLastCalledWith("raw-child-id");
    await act(async()=>find("Actions for subagent Check tax rules").props.onPress());
    await act(async()=>find("Copy subagent details").props.onPress());
    expect(copyToClipboard).toHaveBeenLastCalledWith(expect.stringContaining("Description: Check tax rules"));
    await act(async()=>find("Actions for subagent Check tax rules").props.onPress());
    await act(async()=>find("Subagent details").props.onPress());
    expect(texts()).toContain("Subagent ID: raw-child-id");expect(texts()).toContain("Provider title: Explore");
  } finally {await act(async()=>ui?.unmount());queryClient.clear();cleanup();}
});
