import React, { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  status: { active: false, state: "closed", url: null, prompts: [] } as any,
  start: vi.fn(async (_input: any) => {}),
  targets: vi.fn(async () => ({ targets: [
    { target: { kind: "native", id: "fixture-child" }, title: "Synthetic child" },
    { target: { kind: "provider", id: "fixture-provider", parentAgentId: "fixture-root" }, title: "Synthetic provider" },
  ] })),
  agents: [] as any[],
  refresh: vi.fn(),
  stop: vi.fn(async () => {}),
  openExternal: vi.fn(async (_url: string) => {}),
}));
vi.mock("react-native", () => ({
  ScrollView: "ScrollView", Text: "Text", View: "View", TextInput: "TextInput",
  Pressable: "Pressable", Image: "Image", Modal: "Modal", Platform: { OS: "web" },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  useWindowDimensions: () => ({ width: 390, height: 800 }),
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ AgentChat: (props: object) => React.createElement("AgentChat", props) }));
vi.mock("@getpaseo/plugin/client/react-native", () => ({ Icon: "Icon" }));
vi.mock("@getpaseo/plugin/client", () => ({
  getPaseoClient: (serverId: string) => ({ agents: { ref: (id: string) => ({ refresh: () => fixture.refresh(serverId, id) }) } }),
  useAgent: (_id: string, select: (agent: { title: string }) => unknown) => select({ title: "Synthetic primary" }),
  useAgents: (query: any) => fixture.agents
    .filter((agent: any) => query.where(agent))
    .flatMap((agent: any) => query.groupBy(agent).map((group: any) => ({ ...group, items: [agent.ref] }))),
  useRpc: (contract: { name: string }) => contract.name.endsWith(".targets") ? fixture.targets
    : contract.name.endsWith(".create") ? fixture.start
    : contract.name.endsWith(".stop") ? fixture.stop
    : async () => fixture.status,
}));
vi.mock("../client/web", () => ({openExternal: fixture.openExternal}));
vi.mock("../client/feedback", () => ({
  useCopy: () => vi.fn(),
  Sheet: ({ children, title }: any) => <section aria-label={title}>{children}</section>,
}));
vi.mock("../client/kit", () => ({
  SPACE: { card: 8, md: 8, xs: 4 }, TYPE: { body: {} },
  Button: (props: any) => <button {...props} />,
  Meta: ({ children }: any) => <span>{children}</span>,
  Row: ({ children }: any) => <>{children}</>,
  SectionTitle: ({ children }: any) => <span>{children}</span>,
}));
import { GuestPanel } from "../client/guest";
import { ChatRow } from "../client/chat-row";
import { registerProviderNavigation } from "../client/provider-subagents";

const settle = () => act(async () => { await new Promise<void>(resolve => setTimeout(resolve, 20)); });
let root: ReactTestRenderer | undefined;
let cleanup: (() => void) | undefined;
const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const theme = { colors: {} } as any;
const lookup = (label: string) => root!.root.findByProps({ accessibilityLabel: label });
const press = (label: string) => act(async () => lookup(label).props.onPress());
const pin = () => act(async () => lookup("Guest PIN").props.onChangeText("123456"));
const createLink = () => root!.root.findByProps({ label: "Create guest link" }).props.onPress();
const mountPanel = async () => {
  await act(async () => { root = create(<QueryClientProvider client={cache}>
    <GuestPanel {...{ agentId: "fixture-root", host: { id: "fixture-host" }, theme } as any} />
  </QueryClientProvider>); });
  await settle();
};
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  cleanup?.();
  cleanup = undefined;
  cache.clear();
  fixture.status = { active: false, state: "closed", url: null, prompts: [] };
  fixture.agents = [];
  vi.clearAllMocks();
});

it("defaults to 4h and publish-only review, then includes only explicitly checked descendants", async () => {
  await mountPanel();
  expect(fixture.targets).not.toHaveBeenCalled();
  expect(lookup("4 hours").props.accessibilityState.checked).toBe(true);
  expect(lookup("Review suggestions").props["aria-checked"]).toBe(true);
  expect(lookup("Share live conversation").props["aria-checked"]).toBe(false);
  expect(lookup("Chat with agent").props.disabled).toBe(true);
  expect(JSON.stringify(root!.toJSON())).toContain("Chat with agent requires current Superpowers and Paseo 0.18.2 or later.");
  await press("Share live conversation");
  await settle();
  await press("Include Synthetic child");
  await pin();
  await act(async () => { createLink(); createLink(); });
  await settle();
  expect(fixture.start).toHaveBeenCalledExactlyOnceWith({
    agentId: "fixture-root", pin: "123456", live: true, direct: false, lifetime: "4h", targets: [{ kind: "native", id: "fixture-child" }],
  });
  expect(lookup("Guest PIN").props.value).toBe("123456");
});

