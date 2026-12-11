import { APP_VERSION, object } from "./mcp-apps";

type Post = (message: Record<string, unknown>) => void;
export interface WidgetCall {
  id: string | number;
  name: string;
  args: Record<string, unknown>;
}
export interface AppSnapshot {
  input: Record<string, unknown>;
  result: Record<string, unknown>;
}

/** One instance per mounted frame. Only the host-owned confirmation can dispatch a tool call. */
export function widgetBridge(
  post: Post,
  callable: readonly string[],
  request: (call: WidgetCall) => void,
  theme: "light" | "dark",
  snapshot?: AppSnapshot,
  onReady?: () => void,
) {
  let started = false;
  let ready = false;
  let pending: string | number | undefined;
  const respond = (id: unknown, result: unknown) =>
    post({ jsonrpc: "2.0", id, result });
  const fail = (id: unknown, code: number, message: string) =>
    post({ jsonrpc: "2.0", id, error: { code, message } });
  function deliver(data: AppSnapshot) {
    if (!ready) return;
    post({
      jsonrpc: "2.0",
      method: "ui/notifications/tool-input",
      params: { arguments: data.input },
    });
    post({
      jsonrpc: "2.0",
      method: "ui/notifications/tool-result",
      params: data.result,
    });
  }
  return {
    deliver,
    receive(raw: unknown) {
      const m = object(raw);
      if (m.jsonrpc !== "2.0" || typeof m.method !== "string") return;
      if (m.id === undefined) {
        if (m.method === "ui/notifications/initialized" && started && !ready) {
          ready = true;
          onReady?.();
          if (snapshot) deliver(snapshot);
        }
        return;
      }
      if (
        !(
          (typeof m.id === "string" && m.id.length <= 128) ||
          (typeof m.id === "number" && Number.isSafeInteger(m.id))
        )
      )
        return;
      const id = m.id as number | string;
      if (m.method === "ping") return respond(id, {});
      if (m.method === "ui/initialize" && !started) {
        started = true;
        return respond(id, {
          protocolVersion: APP_VERSION,
          hostInfo: { name: "Paseo Superpowers", version: "1" },
          hostCapabilities: callable.length ? { serverTools: {} } : {},
          hostContext: {
            theme,
            displayMode: "inline",
            availableDisplayModes: ["inline"],
          },
        });
      }
      if (!ready || m.method !== "tools/call")
        return fail(id, -32601, "This host action is unavailable.");
      const p = object(m.params);
      const args = p.arguments === undefined ? {} : p.arguments;
      if (
        pending !== undefined ||
        typeof p.name !== "string" ||
        !callable.includes(p.name) ||
        !args ||
        typeof args !== "object" ||
        Array.isArray(args) ||
        JSON.stringify(args).length > 8192
      ) {
        return fail(
          id,
          -32602,
          "Tool unavailable, arguments invalid, or another request is pending.",
        );
      }
      pending = id;
      request({ id, name: p.name, args: object(args) });
    },
    finish(id: string | number, result?: unknown, error?: string) {
      if (pending !== id) return;
      pending = undefined;
      if (error) fail(id, -32000, error);
      else respond(id, result);
    },
  };
}
