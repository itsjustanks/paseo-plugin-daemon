import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  mine: null as any,
  focused: null as any,
  search: vi.fn(),
  resolve: vi.fn(),
}));
vi.mock("@getpaseo/plugin/client", () => ({
  useComposer: () => f.mine,
  useComposers: (selector: any) => ["agentId" in selector ? f.mine : f.focused],
  useRpc: (contract: any) =>
    contract.name.includes("search") ? f.search : f.resolve,
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({
  ComposerPill: "ComposerPill",
}));
vi.mock("react-native", () => ({
  Pressable: "Pressable",
  Text: "Text",
  View: "View",
  ScrollView: "ScrollView",
  TextInput: "TextInput",
}));
vi.mock("../client/feedback", () => ({
  Sheet: ({ open, children }: any) => (open ? children : null),
}));
vi.mock("../client/kit", () => ({
  Button: (props: any) => <button {...props} />,
  SPACE: { xs: 4, sm: 8 },
  TYPE: { body: {}, secondary: {} },
}));
import { registerChatMentionComposer } from "../client/chat-mentions";
const item = {
  id: "reference-2",
  identifier: "chat-2",
  title: "Chat two",
  url: "paseo-plugin://daemon-link/chat/2",
  text: "Synthetic bounded excerpt",
  resourceType: "chat",
};
let ui: ReactTestRenderer | undefined;
let Component: any;
let Discovery: any;
let client: any;
beforeEach(() => {
  vi.useFakeTimers();
  f.mine = {
    context: "agent",
    prompt: "Keep my draft @",
    attachments: [{ sourceId: "files", item: { id: "existing" } }],
    setPrompt: vi.fn(),
    addAttachment: vi.fn(),
  };
  f.focused = f.mine;
  f.search.mockResolvedValue({
    items: [{ id: "chat-2", title: "Chat two", workspace: "Synthetic" }],
  });
  f.resolve.mockResolvedValue({ item });
  client = {
    composers: (selector: any) =>
      "agentId" in selector
        ? selector.agentId === "chat-current"
          ? [f.mine]
          : []
        : [f.focused],
    addComposerPillItem: vi.fn((entry: any) => {
      Discovery = entry.Component;
      return vi.fn();
    }),
    addComposerItem: vi.fn((entry: any) => {
      Component = entry.Component;
      return vi.fn();
    }),
  };
  registerChatMentionComposer(client);
});
afterEach(async () => {
  if (ui) await act(async () => ui!.unmount());
  ui = undefined;
  vi.useRealTimers();
  vi.clearAllMocks();
});
async function mount() {
  await act(async () => {
    ui = create(<Component host={{ id: "host" }} theme={{ colors: {} }} />);
  });
}
const button = (label: string) =>
  ui!.root.findByProps({ accessibilityLabel: label });
async function press(label: string) {
  await act(async () => button(label).props.onPress());
}
async function loaded() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
}
it.each(["", "Keep my draft", "a@b.example"])("leaves the composer controls empty without a chat mention: %s", async prompt => {
  f.mine.prompt = prompt;
  await mount();
  await loaded();
  expect(ui!.toJSON()).toBeNull();
  expect(f.search).not.toHaveBeenCalled();
});

it("does nothing at startup and leaves ordinary file mentions alone", async () => {
  f.mine.prompt = "check @file.ts";
  await mount();
  await loaded();
  expect(f.search).not.toHaveBeenCalled();
  expect(f.resolve).not.toHaveBeenCalled();
  expect(f.mine.setPrompt).not.toHaveBeenCalled();
});
it("explicit picker attaches once without touching draft or prior attachments", async () => {
  await mount();
  await press("Mention a chat");
  await loaded();
  await press("Attach chat: Chat two");
  expect(f.mine.addAttachment).toHaveBeenCalledExactlyOnceWith({
    sourceId: "hosts",
    item,
  });
  expect(f.mine.setPrompt).not.toHaveBeenCalled();
  expect(f.mine.attachments).toHaveLength(1);
});
it("typed thread marker opens search and cancellation leaves text untouched", async () => {
  f.mine.prompt = "Read @thread:two";
  await mount();
  await loaded();
  expect(f.search).toHaveBeenCalledWith({ query: "two" });
  await act(async () =>
    ui!.root.findByProps({ label: "Cancel chat reference" }).props.onPress()
  );
  await loaded();
  expect(f.mine.addAttachment).not.toHaveBeenCalled();
  expect(f.mine.setPrompt).not.toHaveBeenCalled();
});
it("removes only the captured unchanged typed suffix when the handle stays current", async () => {
  f.mine.prompt = "Read @thread:two";
  await mount();
  await loaded();
  await press("Attach chat: Chat two");
  expect(f.mine.setPrompt).toHaveBeenCalledExactlyOnceWith("Read ");
});
it("does not bind a slow resolution to a newly focused composer before React rerenders", async () => {
  let resolve!: (value: any) => void;
  f.resolve.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    })
  );
  await mount();
  await press("Mention a chat");
  await loaded();
  await press("Attach chat: Chat two");
  const original = f.mine;
  f.focused = { ...original, addAttachment: vi.fn() };
  await act(async () => resolve({ item }));
  expect(original.addAttachment).not.toHaveBeenCalled();
  expect(f.focused.addAttachment).not.toHaveBeenCalled();
  expect(original.setPrompt).not.toHaveBeenCalled();
});
it("cancellation invalidates an already pending selected result", async () => {
  let resolve!: (value: any) => void;
  f.resolve.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    })
  );
  await mount();
  await press("Mention a chat");
  await loaded();
  await press("Attach chat: Chat two");
  await act(async () =>
    ui!.root.findByProps({ label: "Cancel chat reference" }).props.onPress()
  );
  await act(async () => resolve({ item }));
  expect(f.mine.addAttachment).not.toHaveBeenCalled();
});
it("changed composer snapshots invalidate a selected request", async () => {
  let resolve!: (value: any) => void;
  f.resolve.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    })
  );
  await mount();
  await press("Mention a chat");
  await loaded();
  await press("Attach chat: Chat two");
  const previous = f.mine;
  f.mine = { ...previous, prompt: "New words", addAttachment: vi.fn() };
  f.focused = f.mine;
  await act(async () =>
    ui!.update(<Component host={{ id: "host" }} theme={{ colors: {} }} />)
  );
  await act(async () => resolve({ item }));
  expect(previous.addAttachment).not.toHaveBeenCalled();
  expect(f.mine.addAttachment).not.toHaveBeenCalled();
});
it("ignores a row callback retained from an earlier picker", async () => {
  await mount();
  await press("Mention a chat");
  await loaded();
  const stale = button("Attach chat: Chat two").props.onPress;
  await act(async () =>
    ui!.root.findByProps({ label: "Cancel chat reference" }).props.onPress()
  );
  await press("Mention a chat");
  await loaded();
  await act(async () => stale());
  expect(f.resolve).not.toHaveBeenCalled();
});
it("deduplicates registration and tolerates older SDK clients", () => {
  const stop = registerChatMentionComposer(client);
  expect(client.addComposerItem).toHaveBeenCalledOnce();
  expect(registerChatMentionComposer({} as any)).toBeUndefined();
  stop?.();
  stop?.();
});

