#!/usr/bin/env node
// Exercise real upstream compilers, then evaluate both bundles with their host API boundaries.
// Pinned releases cover the manifest's minimum and the native-screen runtime.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { transform } from "esbuild";

const project = resolve(import.meta.dirname, "..");
const require = createRequire(join(project, "package.json"));
let sdk = require("@getpaseo/plugin");
let serverSdk = require("@getpaseo/plugin/server");
const references = {
  "0.11.2": "75953250959979b8f088bbca8dbd6ee61d0151b1",
  "0.11.1": "ab10a6694ccf068959d1a6b67b6c915e21a9fe91",
};
await mkdir(join(project, "node_modules", ".cache"), { recursive: true });
const directory = await mkdtemp(join(project, "node_modules", ".cache", "daemon-link-compat-"));
const previousHome = process.env.PASEO_HOME;
const serverContracts = [];

async function compiler(version, commit) {
  const destination = join(directory, version);
  await mkdir(destination);
  for (const name of ["compiler", "compiler-imports", "plugin-sdk-specifiers"]) {
    const url = `https://raw.githubusercontent.com/getpaseo/paseo/${commit}/packages/server/src/server/plugins/${name}.ts`;
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    assert(response.ok, `Cannot fetch pinned ${version} ${name}: HTTP ${response.status}`);
    const result = await transform(await response.text(), { loader: "ts", format: "esm", target: "node20" });
    await writeFile(join(destination, `${name}.js`), result.code);
  }
  return import(pathToFileURL(join(destination, "compiler.js")).href);
}

function evaluate(bundle, target) {
  const clientModules = new Set(["react", "react/jsx-runtime", "react-native", "@tanstack/react-query", "zod"]);
  const load = (name) => {
    if (name === "@getpaseo/plugin") return sdk;
    if (name === "@getpaseo/plugin/server") { assert.equal(target, "server"); return serverSdk; }
    if (["@getpaseo/plugin/client", "@getpaseo/plugin/client/ui", "@getpaseo/plugin/client/react-native"].includes(name)) {
      assert.equal(target, "client", "Server must not load UI helpers");
      // Registration smoke test, not a claim that a mocked component renders.
      return name.endsWith("/ui") ? { SidebarRow: () => null } : {};
    }
    if (target === "client") assert(clientModules.has(name), `Unexpected client dependency: ${name}`);
    return require(name === "react-native" ? "react-native-web" : name);
  };
  return new Function(`return ${bundle}`)()(load).default;
}

