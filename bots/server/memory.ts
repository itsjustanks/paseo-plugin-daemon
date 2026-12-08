import { createHash, randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { MEMORY_CATEGORIES, type Memory, type MemoryCategory, type MemoryHistoryItem } from "../shared/bots.ts";
import { createKeyedSerialQueue } from "./serial-queue.ts";
import type { Assistant } from "./store.ts";
import { readJson, writeJson } from "./json-file.ts";

export interface MemoryCacheCategory {
  category: MemoryCategory;
  count: number;
  l0: string;
  topTags: string[];
  l1Preview: string[];
}

export interface MemoryCache {
  version: 1;
  builtAt: string;
  nextExpiresAt?: string;
  categories: Record<MemoryCategory, MemoryCacheCategory>;
  inverted: Record<string, string[]>;
}

export interface ConflictCandidate {
  id: string;
  uri: string;
  category: MemoryCategory;
  revision: number;
  l0: string;
  l1: string;
  similarity: number;
}

export type UpsertResult =
  | { status: "applied"; entry: Memory }
  | { status: "conflict_candidates"; candidates: ConflictCandidate[] };

type StoreReader = { get(id: string): Promise<Assistant> };

const CACHE_VERSION = 1;
const MAX_HISTORY = 10;

function clip(value: string, max: number) {
  const clean = value.trim().replace(/\s+/g, " ");
  if (clean.length <= max) return clean;
  return clean.slice(0, Math.max(1, max - 1)).trimEnd() + "…";
}

export function deriveL0(l2: string, explicit?: string) {
  if (explicit?.trim()) return clip(explicit, 120);
  const firstLine = l2.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? l2.trim();
  const sentence = firstLine.match(/^(.{1,120}?[。！？.!?])(?:\s|$)/);
  return sentence ? sentence[1] : clip(firstLine, 120);
}

export function deriveL1(l2: string, explicit?: string) {
  if (explicit?.trim()) return clip(explicit, 800);
  return clip(l2, 400);
}

function slugFromText(category: MemoryCategory, text: string) {
  const ascii = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  if (ascii.length >= 3) return ascii;
  const hash = createHash("sha1").update(category + ":" + text).digest("hex").slice(0, 8);
  return (ascii ? ascii + "-" : "item-") + hash;
}

function allocateUri(category: MemoryCategory, l0: string, entries: Memory[], preferred?: string, selfId?: string) {
  const used = new Set(entries.filter((item) => item.id !== selfId).map((item) => item.uri));
  if (preferred) {
    const match = preferred.match(/^mem:\/\/([a-z]+)\/([a-z0-9-]+)$/);
    if (match && match[1] === category && !used.has(preferred)) return preferred;
  }
  const base = `mem://${category}/${slugFromText(category, l0)}`;
  if (!used.has(base)) return base;
  for (let suffix = 2; suffix < 1000; suffix++) {
    const candidate = `${base}-${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${randomUUID().slice(0, 6)}`;
}

export function tokenize(text: string): string[] {
  const normalized = text.toLowerCase();
  const tokens: string[] = [];
  const latin = normalized.match(/[a-z0-9_]+/g) ?? [];
  for (const word of latin) tokens.push(word);
  const cjkRuns = normalized.match(/[\u4e00-\u9fff]+/g) ?? [];
  for (const run of cjkRuns) {
    if (run.length === 1) {
      tokens.push(run);
      continue;
    }
    for (let i = 0; i < run.length - 1; i++) tokens.push(run.slice(i, i + 2));
  }
  return tokens;
}

function uniqueTokens(text: string) {
  return [...new Set(tokenize(text))];
}

function isExpired(entry: Memory, nowMs = Date.now()) {
  if (!entry.expiresAt) return false;
  const ts = Date.parse(entry.expiresAt);
  return Number.isFinite(ts) && ts <= nowMs;
}

function isActive(entry: Memory, nowMs = Date.now()) {
  return !entry.archived && !isExpired(entry, nowMs);
}

function appendHistory(history: MemoryHistoryItem[], item: MemoryHistoryItem) {
  const next = [...history, item];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

function jaccard(a: string[], b: string[]) {
  if (!a.length || !b.length) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let shared = 0;
  for (const token of setA) if (setB.has(token)) shared++;
  return shared / (setA.size + setB.size - shared);
}

function dedupeStrings(values: string[] | undefined, max: number) {
  if (!values?.length) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const clean = raw.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

function sortActive(entries: Memory[]) {
  return [...entries].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.importance !== b.importance) return b.importance - a.importance;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

function buildCache(entries: Memory[]): MemoryCache {
  const active = entries.filter((entry) => isActive(entry));
  const inverted: Record<string, string[]> = {};
  const categories = {} as Record<MemoryCategory, MemoryCacheCategory>;
  for (const category of MEMORY_CATEGORIES) {
    const catEntries = sortActive(active.filter((item) => item.category === category));
    const tagCounts = new Map<string, number>();
    for (const entry of catEntries) {
      for (const tag of entry.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
    const topTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([tag]) => tag);
    const l0 = catEntries.length
      ? `${catEntries.length} 条${topTags.length ? `（${topTags.slice(0, 3).join("、")}）` : ""}：${catEntries[0].l0}`
      : "暂无记忆";
    categories[category] = {
      category,
      count: catEntries.length,
      l0: clip(l0, 120),
      topTags,
      l1Preview: catEntries.slice(0, 5).map((item) => item.l0),
    };
  }
  let nextExpiresTs = Infinity;
  let nextExpiresAt: string | undefined;
  for (const entry of active) {
    if (entry.expiresAt) {
      const ts = Date.parse(entry.expiresAt);
      if (Number.isFinite(ts) && ts < nextExpiresTs) {
        nextExpiresTs = ts;
        nextExpiresAt = entry.expiresAt;
      }
    }
    const tokens = uniqueTokens([entry.l0, entry.l1, entry.l2, ...entry.tags, ...entry.entities].join(" "));
    for (const token of tokens) {
      (inverted[token] ??= []).push(entry.id);
    }
  }
  return { version: CACHE_VERSION, builtAt: new Date().toISOString(), nextExpiresAt, categories, inverted };
}

export function createMemoryStore(root: string, legacyStore?: StoreReader) {
  const queueFor = createKeyedSerialQueue<string>();

  function botDir(botId: string) {
    return join(root, "bots", botId);
  }
  function memoriesFile(botId: string) {
    return join(botDir(botId), "memories.json");
  }
  function cacheFile(botId: string) {
    return join(botDir(botId), "memory-cache.json");
  }

  async function migrateLegacy(botId: string): Promise<Memory[]> {
    if (!legacyStore) return [];
    let legacyBot: Assistant;
    try {
      legacyBot = await legacyStore.get(botId);
    } catch {
      return [];
    }
    const raw = (legacyBot as { memories?: Array<{ id?: string; text?: string; source?: "bot" | "user"; updated?: string; revision?: number }> }).memories;
    if (!Array.isArray(raw) || !raw.length) return [];
    const entries: Memory[] = [];
    for (const item of raw) {
      const l2 = typeof item.text === "string" ? item.text.trim() : "";
      if (!l2) continue;
      const l0 = deriveL0(l2);
      const l1 = deriveL1(l2);
      const source = item.source === "bot" ? "bot" : "user";
      const updatedAt = item.updated || new Date().toISOString();
      const revision = typeof item.revision === "number" && item.revision >= 1 ? item.revision : 1;
      const id = item.id || randomUUID();
      entries.push({
        id,
        uri: allocateUri("facts", l0, entries, undefined, id),
        category: "facts",
        l0,
        l1,
        l2,
        tags: [],
        entities: [],
        importance: 3,
        pinned: false,
        source,
        archived: false,
        revision,
        createdAt: updatedAt,
        updatedAt,
        accessCount: 0,
        history: [{ revision, action: "add", by: source, at: updatedAt, reason: "migrated" }],
      });
    }
    if (entries.length) await writeJson(memoriesFile(botId), entries, { indent: 2 });
    return entries;
  }

  async function readEntries(botId: string) {
    const entries = await readJson<Memory[] | undefined>(memoriesFile(botId), undefined);
    return entries === undefined ? migrateLegacy(botId) : entries;
  }

  async function saveEntries(botId: string, entries: Memory[]) {
    await writeJson(memoriesFile(botId), entries, { indent: 2 });
    await writeJson(cacheFile(botId), buildCache(entries), { indent: 2 });
  }

  async function ensureCache(botId: string, entries: Memory[]): Promise<MemoryCache> {
    try {
      const parsed = JSON.parse(await readFile(cacheFile(botId), "utf8")) as MemoryCache;
      const ttlStillValid = !parsed?.nextExpiresAt || Date.parse(parsed.nextExpiresAt) > Date.now();
      if (parsed?.version === CACHE_VERSION && parsed.categories && parsed.inverted && ttlStillValid) return parsed;
    } catch {
      // Fall through to rebuild cache on missing or invalid file.
    }
    const rebuilt = buildCache(entries);
    await writeJson(cacheFile(botId), rebuilt, { indent: 2 });
    return rebuilt;
  }

  function resolveTarget(entries: Memory[], target: string) {
    return entries.find((item) => item.id === target || item.uri === target);
  }

  function scoreSearch(entries: Memory[], cache: MemoryCache, query: string, options?: {
    category?: MemoryCategory;
    tags?: string[];
    minImportance?: number;
  }) {
    const active = entries.filter((entry) => {
      if (!isActive(entry)) return false;
      if (options?.category && entry.category !== options.category) return false;
      if (options?.minImportance && entry.importance < options.minImportance) return false;
      if (options?.tags?.length && !options.tags.some((tag) => entry.tags.includes(tag))) return false;
      return true;
    });
    if (!active.length) return [];

    const queryTokens = uniqueTokens(query);
    const queryLower = query.trim().toLowerCase();
    const totalDocs = Math.max(1, active.length);
    const nowMs = Date.now();

    const scored = active.map((entry) => {
      const l0Lower = entry.l0.toLowerCase();
      const l1Lower = entry.l1.toLowerCase();
      const l2Lower = entry.l2.toLowerCase();
      const tagLower = entry.tags.map((item) => item.toLowerCase());
      const entityLower = entry.entities.map((item) => item.toLowerCase());
      const l0Tokens = new Set(tokenize(l0Lower));
      const l1Tokens = new Set(tokenize(l1Lower));
      const l2Tokens = new Set(tokenize(l2Lower));
      const tagTokens = new Set(tokenize([...tagLower, ...entityLower].join(" ")));

      let weightedMatches = 0;
      let maxPossible = 0;
      let tagHits = 0;
      for (const token of queryTokens) {
        const df = Math.max(1, cache.inverted[token]?.length ?? 1);
        const idf = Math.log(1 + totalDocs / df) + 1;
        maxPossible += 1.5 * idf;
        let fieldBest = 0;
        if (l0Tokens.has(token)) fieldBest = Math.max(fieldBest, 1.5);
        if (l1Tokens.has(token)) fieldBest = Math.max(fieldBest, 1.2);
        if (l2Tokens.has(token)) fieldBest = Math.max(fieldBest, 0.8);
        weightedMatches += fieldBest * idf;
        if (tagTokens.has(token)) tagHits++;
      }

      let textRelevance = maxPossible > 0 ? Math.min(1, weightedMatches / maxPossible) : 0;
      if (queryLower.length >= 2) {
        if (l0Lower.includes(queryLower)) textRelevance = Math.min(1, textRelevance + 0.35);
        else if (l1Lower.includes(queryLower)) textRelevance = Math.min(1, textRelevance + 0.25);
        else if (l2Lower.includes(queryLower)) textRelevance = Math.min(1, textRelevance + 0.15);
      }

      const exactTagMatch = tagLower.some((tag) => queryLower.includes(tag) || tag.includes(queryLower))
        || entityLower.some((entity) => queryLower.includes(entity) || entity.includes(queryLower));
      const tagEntityMatch = queryTokens.length
        ? Math.min(1, tagHits / queryTokens.length + (exactTagMatch ? 0.5 : 0))
        : (exactTagMatch ? 1 : 0);

      const ageDays = Math.max(0, (nowMs - Date.parse(entry.updatedAt || entry.createdAt)) / 86_400_000);
      const recencyDecay = 1 / (1 + ageDays / 30);
      const relevanceSignal = textRelevance + tagEntityMatch;
      if (relevanceSignal <= 0) return null;

      const score = 0.50 * textRelevance + 0.25 * tagEntityMatch + 0.15 * (entry.importance / 5) + 0.10 * recencyDecay
        + (entry.pinned ? 0.03 : 0);
      return { entry, score: Number(score.toFixed(4)) };
    }).filter((item): item is { entry: Memory; score: number } => item !== null);

    scored.sort((a, b) => b.score - a.score || b.entry.importance - a.entry.importance);
    return scored;
  }

  type MemoryAuthor = MemoryHistoryItem["by"];

  function checkRevision(entry: Memory, revision?: number) {
    if (entry.revision !== revision) throw new Error("MEMORY_CONFLICT");
  }

  async function setArchived(botId: string, entries: Memory[], index: number,
    action: "forget" | "restore", by: MemoryAuthor, reason?: string,
  ) {
    const previous = entries[index];
    const revision = previous.revision + 1;
    const at = new Date().toISOString();
    const archived = action === "forget";
    const entry = { ...previous, archived, pinned: archived ? false : previous.pinned, revision, updatedAt: at,
      history: appendHistory(previous.history, { revision, action, by, at, reason }) };
    entries[index] = entry;
    await saveEntries(botId, entries);
    return entry;
  }

  return {
    listEntries: (botId: string, options?: {
      category?: MemoryCategory;
      query?: string;
      pinnedOnly?: boolean;
      includeArchived?: boolean;
    }) => queueFor(botId)(async () => {
      const entries = await readEntries(botId);
      const q = options?.query?.trim().toLowerCase();
      return entries.filter((entry) => {
        if (!options?.includeArchived && entry.archived) return false;
        if (options?.category && entry.category !== options.category) return false;
        if (options?.pinnedOnly && !entry.pinned) return false;
        if (q) {
          const hay = [entry.l0, entry.l1, entry.l2, entry.uri, ...entry.tags, ...entry.entities].join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }).sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
    }),

    ls: (botId: string, options?: { category?: MemoryCategory; includeArchived?: boolean }) => queueFor(botId)(async () => {
      const entries = await readEntries(botId);
      const cache = await ensureCache(botId, entries);
      const filtered = entries.filter((entry) => options?.includeArchived ? true : isActive(entry));
      if (options?.category) {
        const items = sortActive(filtered.filter((entry) => entry.category === options.category));
        return {
          category: options.category,
          summary: cache.categories[options.category],
          entries: items.map(({ id, uri, category, l0, importance, pinned, tags, updatedAt, archived, expiresAt, revision }) => ({
            id, uri, category, l0, importance, pinned, tags, updatedAt, archived, expiresAt, revision,
          })),
        };
      }
      const pinned = sortActive(filtered.filter((entry) => entry.pinned)).map(({ id, uri, category, l0, importance, revision }) => ({
        id, uri, category, l0, importance, revision,
      }));
      return {
        categories: MEMORY_CATEGORIES.map((category) => cache.categories[category]),
        pinned,
      };
    }),

    search: (botId: string, input: {
      query: string;
      category?: MemoryCategory;
      tags?: string[];
      minImportance?: number;
      detailLevel?: "l0" | "l1";
      limit?: number;
    }) => queueFor(botId)(async () => {
      const entries = await readEntries(botId);
      const cache = await ensureCache(botId, entries);
      const limit = input.limit ?? 8;
      const matches = scoreSearch(entries, cache, input.query, input).slice(0, limit);
      return {
        results: matches.map(({ entry, score }) => ({
          id: entry.id,
          uri: entry.uri,
          category: entry.category,
          score,
          l0: entry.l0,
          ...(input.detailLevel === "l1" ? { l1: entry.l1 } : {}),
          tags: entry.tags,
          entities: entry.entities,
          importance: entry.importance,
          pinned: entry.pinned,
          revision: entry.revision,
          updatedAt: entry.updatedAt,
        })),
      };
    }),

    overview: (botId: string, input: { category?: MemoryCategory; targets?: string[] }) => queueFor(botId)(async () => {
      const entries = await readEntries(botId);
      const cache = await ensureCache(botId, entries);
      const active = entries.filter((entry) => isActive(entry));
      let selected: Memory[];
      if (input.targets?.length) {
        selected = input.targets
          .map((target) => resolveTarget(active, target))
          .filter((item): item is Memory => Boolean(item));
      } else if (input.category) {
        selected = sortActive(active.filter((item) => item.category === input.category));
      } else {
        selected = sortActive(active).slice(0, 12);
      }
      return {
        ...(input.category ? { categorySummary: cache.categories[input.category] } : {}),
        entries: selected.map(({ id, uri, category, l0, l1, tags, entities, importance, pinned, revision, updatedAt }) => ({
          id, uri, category, l0, l1, tags, entities, importance, pinned, revision, updatedAt,
        })),
      };
    }),

    read: (botId: string, input: { target: string; includeHistory?: boolean }) => queueFor(botId)(async () => {
      const entries = await readEntries(botId);
      const index = entries.findIndex((item) => item.id === input.target || item.uri === input.target);
      if (index === -1) throw new Error("MEMORY_NOT_FOUND");
      const now = new Date().toISOString();
      const updated: Memory = {
        ...entries[index],
        lastAccessedAt: now,
        accessCount: entries[index].accessCount + 1,
      };
      entries[index] = updated;
      await writeJson(memoriesFile(botId), entries, { indent: 2 });
      const { history, ...rest } = updated;
      return { entry: input.includeHistory ? updated : { ...rest, history: [] as MemoryHistoryItem[] } };
    }),

    upsert: (botId: string, input: {
      id?: string;
      revision?: number;
      uri?: string;
      category: MemoryCategory;
      l0?: string;
      l1?: string;
      l2: string;
      tags?: string[];
      entities?: string[];
      importance?: number;
      pinned?: boolean;
      expiresAt?: string;
      mode?: "auto" | "add" | "update" | "merge";
      reason?: string;
    }, by: MemoryAuthor = "user"): Promise<UpsertResult> => queueFor(botId)(async () => {
      const entries = await readEntries(botId);
      const now = new Date().toISOString();
      const mode = input.mode ?? "auto";
      const source: "bot" | "user" = by === "user" ? "user" : "bot";
      const trimmedExpires = input.expiresAt?.trim();
      if (trimmedExpires && !Number.isFinite(Date.parse(trimmedExpires))) {
        throw new Error("INVALID_EXPIRES_AT");
      }

      if ((mode === "update" || mode === "merge") && !input.id) {
        throw new Error("MEMORY_ID_REQUIRED");
      }

      if (input.id) {
        const index = entries.findIndex((item) => item.id === input.id);
        if (index === -1) throw new Error("MEMORY_NOT_FOUND");
        const previous = entries[index];
        checkRevision(previous, input.revision);
        const nextRevision = previous.revision + 1;
        const l0 = deriveL0(input.l2, input.l0);
        const l1 = deriveL1(input.l2, input.l1);
        const isMerge = mode === "merge";
        const tags = isMerge
          ? dedupeStrings([...previous.tags, ...(input.tags ?? [])], 10)
          : dedupeStrings(input.tags ?? previous.tags, 10);
        const entities = isMerge
          ? dedupeStrings([...previous.entities, ...(input.entities ?? [])], 12)
          : dedupeStrings(input.entities ?? previous.entities, 12);
        const uri = input.category !== previous.category || input.uri
          ? allocateUri(input.category, l0, entries, input.uri, previous.id)
          : previous.uri;
        const entry: Memory = {
          ...previous,
          uri,
          category: input.category,
          l0,
          l1,
          l2: input.l2.trim(),
          tags,
          entities,
          importance: input.importance ?? (isMerge ? Math.max(previous.importance, 3) : previous.importance),
          pinned: input.pinned ?? previous.pinned,
          source,
          expiresAt: input.expiresAt !== undefined ? (trimmedExpires || undefined) : previous.expiresAt,
          archived: false,
          revision: nextRevision,
          updatedAt: now,
          history: appendHistory(previous.history, {
            revision: nextRevision,
            action: isMerge ? "merge" : "update",
            by,
            at: now,
            reason: input.reason,
            previousL0: previous.l0 !== l0 ? previous.l0 : undefined,
          }),
        };
        entries[index] = entry;
        await saveEntries(botId, entries);
        return { status: "applied", entry };
      }

      const l0 = deriveL0(input.l2, input.l0);
      const l1 = deriveL1(input.l2, input.l1);
      if (mode === "auto") {
        const queryTokens = uniqueTokens([l0, l1, ...(input.tags ?? []), ...(input.entities ?? [])].join(" "));
        const candidates = entries
          .filter((item) => isActive(item))
          .map((item) => {
            const exactUri = Boolean(input.uri && item.uri === input.uri);
            const itemTokens = uniqueTokens([item.l0, item.l1, ...item.tags, ...item.entities].join(" "));
            const sim = exactUri ? 1 : jaccard(queryTokens, itemTokens);
            return { item, sim };
          })
          .filter(({ item, sim }) => (item.category === input.category && sim >= 0.35) || sim >= 0.55)
          .sort((a, b) => b.sim - a.sim)
          .slice(0, 3);
        if (candidates.length) {
          return {
            status: "conflict_candidates",
            candidates: candidates.map(({ item, sim }) => ({
              id: item.id,
              uri: item.uri,
              category: item.category,
              revision: item.revision,
              l0: item.l0,
              l1: item.l1,
              similarity: Number(sim.toFixed(3)),
            })),
          };
        }
      }

      const id = randomUUID();
      const entry: Memory = {
        id,
        uri: allocateUri(input.category, l0, entries, input.uri, id),
        category: input.category,
        l0,
        l1,
        l2: input.l2.trim(),
        tags: dedupeStrings(input.tags, 10),
        entities: dedupeStrings(input.entities, 12),
        importance: input.importance ?? 3,
        pinned: input.pinned ?? false,
        source,
        expiresAt: trimmedExpires || undefined,
        archived: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        accessCount: 0,
        history: [{ revision: 1, action: "add", by, at: now, reason: input.reason }],
      };
      entries.unshift(entry);
      await saveEntries(botId, entries);
      return { status: "applied", entry };
    }),

    forget: (botId: string, input: { target: string; revision: number; reason?: string; permanent?: boolean }, by: MemoryAuthor = "user") =>
      queueFor(botId)(async () => {
        const entries = await readEntries(botId);
        const index = entries.findIndex((item) => item.id === input.target || item.uri === input.target);
        if (index === -1) throw new Error("MEMORY_NOT_FOUND");
        checkRevision(entries[index], input.revision);
        if (input.permanent) {
          entries.splice(index, 1);
          await saveEntries(botId, entries);
          return { deleted: true as const };
        }
        const entry = await setArchived(botId, entries, index, "forget", by, input.reason);
        return { deleted: false as const, entry };
      }),

    restore: (botId: string, input: { id: string; revision: number; reason?: string }, by: MemoryAuthor = "user") =>
      queueFor(botId)(async () => {
        const entries = await readEntries(botId);
        const index = entries.findIndex((item) => item.id === input.id);
        if (index === -1) throw new Error("MEMORY_NOT_FOUND");
        checkRevision(entries[index], input.revision);
        return setArchived(botId, entries, index, "restore", by, input.reason);
      }),

    resetCache: (botId: string) => queueFor(botId)(async () => {
      await rm(cacheFile(botId), { force: true });
      return { reset: true };
    }),

    buildPromptContext: (botId: string, maxChars = 1800) => queueFor(botId)(async () => {
      const entries = await readEntries(botId);
      const active = entries.filter((entry) => isActive(entry));
      if (!active.length) return "";
      const cache = await ensureCache(botId, entries);

      const core = sortActive(active.filter((entry) => entry.pinned || (entry.category === "rules" && entry.importance >= 4)));
      const coreLines = core.length
        ? ["Core pinned memory & high-priority rules:", ...core.map((item) => `- [${item.category}] ${item.l0} (${item.uri})`)]
        : [];

      const catalogEntries: string[] = [];
      for (const category of MEMORY_CATEGORIES) {
        const summary = cache.categories[category];
        if (summary.count > 0) catalogEntries.push(`- ${category} (${summary.count}): ${summary.l0}`);
      }
      const catalogLines = catalogEntries.length
        ? ["Memory catalog (L0 index — use bot_mem_ls / bot_mem_search / bot_mem_overview / bot_mem_read to expand L1/L2 on demand):", ...catalogEntries]
        : [];

      if (!coreLines.length && !catalogLines.length) return "";
      const catalogText = catalogLines.join("\n");
      const catalogReserve = catalogLines.length ? Math.min(catalogText.length + (coreLines.length ? 2 : 0), Math.floor(maxChars * 0.35)) : 0;
      const coreBudget = Math.max(0, maxChars - catalogReserve);

      const selectedCore: string[] = [];
      let coreUsed = 0;
      for (const line of coreLines) {
        const nextLen = coreUsed + line.length + (selectedCore.length ? 1 : 0);
        if (nextLen > coreBudget) break;
        selectedCore.push(line);
        coreUsed = nextLen;
      }

      const remaining = maxChars - coreUsed - (selectedCore.length && catalogLines.length ? 2 : 0);
      const selectedCatalog: string[] = [];
      let catalogUsed = 0;
      for (const line of catalogLines) {
        const nextLen = catalogUsed + line.length + (selectedCatalog.length ? 1 : 0);
        if (nextLen > remaining) break;
        selectedCatalog.push(line);
        catalogUsed = nextLen;
      }

      return [selectedCore.join("\n"), selectedCatalog.join("\n")].filter(Boolean).join("\n\n");
    }),
  };
}
