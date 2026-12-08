import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createDelegations, DELEGATION_BOT_KEY, DELEGATION_TASK_KEY } from "../server/delegations.ts";

test("first-turn result is queued for the original agent once, even after an uncertain send and restart", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "bot-delegations-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = { serverId: "host", agentId: "source" };
  const created = [];
  const sends = [];
  let child;
  const paseo = {
    workspaces: { ref: (id) => ({ agents: { create: async (input) => {
      created.push(input);
      child = { id: input.agentId, workspaceId: id, cwd: "/target", parentAgentId: source.agentId, metadata: input.metadata };
      return { id: input.agentId };
    } } }) },
    agents: { ref: (id) => ({
      refresh: async () => ({ agent: id === "source" ? { id, status: "running" } : child }),
      send: async (...args) => { sends.push([id, ...args]); throw new Error("connection closed"); },
      timeline: { refetch: async ({ direction }) => id === "source" ? { entries: [] } :
        direction === "tail" ? { hasOlder: true, startCursor: "older", entries: [
          { turnId: "two", item: { type: "assistant_message", text: "unrelated" } },
        ] } : { entries: [
          { item: { type: "user_message", clientMessageId: created[0].clientMessageId } },
          { turnId: "one", item: { type: "assistant_message", text: "the result" } },
        ] } },
    }) },
  };
  const service = createDelegations(root, () => false);
  const { taskId, agentId } = await service.start(paseo, {
    source, sourceBotId: "a", botId: "b", targetName: "Bot B", cwd: "/target", workspaceId: "workspace",
    config: { provider: "codex/chosen" }, prompt: "do it",
  });
  assert.equal(child.metadata[DELEGATION_BOT_KEY], "b");
  assert.equal(child.metadata[DELEGATION_TASK_KEY], taskId);
  assert.equal((await service.identity(child)).botId, "b");
  assert.equal(await service.identity({ ...child, workspaceId: "wrong" }), undefined);
  const labels = { "paseo.parent-agent-id": source.agentId, "paseo.parent-server-id": source.serverId };
  assert.equal((await service.identity({ ...child, parentAgentId: undefined, labels })).botId, "b");
  assert.equal(await service.identity({ ...child, labels: { ...labels, "paseo.parent-server-id": "remote" } }), undefined);
  await assert.rejects(service.assertAcyclic({
    source: { serverId: source.serverId, agentId }, sourceBotId: "b", parentTaskId: taskId,
  }, "a"), /BOT_DELEGATION_CYCLE/);
  await assert.rejects(service.status(taskId, { ...source, agentId: "different" }), /BOT_DELEGATION_NOT_FOUND/);
  await service.finish(paseo, child, "two", { kind: "completed" });
  assert.equal(sends.length, 0);
  await service.finish(paseo, child, "one", { kind: "completed" });
  await service.finish(paseo, child, "one", { kind: "completed" });
  const restarted = createDelegations(root, () => false);
  await restarted.recover(paseo);
  assert.deepEqual(sends, [["source", "the result", {
    sourceAgentId: agentId, messageId: taskId, activeTurnBehavior: "queue",
  }]]);
  assert.equal((await restarted.status(taskId, source)).delivery, "unknown");
});