async function checkServer(bundle, version) {
  const handlers = new Map();
  const creationHooks = [];
  const projectPath = join(process.env.PASEO_HOME, "project");
  await mkdir(projectPath, { recursive: true });
  await mkdir(join(process.env.PASEO_HOME, "plugin-settings", "daemon-link"), { recursive: true });
  // Never run automation against the test runner's machine.
  await writeFile(join(process.env.PASEO_HOME, "plugin-settings", "daemon-link", "hosts.json"), JSON.stringify({ version: 1, values: {
    backgroundHealthChecks: false, autoStopRunaways: false, closeTunnelsOnArchive: false,
    housekeeping: { enabled: false, dryRun: true },
  } }));
  const context = { paseo: {
    projects: { list: async () => ({ projects: [{ projectId: "fixture", projectDisplayName: "Fixture", projectRootPath: projectPath }] }) },
    workspaces: { list: async () => ({ entries: [], pageInfo: { hasMore: false, nextCursor: null } }) },
    agents: { list: async () => ({ entries: [], pageInfo: { hasMore: false, nextCursor: null } }) },
  } };
  const contribute = evaluate(bundle, "server");
  const cleanup = contribute({ registerSettings() {}, before(name, handler) { if (name === "agent.create") creationHooks.push(handler); return () => {}; }, on() { return () => {}; }, handle(contract, handler) {
    assert(!handlers.has(contract.name), `Duplicate RPC: ${contract.name}`);
    handlers.set(contract.name, { contract, handler });
  } });
  assert.equal(typeof cleanup, "function");
  try {
    let request = { config: { provider: "codex", cwd: projectPath, systemPrompt: "Keep existing instructions", mcpServers: {} }, env: { FIXTURE: "unchanged" } };
    for (const hook of creationHooks) request = await hook({ request }, { ...context, signal: new AbortController().signal }) ?? request;
    assert(request.config.systemPrompt.startsWith("Keep existing instructions\n\n<hosts-resource-guidance>"));
    assert(request.config.systemPrompt.includes("git ls-files or rg --files"));
    assert.deepEqual(request.env, { FIXTURE: "unchanged" });
    assert.deepEqual(request.config.mcpServers, {});
    console.log(`${version}: compiled agent-create hook preserves instructions and adds resource guidance`);
    assert(handlers.size >= 25, "The supported runtime must register the existing core RPCs");
    for (const name of ["daemon-link.status", "daemon-link.peers.status", "daemon-link.sync.status"]) {
      const { contract, handler } = handlers.get(name);
      const result = await handler(contract.input.parse({}), context);
      contract.output.parse(result);
    }
    const monitor = handlers.get("monitor.snapshot");
    const snapshot = monitor.contract.output.parse(await monitor.handler({}, context));
    assert.equal(snapshot.scope.status, "ready");
    assert.equal(snapshot.scope.projects.length, 1);
    const selfSnapshot = monitor.contract.output.parse(await monitor.handler({ query: String(process.pid) }, context));
    const self = selfSnapshot.processes.find((row) => row.pid === process.pid);
    assert(self, "Same-user inventory includes the verifier outside the registered fixture project");
    assert.equal(self.project, null);
    assert.equal(self.actionable, false, "The plugin process remains protected");
    assert.equal(self.actionToken, null);
    assert(self.protectedReason);
    for (const row of snapshot.services) {
      if (row.project?.shareable) assert(row.ports.every((port) => row.project.shareablePorts.includes(port)));
      if (!row.actionable) assert.equal(row.actionToken, null);
    }
    const { contract, handler } = handlers.get("daemon-link.peers.pair");
    await assert.rejects(() => handler(contract.input.parse({ invitation: "invalid" }), context), /valid Hosts pairing code/);
    serverContracts.push([...handlers.keys()].sort());
    console.log(`${version}: ${handlers.size} server RPCs registered; status, validation, and cleanup verified`);
  } finally { await cleanup(); await cleanup(); }
}

