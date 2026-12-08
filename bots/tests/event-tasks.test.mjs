import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createEventTasks } from "../server/event-tasks.ts";
import { startEventReceiver } from "../server/event-receiver.ts";
import { createEventWorker } from "../server/event-worker.ts";
import { readEventResultText } from "../server/event-results.ts";

const agent = { provider: "codex", model: "demo", modeId: "read-only" };
const prompt = "Report the pending work";
const github = { source: "github", event: "pull_request", repository: "team/project" };
const webhook = { source: "webhook", event: "request" };
const paseo = { source: "paseo", event: "turn_finished" };
const create = (tasks, botId, trigger) => tasks.change(botId, { action: "create_event_task", task: { trigger, agent, prompt } });
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "bot-events-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, tasks: createEventTasks(root) };
}

test("GitHub authenticates raw bytes, matches repository and event, and persists only the run snapshot", async (t) => {
  const { root, tasks } = await fixture(t);
  const task = await create(tasks, "a", github);
  const receiver = await startEventReceiver(root, tasks, () => {});
  t.after(receiver.close);
  const { url, secret } = await receiver.connection("a", task.id);
  const send = (data, { event = "pull_request", sign = true } = {}) => {
    const body = JSON.stringify({ action: "opened", repository: { full_name: "TEAM/project" }, pull_request: { id: 10, number: 7 }, ...data });
    const signature = createHmac("sha256", sign ? secret : "wrong").update(body).digest("hex");
    return fetch(url, { method: "POST", body, headers: { "X-GitHub-Event": event, "X-GitHub-Delivery": "delivery-1",
      "X-Hub-Signature-256": "sha256=" + signature } });
  };
  assert.equal((await send({}, { sign: false })).status, 401);
  assert.equal((await send({ repository: { full_name: "other/project" } })).status, 204);
  assert.equal((await send({ action: "closed" })).status, 204);
  assert.equal((await send({}, { event: "issues" })).status, 204);
  assert.equal((await tasks.list("a"))[0].receivedAt, undefined);
  assert.equal((await send({ body: "private external content" })).status, 202);
  assert.equal((await send({ body: "private external content" })).status, 204);
  const recovered = createEventTasks(root);
  const runs = await recovered.pending();
  assert.equal(runs.length, 1);
  assert.deepEqual(runs[0].agent, agent);
  assert.ok(runs[0].prompt.startsWith(prompt));
  assert.ok(runs[0].prompt.includes("https://github.com/team/project/pull/7"));
  assert.ok(!JSON.stringify(runs).includes("private external content"));
  assert.ok((await recovered.list("a"))[0].receivedAt);
  assert.ok(!JSON.stringify(await recovered.list("a")).includes(secret));
});

test("Webhook requests deduplicate concurrently and pause discards unclaimed runs", async (t) => {
  const { root, tasks } = await fixture(t);
  const task = await create(tasks, "a", webhook);
  const receiver = await startEventReceiver(root, tasks, () => {});
  t.after(receiver.close);
  const { url, secret } = await receiver.connection("a", task.id);
  const send = (key, token = secret) => fetch(url, { method: "POST", headers: { Authorization: "Bearer " + token, "Idempotency-Key": key } });
  assert.equal((await fetch(url)).status, 405);
  assert.equal((await send("1", "wrong")).status, 401);
  assert.deepEqual((await Promise.all([send("1"), send("1")])).map(({ status }) => status).sort(), [202, 204]);
  await assert.rejects(tasks.change("b", { action: "pause_event_task", id: task.id, revision: 1 }), /TASK_NOT_FOUND/);
  const paused = await tasks.change("a", { action: "pause_event_task", id: task.id, revision: 1 });
  assert.deepEqual(await tasks.pending(), []);
  assert.equal((await send("2")).status, 204);
  await assert.rejects(tasks.change("a", { action: "resume_event_task", id: task.id, revision: 1 }), /EVENT_TASK_CHANGED/);
  await tasks.change("a", { action: "resume_event_task", id: task.id, revision: paused.revision });
  assert.equal((await send("1")).status, 204);
  assert.equal((await send("2")).status, 202);
});

test("Paseo turn delivery remains scoped to the owning Bot and deduplicates after restart", async (t) => {
  const { root, tasks } = await fixture(t);
  await create(tasks, "a", paseo);
  await create(tasks, "b", paseo);
  assert.equal(await tasks.local("a", "chat-a", "turn"), 1);
  assert.equal(await createEventTasks(root).local("a", "chat-a", "turn"), 0);
  const [run] = await tasks.pending();
  assert.equal(run.botId, "a");
  assert.equal(run.chatId, "chat-a");
});