function ref(kind: string, hostId: string, id: string) {
  return { kind, hostId, id, key: JSON.stringify([hostId, id]) };
}
const workspace = ref("workspace", "paired", "same-workspace");
function chat(hostId: string, id: string, title: string, workspaceId = workspace.id) {
  return { ref: ref("agent", hostId, id), workspace: ref("workspace", hostId, workspaceId), title, hostId, background: false };
}
const navigation = { openWorkspace: vi.fn(), openAgent: vi.fn() };
function Harness({ direct = false }: { direct?: boolean }) {
  const [editing, edit] = useState(false);
  const item = { workspace, workspaceName: "Remote workspace", title: "Synthetic primary", parent: null, status: "Idle",
    project: { id: "project", name: "Project", host: workspace.hostId }, unread: false, pinned: false };
  const row = direct ? { kind: "chat", item: { ...item, ref: ref("agent", "paired", "fixture-root") } } : { kind: "workspace", item };
  return <ChatRow row={{ ...row, key: "row", count: 0, chatCount: 3, workspaceCount: 0, depth: 0, open: false, status: "Idle" } as any}
    view={{ theme, active: { agent: null, workspace: null }, navigation }} avatars={{}} saveAvatar={async () => {}}
    edit={edit} editing={editing} toggle={() => {}} />;
}
async function mount(direct = false) {
  await act(async () => {
    root = create(<QueryClientProvider client={cache}><Harness direct={direct} /></QueryClientProvider>);
  });
}
async function menu(direct = false, rightClick = false) {
  if (rightClick) {
    const event = { preventDefault: vi.fn(), clientX: 20, clientY: 30 };
    await act(async () => root!.root.findAll(node => node.type === "View" as never && !!node.props.onContextMenu)[0].props.onContextMenu(event));
    expect(event.preventDefault).toHaveBeenCalledOnce();
  } else await press("Actions for " + (direct ? "Synthetic primary" : "workspace Remote workspace"));
  await press(direct ? "Share chat…" : "Share workspace…");
}
async function registerPaired() {
  const rpc = vi.fn(async (contract: any, input: unknown) => {
    const wire = contract.input.parse(input);
    if (contract.name.endsWith(".create")) return fixture.start(wire);
    if (contract.name.endsWith(".targets")) return fixture.targets();
    return fixture.status;
  });
  const local = vi.fn();
  const removeLocal = registerProviderNavigation({ paseo: { hosts: { list: async () => ({ self: { serverId: "local" } }) } }, rpc: local } as never);
  const removePaired = registerProviderNavigation({ paseo: { hosts: { list: async () => ({ self: { serverId: "paired" } }) } }, rpc } as never);
  cleanup = () => { removePaired(); removeLocal(); };
  fixture.refresh.mockImplementation(async (_serverId, id) => ({ agent: { id, workspaceId: workspace.id } }));
  await settle();
  return { rpc, local, removePaired };
}

it("shows an honest empty workspace from the overflow without contacting a sharing host", async () => {
  const { rpc, local } = await registerPaired();
  fixture.agents = [chat("local", "fixture-root", "Different host")];
  await mount();
  await menu();
  expect(JSON.stringify(root!.toJSON())).toContain("This workspace has no existing chats to share.");
  expect(rpc).not.toHaveBeenCalled();
  expect(local).not.toHaveBeenCalled();
  expect(navigation.openAgent).not.toHaveBeenCalled();
});