async function checkClient(bundle, version, supportsShortcuts) {
  const registrations = new Map();
  const browserPills = [];
  const removed = [];
  const openedPanels = [];
  const rpcNames = [];
  const context = {
    openPanel: (...args) => openedPanels.push(args),
    rpc: async (contract) => {
      rpcNames.push(contract.name);
      return contract.name === "daemon-link.browser.managed.presence"
        ? { workspaceIds: ["fixture-workspace"] }
        : { status: "ready", values: { showComposerPill: false } };
    },
    paseo: {
      observeEvents() {},
      agents: { list: async () => ({ entries: [{ agent: { id: "fixture-agent", workspaceId: "fixture-workspace" } }],
        pageInfo: { hasMore: false, nextCursor: null }, subscription: {
        subscribe: () => () => {}, release: async () => {},
      } }) },
    },
  };
  for (const method of ["addSurface", "addSidebarItem", "addWorkspacePanel", "addSettingsScreen", "addCommandCenterItem"]) {
    context[method] = (...args) => {
      if (!registrations.has(method)) registrations.set(method, args);
      if (args[0]?.id) registrations.set(`${method}:${args[0].id}`, args[0]);
      return () => {};
    };
  }
  if (["0.11.1", "0.11.2"].includes(version)) for (const method of ["addScreen", "addSidebarHeaderItem"]) {
    context[method] = (...args) => { if (!registrations.has(method)) registrations.set(method, args); return () => {}; };
  }
  if (["0.11.1", "0.11.2"].includes(version)) context.openScreen = () => {};
  if (supportsShortcuts) context.addSlashCommand = (...args) => {
    registrations.set(`slash:${args[0].name}`, args[0]); return () => {};
  };
  if (supportsShortcuts) {
    context.addHeaderButton = () => () => {};
    context.addComposerPill = (pill) => {
      browserPills.push(pill);
      return { update() {}, remove() { removed.push(pill.id); } };
    };
    for (const method of ["addTimelineTransformer", "addTimelineRenderer"]) {
      context[method] = (value) => {
        if (method === "addTimelineTransformer") {
          // The 0.11 app validates every selector, including ones registered after the browser transformer.
          const sourceTypes = ["user_message", "assistant_message", "reasoning", "tool_call", "todo", "error", "compaction"];
          assert(sourceTypes.includes(value.query.itemType), `Timeline transformer ${value.id} has invalid item type: ${value.query.itemType}`);
        } else {
          registrations.set(`renderer:${value.kind}:${value.version}`, value);
        }
        if (!registrations.has(method)) registrations.set(method, value);
        return () => removed.push(method);
      };
    }
  }
  const cleanup = evaluate(bundle, "client")(context);
  assert.equal(typeof cleanup, "function");
  try {
    if (["0.11.1", "0.11.2"].includes(version)) {
      assert.equal(registrations.get("addScreen")[0].id, "daemon-link");
      assert.equal(registrations.get("addSidebarHeaderItem")[0].title, "Tools");
      assert.equal(registrations.get("addWorkspacePanel:mcp-connections").context, "workspace");
      assert.equal(registrations.get("addWorkspacePanel:memories-agent").context, "agent");
      assert(!registrations.has("addSurface"), "Do not register both navigation formats");
    } else {
      assert.equal(registrations.get("addSurface")[0], "daemon-link");
      assert.equal(registrations.get("addSidebarItem")[0].surface, "daemon-link");
      assert.equal(registrations.get("addSidebarItem")[0].title, "Tools");
    }
    assert.equal(registrations.get("addWorkspacePanel:daemon-link").id, "daemon-link");
    assert.equal(registrations.get("addWorkspacePanel:hosts-browser").context, "workspace");
    assert.equal(registrations.get("addSettingsScreen")[0].id, "hosts");
    assert.equal(registrations.has("slash:hosts"), supportsShortcuts);
    const Surface = ["0.11.1", "0.11.2"].includes(version) ? registrations.get("addScreen")[0].Component : registrations.get("addSurface")[1];
    assert.equal(Surface({}).props.shortcuts, supportsShortcuts);
    if (supportsShortcuts) {
      let opened;
      const command = registrations.get("slash:hosts");
      assert.equal(command.name, "hosts");
      command.onSubmit({ openPanel(id) { opened = id; } });
      assert.equal(opened, "daemon-link");
      await new Promise((resolve) => setImmediate(resolve));
      const transform = registrations.get("addTimelineTransformer").transform;
      const renderer = registrations.get("addTimelineRenderer");
      const signIn = registrations.get("renderer:mcp-sign-in:1");
      assert.equal(typeof signIn?.Component, "function");
      assert(signIn.schema.safeParse({ server: "fixture", provider: "claude" }).success);
      assert(registrations.has("slash:connectors"));
      const original = { type: "tool_call", name: "hosts-browser.hosts_browser_navigate", status: "completed",
        detail: { type: "unknown", output: { state: { workspaceId: "fixture-workspace", tabId: "fixture-tab", title: "Fixture", url: "https://example.test/path?query=private" } } } };
      const [item] = transform({ item: original, phase: "live" }).items;
      assert.equal(item.kind, renderer.kind);
      assert.equal(renderer.schema.parse(item.data).origin, "https://example.test");
      assert.equal(transform({ item: { type: "assistant_image", data: "fixture" } }), undefined);
      const pill = browserPills.find((entry) => entry.id === "hosts-workspace-browser");
      assert(pill, "Compiled presence adds a shortcut only to the known open workspace");
      assert.equal(pill.agentId, "fixture-agent");
      pill.button.behavior.onPress();
      assert.deepEqual(openedPanels.at(-1), ["hosts-browser", { workspaceId: "fixture-workspace", agentId: "fixture-agent" }]);
      assert(rpcNames.includes("daemon-link.browser.managed.presence"));
      assert(!rpcNames.some((name) => /managed\.(attach|input|control|navigate)/.test(name)), "Registration does not open or control a browser");
    }
  } finally { await cleanup(); await cleanup(); }
  if (supportsShortcuts) {
    for (const name of ["addTimelineTransformer", "addTimelineRenderer", "hosts-workspace-browser"])
      assert.equal(removed.filter((entry) => entry === name).length, 1, `Cleanup releases ${name} once`);
  } else {
    assert.equal(browserPills.length, 0);
    assert(!registrations.has("addTimelineTransformer"));
  }
  console.log(`${version}: client registrations verified; composer shortcut ${supportsShortcuts ? "enabled" : "hidden"}`);
}

