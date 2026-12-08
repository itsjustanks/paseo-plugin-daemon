import { randomUUID } from "node:crypto";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import type { ProviderEvent, ProviderSessionConfig } from "@getpaseo/plugin/server/provider";

const models = [{ id: "fixture-a", label: "Fixture A", isDefault: true }, { id: "fixture-b", label: "Fixture B" }];
const modes = [{ id: "ask", label: "Fixture Ask" }, { id: "read", label: "Fixture Read" }];
const catalog = { models, modes, defaultModel: "fixture-a", defaultMode: "ask" };

async function callTasks(servers: ProviderSessionConfig["mcpServers"], calls: unknown[]) {
  const server = servers.paseo;
  if (!server || server.type !== "http") throw new Error("Missing Paseo HTTP MCP server. Enable tool injection in the test host.");
  const { url, headers } = server;
  let session: string | null = null;
  let id = 0;
  async function rpc(method: string, params: Record<string, unknown>, notification = false) {
    const response = await fetch(url, { method: "POST", headers: {
      ...headers, accept: "application/json, text/event-stream", "content-type": "application/json",
      "mcp-protocol-version": "2025-03-26", ...(session && { "mcp-session-id": session }),
    }, body: JSON.stringify({ jsonrpc: "2.0", ...(notification ? {} : { id: ++id }), method, params }) });
    if (!response.ok) throw new Error("MCP " + method + " returned " + response.status);
    session ??= response.headers.get("mcp-session-id");
    if (notification) return;
    let result;
    if (response.headers.get("content-type")?.includes("text/event-stream")) {
      const data = (await response.text()).split("\n").filter((line) => line.startsWith("data:")).at(-1);
      if (!data) throw new Error("MCP response had no data");
      result = JSON.parse(data.slice(5));
    } else result = await response.json();
    if (result.error) throw new Error(result.error.message);
    return result.result;
  }
  await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "Event fixture", version: "1" } });
  await rpc("notifications/initialized", {}, true);
  const { tools } = await rpc("tools/list", {});
  const { name } = tools.find(({ name }: { name: string }) => name.endsWith("bot_tasks")) ?? {};
  if (!name) throw new Error("Bot task tool missing");
  const results = [];
  for (const change of calls) results.push(await rpc("tools/call", { name, arguments: { change } }));
  return results;
}

export default function contribute(server: PluginServerContext) {
  server.registerProvider({
    id: "eventfixture", label: "Event Fixture", status: async () => ({ available: true }),
    async connect(request) {
      const capabilities = ["prompt.message", "permission", "session.persistence"].filter((item) => request.capabilities.includes(item));
      const active = new Map<string, string>();
      const configs = new Map<string, ProviderSessionConfig>();
      let emit: (event: ProviderEvent) => void = () => {};
      return {
        version: 1, capabilities,
        onEvent(listener) { emit = listener; return () => { emit = () => {}; }; },
        async close() {},
        async send(input) {
          if (input.type === "catalog") {
            emit({ type: "catalog", requestId: input.requestId, catalog });
            return;
          }
          if (!("sessionId" in input)) return;
          const { sessionId } = input;
          const turn = (turnId: string, state: "started" | "completed" | "failed" | "canceled", error?: string) =>
            emit({ type: "session.turn", sessionId, turnId, state, ...(error && { error: { message: error } }) });
          if (input.type === "session.open") {
            const { requestId } = input;
            const { config } = input;
            configs.set(sessionId, config);
            emit({ type: "session.opened", sessionId, requestId, cwd: config.cwd, restoration: "core", capabilities,
              persistence: { version: 1, data: sessionId } });
            emit({ type: "session.config", sessionId, config: { ...catalog, model: config.model, mode: config.mode, thinkingOptions: [] } });
            emit({ type: "session.ready", requestId, sessionId });
          } else if (input.type === "session.prompt") {
            const turnId = randomUUID();
            active.set(sessionId, turnId);
            const message = input.prompt.input;
            const prompt = message.type === "message" ? message.content.map((item) => "text" in item ? item.text : "").join("") : "";
            emit({ type: "session.prompt_result", sessionId, clientMessageId: input.prompt.clientMessageId, result: { type: "turn", turnId } });
            turn(turnId, "started");
            if (prompt === "fixture permission" && configs.get(sessionId)?.mode === "ask") {
              emit({ type: "session.permission", sessionId, request: { id: randomUUID(), name: "fixture_write", kind: "tool",
                title: "Demo permission request", description: "Approve a no-op fixture." } });
              return;
            }
            if (prompt === "fixture failure") {
              turn(turnId, "failed", "Controlled runner failure");
              active.delete(sessionId);
              return;
            }
            let output = "Demo reply";
            if (prompt === "fixture markdown") {
              for (const text of ["Checking the input", "Preparing the summary"]) {
                emit({ type: "timeline.item", sessionId, item: { id: randomUUID(), type: "assistant_message", text } });
                emit({ type: "timeline.item", sessionId, item: { id: randomUUID(), type: "reasoning", text: "Fixture work" } });
              }
              output = "## Demo summary\n\nThe input is ready.\n\n- First result\n- Second result";
            }
            if (prompt.startsWith("fixture tools ")) {
              try { output = JSON.stringify(await callTasks(configs.get(sessionId)?.mcpServers ?? {}, JSON.parse(prompt.slice(14)))); }
              catch (error) { console.warn(String(error)); turn(turnId, "failed", String(error)); return; }
            }
            emit({ type: "timeline.item", sessionId, item: { id: randomUUID(), type: "assistant_message", text: output } });
            turn(turnId, "completed");
            active.delete(sessionId);
          } else if (input.type === "session.interrupt") {
            const turnId = active.get(sessionId);
            if (turnId) turn(turnId, "canceled");
            active.delete(sessionId);
            emit({ type: "request.completed", requestId: input.requestId });
          } else if (input.type === "session.close") {
            emit({ type: "session.closed", sessionId });
            emit({ type: "request.completed", requestId: input.requestId });
          }
        },
      };
    },
  });
  return () => {};
}
