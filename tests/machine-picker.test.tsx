import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { machineKey } from "../shared/thread-machine";
const state = vi.hoisted(() => ({ metadata: {} as Record<string, unknown>, rows: [] as { id: string; name: string; directory: string }[], fail: false }));
vi.mock("@getpaseo/plugin/client", () => ({
  useComposer: () => ({ context: "agent", agent: { metadata: state.metadata }, setMetadata: async (patch: object) => Object.assign(state.metadata, patch) }),
  useRpc: (rpc: { name: string }) => async () => {
    if (rpc.name.endsWith("list-peers")) return { peers: [{ serverId: "mini", name: "Mac mini" }] };
    if (state.fail) throw Error("Offline");
    return state.rows;
  },
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ Combobox: "Picker" }));
import { registerMachinePicker } from "../client/machine-picker";

it("uses native composer pickers, remembers the remote checkout, and keeps the remote selection offline", async () => {
  const addComposerItem = vi.fn(() => () => {});
  registerMachinePicker({ addComposerItem } as never);
  const { Component } = (addComposerItem.mock.calls as unknown as [{ Component: React.ComponentType }][])[0][0];
  let view!: ReactTestRenderer;
  await act(() => { view = create(<Component />); });
  const pickers = () => view.root.findAll(n => n.type as unknown === "Picker");
  const show = () => act(() => view.update(<Component />));
  const [local, mini] = await pickers()[0].props.search({ query: "" });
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
  expect(pickers()[1].props.value.id).toBe("one");
  await pickers()[0].props.onSelect({ item: local }); await show();
  state.fail = true;
  await pickers()[0].props.onSelect({ item: mini }); await show();
  expect(state.metadata[machineKey]).toMatchObject({ serverId: "mini", workspace: null });
  await expect(pickers()[1].props.search({ query: "" })).rejects.toThrow("Offline");
  await act(() => view.unmount());
});
