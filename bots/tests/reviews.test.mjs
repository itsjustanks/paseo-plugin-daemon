import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as storeModule from "../server/store.ts";
import * as skillModule from "../server/skills.ts";

async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "paseo-review-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = storeModule.createStore(root);
  await store.bind("primary", "agent-one");
  const { createReviews } = await import("../server/reviews.ts");
  return { store, reviews: createReviews(store, root), root };
}

test("Bot proposals write only the revision the user approved and are consumed once", async (t) => {
  const { store, reviews } = await fixture(t);
  const draft = await reviews.propose("primary", "agent-one", {
    kind: "bot.create", profile: { name: "Release desk" },
  });
  assert.deepEqual(draft.after, { name: "Release desk", role: "", portrait: "bean", color: "#83CBAC" });
  assert.equal((await store.list()).length, 1);
  const newer = await reviews.propose("primary", "agent-one", {
    kind: "bot.create", profile: { name: "Launch desk" }, replace: draft.id,
  });
  assert.deepEqual(reviews.list("primary", "agent-one").map(({ id }) => id), [newer.id]);
  await assert.rejects(reviews.resolve("primary", "agent-one", draft.id, "confirm"), /REVIEW_NOT_FOUND/);
  await assert.rejects(reviews.resolve("primary", "agent-other", newer.id, "confirm"), /REVIEW_NOT_FOUND/);
  const attempts = await Promise.allSettled([
    reviews.resolve("primary", "agent-one", newer.id, "confirm"),
    reviews.resolve("primary", "agent-one", newer.id, "confirm"),
  ]);
  assert.equal(attempts.filter(({ status }) => status === "fulfilled").length, 1);
  assert.deepEqual((await store.list()).map(({ name }) => name), ["Assistant", "Launch desk"]);
});

test("updating a Bot checks changes to its profile and lets the user review again", async (t) => {
  const { store, reviews } = await fixture(t);
  const target = await store.create({ name: "Release desk", role: "Summarize notes." });
  const draft = await reviews.propose("primary", "agent-one", {
    kind: "bot.edit", targetId: target.id, profile: { role: "Lead with blockers." },
  });
  assert.equal(draft.before.role, "Summarize notes.");
  assert.equal(draft.after.role, "Lead with blockers.");
  await store.update(target.id, { role: "Lead with deadlines." });
  const { replacement } = await reviews.resolve("primary", "agent-one", draft.id, "confirm");
  assert.equal(replacement.before.role, "Lead with deadlines.");
  assert.equal((await store.get(target.id)).role, "Lead with deadlines.");
  await reviews.resolve("primary", "agent-one", replacement.id, "confirm");
  assert.equal((await store.get(target.id)).role, "Lead with blockers.");
});

test("Skill previews match the saved file and discarding an edit leaves that file intact", async (t) => {
  const { root, store, reviews } = await fixture(t);
  const workspace = store.workspace("primary");
  const skills = skillModule.createSkills(workspace, root);
  const input = { id: "launch-update", description: "Summarize release progress", body: "Start with blockers." };
  const draft = await reviews.propose("primary", "agent-one", { kind: "skill.create", skill: input });
  assert.deepEqual(await skills.list(), []);
  await reviews.resolve("primary", "agent-one", draft.id, "confirm");
  const file = join(workspace, ".agents", "skills", input.id, "SKILL.md");
  const original = await readFile(file, "utf8");
  assert.equal(draft.after, original);
  const edit = await reviews.propose("primary", "agent-one", {
    kind: "skill.edit", skill: { ...input, body: "Start with the next decision." },
  });
  assert.equal(edit.before, original);
  assert.match(edit.after, /Start with the next decision/);
  await reviews.resolve("primary", "agent-one", edit.id, "discard");
  assert.equal(await readFile(file, "utf8"), original);
  assert.deepEqual(reviews.list("primary", "agent-one"), []);
});

test("confirming a Skill only depends on the file being approved", async (t) => {
  const { root, store, reviews } = await fixture(t);
  const workspace = store.workspace("primary");
  await skillModule.createSkills(workspace, root).write({
    id: "unrelated", description: "Unrelated", body: "Notes.",
  }, "bot", true);
  await writeFile(join(workspace, "..", "skill-sources", "unrelated.json"), "invalid");
  const draft = await reviews.propose("primary", "agent-one", {
    kind: "skill.create", skill: { id: "approved", description: "Approved", body: "Summarize notes." },
  });
  await reviews.resolve("primary", "agent-one", draft.id, "confirm");
  assert.equal(await readFile(join(workspace, ".agents", "skills", "approved", "SKILL.md"), "utf8"), draft.after);
  assert.deepEqual(reviews.list("primary", "agent-one"), []);
});

