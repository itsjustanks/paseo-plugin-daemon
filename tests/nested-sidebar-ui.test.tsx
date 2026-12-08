import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const ref = (kind: string, id: string, hostId = "host") => ({ kind, id, hostId, key: JSON.stringify([hostId, id]) });
  const project = ref("project", "p"), workspace = ref("workspace", "root"), chat = ref("agent", "parent"), dispatched = ref("workspace", "child");
  return { project, workspace, chat, dispatched, legacyGrouping: vi.fn(), readWorkspace: vi.fn(), readAgent: vi.fn(),
    projects: [{ ref: project, rootPath: "/app", displayName: "Project" }],
    workspaces: [{ ref: workspace, project, projectDisplayName: "Project", name: "root", title: null, directory: "/app", background: false, archivingAt: null }, { ref: dispatched, project, projectDisplayName: "Project", parentAgent: chat, name: "child", title: "Release workspace", directory: "/app/job", background: false, archivingAt: null }],
    agents: [{ ref: chat, workspace, title: "Chat", provider: "codex", hostId: "host", background: false }],
  };
});
vi.mock("@getpaseo/plugin/client", () => {
  // Stock public Query.groupBy semantics, including descriptors, multiple groups and title updates.
  const groups = (items: any[], query: any) => {
    const result = new Map<string, { key: string; title: string | null; items: object[] }>();
    for (const item of items.filter(item => !query.where || query.where(item))) {
      const grouping = query.groupBy(item);
      for (const value of Array.isArray(grouping) ? grouping : [grouping]) {
        const descriptor = typeof value === "string" ? { key: value } : value;
        const group: { key: string; title: string | null; items: object[] } = result.get(descriptor.key) ?? { key: descriptor.key, title: descriptor.title ?? null, items: [] };
        group.items.push(item.ref); result.set(group.key, group);
      }
    }
    return [...result.values()];
  };
  return {
    useHosts: () => [{serverId:"host",status:"online"}],
    useSettings: () => ({ status: "ready", values: {group:"Recent", avatars:{}}, save:vi.fn() }),
    getPaseoClient: vi.fn(),
    useProjects: (query: any) => groups(fixture.projects, query),
    useWorkspaces: (query: any) => groups(fixture.workspaces, query),
    useAgents: (query: any) => { fixture.legacyGrouping(query.groupBy({ ref: fixture.chat, workspace: fixture.workspace, hostId: "host", parentAgentId: "older", title: "Chat", provider: "codex" })); return groups(fixture.agents, query); },
    useProject: () => fixture.projects[0],
    useWorkspace: (ref: any) => { fixture.readWorkspace(ref); return fixture.workspaces.find(w => w.ref.id === ref.id); },
    useAgent: (ref: any) => { fixture.readAgent(ref); return fixture.agents.find(a => a.ref.id === ref.id); },
  };
});
vi.mock("react-native", () => ({
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }),
  Platform: { OS: "ios" },
  PanResponder: {create: () => ({panHandlers:{}})}, Image: "Image", ScrollView: "ScrollView", Text: "Text", View: "View", Pressable: "Pressable", TextInput: "TextInput",
  FlatList: ({ data, renderItem, keyExtractor, ListEmptyComponent }: any) => data.length ? data.map((item: any) => <React.Fragment key={keyExtractor(item)}>{renderItem({item})}</React.Fragment>) : ListEmptyComponent,
}));
vi.mock("@getpaseo/plugin/client/react-native", () => ({ Icon: () => null, Modal: undefined }));
const { registerNestedSidebar } = await import("../client/nested-sidebar");
it("starts compact, searches folded names without hidden row lookups, and preserves browsing and refs", async () => {
  expect(registerNestedSidebar({})).toBeUndefined();
  const cleanup = vi.fn(), addSidebarView = vi.fn(() => cleanup);
  expect(registerNestedSidebar({ addSidebarView }, Promise.resolve(() => <aside>Assistant</aside>))).toBe(cleanup);
  const [view] = addSidebarView.mock.calls[0] as unknown as [{ Component: React.ComponentType<any> }];
  const navigation = { openWorkspace: vi.fn(), openAgent: vi.fn() };
  const props = { layout: {}, theme: { colors: {border:"#394352",surface0:"#11151b"} }, active: { workspace: null, agent: null }, navigation };
  let ui!: ReactTestRenderer;
  const texts = () => ui.root.findAllByType("Text" as never).flatMap(node => node.children).join(" ");
  const press = (label: string) => ui.root.findByProps({ accessibilityLabel: label }).props.onPress();
  const search = (text: string) => ui.root.findByType("TextInput" as never).props.onChangeText(text);
  try {
    fixture.readWorkspace.mockClear(); fixture.readAgent.mockClear();
    await act(async () => { ui = create(<view.Component {...props} />); });
    fixture.readWorkspace.mockClear(); fixture.readAgent.mockClear();
    const assistant = ui.root.findByType("aside");
    const dock = ui.root.findByProps({testID:"assistant-dock"});
    expect(dock.props.style).toMatchObject({flexShrink:0,alignSelf:"stretch",borderTopWidth:1,borderColor:"#394352",backgroundColor:"#11151b"});
    expect(dock.props.style.borderBottomWidth).toBeUndefined();
    expect(dock.props.style.borderRadius).toBeUndefined();
    await act(async () => press("Chat settings"));
    await act(async () => press("Browse project hierarchy"));
    expect(ui.root.findByType("aside")).toBe(assistant);
    expect(ui.root.findAllByProps({testID:"assistant-dock"})).toHaveLength(1);
    await act(async()=>ui.update(<view.Component {...props} theme={{colors:{border:"#d7dbe1",surface0:"#f5f6f8"}}} />));
    expect(ui.root.findByProps({testID:"assistant-dock"}).props.style.borderColor).toBe("#d7dbe1");
    expect(ui.root.findByType("aside")).toBe(assistant);
    expect(fixture.legacyGrouping).toHaveBeenCalledWith(expect.arrayContaining(['agent:["host","older"]']));
    expect(fixture.readWorkspace).not.toHaveBeenCalled();
    expect(fixture.readAgent).not.toHaveBeenCalled();
    await act(async () => press("Expand Project"));
    await act(async () => press("Expand root"));
    expect(texts()).toContain("Chat");
    expect(texts()).not.toContain("Release workspace");
    fixture.readAgent.mockClear();
    await act(async () => search("release"));
    expect(fixture.readAgent).not.toHaveBeenCalled();
    expect(texts()).toContain("Release workspace");
    expect(texts()).toContain("Workspace › Project › root › Chat › host");
    await act(async () => press("Release workspace, Workspace › Project › root › Chat › host"));
    expect(navigation.openWorkspace).toHaveBeenCalledWith(fixture.dispatched);
    // Navigation does not erase the query or unrelated browsing. Clearing restores the old folds.
    await act(async () => press("Clear sidebar search"));
    expect(texts()).not.toContain("Release workspace");
    expect(texts()).toContain("Chat");
    await act(async () => search("child")); // workspace name alias, despite its different title
    expect(texts()).toContain("Release workspace");
    await act(async () => search("nothing matches"));
    expect(texts()).toContain("No matching projects");
    await act(async () => search("  "));
    expect(texts()).toContain("Chat");
    // A newly active descendant opens its path, then a manual collapse stays collapsed on rename/rerender.
    const active = { workspace: fixture.dispatched, agent: null };
    await act(async () => ui.update(<view.Component {...props} active={active} />));
    expect(texts()).toContain("Release workspace");
    await act(async () => press("Collapse Chat"));
    await act(async () => ui.update(<view.Component {...props} active={active} />));
    expect(texts()).not.toContain("Release workspace");
    await act(async () => search("chat"));
    await act(async () => press("Chat, Chat › Project › root › host"));
    expect(navigation.openAgent).toHaveBeenCalledWith(fixture.chat);
    await act(async () => ui.root.findByType("TextInput" as never).props.onKeyPress({ nativeEvent: { key: "Escape" } }));
    expect(ui.root.findByType("TextInput" as never).props.value).toBe("");
    await act(async () => search("Project"));
    await act(async () => press("Project, Project › host"));
    expect(ui.root.findByType("TextInput" as never).props.value).toBe("");
    expect(texts()).toContain("root");
    expect(texts()).not.toContain("Release workspace"); // explicit Chat collapse survived browsing a project

  } finally { await act(async () => ui?.unmount()); }
});

