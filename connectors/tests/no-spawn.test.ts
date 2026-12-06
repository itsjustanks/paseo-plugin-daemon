/**
 * No spawn loop: the panel RPCs read files, and Codex runs only in the
 * background, once per account, until something changes. Runs the real
 * handlers against a sandbox HOME with a fake `codex` that logs each run.
 */
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test, afterAll as after } from "vitest";

const home = mkdtempSync(join(tmpdir(), "paseo-mcp-nospawn-"));
const project = join(home, "code", "demo");
const codexLog = join(home, "codex-runs.log");
mkdirSync(project, { recursive: true });
mkdirSync(join(home, ".local", "bin"), { recursive: true });
mkdirSync(join(home, ".codex"), { recursive: true });
writeFileSync(join(home, ".claude.json"), JSON.stringify({ oauthAccount: { emailAddress: "me@example.com" }, mcpServers: { docs: { type: "http", url: "http://localhost:9/mcp" } }, projects: {} }));
writeFileSync(join(home, ".codex", "config.toml"), '[mcp_servers.docs]\nurl = "http://localhost:9/mcp"\n');
const idToken = `x.${Buffer.from(JSON.stringify({ email: "me@example.com" })).toString("base64url")}.y`;
writeFileSync(join(home, ".codex", "auth.json"), JSON.stringify({ tokens: { id_token: idToken } }));
for (const email of ["one@example.com", "two@example.com"]) {
  const dir = join(home, ".agent-link", "accounts", "codex", email);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "config.toml"), '[mcp_servers.docs]\nurl = "http://localhost:9/mcp"\n');
  writeFileSync(join(dir, "auth.json"), JSON.stringify({ tokens: { id_token: idToken } }));
}
writeFileSync(join(project, ".mcp.json"), JSON.stringify({ mcpServers: { tool: { command: "node", args: [] } } }));
// The daemon's record of an agent after every plugin hook ran: the project's
// server (explained by .mcp.json), one a plugin added, and an HTTP one whose
// background tool probe hits a closed port.
const agentDir = join(home, ".paseo", "agents", project.replace(/^\//, "").replace(/\//g, "-"));
mkdirSync(agentDir, { recursive: true });
writeFileSync(
  join(agentDir, "agent-1.json"),
  JSON.stringify({ id: "agent-1", config: { mcpServers: { tool: { type: "stdio", command: "node" }, "shared-browser": { type: "stdio", command: "node" }, remote: { type: "http", url: "http://127.0.0.1:9/mcp" } } } }),
);
writeFileSync(
  join(home, ".local", "bin", "codex"),
  `#!/bin/sh\necho "$CODEX_HOME" >> "${codexLog}"\necho "WARNING: failed to clean up stale arg0 temp dirs: Permission denied (os error 13)" >&2\necho '[{"name":"docs","auth_status":"not_logged_in"}]'\n`,
);
chmodSync(join(home, ".local", "bin", "codex"), 0o755);
process.env.HOME = home;
process.env.PASEO_HOME = join(home, ".paseo");
// The live Paseo tool list asks the daemon's own endpoint; point it at a closed port.
process.env.PASEO_LISTEN = "127.0.0.1:9";
process.env.PATH = "/usr/bin:/bin";
delete process.env.AGENT_LINK_HOME;
delete process.env.AGENT_AUTH_HOME;

// Count every process the handlers start.
const spawned: string[] = [];
const mutable = childProcess as unknown as Record<string, (...args: unknown[]) => unknown>;
for (const method of ["spawn", "spawnSync", "execFile", "execFileSync", "exec", "execSync"]) {
  const original = mutable[method]!;
  mutable[method] = (...args: unknown[]) => {
    spawned.push(basename(String(args[0])));
    return original.apply(childProcess, args);
  };
}
syncBuiltinESMExports();

const { handleMcpAuth, handleMcpMatrix } = await import("../../server/connectors/handlers");
const { handleMcpWorkspace } = await import("../../server/connectors/workspace");
const { handleMcpAgentServers } = await import("../../server/connectors/enabled");
const { handleMcpHealthCached, healthSettled } = await import("../../server/connectors/health");
const { handleMcpToolsCached, toolsSettled } = await import("../../server/connectors/tools");
const { handleMcpSiblings } = await import("../../server/connectors/siblings");
const { handleMcpPaseoTools, handleMcpSetPaseoTools } = await import("../../server/connectors/paseo-tools");
const { codexChecksSettled } = await import("../../server/connectors/codex-auth");
const { injectWorkspaceServers } = await import("../../server/connectors/hooks");
const { handleMcpAgentChat, chatSettled } = await import("../../server/connectors/chat");
const { addedProbesSettled } = await import("../../server/connectors/agent-record");

let timelineReads = 0;
let daemonConfig: Record<string, unknown> = { mcp: { injectIntoAgents: true }, browserTools: { enabled: true }, providers: {} };
const paseo = {
  config: {
    get: async () => ({ config: structuredClone(daemonConfig) }),
    // Enough of the daemon's merge for the one patch shape the plugin sends.
    patch: async (patch: Record<string, unknown>) => {
      daemonConfig = { ...daemonConfig, ...patch };
      return { config: structuredClone(daemonConfig) };
    },
  },
  workspaces: { list: async () => ({ entries: [{ id: "ws", name: "demo", workspaceDirectory: project, projectRootPath: project }] }) },
  // 0.14.0: one agent's timeline, two pages, with MCP calls in both forms.
  agents: {
    ref: (id: string) => ({
      id,
      lastUsage: { contextWindowUsedTokens: 360_000, contextWindowMaxTokens: 1_000_000 },
      refresh: async () => null,
      timeline: {
        append: async () => ({ seq: 1, epoch: "e" }),
        refetch: async (options: { direction?: string }) => {
          timelineReads += 1;
          const tail = options.direction !== "before";
          const call = (name: string) => ({ item: { type: "tool_call", callId: name, name, status: "completed", error: null, detail: { type: "unknown", input: null, output: null } } });
          return tail
            ? { entries: [call("mcp__tool__run"), call("mcp__paseo__list_agents")], hasOlder: true, startCursor: { epoch: "e", seq: 10 }, agent: null }
            : { entries: [call("mcp__tool__run"), call("shared-browser.open")], hasOlder: false, startCursor: { epoch: "e", seq: 1 }, agent: null };
        },
      },
    }),
  },
  projects: { list: async () => ({ entries: [{ name: "demo", path: project }] }) },
} as never;
const context = { paseo };

const codexRuns = () => (existsSync(codexLog) ? readFileSync(codexLog, "utf8").split("\n").filter(Boolean).length : 0);

after(() => rmSync(home, { recursive: true, force: true }));

test("panel reads start no process at all", async () => {
  spawned.length = 0;
  for (let round = 0; round < 10; round += 1) {
    await handleMcpWorkspace({ workspaceId: "ws" }, context);
    await handleMcpAgentServers({ workspaceId: "ws", providerId: "claude" }, context);
    const agent = await handleMcpAgentServers({ workspaceId: "ws", providerId: "claude", agentId: "agent-1" }, context);
    assert.deepEqual(agent.pluginServers?.map((entry) => `${entry.name}:${entry.transport}`), ["remote:http", "shared-browser:stdio"], "the .mcp.json server is explained; the others are a plugin's");
    await handleMcpMatrix({} as never, context);
    await handleMcpHealthCached({} as never, context);
    await handleMcpToolsCached({} as never, context);
    handleMcpSiblings();
    await handleMcpPaseoTools({}, context);
  }
  // 0.11.3: the cached reads start a pass in the background on a fresh host.
  // It probes over HTTP and never starts the login shell for PATH.
  await Promise.all([healthSettled(), toolsSettled()]);
  await codexChecksSettled();
  assert.equal(codexRuns(), 0, "no codex from the workspace panel, the Claude agent panel, the matrix, the cached reads or the AI Router card");
  assert.deepEqual(spawned.filter((name) => name !== "ps" && name !== "lsof"), [], `unexpected processes: ${spawned.join(", ")}`);
  // The process scan is shared: ten workspace reads in a row read the table once.
  assert.ok(spawned.filter((name) => name === "ps").length <= 1, `ps ran ${spawned.filter((name) => name === "ps").length} times`);
});

test("the context meter behind a Codex agent's chip starts no process and no Codex check (review fix)", async () => {
  spawned.length = 0;
  const before = codexRuns();
  const chip = { workspaceId: "ws", providerId: "codex", agentId: "agent-1" };
  for (let round = 0; round < 10; round += 1) await handleMcpAgentChat(chip, context);
  await chatSettled();
  await codexChecksSettled();
  await addedProbesSettled();
  const settled = await handleMcpAgentChat(chip, context);
  assert.ok(settled.meter, "the meter still comes out");
  assert.equal(codexRuns() - before, 0, "no codex mcp list from the chip");
  assert.deepEqual(spawned.filter((name) => name !== "ps" && name !== "lsof"), [], `unexpected processes: ${spawned.join(", ")}`);
});

test("the sign-in read asks Codex once per account in the background, then never again until something changes", async () => {
  spawned.length = 0;
  const first = await handleMcpAuth({}, context);
  assert.equal(first.checking, true, "the answer came back before Codex finished");
  await codexChecksSettled();
  assert.equal(codexRuns(), 3, "primary + two slots, once each");
  for (let round = 0; round < 20; round += 1) {
    await handleMcpAuth({}, context);
    await handleMcpAgentServers({ workspaceId: "ws", providerId: "codex" }, context);
  }
  await codexChecksSettled();
  assert.equal(codexRuns(), 3, "forty more reads, no new Codex run");
  const settled = await handleMcpAuth({}, context);
  const primary = settled.accounts.find((account) => account.provider === "codex" && account.isPrimary);
  assert.equal(primary?.authStatus.docs, "not-connected");
  assert.equal(settled.checking, false);
});

test("Refresh asks Codex again, once per account", async () => {
  const before = codexRuns();
  await handleMcpAuth({ refresh: true }, context);
  await handleMcpAuth({ refresh: true }, context);
  await codexChecksSettled();
  assert.equal(codexRuns() - before, 3, "a second press while the first check runs does not queue another");
});

test("Paseo tools read and write start no process", async () => {
  spawned.length = 0;
  for (let round = 0; round < 5; round += 1) {
    await handleMcpPaseoTools({ refresh: true }, context);
    const off = await handleMcpSetPaseoTools({ browserTools: false }, context);
    assert.equal(off.ok, true, off.message);
    const on = await handleMcpSetPaseoTools({ browserTools: true }, context);
    assert.equal(on.ok, true, on.message);
  }
  const workspace = await handleMcpWorkspace({ workspaceId: "ws" }, context);
  assert.equal(workspace.paseoTools?.tools.claude, 61, "the workspace load counts Paseo tools");
  assert.deepEqual(spawned.filter((name) => name !== "ps" && name !== "lsof"), [], `unexpected processes: ${spawned.join(", ")}`);
});

test("the context meter and chat read (0.14.0) never wait and start no process", async () => {
  spawned.length = 0;
  const chip = { workspaceId: "ws", providerId: "claude", agentId: "agent-1" };
  const first = await handleMcpAgentChat(chip, context);
  assert.equal(first.checking, true, "the first answer comes back before the meter is worked out");
  assert.equal(first.meter, null);
  assert.equal(first.chat, null, "the chip does not ask for the chat");
  for (let round = 0; round < 10; round += 1) {
    await handleMcpAgentChat(chip, context);
    await handleMcpAgentChat({ ...chip, chat: true }, context);
  }
  await chatSettled();
  assert.equal(timelineReads, 2, "ten panel reads, one bounded timeline read (two pages)");
  const settled = await handleMcpAgentChat({ ...chip, chat: true }, context);
  assert.equal(settled.checking, false);
  assert.ok(settled.meter && settled.meter.servers >= 3, "the project server, the added ones and Paseo's");
  assert.ok(settled.meter.costs.some((entry) => entry.name === "paseo" && entry.basis === "catalogue"));
  assert.deepEqual(settled.usage, { usedTokens: 360_000, maxTokens: 1_000_000 });
  assert.deepEqual(settled.chat?.calls.map((entry) => `${entry.server}:${entry.calls}`), ["tool:2", "paseo:1", "shared-browser:1"]);
  assert.equal(settled.chat?.scanned, 4);
  await addedProbesSettled();
  assert.deepEqual(spawned.filter((name) => name !== "ps" && name !== "lsof"), [], `unexpected processes: ${spawned.join(", ")}`);
});

test("creating an agent reads .mcp.json without starting git", async () => {
  mkdirSync(join(process.env.PASEO_HOME!, "plugin-settings", "daemon-link"), { recursive: true });
  writeFileSync(
    join(process.env.PASEO_HOME!, "plugin-settings", "daemon-link", "injection.json"),
    JSON.stringify({ version: 1, values: { injectWorkspaceServers: true, providers: ["codex"], skipInlineCredentialServers: true } }),
  );
  spawned.length = 0;
  const request = { config: { provider: "codex", cwd: project, mcpServers: {} } } as never;
  const result = injectWorkspaceServers(request) as { config: { mcpServers: Record<string, unknown> } };
  assert.deepEqual(Object.keys(result.config.mcpServers), ["tool"]);
  assert.deepEqual(spawned, []);
});
