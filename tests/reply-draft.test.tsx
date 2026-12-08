import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
const draft = vi.hoisted(() => ({
  prompt: "",
  setPrompt: vi.fn(),
  focus: vi.fn(async () => {}),
}));
vi.mock("@getpaseo/plugin/client", () => ({ useComposers: () => [draft] }));
vi.mock("react-native", () => ({ Pressable: "Pressable", Text: "Text" }));
vi.mock("../client/kit", () => ({ TYPE: { secondary: {} } }));
import { readSuggestion, registerReplyDraft } from "../client/reply-draft";
const ready = {
  type: "plugin",
  id: "after-turn",
  pluginId: "prompt-suggestions",
  kind: "prompt-suggestion",
  data: { status: "ready", text: "Run the tests" },
};
it("uses the configured prediction engine and ignores foreign rows", () => {
  expect(readSuggestion(ready)).toEqual({
    id: "after-turn",
    text: "Run the tests",
  });
  expect(readSuggestion({ ...ready, pluginId: "other" })).toBeUndefined();
  expect(
    readSuggestion({ ...ready, data: { status: "dismissed" } })
  ).toBeNull();
  expect(readSuggestion({ type: "user_message" })).toBeNull();
});
it("inserts into the associated empty composer only when accepted and releases the observation", async () => {
  let onEvent!: (message: unknown) => void;
  const stop = Object.assign(vi.fn(), { ready: Promise.resolve() });
  const timeline = {
    subscribe: (callback: typeof onEvent) => {
      onEvent = callback;
      return stop;
    },
    refetch: async () => ({ entries: [{ item: ready }] }),
  };
  const ref = vi.fn(() => ({ timeline })),
    addComposerPillItem = vi.fn();
  registerReplyDraft({
    paseo: { agents: { ref } },
    addComposerPillItem,
  } as never);
  const { Component } = addComposerPillItem.mock.calls[0][0];
  const ui = (
    <Component agentId="chat-1" theme={{ colors: { foreground: "white" } }} />
  );
  let screen!: ReactTestRenderer;
  try {
    await act(async () => {
      screen = create(ui);
    });
    expect(ref).toHaveBeenCalledWith("chat-1");
    const button = () =>
      screen.root.findByProps({ accessibilityRole: "button" });
    expect(draft.setPrompt).not.toHaveBeenCalled();
    draft.prompt = "my draft";
    await act(async () => button().props.onPress());
    expect(draft.setPrompt).not.toHaveBeenCalled();
    draft.prompt = "";
    await act(async () => button().props.onPress());
    expect(draft.setPrompt).toHaveBeenCalledWith("Run the tests");
    expect(screen.toJSON()).toBeNull();
    await act(async () =>
      onEvent({ event: { type: "timeline", item: { ...ready, id: "later" } } })
    );
    expect(button()).toBeDefined();
    await act(async () => onEvent({ event: { type: "turn_started" } }));
    expect(screen.toJSON()).toBeNull();
  } finally {
    await act(async () => screen?.unmount());
    draft.prompt = "";
  }
  expect(stop).toHaveBeenCalled();
});
