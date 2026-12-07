import { afterEach, beforeEach, expect, it } from "vitest";
import { mkdtemp, rm, writeFile, symlink, link, readdir, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { chatPage } from "../server/chat-page";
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
