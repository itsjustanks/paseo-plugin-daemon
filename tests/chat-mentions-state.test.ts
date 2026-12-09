import { expect, it, vi } from "vitest";
import {
  attachChatReference,
  normalChatQuery,
  threadMarker,
  type MentionComposer,
} from "../client/chat-mentions-state";
const item = {
  id: "chat-2",
  identifier: "chat-2",
  title: "Other chat",
  url: "paseo-plugin://daemon-link/chat/chat-2",
  text: "Bounded excerpt",
  resourceType: "chat",
};
function composer(prompt = "hello @thread:other"): MentionComposer {
  return {
    context: "agent",
    prompt,
    attachments: [],
    setPrompt: vi.fn(),
    addAttachment: vi.fn(),
  };
}
it("recognizes only the explicit terminal thread marker", () => {
  expect(threadMarker("hello @thread:other")).toEqual({
    start: 6,
    text: "@thread:other",
    query: "other",
  });
  expect(threadMarker("@thread:")).toMatchObject({ query: "" });
  for (const prompt of [
    "@file.ts",
    "hello@thread:other",
    "@thread:test\nmore",
    "@thread:" + "a".repeat(201),
  ])
    expect(threadMarker(prompt)).toBeNull();
});
it("adds through hosts without changing attachments or sending", () => {
  const c = composer(),
    read = () => c;
  const old = c.attachments;
  expect(attachChatReference(read, c, item, threadMarker(c.prompt))).toBe(
    "attached"
  );
  expect(c.addAttachment).toHaveBeenCalledExactlyOnceWith({
    sourceId: "hosts",
    item,
  });
  expect(c.setPrompt).toHaveBeenCalledWith("hello ");
  expect(c.attachments).toBe(old);
});
it("refuses exact-focus races including identical prompts", () => {
  const c = composer(),
    other = composer();
  expect(attachChatReference(() => other, c, item, null)).toBe("stale");
  expect(c.addAttachment).not.toHaveBeenCalled();
});
it("does not write prompt after attachment publishes another snapshot", () => {
  const c = composer(),
    other = composer();
  let focused = c;
  c.addAttachment = vi.fn(() => {
    focused = other;
  });
  expect(
    attachChatReference(() => focused, c, item, threadMarker(c.prompt))
  ).toBe("attached");
  expect(c.setPrompt).not.toHaveBeenCalled();
});
it("preserves changed text and cancels safely if attachment throws", () => {
  const c = composer();
  c.addAttachment = vi.fn(() => {
    c.prompt = "edited @thread:other";
  });
  attachChatReference(() => c, c, item, threadMarker(c.prompt));
  expect(c.setPrompt).not.toHaveBeenCalled();
  const bad = composer();
  bad.addAttachment = vi.fn(() => {
    throw Error("unregistered source");
  });
  expect(() =>
    attachChatReference(() => bad, bad, item, threadMarker(bad.prompt))
  ).toThrow();
  expect(bad.setPrompt).not.toHaveBeenCalled();
});
it("deduplicates stable source/item ids and bounds text", () => {
  const c = composer();
  c.attachments = [{ sourceId: "hosts", item }];
  expect(attachChatReference(() => c, c, item, null)).toBe("duplicate");
  expect(c.addAttachment).not.toHaveBeenCalled();
  const other = composer();
  attachChatReference(
    () => other,
    other,
    { ...item, text: "a".repeat(20000) },
    null
  );
  expect(
    vi.mocked(other.addAttachment).mock.calls[0][0].item.text
  ).toHaveLength(16000);
});

it.each([
  ["@", ""],
  ["Check @", ""],
  ["Check @Expenses", "Expenses"],
  ["Read @Dépenses-2026", "Dépenses-2026"],
])("discovers chats for a standalone trailing token in %j", (prompt, query) => {
  expect(normalChatQuery(prompt)).toBe(query);
});

it.each([
  "person@example",
  "person@example.test",
  "path/@Expenses",
  "path\\@Expenses",
  "@file.ext",
  "@src/file",
  "@src\\file",
  '"README"',
  '"src/file.ts"',
  "Read @Expenses ",
  "Read @Expenses\n",
  "@thread:Expenses",
  "@@Expenses",
  "@" + "a".repeat(201),
])("leaves %j outside normal chat discovery", (prompt) => {
  expect(normalChatQuery(prompt)).toBeUndefined();
});
