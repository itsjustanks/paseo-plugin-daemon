import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createHubBindings } from "../server/hub-bindings.ts";

test("bindings isolate execution authority and keep the approved return chat across restart and unbinding", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "bot-event-bindings-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const catalog = createHubBindings(Promise.resolve(root));
  const execution = {
    hubOrigin: "https://hub.example.test",
    daemonId: "a1c5baf3-bcb8-4667-809a-c269a1aa0001",
    organizationId: "a1c5baf3-bcb8-4667-809a-c269a1aa0002",
    triggerId: "a1c5baf3-bcb8-4667-809a-c269a1aa0003",
    executionId: "a1c5baf3-bcb8-4667-809a-c269a1aa0004",
    runId: "a1c5baf3-bcb8-4667-809a-c269a1aa0005",
    configurationDigest: "1".repeat(64),
  };
  const candidate = {
    botId: "bot-a", originAgentId: "return-a", hubOrigin: execution.hubOrigin, daemonId: execution.daemonId,
    trigger: { organizationId: execution.organizationId, triggerRef: execution.triggerId, name: "Example event",
      event: "webhook.received", target: "local", status: "available",
      configurationDigest: execution.configurationDigest },
  };
  const binding = await catalog.bind(candidate);
  await assert.rejects(catalog.bind({ ...candidate, botId: "bot-b" }), { message: "ALREADY_BOUND" });
  for (const foreign of [{ ...execution, hubOrigin: "https://elsewhere.test" },
    { ...execution, organizationId: execution.daemonId }, { ...execution, daemonId: execution.organizationId }]) {
    assert.equal(await catalog.find(foreign), undefined);
  }
  const run = await catalog.start("event-agent", binding, execution);
  await assert.rejects(catalog.start("other-agent", binding, execution), { message: "TRIGGER_NOT_AVAILABLE" });
  await catalog.unbind("bot-a", binding.id);
  const restarted = createHubBindings(Promise.resolve(root));
  assert.equal(await restarted.find(execution), undefined);
  assert.equal(await restarted.run("other-agent", execution), undefined);
  assert.equal((await restarted.run("event-agent", execution)).binding.originAgentId, "return-a");
  assert.equal((await restarted.unsettled()).length, 1);
  await restarted.finish(run, "completed", "verified summary");
  await restarted.finish(run, "failed");
  assert.equal(await restarted.latest(binding.id), "completed");
  const afterFinish = createHubBindings(Promise.resolve(root));
  const [pendingDelivery] = await afterFinish.unsettled();
  assert.equal(pendingDelivery.detail.text, "verified summary");
  assert.equal(pendingDelivery.result, "completed");
  await afterFinish.markDelivered(pendingDelivery);
  assert.deepEqual(await createHubBindings(Promise.resolve(root)).unsettled(), []);
});
