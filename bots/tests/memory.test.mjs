import { strict as assert } from "node:assert";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("migrates legacy assistants.json memories once into structured memories.json", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "paseo-mem-migrate-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "assistants.json"), JSON.stringify([{
    id: "primary",
    primary: true,
    name: "Ally",
    role: "",
    portrait: "square",
    color: "#89D3AE",
    agentId: null,
    history: [],
    memories: [{
      id: "legacy-1",
      text: "周报使用中文，保持简短并附上待办事项。\n每段使用独立的代码围栏。",
      source: "user",
      updated: "2026-11-20T08:00:00.000Z",
      revision: 2,
    }],
  }]), "utf8");

  const { createStore } = await import("../server/store.ts");
  const { createMemoryStore } = await import("../server/memory.ts");
  const store = createStore(root);
  const memory = createMemoryStore(root, store);

  const items = await memory.listEntries("primary");
  assert.equal(items.length, 1);
  assert.equal(items[0].id, "legacy-1");
  assert.equal(items[0].category, "facts");
  assert.equal(items[0].l0, "周报使用中文，保持简短并附上待办事项。");
  assert.equal(items[0].l2, "周报使用中文，保持简短并附上待办事项。\n每段使用独立的代码围栏。");
  assert.equal(items[0].revision, 2);
  assert.equal(items[0].importance, 3);
  assert.ok(items[0].uri.startsWith("mem://facts/"));

  const persisted = JSON.parse(await readFile(join(root, "bots", "primary", "memories.json"), "utf8"));
  assert.equal(persisted.length, 1);
});

test("supports L0/L1/L2 progressive tools, Chinese/English hybrid search, and TTL/archive filtering", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "paseo-mem-tools-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { createStore } = await import("../server/store.ts");
  const { createMemoryStore } = await import("../server/memory.ts");
  const store = createStore(root);
  const memory = createMemoryStore(root, store);

  const pref = await memory.upsert("primary", {
    category: "preferences",
    l2: "每周一上午九点输出工作周报，统一用连字符列表，禁止写入内部禅道编号。",
    tags: ["周报", "排版"],
    entities: ["禅道"],
    importance: 5,
    pinned: true,
    mode: "add",
  }, "user");
  assert.equal(pref.status, "applied");
  assert.ok(pref.entry.l0.length > 0 && pref.entry.l0.length <= 120);

  const expired = await memory.upsert("primary", {
    category: "events",
    l0: "11月临时出差安排",
    l2: "11月1日前往北京出差两天。",
    expiresAt: "2020-01-01T00:00:00.000Z",
    mode: "add",
  }, "bot");
  assert.equal(expired.status, "applied");

  const rule = await memory.upsert("primary", {
    category: "rules",
    l0: "严禁将任何 API Key 或凭据写入长期记忆",
    l2: "所有 Token、密码与客户原始日志必须脱敏，不得保存明文凭据。",
    importance: 5,
    mode: "add",
  }, "user");
  assert.equal(rule.status, "applied");

  const catalog = await memory.ls("primary");
  assert.equal(catalog.categories.length, 5);
  assert.equal(catalog.pinned.length, 1);
  assert.equal(catalog.categories.find((c) => c.category === "events")?.count, 0, "TTL-expired entry is excluded from active ls");

  const hits = await memory.search("primary", { query: "工作周报 禅道", detailLevel: "l1" });
  assert.equal(hits.results.length, 1);
  assert.equal(hits.results[0].id, pref.entry.id);
  assert.ok(hits.results[0].l1);

  const ov = await memory.overview("primary", { category: "preferences" });
  assert.equal(ov.entries.length, 1);
  assert.equal(ov.entries[0].l1, pref.entry.l1);

  const full = await memory.read("primary", { target: pref.entry.uri, includeHistory: true });
  assert.equal(full.entry.id, pref.entry.id);
  assert.equal(full.entry.accessCount, 1);
  assert.equal(full.entry.history.length, 1);

  const prompt = await memory.buildPromptContext("primary");
  assert.ok(prompt.includes(pref.entry.l0), "pinned preference is always present");
  assert.ok(prompt.includes(rule.entry.l0), "high-importance rule is always present");
  assert.ok(!prompt.includes("11月临时出差安排"), "expired event is omitted");
  assert.ok(prompt.length <= 1850);
});

