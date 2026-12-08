import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: {OS: "ios"}, ScrollView: "ScrollView", Modal: "Modal", useWindowDimensions: () => ({width:390, height:844}), Pressable: "Pressable", View: "View", Text: "Text" }));
vi.mock("@getpaseo/plugin/client/ui",()=>({Icon:()=>null, ScrollView:"ScrollView",TextInput:"TextInput"}));
vi.mock("@getpaseo/plugin/client/react-native", () => ({ Icon: "Icon" }));
vi.mock("../client/feedback", () => ({Sheet:({children}:any)=><>{children}</>,copyToClipboard: vi.fn(async () => true)}));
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
