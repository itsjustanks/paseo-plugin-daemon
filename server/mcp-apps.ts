import { setTimeout, clearTimeout } from "node:timers";
import { randomUUID } from "node:crypto";
import type {
  PluginHandlerContext,
  PluginServerContext,
} from "@getpaseo/plugin/server";
import { z } from "zod";
import {
  APP_CAPABILITIES,
  appHtml,
  callMcpApp,
  closeMcpApp,
  object,
  openMcpApp,
  toolAppUri,
  type AppSource,
} from "../shared/mcp-apps";
import { readRpcReply } from "../shared/connectors/tools";
import { INITIALIZE_REQUEST } from "../shared/connectors/health";
import { appDefinition } from "./connectors/tools";

type Definition = {
  url?: string;
  headers?: Record<string, string>;
  command?: string;
};
type Lookup = (key: string) => Promise<Definition | undefined>;
const LEASE_MS = 10 * 60_000;

class Connection {
  private sessionId: string | null = null;
  private version: string | null = null;
  private id = 0;
  private abort = new AbortController();
  constructor(
    private url: string,
    private headers: Record<string, string>,
    private request: typeof fetch,
  ) {}
  private requestHeaders() {
    return {
      ...this.headers,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(this.sessionId ? { "mcp-session-id": this.sessionId } : {}),
      ...(this.version ? { "mcp-protocol-version": this.version } : {}),
    };
  }
  async rpc(method: string, params: object, notification = false) {
    const id = ++this.id;
    const response = await this.request(this.url, {
      method: "POST",
      headers: this.requestHeaders(),
      redirect: "error",
      body: JSON.stringify({
        jsonrpc: "2.0",
        ...(notification ? {} : { id }),
        method,
        params,
      }),
      signal: AbortSignal.any([
        this.abort.signal,
        AbortSignal.timeout(7000),
      ]) as RequestInit["signal"],
    });
    if (!response.ok || notification) {
      await response.body?.cancel();
      if (!response.ok) throw Error("Connector request refused.");
      return {};
    }
    const reply = await readRpcReply(response, id, true);
    if (!reply || reply.error !== undefined)
      throw Error("Connector did not return the requested result.");
    if (method === "initialize")
      this.sessionId = response.headers.get("mcp-session-id");
    return object(reply.result);
  }
  async initialize() {
    const init = await this.rpc("initialize", {
      ...INITIALIZE_REQUEST.params,
      capabilities: APP_CAPABILITIES,
    });
    if (
      typeof init.protocolVersion !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(init.protocolVersion)
    )
      throw Error("Unsupported MCP handshake.");
    this.version = init.protocolVersion;
    await this.rpc("notifications/initialized", {}, true);
  }
  async appTools(source: AppSource) {
    const callable = new Set<string>();
    let listed = false;
    let cursor: string | undefined;
    for (let page = 0; page < 12; page++) {
      const result = await this.rpc("tools/list", cursor ? { cursor } : {});
      if (!Array.isArray(result.tools)) throw Error("Tool list unavailable.");
      for (const tool of result.tools) {
        if (
          toolAppUri(tool) !== source.uri ||
          typeof tool.name !== "string" ||
          tool.name.length > 128
        )
          continue;
        if (tool.name === source.tool) listed = true;
        const visible = object(object(tool._meta).ui).visibility;
        if (
          visible === undefined ||
          (Array.isArray(visible) && visible.includes("app"))
        )
          callable.add(tool.name);
      }
      if (!result.nextCursor) {
        if (!listed || callable.size > 256)
          throw Error("App association changed. Refresh the tool list.");
        return [...callable];
      }
      if (typeof result.nextCursor !== "string") break;
      cursor = result.nextCursor;
    }
    throw Error("App tool list could not be verified.");
  }
  close() {
    this.abort.abort();
    if (this.sessionId)
      void this.request(this.url, {
        method: "DELETE",
        headers: this.requestHeaders(),
        redirect: "error",
        signal: AbortSignal.timeout(3000) as RequestInit["signal"],
      })
        .then((r) => r.body?.cancel())
        .catch(() => {});
  }
}

export function appSessions(request = fetch) {
  const sessions = new Map<
    string,
    {
      source: AppSource;
      connection: Connection;
      callable: string[];
      lastOperation: number;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  let opening = 0;
  let disposed = false;
  function close(id: string) {
    const s = sessions.get(id);
    if (s) {
      sessions.delete(id);
      clearTimeout(s.timer);
      s.connection.close();
    }
    return { ok: true };
  }
  async function open(source: AppSource, lookup: Lookup) {
    if (disposed || sessions.size + opening >= 32)
      throw Error("App capacity reached.");
    opening++;
    let connection: Connection | undefined;
    try {
      const def = await lookup(source.listingKey);
      if (!def?.url || def.command || !/^https?:\/\//.test(def.url))
        throw Error("Connector changed. Refresh its tools.");
      connection = new Connection(def.url, def.headers ?? {}, request);
      await connection.initialize();
      const callable = await connection.appTools(source);
      const result = await connection.rpc("resources/read", {
        uri: source.uri,
      });
      const html =
        Array.isArray(result.contents) && result.contents.length === 1
          ? appHtml(result.contents[0], source.uri)
          : undefined;
      if (!html || disposed) throw Error("App resource unavailable.");
      const session = randomUUID();
      sessions.set(session, {
        source,
        callable,
        connection,
        lastOperation: 0,
        timer: setTimeout(() => close(session), LEASE_MS),
      });
      connection = undefined;
      return { session, html, callable };
    } catch {
      throw Error(
        "Could not open the advertised app. Refresh the connector and try again.",
      );
    } finally {
      opening--;
      connection?.close();
    }
  }
  async function call(
    input: {
      session: string;
      operation: number;
      name: string;
      args: Record<string, unknown>;
    },
    lookup: Lookup,
  ) {
    const s = sessions.get(input.session);
    if (
      !s ||
      !s.callable.includes(input.name) ||
      input.operation <= s.lastOperation
    )
      throw Error("App request expired or already handled.");
    s.lastOperation = input.operation;
    if (
      !(await lookup(s.source.listingKey)) ||
      !(await s.connection.appTools(s.source)).includes(input.name) ||
      sessions.get(input.session) !== s
    )
      throw Error("Connector or tool changed. Reopen the app.");
    try {
      const result = await s.connection.rpc("tools/call", {
        name: input.name,
        arguments: input.args,
      });
      if (!Array.isArray(result.content)) throw Error();
      return { result: z.record(z.string(), z.json()).parse(result) };
    } catch {
      throw Error(
        "No confirmed tool result. Check the connector before trying again.",
      );
    }
  }
  return {
    open,
    call,
    close,
    dispose() {
      disposed = true;
      for (const id of sessions.keys()) close(id);
    },
  };
}
export function registerMcpApps(server: PluginServerContext) {
  const sessions = appSessions();
  const lookup =
    (ctx: PluginHandlerContext): Lookup =>
    (key) =>
      appDefinition(ctx.paseo, key);
  server.handle(openMcpApp, (input, ctx) => sessions.open(input, lookup(ctx)));
  server.handle(callMcpApp, (input, ctx) => sessions.call(input, lookup(ctx)));
  server.handle(closeMcpApp, ({ session }) => sessions.close(session));
  return sessions.dispose;
}
