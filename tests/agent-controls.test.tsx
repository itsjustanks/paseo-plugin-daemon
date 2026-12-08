import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({ values: {} as any, save: vi.fn(), rpc: vi.fn(), saveError: null as string | null }));
vi.mock("@getpaseo/plugin/client", () => ({
  useSettings: () => ({ status: "ready", values: fixture.values, revision: "revision", saving: false, saveError: fixture.saveError, save: fixture.save }),
  useRpc: () => fixture.rpc,
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: undefined, refetch: vi.fn() }) }));
vi.mock("react-native", () => ({ View: "View", Text: "Text" }));
vi.mock("@getpaseo/plugin/client/ui", () => ({ SettingsSection: "SettingsSection", SettingsCard: "SettingsCard", SettingsAction: "SettingsAction", SettingsSelect: "SettingsSelect", SettingsInput: "SettingsInput" }));
vi.mock("../client/kit", () => ({ Meta: "Meta", Note: "Note", SPACE: { row: 8 } }));
import { AgentControlsSettings } from "../client/agent-controls";
import { AgentControlsSettingsSchema } from "../shared/agent-controls";
let ui: ReactTestRenderer;
const render = () => <AgentControlsSettings theme={{ colors: {} } as any} host={{ id: "host", label: "Host" }} workspaceId="workspace" />;
beforeEach(() => {
  fixture.values = AgentControlsSettingsSchema.parse({ categories: { existing: { section: "Keep", subsection: "Keep" } } });
  fixture.save.mockImplementation(async (values, revision) => { expect(revision).toBe("revision"); fixture.values = AgentControlsSettingsSchema.parse(JSON.parse(JSON.stringify(values))); });
});
afterEach(async () => { if (ui) await act(async () => ui.unmount()); vi.clearAllMocks(); });
it("persists warning and classifier preferences through remount without touching existing categories", async () => {
  await act(async () => { ui = create(render()); });
  await act(async () => ui.root.findByProps({ label: "Context warning" }).props.onValueChange("90"));
  await act(async () => ui.update(render()));
  await act(async () => ui.root.findByProps({ label: "Classifier provider ID" }).props.onChangeText("provider"));
  await act(async () => ui.root.findByProps({ label: "Apply classifier provider" }).props.onPress());
  await act(async () => ui.unmount());
  await act(async () => { ui = create(render()); });
  expect(ui.root.findByProps({ label: "Context warning" }).props.value).toBe("90");
  expect(ui.root.findByProps({ label: "Classifier provider ID" }).props.initialValue).toBe("provider");
  expect(fixture.values.categories.existing).toEqual({ section: "Keep", subsection: "Keep" });
  expect(fixture.rpc).not.toHaveBeenCalled();
});
it("requires an explicit model action and refuses to overwrite an existing category", async () => {
  await act(async () => { ui = create(render()); });
  expect(ui.root.findByProps({ label: "Run the selected model once" }).props.disabled).toBe(true);
  await act(async () => ui.root.findByProps({ label: "Skill name" }).props.onChangeText("existing"));
  await act(async () => ui.root.findByProps({ label: "Section" }).props.onChangeText("Replace"));
  await act(async () => ui.root.findByProps({ label: "Subsection" }).props.onChangeText("Replace"));
  expect(ui.root.findByProps({ label: "Save category for an unplaced skill" }).props.disabled).toBe(true);
  expect(fixture.save).not.toHaveBeenCalled(); expect(fixture.rpc).not.toHaveBeenCalled();
});
