import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ mode: "automatic", status: "ready", mine: null as any, focused: null as any }));
vi.mock("@getpaseo/plugin/client", () => ({
  useComposers: (s: any) => [s.focused ? state.focused : state.mine],
  useSettings: () => ({ status: state.status, values: { mode: state.mode } }),
}));
vi.mock("react-native", () => ({ Pressable: "Pressable", Text: "Text" }));
vi.mock("../client/kit", () => ({ TYPE: { secondary: {} } }));
import { insertSuggestedDraft, readSuggestion, registerReplyDraft } from "../client/reply-draft";
const ready = { type: "plugin", id: "after-turn", pluginId: "prompt-suggestions", kind: "prompt-suggestion", data: { status: "ready", text: "Run the tests" } };
const message = { type: "assistant_message", id: "reply-1" };
let screens: ReactTestRenderer[];
beforeEach(() => { state.mode = "automatic"; state.status = "ready"; state.mine = { context: "agent", prompt: "", attachments: [{ kind: "image" }], setPrompt: vi.fn() }; state.focused = state.mine; screens = []; });
afterEach(async () => { for (const screen of screens) await act(async () => screen.unmount()); });
const deferred = () => { let resolve!: (value: any) => void; const promise = new Promise<any>(r => { resolve = r; }); return { promise, resolve }; };
function setup(refetch = async () => ({ entries: [{ item: message }, { item: ready }] })) {
  let event!: (m: any) => void;
  const stop = Object.assign(vi.fn(), { ready: Promise.resolve() });
  const addComposerPillItem = vi.fn();
  const ref = vi.fn(() => ({ timeline: { subscribe: (cb: typeof event) => { event = cb; return stop; }, refetch } }));
  const client = { paseo: { agents: { ref } }, composers: (s: any) => [s.focused ? state.focused : state.mine], addComposerPillItem };
  registerReplyDraft(client as never);
  const Component = addComposerPillItem.mock.calls[0][0].Component;
  const ui = (agentId = "chat-1", host = "host-a") => <Component agentId={agentId} host={{ id: host }} theme={{ colors: { foreground: "white" } }} />;
  return { ui, stop, ref, event: (item: any) => event({ event: { type: "timeline", item } }), raw: (e: any) => event({ event: e }) };
}
async function mount(ui: React.ReactElement) { let screen!: ReactTestRenderer; await act(async () => { screen = create(ui); }); screens.push(screen); return screen; }
it("reads only ready predictions from the configured engine", () => {
  expect(readSuggestion(ready)).toEqual({ id: "after-turn", text: "Run the tests" });
  expect(readSuggestion({ ...ready, pluginId: "other" })).toBeUndefined();
  expect(readSuggestion({ ...ready, data: { status: "dismissed" } })).toBeNull();
  expect(readSuggestion({ type: "user_message" })).toBeNull();
});
it("automatically fills editable text without a button, sending, focusing or touching attachments", async () => {
  const f = setup(); const attachments = state.mine.attachments;
  const screen = await mount(f.ui());
  expect(state.mine.setPrompt).toHaveBeenCalledExactlyOnceWith("Run the tests");
  expect(state.mine.attachments).toBe(attachments);
  expect(screen.toJSON()).toBeNull();
});
it.each(["human draft", " "])("preserves existing text %j even after it is cleared", async text => {
  state.mine.prompt = text; const f = setup(); const screen = await mount(f.ui());
  state.mine = { ...state.mine, prompt: "" }; state.focused = state.mine;
  await act(async () => screen.update(f.ui()));
  expect(state.mine.setPrompt).not.toHaveBeenCalled();
});
it("does not restore an applied prediction after clear, repeated events or remount", async () => {
  const f = setup(); const screen = await mount(f.ui());
  await act(async () => { f.event(ready); screen.update(f.ui()); });
  await act(async () => screen.unmount());
  await mount(f.ui());
  expect(state.mine.setPrompt).toHaveBeenCalledTimes(1);
});
it("does not autofill an unfocused chat; focus subscription can apply it later", async () => {
  state.focused = { ...state.mine }; const f = setup(); const screen = await mount(f.ui());
  expect(state.mine.setPrompt).not.toHaveBeenCalled();
  state.focused = state.mine;
  await act(async () => screen.update(f.ui()));
  expect(state.mine.setPrompt).toHaveBeenCalledTimes(1);
});
it("ignores a slow prediction after switching chats", async () => {
  const old = deferred(), next = deferred(); let calls = 0;
  const f = setup(() => ++calls === 1 ? old.promise : next.promise);
  const screen = await mount(f.ui());
  await act(async () => screen.update(f.ui("chat-2")));
  await act(async () => old.resolve({ entries: [{ item: ready }] }));
  expect(state.mine.setPrompt).not.toHaveBeenCalled();
  await act(async () => next.resolve({ entries: [{ item: { ...ready, data: { status: "ready", text: "New chat reply" } } }] }));
  expect(state.mine.setPrompt).toHaveBeenCalledExactlyOnceWith("New chat reply");
  expect(f.ref).toHaveBeenLastCalledWith("chat-2");
});
it("keeps a human draft entered then cleared while prediction loading", async () => {
  const slow = deferred(); const f = setup(() => slow.promise); const screen = await mount(f.ui());
  state.mine = { ...state.mine, prompt: "my words" }; state.focused = state.mine;
  await act(async () => screen.update(f.ui()));
  state.mine = { ...state.mine, prompt: "" }; state.focused = state.mine;
  await act(async () => screen.update(f.ui()));
  await act(async () => slow.resolve({ entries: [{ item: message }, { item: ready }] }));
  expect(state.mine.setPrompt).not.toHaveBeenCalled();
});
it("newer dismissal invalidates an older timeline fetch", async () => {
  const slow = deferred(); const f = setup(() => slow.promise); await mount(f.ui());
  await act(async () => f.event({ ...ready, data: { status: "dismissed" } }));
  await act(async () => slow.resolve({ entries: [{ item: ready }] }));
  expect(state.mine.setPrompt).not.toHaveBeenCalled();
});
it("manual acceptance re-resolves focus and text at the click, not the earlier render", async () => {
  state.mode = "manual"; const f = setup(); const screen = await mount(f.ui());
  const click = screen.root.findByProps({ accessibilityRole: "button" }).props.onPress;
  expect(state.mine.setPrompt).not.toHaveBeenCalled();
  state.focused = { ...state.mine };
  await act(async () => click());
  expect(state.mine.setPrompt).not.toHaveBeenCalled();
  state.focused = state.mine; state.mine.prompt = "new human draft";
  await act(async () => click());
  expect(state.mine.setPrompt).not.toHaveBeenCalled();
});
it("manual acceptance writes once and stale dismissed handlers cannot write", async () => {
  state.mode = "manual"; const f = setup(); const screen = await mount(f.ui());
  const click = screen.root.findByProps({ accessibilityRole: "button" }).props.onPress;
  await act(async () => f.event({ ...ready, data: { status: "dismissed" } }));
  await act(async () => click()); expect(state.mine.setPrompt).not.toHaveBeenCalled();
  await act(async () => f.event(ready));
  await act(async () => screen.root.findByProps({ accessibilityRole: "button" }).props.onPress());
  expect(state.mine.setPrompt).toHaveBeenCalledTimes(1);
});
it.each(["off", "loading"])("does not insert while %s", async mode => {
  if (mode === "off") state.mode = "off"; else state.status = "loading";
  const f = setup(); expect((await mount(f.ui())).toJSON()).toBeNull();
  expect(state.mine.setPrompt).not.toHaveBeenCalled();
});
it("a host mismatch never writes through another installation’s accessor", async () => {
  const f = setup(); const screen = await mount(f.ui());
  state.focused = { ...state.mine };
  await act(async () => screen.update(f.ui("chat-1", "host-b")));
  expect(state.mine.setPrompt).toHaveBeenCalledTimes(1);
  state.focused = state.mine;
  await act(async () => screen.update(f.ui("chat-1", "host-b")));
  expect(state.mine.setPrompt).toHaveBeenCalledTimes(1);
});
it("skips unknown/new composers and old SDKs", () => {
  expect(insertSuggestedDraft(undefined, "a", { id: "p", text: "x" })).toBe(false);
  state.mine.context = "draft";
  expect(insertSuggestedDraft(() => [state.mine], "a", { id: "p", text: "x" })).toBe(false);
  const addComposerPillItem = vi.fn(); registerReplyDraft({ addComposerPillItem } as never);
  expect(addComposerPillItem).not.toHaveBeenCalled();
});

