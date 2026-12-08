import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createStore } from "../server/store.ts";
import { prepareMcpChange, mcpLaunchServers, mcpSummary, matchesMcpScheduleRun, sanitizeMcpDiagnostic } from "../server/private-mcp.ts";

const local = { name: "Reports", enabled: true, connection: { type: "http", url: "http://127.0.0.1:4321/mcp" } };

test("private MCP is stored per Bot and conditional writes survive renames and restarts", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "bot-mcp-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createStore(root);
  const alpha = await store.create({ name: "Alpha" });
  const beta = await store.create({ name: "Beta" });
  const empty = await store.readMcp(alpha.id);
  const change = { action: "create", server: local };
  const added = prepareMcpChange(empty, change, "report-id");
  await store.writeMcp(alpha.id, empty.revision, added.config);
  assert.deepEqual((await store.readMcp(beta.id)).servers, []);
  assert.equal(JSON.stringify(await store.list()).includes("127.0.0.1"), false);
  await store.update(alpha.id, { name: "Renamed" });
  const restarted = createStore(root);
  const state = await restarted.readMcp(alpha.id);
  const entry = state.servers[0];
  assert.equal(entry.id, "report-id");
  assert.deepEqual(mcpSummary(entry), { id: "report-id", version: 1, name: "Reports", enabled: true, type: "http" });
  const changeBoth = (name) => prepareMcpChange(state, { action: "edit", id: entry.id, version: 1, patch: { name } });
  const results = await Promise.allSettled(["New", "Concurrent"].map((name) =>
    restarted.writeMcp(alpha.id, state.revision, changeBoth(name).config)));
  assert.deepEqual(results.map(({ status }) => status).sort(), ["fulfilled", "rejected"]);
  assert.match(results.find((result) => result.status === "rejected").reason.message, /MCP_CONFLICT/);
  const latest = await restarted.readMcp(alpha.id);
  assert.throws(() => prepareMcpChange(latest, { action: "delete", id: entry.id, version: 1 }), /MCP_CONFLICT/);
  assert.deepEqual(Object.values(mcpLaunchServers(alpha.id, latest)), [{ type: "http", url: local.connection.url }]);
  const disabled = prepareMcpChange(latest, { action: "edit", id: entry.id, version: 2, patch: { enabled: false } });
  assert.deepEqual(mcpLaunchServers(alpha.id, disabled.config), {});
  await restarted.remove(alpha.id);
  await assert.rejects(restarted.readMcp(alpha.id), /ASSISTANT_NOT_FOUND/);
});

test("MCP configuration rejects credential-bearing and unsupported connection values", () => {
  const state = { revision: 0, servers: [] };
  for (const connection of [
    { type: "http", url: "http://example.org/mcp" },
    { type: "http", url: "https://user:secret@example.org/mcp" },
    { type: "http", url: "https://example.org/mcp?access_token=secret" },
    { type: "http", url: "https://example.org/mcp", headers: { Authorization: "test" } },
    { type: "sse", url: "https://example.org/mcp" },
    { type: "stdio", command: "./mcp", args: [] },
    { type: "stdio", command: "/usr/bin/node", args: ["--api-key", "secret"] },
    { type: "stdio", command: "/usr/bin/node", args: ["API_TOKEN=secret"] },
    { type: "stdio", command: "/usr/bin/node", args: ["--clientSecret=test"] },
    { type: "stdio", command: "/usr/bin/node", args: ["-u", "user:test"] },
    { type: "stdio", command: "/usr/bin/node", args: [], env: { TOKEN: "test" } },
  ]) {
    assert.throws(() => prepareMcpChange(state, { action: "create", server: { ...local, connection } }, "id"), /MCP_INVALID/);
  }
  const stdio = { type: "stdio", command: "/usr/bin/node", args: ["/tmp/server.mjs", "two words"] };
  const created = prepareMcpChange(state, { action: "create", server: { ...local, connection: stdio } }, "id");
  assert.deepEqual(Object.values(mcpLaunchServers("primary", created.config)), [stdio]);
});


test("a schedule's workspace and run labels cannot replace the daemon's Agent ID", () => {
  const run = { status: "running", workspaceId: "scheduled-workspace", agentId: null };
  assert.equal(matchesMcpScheduleRun(run, "first-claim", "scheduled-workspace"), false);
  const recorded = { ...run, agentId: "scheduler-agent" };
  assert.equal(matchesMcpScheduleRun(recorded, "first-claim", "scheduled-workspace"), false);
  assert.equal(matchesMcpScheduleRun(recorded, "scheduler-agent", "other-workspace"), false);
  assert.equal(matchesMcpScheduleRun(recorded, "scheduler-agent", "scheduled-workspace"), true);
});


test("MCP failures never carry private connection details in Bot receipts", () => {
  const config = prepareMcpChange({ revision: 0, servers: [] }, { action: "create", server: local }, "id").config;
  assert.equal(sanitizeMcpDiagnostic("MCP HTTP failed at http://127.0.0.1:4321/mcp", config), "MCP_RUN_FAILED");
  assert.equal(sanitizeMcpDiagnostic("Plugin open failed: MCP_PROVIDER_UNSUPPORTED", config), "MCP_PROVIDER_UNSUPPORTED");
  assert.equal(sanitizeMcpDiagnostic("The provider timed out", config), "The provider timed out");
});
