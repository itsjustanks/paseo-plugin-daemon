import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { machineKey } from "../shared/thread-machine";
const state = vi.hoisted(() => ({ context: "agent", metadata: {} as Record<string, unknown>, rows: [] as { id: string; name: string; directory: string }[], fail: false, prompt: "", mine: undefined as any, focused: undefined as any, peerLookup: undefined as undefined | (() => Promise<unknown>) }));
vi.mock("react-native",()=>({Platform:{OS:"web"},View:"View",Text:"Text",TextInput:"TextInput",Pressable:"Pressable",ScrollView:"ScrollView"}));
vi.mock("@getpaseo/plugin/client/react-native",()=>({Icon:"Icon"}));
vi.mock("../client/feedback",()=>({Sheet:({children}:any)=><>{children}</>}));
vi.mock("@getpaseo/plugin/client", () => ({
  useHosts: () => [{ serverId: "paired", label: "Paired Mac", status: "online" }],
  useComposer: () => state.mine ?? ({ context: state.context, prompt: state.prompt, agent: { metadata: state.metadata }, setMetadata: async (patch: object) => Object.assign(state.metadata, patch) }),
  useComposers: (selector: { agentId?: string }) => [selector.agentId ? state.mine : state.focused],
  useRpc: (rpc: { name: string }) => async () => {
    if (rpc.name.endsWith("list-peers")) return state.peerLookup ? state.peerLookup() : { peers: [{ serverId: "mini", name: "Mac mini" }] };
    if (rpc.name.endsWith("modal.choices")) return { sizes: [{ name: "Light" }], images: ["Base"] };
    if (state.fail) throw Error("Offline");
    return state.rows;
  },
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ Combobox: "Picker", Action:"Action", ComposerPill:"ComposerPill" }));
import { registerMachinePicker, MachineChoiceSheet, machineMentionQuery, remoteMachineOption, fallbackMachineOption } from "../client/machine-picker";

it("uses native composer pickers, remembers the remote checkout, and keeps the remote selection offline", async () => {
  const addComposerItem = vi.fn(() => () => {});
  const openSetup = vi.fn();
  registerMachinePicker({ addComposerItem } as never, openSetup);
  const { Component } = (addComposerItem.mock.calls as unknown as [{ Component: React.ComponentType }][])[0][0];
  let view!: ReactTestRenderer;
  await act(() => { view = create(<Component />); });
  const pickers = () => view.root.findAll(n => n.type as unknown === "Picker");
  const show = () => act(() => view.update(<Component />));
  const [local, mini, paired, modal, add] = await pickers()[0].props.search({ query: "" });
  await pickers()[0].props.onSelect({ item: paired });
  expect(state.metadata[machineKey]).toBeUndefined();
  expect(openSetup).toHaveBeenCalledOnce();
  openSetup.mockClear();
  await pickers()[0].props.onSelect({ item: add });
  expect(openSetup).toHaveBeenCalledOnce();
  expect(state.metadata[machineKey]).toBeUndefined();
  await pickers()[0].props.onSelect({ item: modal }); await show();
  expect(pickers().map(p => p.props.title)).toEqual(["Machine", "Worker size", "Worker image"]);
  const [base] = await pickers()[2].props.search({ query: "Base" });
  await pickers()[2].props.onSelect({ item: base }); await show();
  expect(state.metadata[machineKey]).toEqual({ kind: "modal", size: null, image: "Base" });
  state.rows = [{ id: "one", name: "Checkout", directory: "/first" }, { id: "two", name: "Checkout", directory: "/second" }];
  await pickers()[0].props.onSelect({ item: mini }); await show();
  expect(pickers()[1].props.value).toBeNull();
  const [workspace] = await pickers()[1].props.search({ query: "/second" });
  expect(workspace.description).toBe("/second · two");
  await pickers()[1].props.onSelect({ item: workspace }); await show();
  expect(state.metadata[machineKey]).toMatchObject({ serverId: "mini", workspace: { id: "two" } });
  expect(pickers()[0].props.value.label).toBe("Mac mini");
  await pickers()[0].props.onSelect({ item: local }); await show();
  expect(pickers()).toHaveLength(1);
  state.rows.pop();
  await pickers()[0].props.onSelect({ item: mini }); await show();
  expect(pickers()[1].props.value).toBeNull();
  await pickers()[0].props.onSelect({ item: local }); await show();
  state.fail = true;
  await pickers()[0].props.onSelect({ item: mini }); await show();
  expect(state.metadata[machineKey]).toMatchObject({ serverId: "mini", workspace: null });
  await expect(pickers()[1].props.search({ query: "" })).rejects.toThrow("Offline");
  await act(() => view.unmount());
});