it("a new completed conversation can predict again after a human draft suppressed an earlier one", async () => {
  state.mine.prompt = "my draft";
  const f = setup(); const screen = await mount(f.ui());
  state.mine = { ...state.mine, prompt: "" }; state.focused = state.mine;
  await act(async () => screen.update(f.ui()));
  await act(async () => f.event({ type: "assistant_message", id: "reply-2" }));
  await act(async () => f.event({ ...ready, id: "prediction-2" }));
  expect(state.mine.setPrompt).toHaveBeenCalledTimes(1);
});
it("does not clear a new human edit when a changed conversation hydrates slowly on reopen", async () => {
  const fast = { entries: [{ item: message }, { item: ready }] };
  const slow = deferred(); let calls = 0;
  const f = setup(() => ++calls === 1 ? Promise.resolve(fast) : slow.promise);
  const screen = await mount(f.ui());
  await act(async () => screen.unmount());
  const reopened = await mount(f.ui());
  state.mine = { ...state.mine, prompt: "typed after reopening" }; state.focused = state.mine;
  await act(async () => reopened.update(f.ui()));
  state.mine = { ...state.mine, prompt: "" }; state.focused = state.mine;
  await act(async () => reopened.update(f.ui()));
  await act(async () => slow.resolve({ entries: [{ item: { type: "assistant_message", id: "reply-2" } }, { item: { ...ready, id: "prediction-2" } }] }));
  expect(state.mine.setPrompt).toHaveBeenCalledTimes(1);
});

it("defaults to manual acceptance while retaining saved insertion choices", async () => {
  const { composerPredictionsSettings } = await import("../shared/composer-predictions");
  expect(composerPredictionsSettings.schema.parse({}).mode).toBe("manual");
  for (const mode of ["automatic", "manual", "off"]) {
    expect(composerPredictionsSettings.schema.parse({mode}).mode).toBe(mode);
  }
});
