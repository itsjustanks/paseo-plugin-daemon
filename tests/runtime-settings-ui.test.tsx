import React from "react";
import {act, create, type ReactTestRenderer} from "react-test-renderer";
import {expect, it, vi} from "vitest";
const fixture = vi.hoisted(() => ({rpc: vi.fn(), save: vi.fn()}));
vi.mock("react-native", () => ({View: "View", Text: "Text", ScrollView: "ScrollView", TextInput: "TextInput"}));
vi.mock("@getpaseo/plugin/client", () => ({useComposers: undefined, useRpc: () => fixture.rpc,
  useSettings: () => ({status: "ready", values: {defaultPrompt: "", mode: "automatic"}, revision: "r1", saving: false, save: fixture.save})}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ExternalLink: "ExternalLink", SettingsCard: "SettingsCard", SettingsSection: "SettingsSection", SettingsAction: "SettingsAction", SettingsSelect: "SettingsSelect"}));
vi.mock("../client/kit", () => ({Button: "Button", Meta: "Meta", SPACE: {}, TYPE: {}}));
vi.mock("../client/page-heading", () => ({PageHeading: () => null}));
vi.mock("../client/memories/mode", () => ({ModeProvider: ({children}: any) => children}));
vi.mock("../client/memories/ui", () => ({TokensProvider: ({children}: any) => children, useUi: () => ({})}));
vi.mock("../client/memories/detail", () => ({PromptEditor: () => null}));
import {AgentInstructions} from "../client/instructions";
import {ComposerPredictionsSettings} from "../client/composer-predictions-settings";
const theme = {colors: {}} as any;
it("opens the supported native host picker and checks instruction setup without saving", async () => {
  fixture.rpc.mockResolvedValue({defaultChars: 0, appendedChars: 3379, profiles: 14, profilesWithPrompts: 2});
  let ui!: ReactTestRenderer;
  await act(async () => {ui = create(<AgentInstructions hostId="host" hostLabel="Test host" theme={theme} compact />);});
  expect(ui.root.findByType("ExternalLink" as never).props.href).toBe("paseo://settings/hosts");
  await act(async () => ui.root.findByProps({label: "Check instruction setup"}).props.onPress());
  const notice = ui.root.findByProps({accessibilityLiveRegion: "polite"});
  expect(notice.children.join("")).toContain("appended instructions 3379 characters");
  expect(fixture.save).not.toHaveBeenCalled();
  await act(async () => ui.unmount());
});
it("surfaces failed prediction checks without requesting generation", async () => {
  fixture.rpc.mockRejectedValueOnce(Error("offline"));
  let ui!: ReactTestRenderer;
  await act(async () => {ui = create(<ComposerPredictionsSettings theme={theme} />);});
  await act(async () => ui.root.findByProps({label: "Check prediction setup"}).props.onPress());
  expect(ui.root.findByProps({accessibilityLiveRegion: "polite"}).children.join("")).toContain("Could not check");
  expect(fixture.save).not.toHaveBeenCalled();
  await act(async () => ui.unmount());
});