it("keeps initial/empty and no-result states actionable while collection data arrives", async () => {
  const originals = { projects: [...fixture.projects], workspaces: [...fixture.workspaces], agents: [...fixture.agents] };
  fixture.projects.length = 0; fixture.workspaces.length = 0; fixture.agents.length = 0;
  const register = vi.fn(); registerNestedSidebar({ addSidebarView: register });
  const [{ Component }] = register.mock.calls[0] as [{ Component: React.ComponentType<any> }];
  const props = { theme: { colors: {} }, active: { workspace: null, agent: null }, navigation: { openAgent: vi.fn(), openWorkspace: vi.fn() } };
  let ui!: ReactTestRenderer;
  try {
    await act(async () => { ui = create(<Component {...props} />); });
    await act(async () => ui.root.findByProps({ accessibilityLabel: "Chat settings" }).props.onPress());
    await act(async () => ui.root.findByProps({ accessibilityLabel: "Browse project hierarchy" }).props.onPress());
    expect(JSON.stringify(ui.toJSON())).toContain("Connected hosts appear as they load");
    fixture.projects.push(...originals.projects); fixture.workspaces.push(...originals.workspaces); fixture.agents.push(...originals.agents);
    await act(async () => ui.update(<Component {...props} />));
    expect(ui.root.findByProps({ accessibilityLabel: "Expand Project" })).toBeDefined();
  } finally {
    fixture.projects.splice(0, fixture.projects.length, ...originals.projects);
    fixture.workspaces.splice(0, fixture.workspaces.length, ...originals.workspaces);
    fixture.agents.splice(0, fixture.agents.length, ...originals.agents);
    await act(async () => ui?.unmount());
  }
});