it("offers machine selection before the first message and opens project copy without changing the draft", async () => {
  state.context = "new-workspace";
  state.metadata = {};
  const openCopy = vi.fn();
  const register = vi.fn();
  registerMachinePicker({ addComposerItem: register } as never, vi.fn(), openCopy);
  const { Component } = register.mock.calls[0][0];
  let view!: ReactTestRenderer;
  await act(() => { view = create(<Component />); });
  const machine = view.root.find(n => n.type as unknown === "Picker");
  const [copy] = await machine.props.search({ query: "Copy a project" });
  await machine.props.onSelect({ item: copy });
  expect(openCopy).toHaveBeenCalledOnce();
  expect(state.metadata).toEqual({});
  const [modal] = await machine.props.search({ query: "Modal" });
  await machine.props.onSelect({ item: modal });
  expect(state.metadata[machineKey]).toMatchObject({ kind: "modal" });
  state.context = "agent";
  await act(() => view.unmount());
});


it("opens checkout review without changing the selected machine", async () => {
  state.metadata = {};
  state.fail = false;
  const register = vi.fn();
  const review = vi.fn();
  registerMachinePicker({ addComposerItem: register } as never, vi.fn(), undefined, review);
  const { Component } = register.mock.calls[0][0];
  let view!: ReactTestRenderer;
  await act(() => { view = create(<Component />); });
  const picker = view.root.find(n => n.type as unknown === "Picker");
  const [item] = await picker.props.search({ query: "Review chat checkout" });
  await picker.props.onSelect({ item });
  expect(review).toHaveBeenCalledOnce();
  expect(state.metadata).toEqual({});

  await act(() => view.unmount());
});

it("uses only real host connectivity and distinct local/remote/worker/action icons",()=>{
  expect(remoteMachineOption("id","Work laptop","online")).toMatchObject({icon:"Server",description:expect.stringContaining("Connected")});
  expect(remoteMachineOption("id","Worker","offline")).toMatchObject({icon:"ServerOff",label:"Worker"});
  expect(remoteMachineOption("id","Work laptop")).toMatchObject({description:expect.stringContaining("Connection not reported")});
  expect(remoteMachineOption("id","Work laptop","online",false)).toMatchObject({id:"@register/id",description:expect.stringContaining("Setup required")});
});
it("renders searchable icon rows, selection and errors without routing an unavailable machine locally",async()=>{
  const rows=[remoteMachineOption("remote","Long remote machine name","offline"),{id:"@modal",label:"Modal worker",icon:"Cloud",description:"Cloud worker"}];
  const search=vi.fn(async(query:string)=>rows.filter(row=>row.label.toLowerCase().includes(query.toLowerCase()))),select=vi.fn(async(_row:any)=>{throw Error("offline");}),close=vi.fn();
  let ui!:ReactTestRenderer;
  await act(async()=>{ui=create(<MachineChoiceSheet open close={close} theme={{colors:{}} as any} value={rows[0]} search={search} select={select}/>);});
  expect(ui.root.findAllByType("Icon" as never).map(n=>n.props.name)).toEqual(["ServerOff","Check","Cloud"]);
  const button=ui.root.findAllByType("Pressable" as never)[0];expect(button.props.accessibilityState.selected).toBe(true);
  await act(async()=>button.props.onPress());expect(close).not.toHaveBeenCalled();expect(ui.root.findByProps({accessibilityRole:"alert"})).toBeTruthy();
  await act(async()=>ui.root.findByProps({accessibilityLabel:"Search machines"}).props.onChangeText("Modal"));
  expect(ui.root.findAllByType("Pressable" as never)).toHaveLength(1);
  await act(async()=>ui.unmount());
});

