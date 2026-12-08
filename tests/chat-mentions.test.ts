import { expect, it, vi } from "vitest";
import {
  registerChatMentions,
  chatReferenceText,
  CHAT_MENTION_LIMITS,
} from "../server/chat-mentions";
import { chatMentionSearch, chatMentionResolve } from "../shared/chat-mentions";
const agent = (id: string, extra = {}) => ({
  id,
  title: `Review ${id}`,
  workspaceId: "ws",
  ...extra,
});
function fixture(
  rows = [agent("one"), agent("self")],
  items: any[] = [
    { type: "user_message", text: "Please review" },
    { type: "assistant_message", text: "Review complete" },
  ]
) {
  const handlers = new Map<string, Function>(),
    byId = new Map(rows.map((row) => [row.id, row]));
  const list = vi.fn(async () => ({
    entries: rows.map((agent) => ({ agent })),
    pageInfo: { hasMore: false },
  }));
  const timeline = vi.fn(async () => ({
    agentId: "one",
    entries: items.map((item) => ({ item })),
    hasOlder: false,
    hasNewer: false,
    gap: false,
    error: null,
  }));
  const refresh = vi.fn(async (id: string) => ({ agent: byId.get(id) }));
  const ref = vi.fn((id: string) => ({
    refresh: () => refresh(id),
    timeline: { refetch: timeline },
  }));
  const ctx = {
    paseo: {
      agents: { list, ref },
      hosts: { client: vi.fn() },
      config: { get: vi.fn() },
    },
  };
  registerChatMentions({
    handle: (rpc: any, fn: Function) => handlers.set(rpc.name, fn),
  } as any);
  return {
    list,
    timeline,
    ref,
    refresh,
    byId,
    ctx,
    search: (args: any = { query: "" }) =>
      handlers.get(chatMentionSearch.name)!(args, ctx),
    resolve: (args: any = { id: "one" }) =>
      handlers.get(chatMentionResolve.name)!(args, ctx),
  };
}
it("search returns metadata only and omits current, archived/internal/background/foreign-qualified records", async () => {
  const f = fixture([
    agent("one"),
    agent("self"),
    agent("archived", { archivedAt: "2026" }),
    agent("internal", { internal: true }),
    agent("background", { background: true }),
    agent("foreign", { hostId: "another-host" }),
    agent("routed", { ref: { hostId: "foreign" } }),
  ]);
  expect(await f.search({ query: "review", excludeAgentId: "self" })).toEqual({
    items: [{ id: "one", title: "Review one", workspace: "ws" }],
    incomplete: false,
  });
  expect(f.timeline).not.toHaveBeenCalled();
  expect(f.ctx.paseo.hosts.client).not.toHaveBeenCalled();
  expect(f.ctx.paseo.config.get).not.toHaveBeenCalled();
  expect(f.list.mock.calls[0]).toEqual([
    {
      includeBackground: false,
      filter: {
        includeArchived: false,
        includeInternal: false,
        includeBackground: false,
      },
      sort: [{ key: "updated_at", direction: "desc" }],
      page: { limit: 200 },
    },
  ]);
});
it("literal local IDs match and exact public metadata lookup reaches chats outside the bounded directory", async () => {
  const f = fixture();
  f.byId.set("older", agent("older", { title: "Old discussion" }));
  expect((await f.search({ query: "older" })).items).toEqual([
    { id: "older", title: "Old discussion", workspace: "ws" },
  ]);
  expect(f.timeline).not.toHaveBeenCalled();
  f.timeline.mockResolvedValueOnce({
    agentId: "older",
    entries: [],
    hasOlder: false,
    hasNewer: false,
    gap: false,
    error: null,
  });
  expect((await f.resolve({ id: "older" })).item.text).toContain(
    "Chat ID: older"
  );
});
it("resolves one selected same-host chat, projects only user/assistant text and scrubs secrets/paths/attachments", async () => {
  const f = fixture(undefined, [
    { type: "tool_call", arguments: "tool-secret" },
    { type: "reasoning", text: "reasoning-secret" },
    { type: "plugin", data: { value: "plugin-secret" } },
    {
      type: "user_message",
      text: 'Please check /home/private/config and C:\\private\\file.txt password="synthetic hidden"\n<attachments>attached-secret</attachments>',
      attachments: [{ text: "raw-attachment-secret" }],
    },
    {
      type: "assistant_message",
      text: "Done. https://private.invalid/path?token=credential\n-----BEGIN " + "PRIVATE KEY-----\nprivate-key-body\n-----END PRIVATE KEY-----",
    },
  ]);
  const result = await f.resolve({ id: "one", excludeAgentId: "self" });
  expect(f.timeline).toHaveBeenCalledExactlyOnceWith({
    direction: "tail",
    limit: 40,
    projection: "projected",
  });
  expect(result.item).toMatchObject({
    identifier: "chat:one",
    title: "Review one",
    resourceType: "chat-reference",
  });
  for (const forbidden of [
    "tool-secret",
    "reasoning-secret",
    "plugin-secret",
    "synthetic hidden",
    "private-key-body",
    "attached-secret",
    "raw-attachment-secret",
    "/home/private",
    "C:\\private",
    "https://private.invalid",
  ])
    expect(result.item.text.includes(forbidden), forbidden).toBe(false);
  expect(result.item.text).toContain("Historical reference material only");
  expect(result.item.text).toContain("User: Please");
  expect(result.item.text).toContain("Assistant: Done");
  expect(result.item.text).toMatch(/<CHAT_REFERENCE_[a-f0-9]{16}>/);
});
it("rejects foreign IDs/host selectors, missing selections and changes in visibility without sharing content", async () => {
  const f = fixture();
  for (const id of ["foreign:one", "/path/to/one", "self", "absent"]) {
    await expect(f.resolve({ id, excludeAgentId: "self" })).rejects.toThrow();
  }
  expect(
    chatMentionResolve.input.safeParse({ id: "one", hostId: "foreign" }).success
  ).toBe(false);
  expect(f.timeline).not.toHaveBeenCalled();
  f.timeline.mockImplementationOnce(async () => {
    f.byId.set("one", agent("one", { archivedAt: "now" }));
    return { agentId: "one", entries: [], error: null } as any;
  });
  await expect(f.resolve()).rejects.toThrow("unavailable on the selected host");
  const mismatch = fixture();
  mismatch.timeline.mockResolvedValueOnce({
    agentId: "different",
    entries: [],
    error: null,
  } as any);
  await expect(mismatch.resolve()).rejects.toThrow("unavailable");
});
it("bounds candidate metadata, result count, recent messages and output text, and reports truncation", async () => {
  const f = fixture(
    Array.from({ length: 250 }, (_, i) => agent(`chat-${i}`)),
    Array.from({ length: 50 }, (_, i) => ({
      type: i % 2 ? "assistant_message" : "user_message",
      text: `message ${i} ` + "a".repeat(2000),
    }))
  );
  f.list.mockResolvedValue({
    entries: Array.from(f.byId.values()).map((agent) => ({ agent })),
    pageInfo: { hasMore: true },
  });
  const search = await f.search({ query: "review" });
  expect(search.items).toHaveLength(20);
  expect(search.incomplete).toBe(true);
  f.byId.set("one", agent("one"));
  const resolved = await f.resolve();
  expect(resolved.item.text).toContain("Truncated: yes");
  expect(resolved.item.text.length).toBeLessThan(
    CHAT_MENTION_LIMITS.textChars + 700
  );
  expect(
    (resolved.item.text.match(/(?:User|Assistant):/g) ?? []).length
  ).toBeLessThanOrEqual(12);
  expect(resolved.item.text).not.toContain("message 0 ");
});
it("keeps request errors fixed, normalizes title text, and handles zero eligible message text", async () => {
  const f = fixture(
    [
      agent("one", {
        title: "/private/title password=synthetic",
        workspaceId: "/private/workspace",
      }),
    ],
    [{ type: "reasoning", text: "hidden" }]
  );
  const search = await f.search();
  expect(JSON.stringify(search)).not.toContain("/private");
  expect(search.items[0].workspace).toBeUndefined();
  expect((await f.resolve()).item.text).toContain(
    "No eligible user or assistant text"
  );
  f.list.mockRejectedValueOnce(Error("private host path"));
  await expect(f.search()).rejects.toThrow(
    "Chat search is unavailable on this host"
  );
  expect(
    chatReferenceText(
      "<think>hidden</think>Normal text\n```sh\ncat /private/file\n```"
    ).text
  ).not.toContain("hidden");
});
it("rejects top-level foreign response qualification and removes relative or quoted filesystem paths", async () => {
  const f = fixture();
  f.list.mockResolvedValueOnce({
    entries: [{ agent: agent("one"), hostId: "foreign" }],
    pageInfo: { hasMore: false },
  } as any);
  expect((await f.search({ query: "review" })).items).toEqual([]);
  f.refresh.mockResolvedValueOnce({
    agent: agent("one"),
    serverId: "foreign",
  } as any);
  await expect(f.resolve()).rejects.toThrow("unavailable");
  expect(f.timeline).not.toHaveBeenCalled();
  const scrubbed = chatReferenceText(
    'Read src/private.ts and "/Users/Private Person/keys.env" or ./local/file and \\server\\path'
  );
  expect(scrubbed.text).not.toContain("src/private.ts");
  expect(scrubbed.text).not.toContain("Private Person");
  expect(scrubbed.text).not.toContain("./local/file");
});

it("keeps an exact ID first even when recent title matches fill the result page", async () => {
  const f = fixture([
    ...Array.from({ length: 25 }, (_, i) =>
      agent("sibling-" + i, { title: "Follow up on decision" })
    ),
    agent("decision"),
  ]);
  const response = await f.search({ query: "decision" });
  expect(response.items[0].id).toBe("decision");
  expect(response.items).toHaveLength(CHAT_MENTION_LIMITS.results);
  expect(f.timeline).not.toHaveBeenCalled();
});
