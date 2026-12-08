import assert from "node:assert/strict";
import { test } from "node:test";

test("filters memories by category, pinned, archived, and keyword across L0/L1/L2/tags/URI", async () => {
  const { countMemoryFilters, filterMemories, parseTagInput } = await import("../client/memory-filter.ts");
  const sample = [
    {
      id: "1", uri: "mem://preferences/weekly-report", category: "preferences",
      l0: "周报三段代码围栏", l1: "周一上午输出", l2: "不写套话",
      tags: ["周报", "排版"], entities: [], importance: 5, pinned: true, source: "user",
      archived: false, revision: 1, createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T10:00:00Z", accessCount: 0, history: [],
    },
    {
      id: "2", uri: "mem://events/december-trip", category: "events",
      l0: "12月出差", l1: "上海客户拜访", l2: "12月5日出发",
      tags: ["出差"], entities: ["上海"], importance: 3, pinned: false, source: "bot",
      archived: false, revision: 1, createdAt: "2026-11-28T00:00:00Z", updatedAt: "2026-11-28T09:00:00Z", accessCount: 0, history: [],
    },
    {
      id: "3", uri: "mem://events/old-plan", category: "events",
      l0: "旧计划", l1: "已归档", l2: "不再执行",
      tags: [], entities: [], importance: 2, pinned: false, source: "bot",
      archived: true, revision: 2, createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-10T00:00:00Z", accessCount: 0, history: [],
    },
  ];

  const counts = countMemoryFilters(sample);
  assert.equal(counts.all, 2);
  assert.equal(counts.pinned, 1);
  assert.equal(counts.preferences, 1);
  assert.equal(counts.events, 1);
  assert.equal(counts.archived, 1);

  assert.deepEqual(filterMemories(sample, "all", "").map((m) => m.id), ["1", "2"]);
  assert.deepEqual(filterMemories(sample, "pinned", "").map((m) => m.id), ["1"]);
  assert.deepEqual(filterMemories(sample, "archived", "").map((m) => m.id), ["3"]);
  assert.deepEqual(filterMemories(sample, "all", "上海").map((m) => m.id), ["2"]);
  assert.deepEqual(filterMemories(sample, "all", "weekly-report").map((m) => m.id), ["1"]);
  assert.deepEqual(parseTagInput("周报, 排版， 周报 , "), ["周报", "排版"]);

  // Expired memories move to archived/expired bucket and long tags are clamped to 64 chars
  const expiredSample = [
    ...sample,
    {
      id: "4", uri: "mem://events/expired-meeting", category: "events",
      l0: "已过期会议", l1: "昨天", l2: "已过期",
      tags: [], entities: [], importance: 3, pinned: false, source: "bot",
      expiresAt: "2020-01-01T00:00:00Z", archived: false, revision: 1,
      createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-10T00:00:00Z", accessCount: 0, history: [],
    },
  ];
  assert.equal(countMemoryFilters(expiredSample).all, 2);
  assert.equal(countMemoryFilters(expiredSample).archived, 2);
  assert.deepEqual(filterMemories(expiredSample, "archived", "").map((m) => m.id), ["3", "4"]);
  assert.equal(parseTagInput("x".repeat(80))[0].length, 64);
});