it("keeps exactly one beside-composer selector with icon rows in creation context",async()=>{
  state.metadata={};state.context="new-workspace";state.fail=false;
  const register=vi.fn();registerMachinePicker({addComposerItem:register} as never,vi.fn());
  const {Component}=register.mock.calls[0][0];let ui!:ReactTestRenderer;
  await act(async()=>{ui=create(<Component theme={{colors:{}}}/>);});
  expect(ui.root.findAllByType("Action" as never)).toHaveLength(1);expect(ui.root.findAllByType("Picker" as never)).toHaveLength(0);
  await act(async()=>ui.root.findByType("Action" as never).props.onPress());
  const remote=ui.root.findAllByType("Pressable" as never).find(node=>node.props.accessibilityLabel.startsWith("Mac mini,"))!;
  expect(remote.findByType("Icon" as never).props.name).toBe("Server");
  await act(async()=>remote.props.onPress());
  expect(state.metadata[machineKey]).toMatchObject({serverId:"mini",name:"Mac mini"});
  expect(ui.root.findAllByType("Action" as never)).toHaveLength(1);
  expect(ui.root.findByType("Action" as never).props.icon).toBe("Server");
  await act(async()=>ui.unmount());state.context="agent";
});

it("keeps readable names and canonical persistence behind legacy dropdown pictograms",()=>{
  const remote=fallbackMachineOption(remoteMachineOption("id","Remote laptop","offline"));
  expect(remote).toMatchObject({id:"id",canonicalLabel:"Remote laptop",label:"⊘  Remote laptop"});
  expect(fallbackMachineOption({id:"modal",label:"Modal worker",icon:"Cloud"}).label).toBe("☁  Modal worker");
});

afterEach(() => {
  state.mine = undefined;
  state.focused = undefined;
  state.peerLookup = undefined;
  state.prompt = "";
});

it.each([
  ["@", ""],
  ["Use @Mac", "Mac"],
  ["Use @machine:Mac mini", "Mac mini"],
  ["@machine:", ""],
  ["a@example.test", undefined],
  ["src/@Mac", undefined],
  ["@file.ts", undefined],
  ['"Makefile"', undefined],
  ["@Mac\n", undefined],
  ["@thread:Mac", undefined],
])("handles the trailing machine query in %j", (prompt, expected) => {
  expect(machineMentionQuery(prompt)).toBe(expected);
});

function composer(prompt: string) {
  return { context: "agent", prompt, agent: { metadata: {} }, setMetadata: vi.fn(async (_patch: object) => {}) };
}

function registerMention(prompt: string) {
  const mine = composer(prompt);
  state.focused = state.mine = mine;
  const openPopover = vi.fn();
  const openSetup = vi.fn();
  const addComposerItem = vi.fn(() => vi.fn());
  const addComposerPillItem = vi.fn(() => vi.fn());
  const clean = registerMachinePicker({
    addComposerItem, addComposerPillItem, composers: () => [state.focused],
  } as never, openSetup);
  const Control = (addComposerItem.mock.calls as unknown as [{ Component: React.ComponentType<any> }][])[0][0].Component;
  const Pill = (addComposerPillItem.mock.calls as unknown as [{ Component: React.ComponentType<any> }][])[0][0].Component;
  return { mine, openPopover, openSetup, Control, Pill, clean };
}
const theme = { colors: {} } as any;
const remote = (view: ReactTestRenderer) => view.root.findAllByType("Pressable" as never)
  .find(node => node.props.accessibilityLabel.startsWith("Mac mini,"))!;

it("uses the existing route with a prefilled Machines search, only after explicit selection", async () => {
  const { mine, Pill, openPopover, openSetup, clean } = registerMention("Use @Mac");
  let view!: ReactTestRenderer;
  await act(async () => { view = create(<Pill agentId="chat" theme={theme} openPopover={openPopover} />); });
  expect(mine.setMetadata).not.toHaveBeenCalled();
  expect(openPopover).not.toHaveBeenCalled();
  await act(async () => view.root.findByType("ComposerPill" as never).props.onPress());
  const [Picker] = openPopover.mock.calls[0];
  const close = vi.fn();
  await act(async () => view.update(<Picker theme={theme} close={close} />));
  expect(view.root.findByProps({ accessibilityLabel: "Search machines" }).props.value).toBe("Mac");
  expect(mine.setMetadata).not.toHaveBeenCalled();
  await act(async () => remote(view).props.onPress());
  expect(mine.setMetadata).toHaveBeenCalledExactlyOnceWith({
    [machineKey]: { serverId: "mini", name: "Mac mini", workspace: null },
  });
  expect(mine.prompt).toBe("Use @Mac");
  expect(close).toHaveBeenCalledOnce();
  expect(openSetup).not.toHaveBeenCalled();
  await act(async () => { view.unmount(); clean?.(); });
});

