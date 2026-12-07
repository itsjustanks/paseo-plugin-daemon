import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";

const { project, workspace, chat, dispatched, legacyGroup } = vi.hoisted(() => {
  const ref = (kind: string, id: string) => ({ kind, id, hostId: "host", key: JSON.stringify(["host", id]) });
  return { legacyGroup: vi.fn(), project: ref("project", "p"), workspace: ref("workspace", "root"), chat: ref("agent", "parent"), dispatched: ref("workspace", "child") };
});
vi.mock("@getpaseo/plugin/client", () => ({
  useProjects: () => [{ key: "/app", items: [project] }],
  useWorkspaces: () => [{ key: "project:" + project.key, items: [workspace, dispatched] }, { key: "agent:" + chat.key, items: [dispatched] }],
  useAgents: (query: {groupBy: (a: object) => string[]}) => {
    legacyGroup(query.groupBy({ workspace, hostId: "host", parentAgentId: "older" }));
    return [{ key: "workspace:" + workspace.key, items: [chat] }];
  },
  useProject: () => ({ displayName: "Project" }),
  useWorkspace: (ref: typeof workspace) => ({ name: ref.id }),
  useAgent: () => ({ title: "Chat" }),
}));
vi.mock("react-native", () => ({
  Text: "Text", View: "View", Pressable: "Pressable",
  FlatList: ({ data, renderItem, keyExtractor }: { data: unknown[]; renderItem(args: {item: unknown}): React.ReactNode; keyExtractor(item: unknown): string }) =>
    data.map(item => <React.Fragment key={keyExtractor(item)}>{renderItem({item})}</React.Fragment>),
}));
const { registerNestedSidebar } = await import("../client/nested-sidebar");
it("registers a selectable view, opens chat and workspace refs, and folds the workspace beneath its creator", async () => {
  expect(registerNestedSidebar({})).toBeUndefined();
  const cleanup = vi.fn();
  const addSidebarView = vi.fn(() => cleanup);
  expect(registerNestedSidebar({ addSidebarView })).toBe(cleanup);
  const [view] = vi.mocked(addSidebarView).mock.calls[0] as unknown as [{ Component: React.ComponentType<Record<string, unknown>> }];
  const navigation = { openWorkspace: vi.fn(), openAgent: vi.fn() };
  let ui!: ReactTestRenderer;
  try {
    await act(async () => { ui = create(<view.Component theme={{ colors: {} }} active={{ workspace, agent: chat }} navigation={navigation} />); });
    expect(legacyGroup).toHaveBeenCalledWith(["workspace:" + workspace.key, 'agent:["host","older"]']);
    const pressText = (word: string) => ui.root.findAllByType("Pressable" as never).find(node => node.findAllByType("Text" as never).some(text => text.children.includes(word)))!.props.onPress();
    await act(async () => { pressText("Chat"); pressText("child"); });
    expect(navigation.openAgent).toHaveBeenCalledWith(chat);
    expect(navigation.openWorkspace).toHaveBeenCalledWith(dispatched);
    await act(async () => { ui.root.findByProps({ accessibilityLabel: "Collapse Chat" }).props.onPress(); });
    expect(ui.root.findAll(node => node.type === ("Text" as never) && node.children.includes("child"))).toHaveLength(0);
  } finally {
    await act(async () => ui?.unmount());
  }
});