it("sends direct chat to the chosen primary on the paired host and keeps the opt-in view-only budget", async () => {
  const { rpc, local } = await registerPaired();
  fixture.status.directAvailable = true;
  fixture.agents = [
    chat("paired", "fixture-root", "Synthetic primary"),
    chat("paired", "fixture-child", "Synthetic child"),
    chat("paired", "sibling", "Sibling"),
    chat("paired", "another", "Another"),
    chat("paired", "fifth", "Fifth"),
    chat("paired", "unrelated", "Wrong workspace", "elsewhere"),
    chat("local", "fixture-root", "Wrong host"),
  ];
  await mount();
  await menu(false, true);
  expect(root!.root.findAllByProps({ accessibilityLabel: "Share chat: Wrong host" })).toHaveLength(0);
  expect(root!.root.findAllByProps({ accessibilityLabel: "Share chat: Wrong workspace" })).toHaveLength(0);
  expect(rpc).not.toHaveBeenCalled();
  await press("Share chat: Synthetic primary");
  await settle();
  expect(JSON.stringify(root!.toJSON())).toContain("Only your approval sends a guest prompt to Synthetic primary.");
  expect(fixture.start).not.toHaveBeenCalled();
  expect(fixture.targets).not.toHaveBeenCalled();
  expect(lookup("Chat with agent").props.disabled).toBe(false);
  expect(lookup("Review suggestions").props["aria-checked"]).toBe(true);
  await press("Chat with agent");
  await settle();
  expect(lookup("Chat with agent").props["aria-checked"]).toBe(true);
  expect(lookup("Share live conversation").props).toMatchObject({ "aria-checked": true, disabled: true });
  expect(lookup("Share live conversation").props.onPress).toBeUndefined();
  const copy = JSON.stringify(root!.toJSON());
  expect(copy).toContain("Guests send messages to the primary chat, Synthetic primary.");
  expect(copy).toContain("existing tools and permissions. Messages count toward your usage. Other included chats are view-only.");
  expect(root!.root.findAllByProps({ accessibilityLabel: "Include Synthetic child" })).toHaveLength(1);
  expect(root!.root.findAllByProps({ accessibilityLabel: "Include Synthetic primary" })).toHaveLength(0);
  for (const title of ["Synthetic child", "Synthetic provider", "Sibling", "Another"]) await press("Include " + title);
  expect(lookup("Include Fifth").props.disabled).toBe(true);
  await press("Until revoked");
  await pin();
  await act(async () => createLink());
  await settle();
  expect(fixture.refresh).toHaveBeenCalledExactlyOnceWith("paired", "fixture-root");
  expect(local).not.toHaveBeenCalled();
  expect(fixture.start).toHaveBeenCalledOnce();
  const writes = rpc.mock.calls.filter(([contract]) => contract.name.endsWith(".create"));
  expect(writes.map(([, input]) => input)).toEqual([{
    agentId: "fixture-root", pin: "123456", live: true, direct: true, lifetime: "until-revoked",
    targets: [
      { kind: "native", id: "fixture-child" },
      { kind: "provider", id: "fixture-provider", parentAgentId: "fixture-root" },
      { kind: "workspace-chat", id: "sibling" },
      { kind: "workspace-chat", id: "another" },
    ],
  }]);
});

it("allows publish-only review after backing out of direct chat", async () => {
  fixture.status.directAvailable = true;
  await mountPanel();
  await press("Chat with agent");
  await settle();
  await press("Include Synthetic child");
  await press("Review suggestions");
  expect(lookup("Share live conversation").props).toMatchObject({ "aria-checked": true, disabled: false });
  await press("Share live conversation");
  await pin();
  await act(async () => createLink());
  await settle();
  expect(fixture.start).toHaveBeenCalledExactlyOnceWith({
    agentId: "fixture-root", pin: "123456", live: false, direct: false, lifetime: "4h", targets: [],
  });
});

it("opens a single direct chat and offers a scoped fallback if its host goes away", async () => {
  const { rpc, local, removePaired } = await registerPaired();
  fixture.agents = [chat("paired", "fixture-root", "Synthetic primary"), chat("paired", "sibling", "Sibling")];
  await mount(true);
  await menu(true);
  await settle();
  expect(lookup("Guest PIN")).toBeDefined();
  expect(fixture.start).not.toHaveBeenCalled();
  await press("Share live conversation");
  await settle();
  expect(root!.root.findAllByProps({ accessibilityLabel: "Include Sibling" })).toHaveLength(0);
  await act(async () => { removePaired(); });
  expect(JSON.stringify(root!.toJSON())).toContain("Sharing controls for this host are unavailable here.");
  await act(async () => root!.root.findByProps({ label: "Open selected chat" }).props.onPress());
  expect(navigation.openAgent).toHaveBeenCalledExactlyOnceWith(ref("agent", "paired", "fixture-root"));
  expect(rpc.mock.calls.every(([contract]) => !contract.name.endsWith(".create"))).toBe(true);
  expect(local).not.toHaveBeenCalled();
});

