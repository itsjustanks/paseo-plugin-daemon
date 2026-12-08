import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { defaultBotColor, type Bot, type Profile } from "../shared/bots.ts";
import type { McpConfig } from "../shared/private-mcp.ts";
import { createSerialQueue } from "./serial-queue.ts";
import { readJson, writeJson } from "./json-file.ts";

export type Assistant = Omit<Bot, "running" | "waiting"> & {
  history: string[];
  mcpMainUnverified?: true;
  mcpChatWorkspaceId?: string;
  mcpSecondaryChats?: string[];
  scheduleIds?: string[];
  memories?: unknown[];
  latestEventReport?: string;
};

type StoredAssistant = Assistant & { privateMcp?: McpConfig };

function publicAssistant({ privateMcp: _privateMcp, ...bot }: StoredAssistant): Assistant {
  return bot.primary && bot.id === "primary" && bot.name === "Ally" ? { ...bot, name: "Assistant" } : bot;
}

const initial: Profile = { name: "Assistant", role: "", portrait: "square", color: defaultBotColor };
type StoredPortrait = Profile["portrait"] | "sprout" | "pebble" | "capsule";

function currentPortrait(portrait: StoredPortrait): Profile["portrait"] {
  switch (portrait) {
    case "sprout": return "bun";
    case "pebble": return "riverStone";
    case "capsule": return "pudding";
    default: return portrait;
  }
}

export function newProfile(profile: Pick<Profile, "name"> & Partial<Profile>): Profile {
  return { ...initial, portrait: "bean", ...profile };
}

function defaultBots(): StoredAssistant[] {
  return [{ ...initial, memoryEnabled: true, id: "primary", primary: true, agentId: null, history: [] }];
}

export function createStore(root: string, seedOnRead = true) {
  const file = join(root, "assistants.json");
  const serialized = createSerialQueue();
  const save = (bots: StoredAssistant[], signal?: AbortSignal) => writeJson(file, bots, { indent: 2, signal });
  async function readSaved(): Promise<StoredAssistant[] | null> {
    const stored = await readJson<(Omit<StoredAssistant, "portrait"> & { portrait: StoredPortrait })[] | undefined>(file, undefined);
    return stored === undefined ? null : stored.map((bot) => ({ ...bot, portrait: currentPortrait(bot.portrait), memoryEnabled: bot.memoryEnabled ?? true }));
  }
  async function read(): Promise<StoredAssistant[]> {
    const saved = await readSaved();
    if (saved || !seedOnRead) return saved ?? [];
    const bots = defaultBots();
    await save(bots);
    return bots;
  }
  function find(bots: StoredAssistant[], id: string) {
    const bot = bots.find((item) => item.id === id);
    if (!bot) throw new Error("ASSISTANT_NOT_FOUND");
    return bot;
  }
  const workspace = (id: string) => join(root, "bots", id, "workspace");
  function mutate<T>(work: (bots: StoredAssistant[]) => Promise<T> | T) {
    return serialized(async () => {
      const bots = await read();
      const result = await work(bots);
      if (result !== false) await save(bots);
      return result;
    });
  }
  return {
    snapshot: () => serialized(async () => (await readSaved())?.map(publicAssistant) ?? null),
    initialize: (seedDefault: boolean) => serialized(async () => {
      const saved = await readSaved();
      if (saved && (!seedDefault || saved.length)) return;
      await save(seedDefault ? defaultBots() : []);
    }),
    list: () => serialized(async () => (await read()).map(publicAssistant)),
    get: (id: string) => serialized(async () => publicAssistant(find(await read(), id))),
    readMcp: (id: string) => serialized(async () => find(await read(), id).privateMcp ?? { revision: 0, servers: [] }),
    writeMcp: (id: string, revision: number, config: McpConfig) => mutate((bots) => {
      const bot = find(bots, id);
      if ((bot.privateMcp?.revision ?? 0) !== revision) throw new Error("MCP_CONFLICT");
      bot.privateMcp = config;
    }),
    workspace,
    create: (
      profile: Pick<Profile, "name"> & Partial<Profile> & { memoryEnabled?: boolean },
      { prepare, signal }: { prepare?: (workspace: string) => Promise<void>; signal?: AbortSignal } = {},
    ) => serialized(async () => {
      signal?.throwIfAborted();
      const bots = await read();
      const bot: Assistant = { ...newProfile(profile),
        memoryEnabled: profile.memoryEnabled ?? true, id: randomUUID(), primary: false, agentId: null, history: [] };
      try {
        await prepare?.(workspace(bot.id));
        signal?.throwIfAborted();
        bots.push(bot);
        await save(bots, signal);
      } catch (error) {
        if (prepare) await rm(dirname(workspace(bot.id)), { recursive: true, force: true });
        throw error;
      }
      return bot;
    }),
    update: (id: string, profile: Partial<Profile> & { memoryEnabled?: boolean }) => mutate((bots) => publicAssistant(Object.assign(find(bots, id), profile))),
    remove: (id: string) => mutate((bots) => {
      const bot = find(bots, id);
      bots.splice(bots.indexOf(bot), 1);
      return publicAssistant(bot);
    }),
    bind: (id: string, agentId: string, verified = true, workspaceId?: string) => mutate((bots) => {
      const bot = find(bots, id);
      if (bot.agentId && bot.agentId !== agentId) {
        bot.history.unshift(bot.agentId);
        delete bot.unread;
      }
      if (verified) {
        delete bot.mcpMainUnverified;
        if (workspaceId && bot.mcpChatWorkspaceId !== workspaceId) {
          bot.mcpChatWorkspaceId = workspaceId;
          delete bot.mcpSecondaryChats;
        }
      }
      else if (bot.agentId !== agentId) bot.mcpMainUnverified = true;
      bot.agentId = agentId;
      return publicAssistant(bot);
    }),
    bindSecondaryMcpChat: (id: string, agentId: string, workspaceId: string) => mutate((bots) => {
      const bot = find(bots, id);
      if (bot.mcpChatWorkspaceId !== workspaceId || bot.mcpMainUnverified || !bot.agentId) return false;
      if (!bot.mcpSecondaryChats?.includes(agentId)) bot.mcpSecondaryChats = [...(bot.mcpSecondaryChats ?? []), agentId];
      return true;
    }),
    setSchedule: (id: string, scheduleId: string, owned: boolean) => mutate((bots) => {
      const bot = find(bots, id);
      const ids = bot.scheduleIds ?? [];
      if (ids.includes(scheduleId) === owned) return false;
      bot.scheduleIds = owned ? [...ids, scheduleId] : ids.filter((value) => value !== scheduleId);
      return true;
    }),
    recordResult: (id: string, agentId: string, failed: boolean, permission?: true, event?: { id: string; at: string }) => mutate((bots) => {
      const bot = bots.find((item) => item.id === id);
      if (!bot || bot.history.includes(agentId)) return false;
      if (event) {
        const marker = event.at + ":" + event.id;
        if (bot.latestEventReport && bot.latestEventReport >= marker) return false;
        bot.latestEventReport = marker;
      }
      bot.unread = { id: event?.id ?? randomUUID(), failed, agentId, ...(permission && { permission }) };
      return true;
    }),
    markViewed: (id: string, agentId: string, resultId: string) => mutate((bots) => {
      const bot = find(bots, id);
      if (!bot.unread || (bot.unread.agentId ?? bot.agentId) !== agentId || bot.unread.id !== resultId) return false;
      delete bot.unread;
      return true;
    }),
  };
}