test("detects conflict candidates on auto upsert, merges with optimistic lock, and resets single-bot cache safely", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "paseo-mem-conflict-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { createStore } = await import("../server/store.ts");
  const { createMemoryStore } = await import("../server/memory.ts");
  const store = createStore(root);
  const other = await store.create({ name: "Other" });
  const memory = createMemoryStore(root, store);

  const first = await memory.upsert("primary", {
    category: "preferences",
    l0: "回复保持简短并附上待办清单",
    l2: "每次总结保持简短直接，结尾附上清晰的待办事项。",
    tags: ["回复风格"],
    importance: 4,
    mode: "add",
  }, "user");
  await memory.upsert(other.id, {
    category: "facts",
    l0: "另一个 Bot 的独立记忆",
    l2: "这段内容只属于 Other Bot。",
    mode: "add",
  }, "bot");

  const conflict = await memory.upsert("primary", {
    category: "preferences",
    l0: "回复简短直接并列待办清单",
    l2: "保持简短直接的中文总结，结尾附上待办清单，不写套话。",
    tags: ["中文"],
    mode: "auto",
  }, "bot");
  assert.equal(conflict.status, "conflict_candidates");
  assert.equal(conflict.candidates[0].id, first.entry.id);

  const merged = await memory.upsert("primary", {
    id: first.entry.id,
    revision: first.entry.revision,
    category: "preferences",
    l0: "中文回复简短直接，结尾附待办清单",
    l2: "保持简短直接的中文总结，结尾附上待办清单，不写套话。",
    tags: ["中文"],
    mode: "merge",
    reason: "合并新的无套话偏好",
  }, "bot");
  assert.equal(merged.status, "applied");
  assert.equal(merged.entry.revision, 2);
  assert.deepEqual(merged.entry.tags.sort(), ["中文", "回复风格"].sort());
  assert.equal(merged.entry.history.at(-1)?.action, "merge");

  await assert.rejects(
    memory.upsert("primary", {
      id: first.entry.id,
      revision: first.entry.revision,
      category: "preferences",
      l2: "过期并发覆盖",
      mode: "update",
    }, "user"),
    /MEMORY_CONFLICT/,
  );

  // Trigger cache creation on both bots
  await memory.search("primary", { query: "待办清单" });
  await memory.search(other.id, { query: "独立记忆" });
  const primaryCache = join(root, "bots", "primary", "memory-cache.json");
  const otherCache = join(root, "bots", other.id, "memory-cache.json");
  assert.ok((await stat(primaryCache)).isFile());
  assert.ok((await stat(otherCache)).isFile());

  // Single-bot reset clears only primary's cache, keeps memories.json and other bot's cache intact
  await memory.resetCache("primary");
  await assert.rejects(stat(primaryCache));
  assert.ok((await stat(otherCache)).isFile());
  assert.equal((await memory.listEntries("primary")).length, 1);

  // Soft forget -> restore -> permanent delete
  const forgotten = await memory.forget("primary", { target: first.entry.id, revision: merged.entry.revision, reason: "测试归档" }, "user");
  assert.equal(forgotten.entry?.archived, true);
  assert.equal((await memory.search("primary", { query: "待办清单" })).results.length, 0);

  const restored = await memory.restore("primary", { id: first.entry.id, revision: forgotten.entry.revision }, "user");
  assert.equal(restored.archived, false);
  assert.equal((await memory.search("primary", { query: "待办清单" })).results.length, 1);

  await memory.forget("primary", { target: first.entry.id, revision: restored.revision, permanent: true }, "user");
  assert.equal((await memory.listEntries("primary", { includeArchived: true })).length, 0);
});

test("invalidates TTL cache when an entry expires, rejects update/merge without id, clears expiresAt, and preserves catalog budget", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "paseo-mem-ttl-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { createStore } = await import("../server/store.ts");
  const { createMemoryStore } = await import("../server/memory.ts");
  const store = createStore(root);
  const memory = createMemoryStore(root, store);

  // 1. Reject update/merge without id instead of silently inserting duplicate
  await assert.rejects(
    memory.upsert("primary", { category: "facts", l2: "Should fail without id", mode: "update" }, "bot"),
    /MEMORY_ID_REQUIRED/,
  );

  // 2. Reject invalid expiresAt
  await assert.rejects(
    memory.upsert("primary", { category: "events", l2: "Bad TTL", expiresAt: "not-a-date", mode: "add" }, "user"),
    /INVALID_EXPIRES_AT/,
  );

  // 3. Clearing expiresAt with empty string removes TTL
  const withTtl = await memory.upsert("primary", {
    category: "events",
    l0: "有过期时间的事项",
    l2: "明天下午开会",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    mode: "add",
  }, "user");
  assert.ok(withTtl.entry.expiresAt);
  const cleared = await memory.upsert("primary", {
    id: withTtl.entry.id,
    revision: withTtl.entry.revision,
    category: "events",
    l0: "有过期时间的事项",
    l2: "明天下午开会",
    expiresAt: "",
    mode: "update",
  }, "user");
  assert.equal(cleared.entry.expiresAt, undefined);

  // 4. Stale cache invalidates automatically once a short-TTL item expires
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const soon = new Date(Date.now() + 30).toISOString();
  await memory.upsert("primary", {
    category: "experience",
    l0: "即将过期的临时经验",
    l2: "临时测试经验详情",
    expiresAt: soon,
    mode: "add",
  }, "bot");
  const beforeExp = await memory.ls("primary");
  assert.equal(beforeExp.categories.find((c) => c.category === "experience")?.count, 1);
  t.mock.timers.tick(30);
  const afterExp = await memory.ls("primary");
  assert.equal(afterExp.categories.find((c) => c.category === "experience")?.count, 0);

  // 5. buildPromptContext reserves budget for L0 catalog even with many pinned entries
  for (let i = 0; i < 18; i++) {
    await memory.upsert("primary", {
      category: "rules",
      l0: `核心置顶规则条目编号 ${i}：这是一段足够长的置顶约束摘要用于测试预算保留`,
      l2: `详细规则 ${i}`,
      pinned: true,
      importance: 5,
      mode: "add",
    }, "user");
  }
  const prompt = await memory.buildPromptContext("primary", 1800);
  assert.ok(prompt.length <= 1800);
  assert.ok(prompt.includes("Memory catalog (L0 index"), "L0 catalog must not be starved by pinned rules");
});