it("keeps the PIN and waits for an explicit retry if the public tunnel fails", async () => {
  fixture.start.mockImplementationOnce(async () => {
    fixture.status = { active: true, state: "error", url: null, prompts: [], expires: 100 };
  });
  fixture.stop.mockImplementationOnce(async () => {
    fixture.status = { active: false, state: "closed", url: null, prompts: [] };
  });
  await mountPanel();
  await pin();
  await act(async () => { createLink(); createLink(); });
  await settle();
  expect(JSON.stringify(root!.toJSON())).toContain("End guest access, then create a fresh link.");
  expect(root!.root.findAllByProps({ label: "Copy guest link" })).toHaveLength(0);
  expect(fixture.start).toHaveBeenCalledOnce();
  await act(async () => root!.root.findByProps({ label: "End guest access" }).props.onPress());
  await settle();
  expect(lookup("Guest PIN").props.value).toBe("123456");
  expect(fixture.start).toHaveBeenCalledOnce();
});

it("shows opt-in presence, the unlimited restart caveat, and an explicit browser action", async () => {
  const url = "https://example.test/share";
  fixture.status = { active: true, directAvailable: true, live: true, state: "connected", url, viewerCount: 1,
    prompts: [{ id: "legacy-suggestion", text: "A suggestion", state: "pending" }] };
  await mountPanel();
  const visible = root!.root.findAllByType("span").flatMap(node => node.children).join("");
  expect(visible).toContain("Review suggestions · Primary chat: Synthetic primary");
  expect(root!.root.findAllByProps({ label: "Approve and run in this chat" }).length).toBeGreaterThan(0);
  expect(root!.root.findAllByProps({ label: "Publish reply to guests" }).length).toBeGreaterThan(0);
  expect(visible).toContain("1 guest visible");
  expect(visible).toContain("sharing service or host restarts");
  expect(visible).toContain("Shared pointers appear between signed-in visitors who opt in.");
  expect(fixture.openExternal).not.toHaveBeenCalled();
  await act(async () => root!.root.findByProps({ label: "View original chat in Paseo" }).props.onPress());
  const original = root!.root.find(node => String(node.type) === "AgentChat");
  expect(original.props).toMatchObject({ agentId: "fixture-root", hostId: "fixture-host", composer: false });
  expect(fixture.openExternal).not.toHaveBeenCalled();
  await act(async () => root!.root.findByProps({ label: "Open guest view" }).props.onPress());
  expect(fixture.openExternal).toHaveBeenCalledExactlyOnceWith(url);
});

it("shows the active direct mode and primary chat without owner moderation or publishing controls", async () => {
  fixture.status = { active: true, direct: true, directAvailable: false, live: true, state: "connected",
    url: "https://example.test/share", prompts: [{ id: "stale", text: "Stale prompt", state: "pending" }] };
  await mountPanel();
  const visible = root!.root.findAllByType("span").flatMap(node => node.children).join("");
  expect(visible).toContain("Chat with agent · Primary chat: Synthetic primary");
  expect(visible).toContain("Other included chats are view-only.");
  for (const label of ["Approve and run in this chat", "Copy prompt", "Dismiss suggestion", "Publish reply to guests"]) {
    expect(root!.root.findAllByProps({ label })).toHaveLength(0);
  }
  expect(root!.root.findAllByProps({ accessibilityLabel: "Reply visible to everyone with this guest link" })).toHaveLength(0);
  expect(root!.root.findAllByProps({ label: "End guest access" }).length).toBeGreaterThan(0);
  expect(fixture.start).not.toHaveBeenCalled();
});

it("opens the only workspace chat directly and refuses a stale workspace before writing", async () => {
  const { rpc } = await registerPaired();
  fixture.agents = [chat("paired", "fixture-root", "Synthetic primary")];
  await mount();
  await menu();
  await settle();
  expect(lookup("Guest PIN")).toBeDefined();
  expect(rpc.mock.calls.every(([contract]) => contract.name.endsWith(".status"))).toBe(true);
  fixture.refresh.mockResolvedValueOnce({ agent: { id: "fixture-root", workspaceId: "changed" } });
  await pin();
  await act(async () => createLink());
  await settle();
  expect(fixture.start).not.toHaveBeenCalled();
  expect(lookup("Guest PIN").props.value).toBe("123456");
});