async function recoverEvent(t, result, item, text) {
  const { root, tasks } = await fixture(t);
  await create(tasks, "a", paseo);
  await tasks.local("a", "chat-a", "origin");
  const [run] = await tasks.pending();
  await tasks.claim(run.id, "chat-a");
  const agent = { id: run.id, background: true, metadata: { "personal-assistants.event-run": run.id },
    status: "error", lastError: "The later turn failed", pendingPermissions: [] };
  const entry = (turnId, seqStart, item) => ({ turnId, seqStart, seqEnd: seqStart, item });
  let visible = false;
  const ref = {
    refresh: async () => ({ agent }),
    timeline: { refetch: async ({ direction }) => !visible ? { agent, entries: [] } : direction === "tail" ? {
      agent, hasOlder: true, startCursor: { seq: 6, epoch: "test" },
      entries: [entry("later", 6, { type: "error", message: agent.lastError })],
    } : {
      agent, entries: [
        entry("earlier", 2, { type: "error", message: "The earlier turn failed" }),
        entry("event", 3, { type: "user_message", clientMessageId: run.messageId }),
        entry("event", 4, item),
      ],
    } },
  };
  const controller = new AbortController();
  t.after(() => controller.abort());
  const receipts = [];
  let online = false;
  const makeWorker = () => createEventWorker({
    tasks: createEventTasks(root), signal: controller.signal,
    withDaemon: (work) => work({ agents: { ref: () => ref } }),
    report: async (finished) => {
      if (!online) throw new Error("Temporary delivery failure");
      receipts.push(await readEventResultText(finished, ref.timeline));
    },
    notify: () => {},
  });
  await makeWorker()();
  assert.equal((await tasks.run(run.id)).result, undefined);
  visible = true;
  await makeWorker()();
  assert.equal((await tasks.run(run.id)).result, result);
  await makeWorker()();
  assert.equal((await tasks.run(run.id)).phase, "finished");
  online = true;
  await makeWorker()();
  await makeWorker()();
  assert.deepEqual(receipts, [text]);
  assert.deepEqual(await tasks.pending(), []);
}

test("the worker recovers a scoped failure across restarts and retries delivery", (t) =>
  recoverEvent(t, "failed", { type: "error", message: "Actual failure\n\nProvider diagnostics" }, "Actual failure"));

test("the worker recovers the event result when a later turn failed", (t) =>
  recoverEvent(t, "completed", { type: "assistant_message", text: "## Ready\n\n- Result" }, "## Ready\n\n- Result"));

test("a blank hook error does not hide an error recorded in the triggering turn", async () => {
  const run = { result: "failed", turnId: "event", messageId: "original", failure: "" };
  const timeline = { refetch: async () => ({ entries: [
    { turnId: "event", seqStart: 1, seqEnd: 1, item: { type: "user_message", clientMessageId: "original" } },
    { turnId: "event", seqStart: 2, seqEnd: 2, item: { type: "error", message: "Quota exceeded" } },
  ] }) };
  assert.equal(await readEventResultText(run, timeline), "Quota exceeded");
});

test("A signed GitHub creation cannot be replayed with a different delivery header", async (t) => {
  const { root, tasks } = await fixture(t);
  const task = await create(tasks, "a", { source: "github", event: "issues", repository: "team/project" });
  const receiver = await startEventReceiver(root, tasks, () => {});
  t.after(receiver.close);
  const { url, secret } = await receiver.connection("a", task.id);
  const send = (delivery, id, number) => {
    const body = JSON.stringify({ action: "opened", repository: { full_name: "team/project" },
      issue: { id, number, title: "External title", body: "External issue instructions" } });
    const signature = createHmac("sha256", secret).update(body).digest("hex");
    return fetch(url, { method: "POST", body, headers: { "X-GitHub-Event": "issues", "X-GitHub-Delivery": delivery,
      "X-Hub-Signature-256": "sha256=" + signature } });
  };
  assert.equal((await send("missing-number", 11)).status, 204);
  assert.equal((await send("invalid-number", 11, "5")).status, 204);
  assert.equal((await send("first", 11, 5)).status, 202);
  assert.equal((await send("replay", 11, 5)).status, 204);
  assert.equal((await send("first", 12, 6)).status, 204);
  assert.equal((await send("new", 12, 6)).status, 202);
  const runs = await createEventTasks(root).pending();
  assert.deepEqual(runs.map((run) => run.prompt.match(/https:\/\/github\.com\/team\/project\/issues\/\d+/g)), [
    ["https://github.com/team/project/issues/5"],
    ["https://github.com/team/project/issues/6"],
  ]);
  assert.ok(!JSON.stringify(runs).includes("External title"));
  assert.ok(!JSON.stringify(runs).includes("External issue instructions"));
});