test("a recorded first-turn event survives a timeline failure and retries a definitively unsent report", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "bot-delegations-recovery-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = { serverId: "host", agentId: "source" };
  let child;
  let firstMessageId;
  let accessible = false;
  const sends = [];
  const paseo = {
    workspaces: { ref: (id) => ({ agents: { create: async (input) => {
      child = { id: input.agentId, workspaceId: id, cwd: "/target", status: "idle", parentAgentId: source.agentId, metadata: input.metadata };
      firstMessageId = input.clientMessageId;
      return { id: input.agentId };
    } } }) },
    agents: { ref: (id) => ({
      refresh: async () => ({ agent: id === "source" ? { id, status: "closed" } : child }),
      send: async (text) => {
        sends.push(text);
        if (sends.length === 1) throw new Error("Transport not connected (status: disconnected)");
      },
      timeline: { refetch: async () => {
        if (!accessible) throw new Error("timeline temporarily unavailable");
        return { entries: [
          { turnId: "first", item: { type: "user_message", clientMessageId: firstMessageId } },
          { turnId: "first", item: { type: "assistant_message", text: "intermediate update" } },
          { turnId: "first", item: { type: "user_message", text: "steered during the same turn" } },
          { turnId: "first", item: { type: "assistant_message", text: "final result" } },
          { turnId: "second", item: { type: "assistant_message", text: "later reply" } },
        ] };
      } },
    }) },
  };
  const service = createDelegations(root, () => false);
  const { taskId } = await service.start(paseo, {
    source, sourceBotId: "a", botId: "b", targetName: "Bot B", cwd: "/target", workspaceId: "workspace",
    config: { provider: "codex/chosen" }, prompt: "do it",
  });
  await assert.rejects(service.finish(paseo, child, "first", { kind: "completed" }), /timeline temporarily unavailable/);
  accessible = true;
  const restarted = createDelegations(root, () => false);
  await restarted.recover(paseo);
  assert.equal((await restarted.status(taskId, source)).delivery, "pending");
  await restarted.recover(paseo);
  assert.equal((await restarted.status(taskId, source)).delivery, "accepted");
  assert.deepEqual(sends, ["final result", "final result"]);
});

test("a rejected task creation is retried under the same key and then reported as failed", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "bot-delegations-creation-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = { serverId: "host", agentId: "source" };
  const attempts = [];
  const reports = [];
  const paseo = {
    workspaces: { ref: () => ({ agents: { create: async (input) => {
      attempts.push([input.agentId, input.idempotencyKey]);
      throw new Error("The target workspace is gone.");
    } } }) },
    agents: { ref: (id) => ({
      refresh: async () => id === "source" ? { agent: { id, status: "running" } } : null,
      send: async (text, options) => { reports.push({ text, options }); },
    }) },
  };
  const tasks = createDelegations(root, () => false);
  await assert.rejects(tasks.start(paseo, {
    source, sourceBotId: "a", botId: "b", targetName: "Bot B", cwd: "/target", workspaceId: "workspace",
    config: { provider: "codex/chosen" }, prompt: "do it",
  }), /BOT_DELEGATION_START_FAILED/);
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[0], attempts[1]);
  assert.equal(reports.length, 1);
  assert.match(reports[0].text, /The target workspace is gone/);
  assert.equal((await tasks.status(reports[0].options.messageId, source)).phase, "failed");
});

test("an unconfirmed creation returns a stable run to check later instead of claiming it started", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "bot-delegation-confirm-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = { serverId: "host", agentId: "source" };
  const attempts = [];
  let restored = false;
  let child;
  const paseo = {
    workspaces: { ref: () => ({ agents: { create: async (input) => {
      attempts.push(input.idempotencyKey);
      child = { id: input.agentId, workspaceId: "workspace", cwd: "/target", parentAgentId: source.agentId,
        status: "initializing", metadata: input.metadata };
      throw new Error("creation response lost");
    } } }) },
    agents: { ref: (id) => ({ refresh: async () => {
      if (id === source.agentId) return { agent: { id } };
      if (!restored) throw new Error("transport temporarily unavailable");
      return { agent: child };
    } }) },
  };
  const original = createDelegations(root, () => false);
  const pending = await original.start(paseo, { source, botId: "b", targetName: "Bot B", cwd: "/target",
    workspaceId: "workspace", config: { provider: "codex/chosen" }, prompt: "Review the appendix." });
  assert.equal(pending.status, "confirming");
  const restarted = createDelegations(root, () => false);
  await assert.rejects(restarted.resumeStart(paseo, { ...source, agentId: "other" }, pending.taskId), /BOT_DELEGATION_NOT_FOUND/);
  restored = true;
  const confirmed = await restarted.resumeStart(paseo, source, pending.taskId);
  assert.equal(confirmed.status, "started");
  assert.equal(confirmed.agentId, pending.agentId);
  assert.equal(attempts.length, 1);
});
