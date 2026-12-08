import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { machineKey } from "../shared/thread-machine";
const state = vi.hoisted(() => ({ context: "agent", metadata: {} as Record<string, unknown>, rows: [] as { id: string; name: string; directory: string }[], fail: false }));
vi.mock("@getpaseo/plugin/client", () => ({
  useHosts: () => [{ serverId: "paired", label: "Paired Mac", status: "online" }],
  useComposer: () => ({ context: state.context, agent: { metadata: state.metadata }, setMetadata: async (patch: object) => Object.assign(state.metadata, patch) }),
  useRpc: (rpc: { name: string }) => async () => {
    if (rpc.name.endsWith("list-peers")) return { peers: [{ serverId: "mini", name: "Mac mini" }] };
    if (rpc.name.endsWith("modal.choices")) return { sizes: [{ name: "Light" }], images: ["Base"] };
    if (state.fail) throw Error("Offline");
    return state.rows;
  },
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ Combobox: "Picker" }));
import { registerMachinePicker } from "../client/machine-picker";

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
