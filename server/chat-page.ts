import { randomUUID, createHash } from "node:crypto";
import { constants } from "node:fs";
import fs from "node:fs/promises";
import { join } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { PAGE_BYTES, prepareChatPage, readChatPage } from "../shared/chat-page";
import { paseoHome } from "./memories/env";

const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const missing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === "ENOENT";

export async function chatPageDirectory(home: string, agentId: string, prepare = false) {
  let dir = await fs.realpath(home);
  const parts = ["plugin-data", "daemon-link", "pages", digest(agentId)];
  const path = join(dir, ...parts);
  for (const part of parts) {
    dir = join(dir, part);
    if (prepare) await fs.mkdir(dir, { mode: 0o700 }).catch(e => { if (e.code !== "EEXIST") throw e; });
    const stat = await fs.lstat(dir).catch(e => { if (!missing(e)) throw e; return null; });
    if (!stat) return { path, exists: false };
    if (!stat.isDirectory() || await fs.realpath(dir) !== dir) throw Error("Page storage contains a linked or invalid directory.");
  }
  return { path, exists: true };
}

export async function chatPage(home: string, agentId: string, prepare = false) {
  const dir = await chatPageDirectory(home, agentId, prepare);
  const path = join(dir.path, "index.html");
  if (prepare || !dir.exists) return { path, html: null, revision: null };
  const file = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(e => {
    if (!missing(e)) throw Error("The page could not be opened as a regular file.");
    return null;
  });
  if (!file) return { path, html: null, revision: null };
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || await fs.realpath(path) !== path) throw Error("Pages require a regular, unlinked file.");
    if (stat.size > PAGE_BYTES) throw Error("The page exceeds 512 KiB. Reduce embedded assets and refresh.");
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = (await file.read(bytes, offset, bytes.length - offset, offset)).bytesRead;
      if (!count) throw Error("The page changed during the read. Refresh to try again.");
      offset += count;
    }
    const after = await file.stat();
    if (after.size !== stat.size || after.ctimeMs !== stat.ctimeMs) throw Error("The page changed during the read. Refresh to try again.");
    return { path, html: bytes.toString("utf8"), revision: digest(bytes) };
  } finally { await file.close(); }
}

// Serialize the revision check and replacement across all agent-tool calls in this daemon.
let lastSave: Promise<unknown> = Promise.resolve();
export function saveChatPage(home: string, agentId: string, html: string, expectedRevision: string | null) {
  const save = lastSave.then(async () => {
    if (!html.trim() || Buffer.byteLength(html) > PAGE_BYTES) throw Error("Supply a non-empty HTML page of at most 512 KiB.");
    const current = await chatPage(home, agentId);
    if (current.revision !== expectedRevision) throw Error("The page changed. Read its latest revision before editing.");
    const { path } = await chatPage(home, agentId, true);
    const tmp = path + "." + randomUUID();
    await fs.writeFile(tmp, html, { mode: 0o600, flag: "wx" });
    try { await fs.rename(tmp, path); } finally { await fs.rm(tmp, { force: true }); }
    return { revision: digest(html), open: "/pages" };
  });
  lastSave = save.catch(() => undefined);
  return save;
}

export function registerChatPages(server: PluginServerContext) {
  server.handle(readChatPage, async ({ agentId }, { paseo }) => {
    const current = (await paseo.agents.ref(agentId).refresh())?.agent;
    if (!current || current.id !== agentId) throw Error("Chat unavailable on this host.");
    return chatPage(paseoHome(), agentId);
  });
  server.handle(prepareChatPage, async ({ agentId }, { paseo }) => {
    const current = (await paseo.agents.ref(agentId).refresh())?.agent;
    if (!current || current.id !== agentId || current.archivedAt) throw Error("Open an active chat to author its page.");
    return { path: (await chatPage(paseoHome(), agentId, true)).path };
  });
}
