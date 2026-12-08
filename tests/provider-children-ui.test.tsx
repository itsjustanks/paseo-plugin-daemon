import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Pressable: "Pressable", View: "View", Text: "Text" }));
import { ProviderChildren, providerRows, registerProviderNavigation } from "../client/provider-subagents";

it("shows every provider child and opens the native panel on the owning host", async () => {
  const children = Array.from({ length: 6 }, (_, i) => ({ id: String(i), title: "Worker " + i, parent: i === 5 ? "2" : null, status: "completed" }));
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
    expect(buttons).toHaveLength(6);
    const nested = buttons.find(node => node.props.accessibilityLabel.startsWith("Worker 5,"));
    await act(async () => nested!.props.onPress());
    expect(rpc.mock.calls[0]).toEqual([expect.anything(), { workspaceId: "w1", agentId: "parent", hostId: "source" }]);
    expect(openWorkspace).toHaveBeenCalledWith(workspace);
    expect(workspaceLayout).toHaveBeenCalledWith("w1");
    expect(open).toHaveBeenCalledWith({ panelId: "paseo/subagent", params: { parentAgentId: "parent", subagentId: "5" } });
    expect(providerRows(children).find(row => row.child.id === "5")?.depth).toBe(1);
  } finally {
    await act(async () => root?.unmount());
    queryClient.clear();
    close();
  }
});
