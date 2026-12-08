import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";

const local = "08d26f68-d6d6-4690-a148-074f1ba9df76";
const remote = "23ba9b9e-31c6-48c1-8794-b46ba48a8ad6";

test("Hub discovery checks enrollment against the key's organization and exposes only trigger summaries", async (t) => {
  const { listHubTriggers } = await import("../server/hub-triggers.ts");
  let resources = { daemons: [{ id: local, slug: "local-daemon" }, { id: remote, slug: "remote-daemon" }] };
  let triggerReads = 0;
  const item = (id, name, daemon, event = "webhook.received") => ({
    id, name, enabled: true, format: "single_run",
    yaml: `name: ${name}\non:\n  ${event}: {}\nrun:\n  target:\n    daemon: ${daemon}\n    cwd: /private/fixture\n  continuation:\n    mode: new\n  prompt: Do not expose this prompt.\n`,
  });
  const server = createServer((req, res) => {
    assert.equal(req.headers.authorization, "Bearer fixture-read-key");
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/v1/configuration-resources") return res.end(JSON.stringify(resources));
    assert.equal(req.url, "/api/v1/triggers");
    triggerReads++;
    return res.end(JSON.stringify({ triggers: [
      item("bf13799e-bb53-4e0a-89f7-ddb8e822bf0e", "local", "local-daemon"),
      item("57192a05-7e92-4087-9788-0855e072d334", "remote", "remote-daemon"),
      item("7a613d93-de7a-4c55-ad99-94b3c19b8f27", "schedule", "local-daemon", "schedule.tick"),
    ] }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const options = { origin, daemonId: local, apiKey: "fixture-read-key" };
  assert.deepEqual(await listHubTriggers(options), [
    { triggerRef: "bf13799e-bb53-4e0a-89f7-ddb8e822bf0e", name: "local", event: "webhook.received",
      target: "local-daemon", status: "BOT_EXECUTION_UNAVAILABLE" },
    { triggerRef: "57192a05-7e92-4087-9788-0855e072d334", name: "remote", event: "webhook.received",
      target: "remote-daemon", status: "TARGET_MISMATCH" },
  ]);
  resources = { daemons: [{ id: remote, slug: "remote-daemon" }] };
  await assert.rejects(listHubTriggers(options), { message: "HUB_NOT_CONNECTED" });
  assert.equal(triggerReads, 1);
});
