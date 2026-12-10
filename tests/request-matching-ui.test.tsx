import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  state: { status: "ready", revision: "one", saving: false, saveError: null, values: { enabled: true, maxMatches: 3, maxBytes: 2048 }, save: vi.fn() },
  preview: vi.fn(async () => ({ matches: [{ name: "vercel", description: "Deploy applications", path: "/skills/vercel/SKILL.md", scope: "user", score: 3, terms: ["vercel"] }], note: "One scoped match", truncated: false })),
}));
vi.mock("@getpaseo/plugin/client", () => ({ useSettings: () => f.state, useRpc: () => f.preview }));
vi.mock("react-native", () => ({ ScrollView: "ScrollView", View: "View" }));
vi.mock("@getpaseo/plugin/client/ui", () => ({ SettingsAction: "SettingsAction", SettingsCard: "SettingsCard", SettingsSection: "SettingsSection", SettingsSelect: "SettingsSelect" }));
vi.mock("../client/kit", () => ({ Button: "Button", Meta: "Meta", Note: "Note", SPACE: { md: 16, row: 8, xs: 4 } }));
const { registerMatchingClient, SkillMatchingSettings } = await import("../client/request-matching");
let ui: ReactTestRenderer;
afterEach(async () => { await act(async () => ui?.unmount()); vi.clearAllMocks(); f.state.revision = "one"; f.state.values.enabled = true; });
async function setup(composers = true) {
  const contributions = new Map<string, any>(); const remove = vi.fn();
  const client: any = { addWorkspacePanel: (p: any) => { contributions.set("panel", p); return remove; }, addCommandCenterItem: (p: any) => { contributions.set("command", p); return remove; }, addSlashCommand: (p: any) => { contributions.set("slash", p); return remove; } };
  const draft = { context: "agent", prompt: "Deploy Vercel", setPrompt: vi.fn((text: string) => { draft.prompt = text; }) };
  if (composers) client.composers = () => [draft];
  const dispose = registerMatchingClient(client); const Panel = contributions.get("panel").Component;
  await act(async () => { ui = create(<Panel agentId="chat" host={{ id: "host" }} theme={{ colors: {} }} />); });
  return { contributions, dispose, remove, draft };
}
const press = (label: string) => act(async () => { await ui.root.findByProps({ label }).props.onPress(); });
it("opens a scoped preview, shows metadata, and changes only the draft after consent", async () => {
  const f = await setup(); expect(f.draft.setPrompt).not.toHaveBeenCalled();
  const openPanel = vi.fn(); f.contributions.get("command").onSelect({ agent: { id: "chat" }, openPanel }); expect(openPanel).toHaveBeenCalledWith("skill-matching", { location: "explorer" });
  await press("Preview current draft"); expect(JSON.stringify(ui.toJSON())).toContain("Deploy applications");
  expect(f.draft.setPrompt).not.toHaveBeenCalled();
  await press("Add selected references to draft"); expect(f.draft.setPrompt).toHaveBeenCalledOnce();
  expect(f.draft.prompt).toContain("Deploy Vercel\n\nSelected skill references");
  f.dispose(); expect(f.remove).toHaveBeenCalledTimes(3);
});
it("does not apply a preview after the human edits the draft", async () => {
  const f = await setup(); await press("Preview current draft"); f.draft.prompt = "New request";
  await press("Add selected references to draft"); expect(f.draft.setPrompt).not.toHaveBeenCalled();
  expect(JSON.stringify(ui.toJSON())).toContain("draft or focus changed");
});
it("shows a useful fallback on clients without scoped composer support", async () => {
  await setup(false); expect(JSON.stringify(ui.toJSON())).toContain("no scoped composer API"); expect(f.preview).not.toHaveBeenCalled();
});
it("saves independent matching settings with revision protection", async () => {
  await act(async () => { ui = create(<SkillMatchingSettings theme={{ colors: {} } as any} />); });
  await act(async () => ui.root.findByProps({ label: "Matching" }).props.onValueChange("off"));
  expect(f.state.save).toHaveBeenCalledWith({ enabled: false, maxMatches: 3, maxBytes: 2048 }, "one");
});
it("captures text before the asynchronous preview and respects deletion during that read", async () => {
  const { draft } = await setup();
  const result = { matches: [{ name: "vercel", description: "Deploy", path: "/skills/vercel/SKILL.md", scope: "user", score: 3, terms: ["vercel"] }], note: "Scoped", truncated: false };
  let finish!: (value: typeof result) => void;
  f.preview.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await act(async () => { ui.root.findByProps({ label: "Preview current draft" }).props.onPress(); });
  draft.prompt = "";
  await act(async () => { finish(result); });
  await press("Add selected references to draft");
  expect(draft.setPrompt).not.toHaveBeenCalled();
});
it("previews slash arguments explicitly and retains the preview across panel rerenders", async () => {
  const { draft, contributions } = await setup(); draft.prompt = "";
  const openPanel = vi.fn();
  contributions.get("slash").onSubmit({ agent: { id: "chat" }, args: "Deploy Vercel from slash", openPanel });
  const Panel = contributions.get("panel").Component;
  const render = () => <Panel agentId="chat" host={{ id: "host" }} theme={{ colors: {} }} />;
  await act(async () => ui.update(render()));
  expect(f.preview).not.toHaveBeenCalled(); expect(draft.setPrompt).not.toHaveBeenCalled();
  await press("Preview current draft");
  expect(f.preview).toHaveBeenCalledWith({ agentId: "chat", prompt: "Deploy Vercel from slash", refresh: false });
  await act(async () => ui.update(render()));
  await press("Add selected references to draft");
  expect(draft.prompt).toContain("Deploy Vercel from slash\n\nSelected skill references");
});
