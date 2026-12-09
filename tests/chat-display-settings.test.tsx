import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({ values: {} as any, save: vi.fn(), reject: false, list: vi.fn() }));
vi.mock("@getpaseo/plugin/client", () => ({
  useSettings: () => ({status: "ready", values: fixture.values, revision: "r1", saving: false, save: fixture.save, reload: vi.fn()}),
  useHosts: () => [{serverId: "host", status: "online"}],
  useAgents: () => [],
  useWorkspaces: (query: any) => {
    const ref = (kind: string, id: string) => ({kind, id, hostId: "host", key: JSON.stringify(["host", id])});
    const row = {ref: ref("workspace", "w"), project: ref("project", "p"), name: "Payments", branch: "feature/receipts"};
    return query.groupBy(row).map((value: any) => ({...(typeof value === "string" ? {key: value} : value), items: [row.ref]}));
  },
}));
vi.mock("react-native", () => ({
  Platform: {OS: "ios"}, PanResponder: {create: () => ({panHandlers: {}})},
  View: "View", Text: "Text", Pressable: "Pressable", TextInput: "TextInput", Image: "Image", ScrollView: "ScrollView",
  FlatList: (props: any) => { fixture.list(props); return props.data.map((item: any) => <React.Fragment key={item.key}>{props.renderItem({item})}</React.Fragment>); },
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({SettingsSection: "SettingsSection", SettingsCard: "SettingsCard", SettingsAction: "SettingsAction", SettingsSelect: "SettingsSelect", SettingsSwitch: "SettingsSwitch", TextInput: "TextInput"}));
vi.mock("@getpaseo/plugin/client/react-native", () => ({Icon: () => null}));
vi.mock("../client/chat-grouping", () => ({ChatGroupingSheet: () => null}));
vi.mock("../client/provider-subagents", () => ({useNativeSession: () => undefined, useProviderNavigation: () => false, ProviderChildren: () => null}));
import { chatPreferences, defaultSidebarDisplay, resetSidebarDisplay } from "../shared/chat-sidebar-preferences";
import { ChatDisplaySettings } from "../client/chat-display-settings";
import { ChatList } from "../client/chat-sidebar";
import { ChatRow } from "../client/chat-row";
import { sidebarRowDetails } from "../client/chat-display";
const view = {theme: {colors: {}}, active: {agent: null, workspace: null}, navigation: {openAgent: vi.fn(), openWorkspace: vi.fn()}} as any;
let ui: ReactTestRenderer;
afterEach(async () => { if (ui) await act(async () => ui.unmount()); fixture.reject = false; vi.clearAllMocks(); });
function prepare() {
  fixture.values = chatPreferences.schema.parse({group: "Project", pinnedOrder: ["keep"], avatars: {custom: "🙂"}});
  fixture.save.mockImplementation(async (values, revision) => {
    expect(revision).toBe("r1");
    if (fixture.reject) return false;
    fixture.values = chatPreferences.schema.parse(JSON.parse(JSON.stringify(values)));
    return true;
  });
}
it("defaults a legacy document and resets only the nested display document", () => {
  prepare();
  expect(fixture.values.display).toEqual(defaultSidebarDisplay);
  const values = {...fixture.values, folders: ["keep"], display: {...defaultSidebarDisplay, showAvatar: false}};
  expect(resetSidebarDisplay(values)).toEqual({...values, display: defaultSidebarDisplay});
});
it("persists controls across remount, affects actual sidebar rows and organization, and resets without losing organization data", async () => {
  prepare();
  Reflect.deleteProperty(fixture.values, "display"); // Legacy host document before the display controls were added.
  const settings = () => <ChatDisplaySettings theme={view.theme} />;
  await act(async () => {ui = create(settings());});
  const toggle = async (label: string, value: boolean) => {
    await act(async () => ui.root.findByProps({label}).props.onValueChange(value));
    await act(async () => ui.update(settings()));
  };
  await toggle("Branch", true); await toggle("Host", false); await toggle("Workspace avatars", false);
  await toggle("Show folder tabs", false); await toggle("Keep section headings visible", false); await toggle("Show section counts", false);
  await act(async () => ui.unmount());
  await act(async () => {ui = create(<ChatList view={view} openTree={() => {}} />);});
  expect(ui.root.findAllByProps({accessibilityRole: "tab"})).toHaveLength(0);
  expect(fixture.list.mock.lastCall![0].stickyHeaderIndices).toEqual([]);
  expect(ui.root.findAllByType("Image" as never)).toHaveLength(0);
  const rowButton = ui.root.findAllByType("Pressable" as never).find(n => n.props.accessibilityLabel?.startsWith("workspace Payments,"))!;
  expect(rowButton.props.accessibilityLabel).toContain("feature/receipts");
  expect(rowButton.props.accessibilityLabel).not.toContain("host");
  await act(async () => ui.unmount()); await act(async () => {ui = create(settings());});
  expect(ui.root.findByProps({label: "Branch"}).props.value).toBe(true);
  await act(async () => ui.root.findByProps({label: "Restore default display"}).props.onPress());
  expect(fixture.values.display).toEqual(defaultSidebarDisplay);
  expect(fixture.values.pinnedOrder).toEqual(["keep"]); expect(fixture.values.avatars).toEqual({custom: "🙂"}); expect(fixture.values.group).toBe("Project");
});
it("reports rejected saves and does not replace persisted values", async () => {
  prepare(); fixture.reject = true;
  await act(async () => {ui = create(<ChatDisplaySettings theme={view.theme} />);});
  await act(async () => ui.root.findByProps({label: "Branch"}).props.onValueChange(true));
  expect(ui.root.findByProps({accessibilityRole: "alert"}).children.join("")).toContain("Couldn’t save");
  expect(fixture.values.display.showBranch).toBe(false);
});
it("only renders truthful optional session fields on chats, with single-line children and accessible tap sizes", async () => {
  const display = {...defaultSidebarDisplay, showWorkspace: true, showHost: true, showProvider: true, showModel: true, density: "comfortable" as const};
  const item = {key: "chat", ref: {key: "chat"}, title: "Fix receipts", workspaceName: "Payments", workspace: {hostId: "host"}, hostLabel: "Build Mac", project: {id: "p", name: "Acme"}, status: "Idle", unread: false, provider: "Codex", model: "Available model"};
  expect(sidebarRowDetails({...item, provider: undefined, model: undefined}, display, false)).not.toMatch(/Codex|model/);
  expect(sidebarRowDetails(item, display, true)).not.toMatch(/Codex|Available model/);
  expect(sidebarRowDetails({...item, hostLabel: undefined}, display, true)).toBe("Acme");
  expect(sidebarRowDetails(item, defaultSidebarDisplay, true)).toBe("Acme");
  const row = {kind: "chat", depth: 1, count: 0, open: false, primary: true, item} as any;
  await act(async () => {ui = create(<ChatRow row={row} view={view} display={display} toggle={() => {}} editing={false} edit={() => {}} avatars={{}} saveAvatar={async () => {}} />);});
  const main = ui.root.findAllByType("Pressable" as never).find(n => n.props.onLongPress)!;
  expect(main.props.style({pressed: false})).toMatchObject({minHeight: 48, flexDirection: "row"});
  expect(main.props.accessibilityLabel).toContain("Codex · Available model");
  const details = ui.root.findAllByType("Text" as never).find(n => n.children.join("").includes("Available model · Codex · Payments · Acme · Build Mac"))!;
  expect(details.props.numberOfLines).toBe(1); expect(details.props.ellipsizeMode).toBe("tail");
  const actions = ui.root.findByProps({accessibilityLabel: "Actions for Fix receipts"});
  expect(actions.props.style.minHeight).toBeGreaterThanOrEqual(44);
});