it("rejects a result that arrives after switching composers", async () => {
  const { mine, Pill, openPopover, clean } = registerMention("@machine:Mac mini");
  let done!: (response: unknown) => void;
  state.peerLookup = () => new Promise(resolve => { done = resolve; });
  let view!: ReactTestRenderer;
  await act(async () => { view = create(<Pill agentId="chat" theme={theme} openPopover={openPopover} />); });
  await act(async () => view.root.findByType("ComposerPill" as never).props.onPress());
  const [Picker] = openPopover.mock.calls[0];
  await act(async () => view.update(<Picker theme={theme} close={vi.fn()} />));
  const other = composer("@machine:Mac mini");
  state.focused = other;
  await act(async () => done({ peers: [{ serverId: "mini", name: "Mac mini" }] }));
  await act(async () => remote(view).props.onPress());
  expect(mine.setMetadata).not.toHaveBeenCalled();
  expect(other.setMetadata).not.toHaveBeenCalled();
  expect(mine.prompt).toBe("@machine:Mac mini");
  await act(async () => { view.unmount(); clean?.(); });
});

it("prefills the existing Machine control and rejects a changed draft", async () => {
  const { mine, Control, clean } = registerMention("@machine:Mac mini");
  let view!: ReactTestRenderer;
  await act(async () => { view = create(<Control theme={theme} />); });
  await act(async () => view.root.findByType("Action" as never).props.onPress());
  expect(view.root.findByProps({ accessibilityLabel: "Search machines" }).props.value).toBe("Mac mini");
  mine.prompt = "New words";
  await act(async () => remote(view).props.onPress());
  expect(mine.setMetadata).not.toHaveBeenCalled();
  expect(mine.prompt).toBe("New words");
  await act(async () => { view.unmount(); clean?.(); });
});

function registerSlash() {
  const mine = composer("");
  const other = composer("Unrelated draft");
  state.mine = state.focused = mine;
  const remove = vi.fn();
  const addAgentPanel = vi.fn((_panel: any) => remove);
  const addSlashCommand = vi.fn((_command: any) => remove);
  const composers = (selector: { agentId?: string }) =>
    [selector.agentId ? selector.agentId === "chat" ? mine : other : state.focused].filter(Boolean);
  const clean = registerMachinePicker({
    addComposerItem: () => remove, addAgentPanel, addSlashCommand, composers,
  } as never, vi.fn());
  const panel = addAgentPanel.mock.calls[0][0];
  const command = addSlashCommand.mock.calls[0][0];
  let focusedTabId = "original-chat-tab";
  let params: { agentId: string; invocation: number };
  const tabs = new Set([focusedTabId]);
  const layout = {
    workspaceId: "workspace",
    open: vi.fn((target: { params: typeof params }) => {
      params = target.params;
      const tabId = "machine-" + panel.identity(params);
      tabs.add(tabId);
      focusedTabId = tabId;
      state.focused = undefined;
      return { tabId };
    }),
    get: () => ({ focusedTabId }),
    close: vi.fn((tabId: string) => { tabs.delete(tabId); }),
    focus: vi.fn((tabId: string) => { focusedTabId = tabId; }),
  };
  function submit(args: string, hostId = "host", agentId = "chat") {
    command.onSubmit({
      args, composers, workspaceLayout: layout,
      agent: { id: agentId, hostId, workspaceId: "workspace" },
      workspace: { id: "workspace", hostId: "host" },
    });
  }
  function element(hostId = "host") {
    return <panel.Component host={{ id: hostId }} workspaceId="workspace" theme={theme}
      params={params} tab={{ id: "machine-" + panel.identity(params) }} />;
  }
  return { mine, other, layout, submit, element, command, panel, tabs, remove, clean };
}

it("dispatches /machine with a multiword query independently of the composer controls", async () => {
  const fixture = registerSlash();
  expect(fixture.command).toMatchObject({ name: "machine", context: "agent", argumentHint: "[machine name]" });
  fixture.submit("  Mac mini  ");
  expect(fixture.layout.open).toHaveBeenCalledExactlyOnceWith({
    panelId: "thread-machine-picker", params: { agentId: "chat", invocation: 1 },
  });
  let view!: ReactTestRenderer;
  await act(async () => { view = create(fixture.element()); });
  expect(view.root.findByProps({ accessibilityLabel: "Search machines" }).props.value).toBe("Mac mini");
  expect(fixture.mine.setMetadata).not.toHaveBeenCalled();
  await act(async () => remote(view).props.onPress());
  expect(fixture.mine.setMetadata).toHaveBeenCalledExactlyOnceWith({
    [machineKey]: { serverId: "mini", name: "Mac mini", workspace: null },
  });
  expect(fixture.other.setMetadata).not.toHaveBeenCalled();
  expect(fixture.layout.close).toHaveBeenCalledExactlyOnceWith("machine-chat");
  expect(fixture.layout.focus).toHaveBeenLastCalledWith("original-chat-tab");
  await act(async () => view.unmount());
  fixture.clean?.();
  fixture.clean?.();
  expect(fixture.remove).toHaveBeenCalledTimes(3);
});

