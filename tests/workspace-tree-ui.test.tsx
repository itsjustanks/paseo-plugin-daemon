import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ projects: { list: vi.fn() }, workspaces: { list: vi.fn(), ref: vi.fn() }, agents: { list: vi.fn() } }));
vi.mock("../client/ask", () => ({ useOptionalPaseo: () => api }));
vi.mock("react-native", () => ({ TextInput: "TextInput", View: "View", Text: "Text", Pressable: "Pressable", ActivityIndicator: "ActivityIndicator" }));
vi.mock("@getpaseo/plugin/client/react-native", () => ({ Icon: () => null }));
const { WorkspaceTree } = await import("../client/workspace-tree");
const flush = () => new Promise<void>(resolve => setTimeout(resolve, 10));
const page = (entries: unknown[], next?: string) => ({ entries, pageInfo: { hasMore: !!next, nextCursor: next } });

it("opens the selected host's chat and creates one empty child only on explicit press", async () => {
  const child = vi.fn().mockResolvedValue({ id: "child" });
  api.projects.list.mockResolvedValue({ projects: [{ projectId: "p", projectDisplayName: "Project", projectRootPath: "/repo" }] });
  api.workspaces.list.mockResolvedValue(page([{ id: "w", name: "Docs", workspaceDirectory: "/repo", projectId: "p" }]));
  api.agents.list.mockImplementation(async ({ page: { cursor } }) => cursor ? page([{ agent: { id: "a", title: "Review", status: "idle", workspaceId: "w", labels: {}, provider: "codex", model: "example" } }]) : page([], "next"));
  api.workspaces.ref.mockReturnValue({ agents: { create: child } });
  const navigation = { openAgent: vi.fn(), openWorkspace: vi.fn() };
  const theme = { colors: {} } as never;
  const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let renderer!: ReactTestRenderer;
  try {
    await act(async () => { renderer = create(<QueryClientProvider client={query}><WorkspaceTree host={{ id: "test-host" } as never} theme={theme} navigation={navigation} /></QueryClientProvider>); });
    await act(flush);
    const press = (label: string) => renderer.root.findAll(node => node.type as unknown === "Pressable" && node.props.accessibilityLabel === label)[0].props.onPress();
    for (const label of ["Project Project", "Workspace Docs", "Chat Review", "Open chat"]) await act(async () => press(label));
    expect(child).not.toHaveBeenCalled();
    expect(navigation.openAgent).toHaveBeenCalledWith({ serverId: "test-host", agentId: "a" });
    await act(async () => { press("New subthread"); press("New subthread"); await flush(); });
    expect(api.workspaces.ref).toHaveBeenCalledWith("w");
    expect(child).toHaveBeenCalledExactlyOnceWith({ parent: "a", config: { provider: "codex/example" } });
    expect(navigation.openAgent).toHaveBeenCalledWith({ serverId: "test-host", agentId: "child" });
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    query.clear();
  }
});