test("the agent tool schema accepts the same hex colors shown in Bot settings", async () => {
  const { z } = await import("zod");
  const { profile } = await import("../shared/bots.ts");
  const wireSchema = z.fromJSONSchema(z.toJSONSchema(profile));
  assert.equal(wireSchema.safeParse({ name: "Release desk", color: "#7FB8E4" }).success, true);
});

test("retiring a chat clears only its pending drafts", async (t) => {
  const { reviews } = await fixture(t);
  const profile = { name: "Report desk" };
  const old = await reviews.propose("primary", "agent-one", { kind: "bot.create", profile });
  const current = await reviews.propose("primary", "agent-two", { kind: "bot.create", profile });
  await reviews.clearAgent("agent-one");
  assert.deepEqual(reviews.list("primary", "agent-one"), []);
  await assert.rejects(reviews.resolve("primary", "agent-one", old.id, "confirm"), /REVIEW_NOT_FOUND/);
  assert.deepEqual(reviews.list("primary", "agent-two"), [current]);
});

test("creation revalidation identifies the failing task by draft index and leaves the draft pending", async (t) => {
  const { store, reviews } = await fixture(t);
  const registered = [];
  let confirming = false;
  const draft = await reviews.propose("primary", "agent-one", {
    kind: "bot.create", profile: { name: "Indexed desk" },
    tasks: ["Unselected", "Available", "Unavailable"].map((name) => ({
      name, prompt: "Read notes.", cron: "0 9 * * *", timezone: "Asia/Shanghai",
      agent: { provider: "codex", modeId: "default" },
    })),
    async validateTask(task) {
      if (confirming && task.name === "Unavailable") throw new Error("TASK_AGENT_UNAVAILABLE");
    },
    async createTask(_bot, task) { registered.push(task.name); },
  });
  confirming = true;
  await assert.rejects(reviews.resolve("primary", "agent-one", draft.id, "confirm", [1, 2]), {
    message: "TASK_AGENT_UNAVAILABLE", taskIndex: 2,
  });
  assert.deepEqual(await store.list().then((bots) => bots.map(({ id }) => id)), ["primary"]);
  assert.deepEqual(reviews.list("primary", "agent-one"), [draft]);
  assert.deepEqual(registered, []);
  await reviews.resolve("primary", "agent-one", draft.id, "confirm", [1]);
  assert.deepEqual(registered, ["Available"]);
});

test("a selected schedule can use a provider without a permission mode in a Bot creation review", async (t) => {
  const { reviews } = await fixture(t);
  const agent = { provider: "pi" };
  const registered = [];
  const draft = await reviews.propose("primary", "agent-one", {
    kind: "bot.create", profile: { name: "Pi desk" },
    tasks: [{ name: "Daily", prompt: "Read notes.", cron: "0 9 * * *", timezone: "UTC", agent }],
    async createTask(_bot, task) { registered.push(task.agent); },
  });
  assert.equal(draft.tasks[0].error, undefined);
  assert.deepEqual(registered, []);
  await reviews.resolve("primary", "agent-one", draft.id, "confirm", [0]);
  assert.deepEqual(registered, [agent]);
});

