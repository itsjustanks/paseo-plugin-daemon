import { createServer } from "node:http";
import { once } from "node:events";
import { expect, it } from "vitest";
import { appSessions } from "../server/mcp-apps";
import { widgetBridge, type WidgetCall } from "../shared/mcp-app-bridge";
import { APP_MIME, APP_CAPABILITIES } from "../shared/mcp-apps";
import type {
  AgentServer,
  McpToolInventoryEntry,
} from "../shared/connectors/contracts";
import { currentAppSource, transformMcpApp } from "../shared/mcp-app-timeline";
import { shapeTool } from "../shared/connectors/tools";

const uri = "ui://sample/counter",
  html = "<button>Count</button>",
  tool = "count";
const fixture = { name: tool, _meta: { ui: { resourceUri: uri } } };
const source = { listingKey: "1".repeat(64), tool, uri };
const result = {
  content: [
    { type: "resource", resource: { uri, mimeType: APP_MIME, text: html } },
  ],
  structuredContent: { count: 1 },
};
const input = { start: 0 };
const item = {
  type: "tool_call",
  status: "completed",
  name: "counter.count",
  callId: "abc",
  detail: { type: "unknown", input, output: result },
};
it("opens only an exact structured embedded result and preserves other rows", () => {
  expect(shapeTool(fixture)?.appUri).toBe(uri);
  expect(
    transformMcpApp({ phase: "complete", item })?.items[0].data,
  ).toMatchObject({ name: item.name, input, result });
  for (const other of [
    { ...item, name: "echo" },
    { ...item, status: "running" },
    { ...item, detail: { type: "unknown", output: JSON.stringify(result) } },
    {
      ...item,
      detail: {
        type: "unknown",
        output: {
          ...result,
          _meta: { ui: { resourceUri: "ui://different/app" } },
        },
      },
    },
    {
      ...item,
      detail: {
        type: "unknown",
        output: { ...result, content: [...result.content, ...result.content] },
      },
    },
    {
      ...item,
      detail: {
        type: "unknown",
        input: { x: "🐝".repeat(18000) },
        output: result,
      },
    },
  ]) {
    expect(transformMcpApp({ phase: "complete", item: other })).toBeUndefined();
  }
  expect(transformMcpApp({ phase: "streaming", item })).toBeUndefined();
});

it("recognizes structured links and requires one enabled current configuration before opening a fresh app", () => {
  const link = {
    type: "resource_link",
    uri,
    mimeType: APP_MIME,
    name: "Counter",
  };
  const transform = (output: object) =>
    transformMcpApp({
      phase: "complete",
      item: { ...item, detail: { type: "unknown", input, output } },
    });
  expect(transform({ content: [link] })?.items[0].data.uri).toBe(uri);
  expect(transform({ ...fixture, content: [] })?.items[0].data.uri).toBe(uri);
  expect(transform({ content: [{ type: "text", text: uri }] })).toBeUndefined();
  expect(transform({ content: [link, link] })).toBeUndefined();
  expect(
    transform({ ...fixture, content: [{ ...link, uri: "ui://other/ui" }] }),
  ).toBeUndefined();
  const server = {
    name: "counter",
    scope: "project",
    transport: "http",
    listingKey: source.listingKey,
    enabled: { state: "enabled" },
  } as AgentServer;
  const entry = {
    ...server,
    kind: "listed",
    tools: [{ name: tool, appUri: uri }],
  } as unknown as McpToolInventoryEntry;
  for (const name of ["counter.count", "mcp__counter__count"]) {
    expect(currentAppSource(name, uri, [server], [entry])?.source).toEqual(
      source,
    );
    expect(
      currentAppSource(name, uri, [server, server], [entry]),
    ).toBeUndefined();
    expect(
      currentAppSource(name, uri, [{ ...server, shadows: ["user"] }], [entry]),
    ).toBeUndefined();
    expect(
      currentAppSource(
        name,
        uri,
        [{ ...server, enabled: { ...server.enabled, state: "disabled" } }],
        [entry],
      ),
    ).toBeUndefined();
    expect(
      currentAppSource(name, uri, [server], [{ ...entry, scope: "user" }]),
    ).toBeUndefined();
    expect(
      currentAppSource(
        name,
        uri,
        [server],
        [{ ...entry, listingKey: "2".repeat(64) }],
      ),
    ).toBeUndefined();
    expect(
      currentAppSource(name, "ui://other/ui", [server], [entry]),
    ).toBeUndefined();
  }
});

