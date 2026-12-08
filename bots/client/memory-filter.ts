import { MEMORY_CATEGORIES, type Memory, type MemoryCategory } from "../shared/bots.ts";

export type MemoryFilter = "all" | "pinned" | MemoryCategory | "archived";

export function isMemoryExpired(item: Pick<Memory, "expiresAt">, nowMs = Date.now()) {
  if (!item.expiresAt) return false;
  const ts = Date.parse(item.expiresAt);
  return Number.isFinite(ts) && ts <= nowMs;
}

export function countMemoryFilters(memories: Memory[]): Record<MemoryFilter, number> {
  const counts: Record<MemoryFilter, number> = {
    all: 0,
    pinned: 0,
    preferences: 0,
    facts: 0,
    events: 0,
    experience: 0,
    rules: 0,
    archived: 0,
  };
  const nowMs = Date.now();
  for (const item of memories) {
    if (item.archived || isMemoryExpired(item, nowMs)) {
      counts.archived++;
      continue;
    }
    counts.all++;
    if (item.pinned) counts.pinned++;
    counts[item.category]++;
  }
  return counts;
}

export function filterMemories(memories: Memory[], filter: MemoryFilter, query: string): Memory[] {
  const q = query.trim().toLowerCase();
  const nowMs = Date.now();
  return memories.filter((item) => {
    const inactive = item.archived || isMemoryExpired(item, nowMs);
    if (filter === "archived") {
      if (!inactive) return false;
    } else {
      if (inactive) return false;
      if (filter === "pinned" && !item.pinned) return false;
      if (filter !== "all" && filter !== "pinned" && item.category !== filter) return false;
    }
    if (!q) return true;
    const hay = [item.l0, item.l1, item.l2, item.uri, ...item.tags, ...item.entities].join(" ").toLowerCase();
    return hay.includes(q);
  });
}

export function parseTagInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,，]/)) {
    const clean = part.trim().slice(0, 64);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 10) break;
  }
  return out;
}

export function categoryMessageKey(category: MemoryCategory) {
  switch (category) {
    case "preferences": return "memCatPreferences" as const;
    case "facts": return "memCatFacts" as const;
    case "events": return "memCatEvents" as const;
    case "experience": return "memCatExperience" as const;
    case "rules": return "memCatRules" as const;
  }
}

export const MEMORY_FILTER_ORDER: MemoryFilter[] = ["all", "pinned", ...MEMORY_CATEGORIES, "archived"];