it("skips self-reference before resolving timeline content", async () => {
  client.composers = vi.fn(client.composers);
  f.search.mockResolvedValueOnce({
    items: [{ id: "chat-current", title: "Current chat" }],
  });
  await mount();
  await press("Mention a chat");
  await loaded();
  await press("Attach chat: Current chat");
  expect(f.resolve).not.toHaveBeenCalled();
  expect(f.mine.addAttachment).not.toHaveBeenCalled();
  expect(JSON.stringify(ui!.toJSON())).toContain("already in this chat");
  expect(
    client.composers.mock.calls.filter(([selector]: any) => selector.agentId)
  ).toEqual([[{ agentId: "chat-current" }]]);
});
it("disposal invalidates a selected result even before unmount", async () => {
  let resolve!: (value: any) => void;
  f.resolve.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    })
  );
  await mount();
  await press("Mention a chat");
  await loaded();
  await press("Attach chat: Chat two");
  registerChatMentionComposer(client)?.();
  await act(async () => resolve({ item }));
  expect(f.mine.addAttachment).not.toHaveBeenCalled();
});
it("keeps newer typed-search results when an older request finishes last", async () => {
  let finish!: (value: any) => void;
  f.search.mockReturnValueOnce(
    new Promise((r) => {
      finish = r;
    })
  );
  f.mine.prompt = "@thread:first";
  await mount();
  await loaded();
  f.mine = { ...f.mine, prompt: "@thread:second" };
  f.focused = f.mine;
  f.search.mockResolvedValueOnce({
    items: [{ id: "second", title: "Second result" }],
  });
  await act(async () =>
    ui!.update(<Component host={{ id: "host" }} theme={{ colors: {} }} />)
  );
  await loaded();
  await act(async () =>
    finish({ items: [{ id: "first", title: "Old result" }] })
  );
  expect(button("Attach chat: Second result")).toBeDefined();
  expect(
    ui!.root.findAllByProps({ accessibilityLabel: "Attach chat: Old result" })
  ).toHaveLength(0);
  expect(f.resolve).not.toHaveBeenCalled();
});
it("forwards an exact agent ID query without resolving unselected rows", async () => {
  await mount();
  await press("Mention a chat");
  await act(async () =>
    button("Search chats to mention").props.onChangeText("agent_123")
  );
  await loaded();
  expect(f.search).toHaveBeenLastCalledWith({ query: "agent_123" });
  expect(f.resolve).not.toHaveBeenCalled();
});

