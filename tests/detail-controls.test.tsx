import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { Pressable, Text } from "react-native";
import { DetailChoices, DetailField, DetailRow } from "../client/detail-controls";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Text: "Text", TextInput: "TextInput", View: "View", Pressable: "Pressable" }));
const color = { fg: "black", muted: "gray", accent: "blue", border: "gray", borderSubtle: "silver", surface0: "white",
  surface2: "silver", accentWash: "lightblue", disabled: "gray", placeholder: "gray" };

it("keeps the action and expanded editor outside the row's navigation target", async () => {
  const open = vi.fn(), edit = vi.fn();
  let ui!: ReactTestRenderer;
  try {
    await act(async () => { ui = create(<DetailRow color={color} title="Long project name" onPress={open}
      trailing={<Pressable onPress={edit}><Text>Edit</Text></Pressable>} expanded={<DetailField color={color} label="Name" value="Draft" onChangeText={edit} />} />); });
    const [navigate, action] = ui.root.findAllByType(Pressable);
    expect(navigate.findAllByType(Pressable)).not.toContain(action);
    expect(navigate.findAllByType("TextInput" as never)).toHaveLength(0);
    await act(async () => action.props.onPress());
    expect(edit).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
    expect(ui.root.findByType("TextInput" as never).props.value).toBe("Draft");
  } finally { await act(async () => ui?.unmount()); }
});

it("preserves selection and disabled choices at every width", async () => {
  const change = vi.fn();
  let ui!: ReactTestRenderer;
  try {
    await act(async () => { ui = create(<DetailChoices color={color} options={[{ value: "a", label: "One" }, { value: "b", label: "A very long unavailable destination", disabled: true }]}
      value="a" onChange={change} />); });
    const [current, unavailable] = ui.root.findAllByType(Pressable);
    expect(current.props["aria-selected"]).toBe(true);
    const preventDefault = vi.fn();
    current.props.onKeyDown({ key: " ", preventDefault });
    current.props.onKeyDown({ key: " ", repeat: true, preventDefault });
    current.props.onKeyDown({ key: "Enter", preventDefault });
    expect(change.mock.calls).toEqual([["a"]]);
    expect(preventDefault).toHaveBeenCalledTimes(2);
    expect(unavailable.props.onKeyDown).toBeUndefined();
    expect(unavailable.props.disabled).toBe(true);
    expect(unavailable.props.style({ pressed: false })).toMatchObject({ minHeight: 44, maxWidth: "100%" });
  } finally { await act(async () => ui?.unmount()); }
});

it("clears only the search field and keeps the clear action out of an empty search", async () => {
  const change = vi.fn();
  const field = (value: string) => <DetailField label="Search projects" clearLabel="Clear query" color={color} value={value} onChangeText={change} />;
  let ui!: ReactTestRenderer;
  try {
    await act(async () => { ui = create(field("checkout")); });
    await act(async () => ui.root.findByType(Pressable).props.onPress());
    expect(change).toHaveBeenCalledWith("");
    await act(async () => ui.update(field("")));
    expect(ui.root.findAllByType(Pressable)).toHaveLength(0);
  } finally { await act(async () => ui?.unmount()); }
});
