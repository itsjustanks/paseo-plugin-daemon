import { afterEach, beforeEach, expect, it } from "vitest";
import { mkdtemp, rm, writeFile, symlink, link, readdir, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { registerChatPages, chatPage, saveChatPage } from "../server/chat-page";
import { PAGE_BYTES, pageAuthorPrompt } from "../shared/chat-page";

let home: string;
beforeEach(async () => { home = await mkdtemp(join(tmpdir(), "tools-pages-")); });
afterEach(async () => { await rm(home, { recursive: true, force: true }); });

it("opens without creating storage and keeps neighboring chats separate", async () => {
  const first = await chatPage(home, "../chat");
  expect(await readdir(home)).toEqual([]);
  expect(first.path).toMatch(/pages[/\\][\da-f]{64}[/\\]index.html$/);
  expect((await chatPage(home, "../chat", true)).path).toBe(first.path);
  await writeFile(first.path, "<h1>Decision</h1>");
  const published = await chatPage(home, "../chat");
  expect(published.html).toBe("<h1>Decision</h1>");
  expect((await chatPage(home, "chat")).html).toBeNull();
  await writeFile(first.path, "<h1>Reviewed decision</h1>");
  expect((await chatPage(home, "../chat")).revision).not.toBe(published.revision);
  expect(pageAuthorPrompt(first.path)).toContain(JSON.stringify(first.path));
  expect(pageAuthorPrompt(first.path)).toContain("render_ui");
});

it("refuses symbolic and hard links and oversized files", async () => {
  const { path } = await chatPage(home, "one", true);
  const other = join(home, "other");
  await writeFile(other, "other");
  await symlink(other, path);
  await expect(chatPage(home, "one")).rejects.toThrow();
  await rm(path);
  await link(other, path);
  await expect(chatPage(home, "one")).rejects.toThrow();
  await rm(path);
  await writeFile(path, Buffer.alloc(PAGE_BYTES + 1));
  await expect(chatPage(home, "one")).rejects.toThrow("512 KiB");
  const two = await chatPage(home, "two");
  await mkdir(join(home, "external"));
  await symlink(join(home, "external"), dirname(two.path));
  await expect(chatPage(home, "two", true)).rejects.toThrow();
});

it("rejects missing chats and denies authoring for archived chats before touching storage", async () => {
  const handlers = new Map<string, (args: { agentId: string }, ctx: unknown) => Promise<unknown>>();
  registerChatPages({ handle(contract: { name: string }, fn: never) { handlers.set(contract.name, fn); } } as never);
  const ctx = (agent: unknown) => ({ paseo: { agents: { ref: () => ({ refresh: async () => ({ agent }) }) } } });
  await expect(handlers.get("daemon-link.pages.read")!({ agentId: "deleted" }, ctx(null))).rejects.toThrow("unavailable");
  await expect(handlers.get("daemon-link.pages.prepare")!({ agentId: "archived" }, ctx({ id: "archived", archivedAt: 1 }))).rejects.toThrow("active chat");
});

it("persists agent-authored pages across opens and rejects racing or stale edits", async () => {
  const first = await saveChatPage(home, "chat", "<p>First</p>", null);
  expect((await chatPage(home, "chat")).revision).toBe(first.revision);
  const edits = await Promise.allSettled(["A", "B"].map(html => saveChatPage(home, "chat", html, first.revision)));
  expect(edits.map(edit => edit.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect((await chatPage(home, "chat")).html).toBe("A");
  expect((await chatPage(home, "other")).html).toBeNull();
  await expect(saveChatPage(home, "other", "🙂".repeat(PAGE_BYTES / 2), null)).rejects.toThrow("512 KiB");
});