it("explains title-search limits only for incomplete results", async () => {
  f.search.mockResolvedValueOnce({ items: [], incomplete: true });
  await mount();
  await press("Mention a chat");
  await loaded();
  expect(JSON.stringify(ui!.toJSON())).toContain("Enter the exact chat ID");
  await act(async () =>
    button("Search chats to mention").props.onChangeText("older-id")
  );
  await loaded();
  expect(JSON.stringify(ui!.toJSON())).not.toContain("Enter the exact chat ID");
});

const discoveryProps = { agentId: "chat-current", host: { id: "host" }, theme: { colors: {} } };
async function openDiscovery(prompt: string) {
  f.mine.prompt = prompt;
  const openPopover = vi.fn();
  await act(async () => {
    ui = create(<Discovery {...discoveryProps} openPopover={openPopover} />);
  });
  await loaded();
  expect(f.search).not.toHaveBeenCalled();
  expect(f.resolve).not.toHaveBeenCalled();
  expect(f.mine.setPrompt).not.toHaveBeenCalled();
  await act(async () => ui!.root.findByProps({ label: "Chats" }).props.onPress());
  const Search = openPopover.mock.calls[0][0];
  await act(async () => {
    ui!.update(<Search {...discoveryProps} close={vi.fn()} />);
  });
  await loaded();
}

it("offers a quiet bare affordance and searches only on opening Chats", async () => {
  f.search.mockResolvedValueOnce({ items: [] });
  await openDiscovery("@");
  expect(f.search).toHaveBeenCalledExactlyOnceWith({ query: "" });
  expect(JSON.stringify(ui!.toJSON())).not.toContain("No matching chats");
  expect(f.resolve).not.toHaveBeenCalled();
  expect(f.mine.addAttachment).not.toHaveBeenCalled();
});

it("uses the normal title query and attaches only after selection without rewriting the token", async () => {
  await openDiscovery("See @Expenses");
  expect(f.search).toHaveBeenCalledExactlyOnceWith({ query: "Expenses" });
  expect(f.resolve).not.toHaveBeenCalled();
  await press("Attach chat: Chat two");
  expect(f.mine.addAttachment).toHaveBeenCalledExactlyOnceWith({ sourceId: "hosts", item });
  expect(f.mine.setPrompt).not.toHaveBeenCalled();
});

it("leaves an in-flight discovery selection behind when focus changes", async () => {
  let finish!: (value: any) => void;
  f.resolve.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  await openDiscovery("@Expenses");
  await press("Attach chat: Chat two");
  f.focused = { ...f.mine, addAttachment: vi.fn() };
  await act(async () => finish({ item }));
  expect(f.mine.addAttachment).not.toHaveBeenCalled();
  expect(f.focused.addAttachment).not.toHaveBeenCalled();
});

it("does not show discovery on a different focused chat or after native file selection", async () => {
  f.mine.prompt = "@Expenses";
  f.focused = { ...f.mine };
  await act(async () => {
    ui = create(<Discovery {...discoveryProps} openPopover={vi.fn()} />);
  });
  expect(ui!.toJSON()).toBeNull();
  f.focused = f.mine;
  f.mine.prompt = 'See "README"';
  await act(async () => ui!.update(<Discovery {...discoveryProps} openPopover={vi.fn()} />));
  expect(ui!.toJSON()).toBeNull();
  expect(f.search).not.toHaveBeenCalled();
});

it("prefills the explicit control with the same normal query and leaves the original draft", async () => {
  f.mine.prompt = "Find @Expenses";
  await mount();
  await press("Mention a chat");
  await loaded();
  expect(f.search).toHaveBeenCalledExactlyOnceWith({ query: "Expenses" });
  await press("Attach chat: Chat two");
  expect(f.mine.addAttachment).toHaveBeenCalledOnce();
  expect(f.mine.setPrompt).not.toHaveBeenCalled();
});

it.each(["agent", "draft", "new-workspace"])("attaches to the mounted %s handle when stock scoped access returns a separate wrapper or no agent", async context => {
  f.mine.context = context;
  f.focused = context === "agent" ? { ...f.mine, addAttachment: vi.fn() } : undefined;
  f.mine.prompt = "@thread:Chat two";
  await mount();
  await loaded();
  await press("Attach chat: Chat two");
  expect(f.mine.addAttachment).toHaveBeenCalledExactlyOnceWith({sourceId:"hosts",item});
  if (f.focused) expect(f.focused.addAttachment).not.toHaveBeenCalled();
  if (context !== "agent") expect(f.mine.setPrompt).not.toHaveBeenCalled();
});

it("discards a pending attachment when a new workspace draft unmounts", async () => {
  f.mine.context = "new-workspace";
  f.focused = undefined;
  let finish!: (value: any) => void;
  f.resolve.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await mount();
  await press("Mention a chat");
  await loaded();
  await press("Attach chat: Chat two");
  await act(async () => ui!.unmount());
  ui = undefined;
  await act(async () => finish({item}));
  expect(f.mine.addAttachment).not.toHaveBeenCalled();
});