test("one creation review saves private Skills and retries only the selected failed task", async (t) => {
  const { store, reviews } = await fixture(t);
  const attempts = [];
  const input = {
    kind: "bot.create", profile: { name: "Research desk", role: "Write briefs." },
    skills: [{ id: "brief", description: "Write a brief", body: "Cite evidence." }],
    tasks: ["Daily", "Weekly", "Monthly", "Unselected"].map((name) => ({
      name, prompt: "Read notes.", cron: "0 9 * * *", timezone: "Asia/Shanghai",
      agent: { provider: "codex", modeId: "default" },
    })),
    async createTask(bot, task) {
      attempts.push([bot.id, task.name]);
      assert.equal((await store.get(bot.id)).name, "Edited desk");
      assert.equal((await skillModule.createSkills(store.workspace(bot.id)).readEnabled("brief")).body, "Cite evidence.");
      if (task.name !== "Daily" && attempts.filter(([, name]) => name === task.name).length === 1) throw new Error("TASK_OPERATION_FAILED");
      await store.setSchedule(bot.id, task.name, true);
    },
  };
  const draft = await reviews.propose("primary", "agent-one", input);
  assert.deepEqual(draft.skills.map(({ id }) => id), ["brief"]);
  assert.equal(draft.tasks.length, 4);
  assert.equal((await store.list()).length, 1);
  const next = await reviews.propose("primary", "agent-one", {
    kind: "bot.create", profile: { name: "Next desk" },
  });
  const edited = { ...draft.after, name: "Edited desk", delegationNote: "Provide the sources for a brief." };
  const { pending } = await reviews.resolve("primary", "agent-one", draft.id, "confirm", [0, 1, 2], edited);
  assert.deepEqual(pending.after, edited);
  await assert.rejects(reviews.resolve("primary", "agent-one", draft.id, "confirm", [0, 1, 2], edited), /REVIEW_NOT_FOUND/);
  assert.deepEqual(pending.tasks.map(({ state }) => state), ["created", "failed", "failed", "unselected"]);
  const [, bot] = await store.list();
  assert.deepEqual(bot.scheduleIds, ["Daily"]);
  await assert.rejects(reviews.resolve("primary", "agent-one", draft.id, "retry", [3]), /REVIEW_NOT_FOUND/);
  const { pending: stillFailed } = await reviews.resolve("primary", "agent-one", draft.id, "retry", [1]);
  assert.deepEqual(stillFailed.tasks.map(({ state }) => state), ["created", "created", "failed", "unselected"]);
  await assert.rejects(reviews.resolve("primary", "agent-one", next.id, "confirm"), /REVIEW_NOT_FOUND/);
  await assert.rejects(reviews.resolve("primary", "agent-one", draft.id, "retry", [1]), /REVIEW_NOT_FOUND/);
  await reviews.resolve("primary", "agent-one", draft.id, "retry", [2]);
  assert.deepEqual((await store.get(bot.id)).scheduleIds, ["Daily", "Weekly", "Monthly"]);
  assert.deepEqual(attempts, [[bot.id, "Daily"], [bot.id, "Weekly"], [bot.id, "Monthly"], [bot.id, "Weekly"], [bot.id, "Monthly"]]);
  assert.deepEqual(reviews.list("primary", "agent-one"), [next]);
  assert.equal((await store.get("primary")).scheduleIds, undefined);
  assert.deepEqual(await skillModule.createSkills(store.workspace("primary")).list(), []);
});

test("queued reviews preserve their order through replacement and block out-of-order decisions", async (t) => {
  const { reviews } = await fixture(t);
  const propose = (name, replace) => reviews.propose("primary", "agent-one", {
    kind: "bot.create", profile: { name }, replace,
  });
  const first = await propose("First");
  const second = await propose("Second");
  const third = await propose("Third");
  const replacement = await propose("First revised", first.id);
  assert.deepEqual(reviews.list("primary", "agent-one").map(({ id }) => id), [replacement.id, second.id, third.id]);
  await assert.rejects(reviews.resolve("primary", "agent-one", second.id, "discard"), /REVIEW_NOT_FOUND/);
  await reviews.resolve("primary", "agent-one", replacement.id, "confirm");
  await reviews.resolve("primary", "agent-one", second.id, "discard");
  assert.deepEqual(reviews.list("primary", "agent-one").map(({ id }) => id), [third.id]);
});

test("chat creation carries the optional memory setting through review and saves the final choice", async (t) => {
  const { botCreate, reviewRpc } = await import("../shared/bots.ts");
  const { createStore } = await import("../server/store.ts");
  const { createReviews } = await import("../server/reviews.ts");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = await mkdtemp(join(tmpdir(), "bot-review-memory-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createStore(root, false);
  const reviews = createReviews(store, root);
  const owner = await store.create({ name: "Owner" });
  for (const { name, memoryEnabled, override, expected, discard } of [
    { name: "Off", memoryEnabled: false, expected: false },
    { name: "On", memoryEnabled: false, override: true, expected: true },
    { name: "Explicit on", memoryEnabled: true, expected: true },
    { name: "Default", expected: true },
    { name: "Discarded", memoryEnabled: false, discard: true },
  ]) {
    const profile = botCreate.parse({ name, memoryEnabled });
    const proposed = await reviews.propose(owner.id, "session", { kind: "bot.create", profile });
    const [draft] = reviewRpc.output.parse({ drafts: [proposed] }).drafts;
    assert.equal(draft.after.memoryEnabled, memoryEnabled);
    const input = reviewRpc.input.parse({ botId: owner.id, agentId: "session", id: draft.id,
      op: discard ? "discard" : "confirm", ...(override !== undefined && { profile: { ...draft.after, memoryEnabled: override } }) });
    await reviews.resolve(owner.id, "session", draft.id, input.op, [], input.profile);
    const created = (await store.list()).find((bot) => bot.name === name);
    if (discard) assert.equal(created, undefined);
    else assert.equal(created.memoryEnabled, expected);
  }
  assert.equal((await store.get(owner.id)).memoryEnabled, true);
});