it("reissues /machine into the same agent tab and cancels back to the origin", async () => {
  const fixture = registerSlash();
  fixture.submit("Mac mini");
  let view!: ReactTestRenderer;
  await act(async () => { view = create(fixture.element()); });
  const oldRow = remote(view).props.onPress;
  state.focused = fixture.mine;
  fixture.layout.focus("original-chat-tab");
  fixture.submit("");
  await act(async () => view.update(fixture.element()));
  expect(fixture.tabs.size).toBe(2);
  expect(fixture.layout.close).not.toHaveBeenCalled();
  expect(view.root.findByProps({ accessibilityLabel: "Search machines" }).props.value).toBe("");
  await act(async () => oldRow());
  expect(fixture.mine.setMetadata).not.toHaveBeenCalled();
  await act(async () => {
    view.root.findAllByProps({ accessibilityLabel: "Cancel" }).at(-1)!.props.onPress();
  });
  expect(fixture.layout.close).toHaveBeenCalledExactlyOnceWith("machine-chat");
  expect(fixture.layout.focus).toHaveBeenLastCalledWith("original-chat-tab");
  await act(async () => view.unmount());
});

it("blocks slash selection after draft edits, chat or host changes and closes older agent pickers", async () => {
  const fixture = registerSlash();
  fixture.submit("Mac mini", "wrong host");
  expect(fixture.layout.open).not.toHaveBeenCalled();
  fixture.submit("Mac mini");
  let view!: ReactTestRenderer;
  await act(async () => { view = create(fixture.element("wrong host")); });
  expect(view.root.findAllByProps({ accessibilityLabel: "Search machines" })).toHaveLength(0);
  await act(async () => view.update(fixture.element()));
  fixture.mine.prompt = "New draft";
  await act(async () => remote(view).props.onPress());
  fixture.mine.prompt = "";
  state.focused = fixture.other;
  await act(async () => remote(view).props.onPress());
  expect(fixture.mine.setMetadata).not.toHaveBeenCalled();
  expect(fixture.other.setMetadata).not.toHaveBeenCalled();
  expect(fixture.layout.close).not.toHaveBeenCalled();
  fixture.submit("Mac mini", "host", "other");
  expect(fixture.layout.close).toHaveBeenCalledExactlyOnceWith("machine-chat");
  expect(fixture.tabs.has("machine-other")).toBe(true);
  expect(fixture.tabs.has("machine-chat")).toBe(false);
  await act(async () => view.unmount());
});

it("retires slash choices even when their workspace or origin disappears during navigation", async () => {
  const fixture = registerSlash();
  fixture.submit("Mac mini");
  let view!: ReactTestRenderer;
  await act(async () => { view = create(fixture.element()); });
  fixture.layout.close.mockImplementationOnce(() => { throw Error("Workspace disappeared"); });
  fixture.layout.focus.mockImplementationOnce(() => { throw Error("Origin disappeared"); });
  await act(async () => remote(view).props.onPress());
  expect(fixture.mine.setMetadata).toHaveBeenCalledOnce();
  expect(view.root.findAllByProps({ accessibilityRole: "alert" })).toHaveLength(0);
  state.focused = fixture.other;
  fixture.submit("Mac mini", "host", "other");
  expect(fixture.layout.close).toHaveBeenCalledOnce();
  // A previous unselected picker may disappear before the next invocation.
  fixture.layout.close.mockImplementationOnce(() => { throw Error("Workspace disappeared"); });
  state.focused = fixture.mine;
  expect(() => fixture.submit("Mac mini")).not.toThrow();
  await act(async () => view.update(fixture.element()));
  expect(view.root.findByProps({ accessibilityLabel: "Search machines" }).props.value).toBe("Mac mini");
  await act(async () => view.unmount());
});