// Compile the exact policy modules with each upstream compiler. The adapter and
// signal function are deterministic fixtures: this check never signals OS PIDs.
async function checkMonitorPolicy(compilePlugin, version) {
  const fixture = join(directory, `${version}-monitor-policy`);
  await mkdir(fixture);
  await cp(join(project, "server"), join(fixture, "server"), { recursive: true });
  await cp(join(project, "shared"), join(fixture, "shared"), { recursive: true });
  const adapter = (await readFile(join(project, "tests", "fake-adapter.ts"), "utf8"))
    .replaceAll('../server/platform', './platform').replaceAll('../server/redaction', './redaction');
  await writeFile(join(fixture, "server", "compatibility-adapter.ts"), adapter);
  await writeFile(join(fixture, "index.server.ts"), POLICY_FIXTURE);
  const bundle = await compilePlugin({ server: join(fixture, "index.server.ts") });
  await evaluate(bundle.serverBundle, "server")();
  console.log(`${version}: outside inventory, shared manual preview/stop/force, protected/stale identities, automation and verified share ports checked with fake adapters`);
}

const POLICY_FIXTURE = String.raw`
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createMonitorHandlers } from "./server/handlers";
import { ProjectScope } from "./server/scope";
import { hashArgv } from "./server/redaction";
import { FakeAdapter, FakeClock, proc } from "./server/compatibility-adapter";

export default async function check() {
  const scope = new ProjectScope(async (path) => path, "/home/fixture");
  scope.bind({
    projects: { list: async () => ({ projects: [{ projectId: "fixture", projectDisplayName: "Fixture", projectRootPath: "/home/fixture/project" }] }) },
    workspaces: { list: async () => ({ entries: [], pageInfo: { hasMore: false } }) },
    agents: { list: async () => ({ entries: [], pageInfo: { hasMore: false } }) },
  } as never);
  const adapter = new FakeAdapter();
  adapter.processes = [
    proc({ pid: 101, cwd: "/outside/project", argv: ["node", "/outside/node_modules/vite/bin/vite.js"] }),
    proc({ pid: 102, cwd: "/home/fixture/project", argv: ["python3", "-m", "http.server"] }),
    proc({ pid: 103, cwd: "/outside/project", argv: ["postgres"] }),
    proc({ pid: 104, uid: 1001, cwd: "/outside/project" }),
  ];
  for (const pid of [101, 102, 103]) adapter.ports.set(pid, [8765, 9229]);
  const signals: Array<[number, string]> = [];
  const monitor = createMonitorHandlers({ adapter, scope, uid: 1000, selfPid: 900, parentPid: 901, clock: new FakeClock(), kill: (pid, signal) => { signals.push([pid, signal]); } });
  const snapshot = await monitor.snapshot({});
  const outside = snapshot.services.find((row) => row.pid === 101)!;
  const inside = snapshot.services.find((row) => row.pid === 102)!;
  const protectedRow = snapshot.services.find((row) => row.pid === 103)!;
  assert(outside, "Outside-project dev server remains in inventory");
  assert.equal(outside.project, null);
  assert.equal(outside.actionable, true);
  assert(outside.actionToken);
  assert(!snapshot.processes.some((row) => row.pid === 104), "Other-user process remains excluded");
  assert.equal(inside.project?.id, "fixture");
  assert.equal(inside.project?.shareable, true);
  assert.deepEqual(inside.project?.shareablePorts, [8765]);
  assert.deepEqual(inside.ports, [8765], "Debugger port cannot enter Open/share controls");
  assert.equal(scope.match(adapter.processes[0], [8765]), null, "Inventory cannot grant outside-project sharing");
  assert.equal(protectedRow.actionable, false);
  assert.equal(protectedRow.actionToken, null);
  assert(protectedRow.protectedReason);
  const manager = monitor.internals!.manager;
  const plan = await manager.preview([outside.actionToken]);
  assert.equal(plan.targets[0].ok, true, "Monitor token is accepted by the shared manager preview");
  assert.equal(plan.targets[0].outsidePaseo, true);
  assert.equal((await monitor.forceStop({ token: outside.actionToken })).status, "needs-graceful-first");
  assert.deepEqual(signals, []);
  assert.equal((await monitor.stop({ token: outside.actionToken })).status, "signaled");
  assert.equal((await monitor.forceStop({ token: outside.actionToken })).status, "signaled");
  assert.deepEqual(signals, [[101, "SIGTERM"], [101, "SIGKILL"]]);
  adapter.processes[0].startId = "reused-pid";
  assert.equal((await manager.preview([outside.actionToken])).targets[0].ok, false);
  assert.equal((await monitor.stop({ token: outside.actionToken })).status, "denied");
  assert.equal((await monitor.forceStop({ token: outside.actionToken })).status, "denied");
  const protectedToken = manager.guard.mint(adapter.processes[2], hashArgv(adapter.processes[2].argv));
  assert.equal((await manager.preview([protectedToken])).targets[0].ok, false);
  assert.equal((await monitor.stop({ token: protectedToken })).status, "denied");
  assert.equal((await monitor.forceStop({ token: protectedToken })).status, "needs-graceful-first");
  adapter.processes[1].rssBytes = adapter.sample.memoryTotalBytes;
  monitor.internals!.collector.invalidate();
  assert.equal(await manager.autoStopBiggest(1, async () => true), null, "Workspace attribution cannot grant automation authority");
  assert.equal(signals.length, 2, "Only stubbed manual fixture signals occurred");
  manager.close();
}
`;