it("negotiates the app bridge, sends original data once, and keeps historical apps offline", () => {
  const sent: Record<string, unknown>[] = [];
  const b = widgetBridge(
    (x) => sent.push(x),
    [],
    () => {
      throw Error("Unexpected tool call");
    },
    "dark",
    { input, result },
  );
  const msg = (method: string, id?: number, params?: unknown) =>
    b.receive({ jsonrpc: "2.0", method, id, params });
  msg("ui/notifications/initialized");
  expect(sent).toHaveLength(0);
  msg("ui/initialize", 1);
  msg("ui/notifications/initialized");
  msg("ui/notifications/initialized");
  expect(sent.map((x) => x.method)).toEqual([
    undefined,
    "ui/notifications/tool-input",
    "ui/notifications/tool-result",
  ]);
  msg("tools/call", 2, { name: tool, arguments: {} });
  expect(sent.at(-1)?.error).toBeTruthy();
  msg("resources/read", 3);
  expect(sent.at(-1)?.error).toBeTruthy();
});

it("round trips one owner-approved call over real MCP HTTP and rejects replay, changed config and foreign tools", async () => {
  const calls: string[] = [];
  const auth: string[] = [];
  let openArgs: unknown,
    actions = 0;
  const server = createServer(async (req, res) => {
    if (req.method === "DELETE") {
      res.writeHead(204).end();
      return;
    }
    const data = [];
    for await (const part of req) data.push(part);
    const m = JSON.parse(Buffer.concat(data).toString());
    calls.push(m.method);
    auth.push(req.headers.authorization ?? "");
    if (
      m.method !== "initialize" &&
      req.headers["mcp-session-id"] !== "fixture"
    ) {
      res.writeHead(403).end();
      return;
    }
    let reply;
    if (m.method === "initialize") {
      openArgs = m.params;
      res.setHeader("mcp-session-id", "fixture");
      reply = { protocolVersion: "2025-06-18" };
    } else if (m.method === "notifications/initialized") {
      res.writeHead(202).end();
      return;
    } else if (m.method === "tools/list") {
      reply = {
        tools: [
          fixture,
          { name: "other", _meta: { ui: { resourceUri: "ui://other/view" } } },
          {
            name: "model-only",
            _meta: { ui: { resourceUri: uri, visibility: ["model"] } },
          },
        ],
      };
    } else if (m.method === "resources/read") {
      expect(m.params.uri).toBe(uri);
      reply = { contents: [result.content[0].resource] };
    } else if (m.method === "tools/call") {
      actions++;
      reply = {
        content: [{ type: "text", text: String(m.params.arguments.value) }],
      };
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: reply }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  const manager = appSessions(),
    lookup = async (key: string) =>
      key === source.listingKey
        ? {
            url: `http://127.0.0.1:${address.port}/mcp`,
            headers: { authorization: "Bearer test-fixture" },
          }
        : undefined;
  try {
    const opened = await manager.open(source, lookup);
    expect(openArgs).toMatchObject({ capabilities: APP_CAPABILITIES });
    expect(opened.html).toBe(html);
    expect(opened.callable).toEqual([tool]);
    const asks: WidgetCall[] = [],
      sent: Record<string, unknown>[] = [];
    const b = widgetBridge(
      (m) => sent.push(m),
      opened.callable,
      (c) => asks.push(c),
      "light",
    );
    const msg = (method: string, id?: number, params?: unknown) =>
      b.receive({ method, id, params, jsonrpc: "2.0" });
    msg("ui/initialize", 0);
    msg("ui/notifications/initialized");
    msg("tools/call", 1, { name: tool, arguments: { value: 7 } });
    expect(asks).toHaveLength(1);
    expect(actions).toBe(0);
    b.finish(1, undefined, "Declined by user.");
    expect(actions).toBe(0);
    msg("tools/call", 2, { name: tool, arguments: { value: 8 } });
    const call = {
      session: opened.session,
      operation: 1,
      name: asks[1].name,
      args: asks[1].args,
    };
    const accepted = await manager.call(call, lookup);
    b.finish(2, accepted.result);
    expect(sent.at(-1)).toMatchObject({
      id: 2,
      result: { content: [{ type: "text", text: "8" }] },
    });
    await expect(manager.call(call, lookup)).rejects.toThrow();
    await expect(
      manager.call({ ...call, operation: 2, name: "other" }, lookup),
    ).rejects.toThrow();
    await expect(
      manager.call({ ...call, operation: 2 }, async () => undefined),
    ).rejects.toThrow();
    manager.close(opened.session);
    await expect(
      manager.call({ ...call, operation: 3 }, lookup),
    ).rejects.toThrow();
    expect(actions).toBe(1);
    expect(new Set(auth)).toEqual(new Set(["Bearer test-fixture"]));
    expect(calls.filter((x) => x === "initialize")).toHaveLength(1);
  } finally {
    manager.dispose();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