it("opens a chat or its native workspace from the chat list and filters Attention", async () => {
  const register = vi.fn(); registerNestedSidebar({ addSidebarView: register });
  const [{ Component, id, title }] = register.mock.calls[0];
  expect([id, title]).toEqual(["nested-chats", "Chats"]);
  const navigation = { openProject: vi.fn(), openAgent: vi.fn(), openWorkspace: vi.fn() };
  let ui!: ReactTestRenderer;
  try {
    await act(async () => { ui = create(<Component theme={{ colors: {} }} active={{}} navigation={navigation} />); });
    const press = (label: string) => ui.root.findByProps({ accessibilityLabel: label }).props.onPress();
    expect(ui.root.findAllByProps({accessibilityLabel: "Chat, Primary chat, Idle, Project"})).toHaveLength(0);
    await act(async () => press("workspace root, Idle, Project"));
    expect(navigation.openWorkspace).toHaveBeenCalledWith(fixture.workspace);
    await act(async () => ui.update(<Component theme={{colors:{}}} active={{workspace:fixture.workspace,agent:fixture.chat}} navigation={navigation}/>));
    expect(ui.root.findByProps({accessibilityLabel:"Expand workspace root"})).toBeDefined();
    expect(ui.root.findAllByProps({accessibilityLabel:"Chat, Primary chat, Idle, Project"})).toHaveLength(0);
    await act(async () => press("Expand workspace root"));
    await act(async () => press("Chat, Primary chat, Idle, Project"));
    expect(navigation.openAgent).toHaveBeenCalledWith(fixture.chat);
    await act(async () => press("Attention"));
    expect(JSON.stringify(ui.toJSON())).toContain("You’re all caught up.");
    await act(async () => press("All"));
    await act(async () => ui.update(<Component theme={{colors:{}}} active={{}} navigation={navigation}/>));
    navigation.openWorkspace.mockClear();
    await act(async () => press("New folder"));
    expect(ui.root.findByProps({ accessibilityLabel: "Folder name" })).toBeDefined();
    await act(async () => press("Close chat folders"));
    expect(ui.root.findAllByProps({ accessibilityLabel: "Folder name" })).toHaveLength(0);
    expect(navigation.openWorkspace).not.toHaveBeenCalled();
    expect(navigation.openProject).not.toHaveBeenCalled();
  } finally { await act(async () => ui.unmount()); }
});