try {
  for (const [version, commit] of Object.entries(references)) {
    process.env.PASEO_HOME = join(directory, `${version}-state`);
    const integrity = { "0.11.1": "OVekDrwjh4TJXdWLqAA+BfhixFSPHGpnJ/7SqludG3c6L/ucNaatezLiCyAoYx50ynHpc3RnbbxHIIGsGlGAdg==",
      "0.11.2": "AgTdbjCHdwzIJwL+vRz9j4lgcgemg8BszOwWEngLQ+L2ZRIgSaVVIrNXgKDoH2eC/QicUHTC1DysLqSYLpyy0A==" }[version];
    const archiveResponse = await fetch(`https://registry.npmjs.org/@getpaseo/plugin/-/plugin-${version}.tgz`);
    assert(archiveResponse.ok);
    const archive = Buffer.from(await archiveResponse.arrayBuffer());
    assert.equal(createHash("sha512").update(archive).digest("base64"), integrity);
    const sdkRoot = join(directory, `sdk-${version}`); await mkdir(sdkRoot);
    await writeFile(join(sdkRoot, "sdk.tgz"), archive);
    execFileSync("tar", ["-xzf", join(sdkRoot, "sdk.tgz"), "-C", sdkRoot]);
    sdk = require(join(sdkRoot, "package/dist/index.js"));
    serverSdk = require(join(sdkRoot, "package/dist/server/index.js"));
    const { compilePlugin } = await compiler(version, commit);
    const bundles = await compilePlugin({
      client: join(project, "index.client.tsx"), server: join(project, "index.server.ts"),
    });
    // Hermes evaluates a getter over a loop binding with its final key. Paseo rewrites
    // esbuild's getter, but misses it if a plugin symbol makes esbuild rename the key.
    assert.doesNotMatch(bundles.clientBundle, /\bget:\s*\(\s*\)\s*=>\s*from\d*\[key\d*\]/,
      `Paseo ${version} left an unsafe Hermes module getter in the client bundle`);
    await checkServer(bundles.serverBundle, version);
    await checkMonitorPolicy(compilePlugin, version);
    await checkClient(bundles.clientBundle, version, true);
    await checkClient(bundles.clientBundle, version, false);
  }
  assert.deepEqual(...serverContracts);
  console.log("Paseo 0.11.1 and 0.11.2 compile both entries and register the same RPCs. No live daemon was modified.");
} finally {
  if (previousHome === undefined) delete process.env.PASEO_HOME;
  else process.env.PASEO_HOME = previousHome;
  await rm(directory, { recursive: true, force: true });
}
