import { join } from "node:path";
import type { Bot } from "../shared/bots";
import { createSerialQueue } from "./serial-queue.ts";
import { readJson, writeJson } from "./json-file.ts";

export type HostCacheEntry = { bots: Bot[]; at: number };

export function createHostCache(root: string) {
  const file = join(root, "host-bots-cache.json");
  const serialized = createSerialQueue();
  const read = () => readJson<Record<string, HostCacheEntry>>(file, {});
  return {
    put: (hostId: string, bots: Bot[]) => serialized(async () => {
      const entries = await read();
      const preview = bots.map((bot) => ({ ...bot, role: "", running: false, waiting: false }));
      if (JSON.stringify(entries[hostId]?.bots) === JSON.stringify(preview)) return;
      entries[hostId] = { bots: preview, at: Date.now() };
      await writeJson(file, entries, { indent: 2 });
    }),
    hasUnlistedOwner: (registered: string[]) => serialized(async () =>
      Object.entries(await read()).some(([id, entry]) => !registered.includes(id) && entry.bots.length > 0)),
    get: (hostId: string) => serialized(async () => (await read())[hostId]),
  };
}
